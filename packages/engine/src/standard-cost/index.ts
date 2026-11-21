/**
 * The standard cost engine -- Module 3, slides 18 to 21.
 *
 * A product's standard cost is built from two documents an engineer already
 * maintains: the bill of materials (what it is made of) and the routing (what
 * is done to it, where, and for how long).
 *
 *     standard cost = direct material + direct labour + absorbed overhead
 *
 * The overhead element is the join between modules. It is never typed in: each
 * routing operation picks up the absorption rate of the department its work
 * centre belongs to, which the overhead engine computed from the factory's
 * overhead ledger. Change the factory rent and the bench's standard cost moves.
 */

import type { Factory, Product } from '../model.js';
import { materialById, workCentreById } from '../model.js';
import type { Traced } from '../traced.js';
import { calc, leaf, product as mul, sum } from '../traced.js';
import type { OverheadResult } from '../overhead/index.js';

export interface MaterialLineCost {
  readonly bomLineId: string;
  readonly materialName: string;
  readonly qty: Traced;
  readonly rate: Traced;
  readonly cost: Traced;
}

export interface OperationCost {
  readonly routingOpId: string;
  readonly operationName: string;
  readonly workCentreName: string;
  readonly departmentId: string;
  readonly hours: Traced;
  readonly labourRate: Traced;
  readonly labourCost: Traced;
  readonly overheadRate: Traced;
  readonly overheadCost: Traced;
}

export interface StandardCost {
  readonly product: Product;
  readonly materialLines: readonly MaterialLineCost[];
  readonly operations: readonly OperationCost[];
  readonly materialCost: Traced;
  readonly labourCost: Traced;
  readonly overheadCost: Traced;
  /** Direct material + direct labour. Module 3, slide 16. */
  readonly primeCost: Traced;
  /** Direct labour + overhead. The other half of slide 16. */
  readonly conversionCost: Traced;
  readonly totalHours: Traced;
  readonly standardCost: Traced;
}

/**
 * Step 5 of the overhead sequence, applied per operation, plus the material
 * and labour elements. Pass the overhead result so the chain stays explicit.
 */
export function standardCostOf(factory: Factory, productId: string, overheads: OverheadResult): StandardCost {
  const prod = factory.products.find((p) => p.id === productId);
  if (!prod) throw new Error(`Unknown product: ${productId}`);

  /* ---- direct material -------------------------------------------------- */

  const materialLines: MaterialLineCost[] = prod.bom.map((line) => {
    const material = materialById(factory, line.materialId);
    const qty = leaf(`${material.name} qty`, line.standardQty, 'count', {
      source: { kind: 'bom', id: line.id, label: `${material.name} — BOM line` },
      cite: 'M3 s19 — Bill of Material',
    });
    const rate = leaf(`${material.name} rate`, material.standardRate, 'INR', {
      source: { kind: 'bom', id: `material:${material.id}`, label: `${material.name} standard rate` },
      cite: 'M3 s19',
    });
    const cost = mul(`${material.name}`, 'INR', qty, rate, {
      note: `${line.standardQty} ${material.unit} at ₹${material.standardRate} per ${material.unit}.`,
    });
    return { bomLineId: line.id, materialName: material.name, qty, rate, cost };
  });

  const materialCost = sum('Direct material', 'INR', materialLines.map((l) => l.cost), {
    cite: 'M3 s19 — Standard Material Cost',
  });

  /* ---- direct labour and absorbed overhead ------------------------------ */

  const operations: OperationCost[] = prod.routing.map((op) => {
    const wc = workCentreById(factory, op.workCentreId);
    const hours = leaf(`${op.name} hours`, op.standardHours, 'hours', {
      source: { kind: 'routing', id: op.id, label: `${op.name} — routing step` },
      cite: 'M3 s20 — Routing',
    });
    const labourRate = leaf(`${wc.name} labour rate`, wc.labourRate, 'INR/hour', {
      source: { kind: 'routing', id: `wc:${wc.id}`, label: `${wc.name} labour rate` },
      cite: 'M3 s20',
    });
    const labourCost = mul(`${op.name} labour`, 'INR', hours, labourRate);

    // The join: this rate is a computed figure, carrying its whole derivation.
    const overheadRate = overheads.rates.get(wc.departmentId)?.rate;
    if (!overheadRate) {
      throw new Error(
        `Work centre "${wc.name}" sits in department "${wc.departmentId}", which has no absorption rate. ` +
          `Mark that department as a production department and give it budgeted hours.`,
      );
    }
    const overheadCost = mul(`${op.name} overhead`, 'INR', hours, overheadRate, {
      note: 'Rate comes from the overhead engine, not from this screen.',
      cite: 'M3 s45 — Absorbed Overhead per Unit (5th Step)',
    });

    return {
      routingOpId: op.id,
      operationName: op.name,
      workCentreName: wc.name,
      departmentId: wc.departmentId,
      hours,
      labourRate,
      labourCost,
      overheadRate,
      overheadCost,
    };
  });

  const labourCost = sum('Direct labour', 'INR', operations.map((o) => o.labourCost), {
    cite: 'M3 s20 — Standard Labor Cost',
  });
  const overheadCost = sum('Manufacturing overhead', 'INR', operations.map((o) => o.overheadCost), {
    cite: 'M3 s20 — Standard Overhead Cost',
  });
  const totalHours = sum('Total standard hours', 'hours', operations.map((o) => o.hours));

  /* ---- the three elements, combined ------------------------------------- */

  const primeCost = sum('Prime cost', 'INR', [materialCost, labourCost], {
    cite: 'M3 s16 — Prime Cost = Direct Material + Direct Labour',
  });
  const conversionCost = sum('Conversion cost', 'INR', [labourCost, overheadCost], {
    cite: 'M3 s16 — Conversion Cost = Direct Labour + Factory Overheads',
  });
  const standardCost = calc(
    `Standard cost per ${prod.uom}`,
    materialCost.value + labourCost.value + overheadCost.value,
    'INR/unit',
    'Direct material + Direct labour + Manufacturing overhead',
    [materialCost, labourCost, overheadCost],
    { cite: 'M3 s21 — Standard Cost' },
  );

  return {
    product: prod,
    materialLines,
    operations,
    materialCost,
    labourCost,
    overheadCost,
    primeCost,
    conversionCost,
    totalHours,
    standardCost,
  };
}

/** Hours this product spends in one department -- used to absorb that department's rate. */
export function hoursInDepartment(sc: StandardCost, departmentId: string): number {
  return sc.operations
    .filter((o) => o.departmentId === departmentId)
    .reduce((a, o) => a + o.hours.value, 0);
}
