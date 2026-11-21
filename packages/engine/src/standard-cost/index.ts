/**
 * The standard cost engine -- Module 3, slides 18 to 21, generalised.
 *
 * A product's standard cost is built from two documents an engineer already
 * maintains: the bill of materials (what it is made of) and the routing (what
 * is done to it, where, and for how long).
 *
 *     standard cost = direct material + direct labour + absorbed overhead
 *
 * Three things here go past the slides, because a real plant needs them:
 *
 *   Sub-assemblies. Sir's bench is a flat list of three materials. A real bill
 *     of materials is a tree -- a bench has a frame, the frame has legs, the
 *     legs have teak -- so a BOM line may name another product this plant
 *     makes. The engine explodes the tree, rolls cost back up, and refuses a
 *     cycle rather than recursing forever.
 *
 *   Scrap. If 5% of the teak issued is lost in cutting, the standard must buy
 *     10 / 0.95 kg to end up with 10. The loss falls on what is issued.
 *
 *   Derived overhead. The overhead element is the join between modules and is
 *     never typed in: each routing operation picks up the absorption rate of
 *     the department its work centre belongs to, which the overhead engine
 *     computed from the factory's overhead ledger. Change the factory rent and
 *     the bench's standard cost moves.
 */

import type { Factory, Product } from '../model.js';
import { materialById, workCentreById } from '../model.js';
import type { Traced } from '../traced.js';
import { calc, leaf, product as mul, sum } from '../traced.js';
import type { OverheadResult } from '../overhead/index.js';

export interface MaterialLineCost {
  readonly bomLineId: string;
  readonly kind: 'material' | 'sub-assembly';
  readonly materialName: string;
  /** Net quantity per finished unit, as entered. */
  readonly qty: Traced;
  /** Quantity that must be issued once expected scrap is allowed for. */
  readonly grossQty: Traced;
  readonly rate: Traced;
  readonly cost: Traced;
  /** Present on a sub-assembly line: that component's own standard cost. */
  readonly subAssembly?: StandardCost;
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
  /** Depth of this product's bill of materials; 1 when it is a flat list. */
  readonly bomDepth: number;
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

/** Thrown when a bill of materials contains a product that contains itself. */
export class BomCycleError extends Error {
  constructor(public readonly path: readonly string[]) {
    super(
      `This bill of materials contains itself: ${path.join(' → ')}. ` +
        `A product cannot be a component of itself, directly or through its sub-assemblies.`,
    );
    this.name = 'BomCycleError';
  }
}

interface Ctx {
  readonly factory: Factory;
  readonly overheads: OverheadResult;
  readonly memo: Map<string, StandardCost>;
  readonly stack: string[];
}

/**
 * The standard cost of one product, exploding any sub-assemblies beneath it.
 *
 * Results are memoised per call, so a component used in four places is costed
 * once -- which matters as soon as a bill of materials is more than a page long.
 */
export function standardCostOf(
  factory: Factory,
  productId: string,
  overheads: OverheadResult,
): StandardCost {
  return costOf({ factory, overheads, memo: new Map(), stack: [] }, productId);
}

function costOf(ctx: Ctx, productId: string): StandardCost {
  const cached = ctx.memo.get(productId);
  if (cached) return cached;

  const prod = ctx.factory.products.find((p) => p.id === productId);
  if (!prod) throw new Error(`Unknown product: ${productId}`);

  if (ctx.stack.includes(productId)) {
    throw new BomCycleError([...ctx.stack, productId]);
  }
  ctx.stack.push(productId);

  /* ---- direct material, including sub-assemblies ------------------------ */

  let deepest = 0;

  const materialLines: MaterialLineCost[] = prod.bom.map((line) => {
    const scrapRate = line.scrapRate ?? 0;
    if (scrapRate < 0 || scrapRate >= 1) {
      throw new Error(
        `Scrap rate on BOM line ${line.id} is ${scrapRate}. It must be at least 0 and below 1 ` +
          `(a rate of 1 would mean everything issued is lost).`,
      );
    }

    const qty = leaf(`${describe(ctx, line.materialId, line.componentProductId)} qty`, line.standardQty, 'count', {
      source: { kind: 'bom', id: line.id, label: `${describe(ctx, line.materialId, line.componentProductId)} — BOM line` },
      cite: 'M3 s19 — Bill of Material',
      dp: 6,
    });

    const grossQty =
      scrapRate === 0
        ? qty
        : calc(
            `${qty.label} issued`,
            line.standardQty / (1 - scrapRate),
            'count',
            `Net qty ÷ (1 − ${(scrapRate * 100).toFixed(2)}% scrap)`,
            [qty, leaf('Scrap rate', scrapRate, 'percent')],
            {
              note: `${(scrapRate * 100).toFixed(2)}% of what is issued is expected to be lost, so more must be issued than is used.`,
              dp: 6,
            },
          );

    /* A sub-assembly: cost it first, then treat its standard cost as a rate. */
    if (line.componentProductId !== undefined) {
      const sub = costOf(ctx, line.componentProductId);
      deepest = Math.max(deepest, sub.bomDepth);

      const rate = calc(
        `${sub.product.name} standard cost`,
        sub.standardCost.value,
        'INR',
        sub.standardCost.formula ?? 'standard cost of the sub-assembly',
        sub.standardCost.inputs,
        { note: `Made in-house, so its cost is itself a standard cost, not a purchase price.` },
      );
      const cost = mul(sub.product.name, 'INR', grossQty, rate);
      return {
        bomLineId: line.id,
        kind: 'sub-assembly' as const,
        materialName: sub.product.name,
        qty,
        grossQty,
        rate,
        cost,
        subAssembly: sub,
      };
    }

    /* A purchased material. */
    if (line.materialId === undefined) {
      throw new Error(
        `BOM line ${line.id} on ${prod.name} names neither a material nor a sub-assembly.`,
      );
    }
    const material = materialById(ctx.factory, line.materialId);
    const rate = leaf(`${material.name} rate`, material.standardRate, 'INR', {
      source: { kind: 'bom', id: `material:${material.id}`, label: `${material.name} standard rate` },
      cite: 'M3 s19',
    });
    const cost = mul(material.name, 'INR', grossQty, rate, {
      note: `${line.standardQty} ${material.unit} at ₹${material.standardRate} per ${material.unit}${
        scrapRate > 0 ? `, plus ${(scrapRate * 100).toFixed(2)}% expected scrap` : ''
      }.`,
    });

    return {
      bomLineId: line.id,
      kind: 'material' as const,
      materialName: material.name,
      qty,
      grossQty,
      rate,
      cost,
    };
  });

  const materialCost = sum('Direct material', 'INR', materialLines.map((l) => l.cost), {
    cite: 'M3 s19 — Standard Material Cost',
  });

  /* ---- direct labour and absorbed overhead ------------------------------ */

  const operations: OperationCost[] = prod.routing.map((op) => {
    const wc = workCentreById(ctx.factory, op.workCentreId);
    const hours = leaf(`${op.name} hours`, op.standardHours, 'hours', {
      source: { kind: 'routing', id: op.id, label: `${op.name} — routing step` },
      cite: 'M3 s20 — Routing',
      dp: 6,
    });
    const labourRate = leaf(`${wc.name} labour rate`, wc.labourRate, 'INR/hour', {
      source: { kind: 'routing', id: `wc:${wc.id}`, label: `${wc.name} labour rate` },
      cite: 'M3 s20',
    });
    const labourCost = mul(`${op.name} labour`, 'INR', hours, labourRate);

    // The join: this rate is a computed figure, carrying its whole derivation.
    const overheadRate = ctx.overheads.rates.get(wc.departmentId)?.rate;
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

  const result: StandardCost = {
    product: prod,
    materialLines,
    operations,
    bomDepth: deepest + 1,
    materialCost,
    labourCost,
    overheadCost,
    primeCost,
    conversionCost,
    totalHours,
    standardCost,
  };

  ctx.stack.pop();
  ctx.memo.set(productId, result);
  return result;
}

function describe(ctx: Ctx, materialId?: string, componentProductId?: string): string {
  if (componentProductId !== undefined) {
    return ctx.factory.products.find((p) => p.id === componentProductId)?.name ?? componentProductId;
  }
  if (materialId !== undefined) {
    return ctx.factory.materials.find((m) => m.id === materialId)?.name ?? materialId;
  }
  return 'component';
}

/* ------------------------------------------------------------------ queries */

/** Hours this product spends in one department -- used to absorb that rate. */
export function hoursInDepartment(sc: StandardCost, departmentId: string): number {
  return sc.operations
    .filter((o) => o.departmentId === departmentId)
    .reduce((a, o) => a + o.hours.value, 0);
}

export interface ExplodedLine {
  readonly materialId: string;
  readonly materialName: string;
  /** Gross quantity of this material per finished unit of the top product. */
  readonly qtyPerUnit: number;
  readonly costPerUnit: number;
  /** The path of sub-assemblies it arrives through, top first. */
  readonly via: readonly string[];
}

/**
 * Every purchased material under a product, however deep, with the quantity
 * needed per finished unit. This is the list a buyer works from, and it is what
 * the Cost Flow view draws.
 */
export function explodeBom(sc: StandardCost, multiplier = 1, via: readonly string[] = []): ExplodedLine[] {
  const out: ExplodedLine[] = [];

  for (const line of sc.materialLines) {
    const qty = line.grossQty.value * multiplier;
    if (line.kind === 'sub-assembly' && line.subAssembly) {
      out.push(...explodeBom(line.subAssembly, qty, [...via, line.materialName]));
    } else {
      out.push({
        materialId: line.bomLineId,
        materialName: line.materialName,
        qtyPerUnit: qty,
        costPerUnit: line.cost.value * multiplier,
        via,
      });
    }
  }

  // Merge repeats: the same material reached by two routes is one purchase.
  const merged = new Map<string, ExplodedLine>();
  for (const l of out) {
    const key = l.materialName;
    const prev = merged.get(key);
    merged.set(
      key,
      prev
        ? { ...prev, qtyPerUnit: prev.qtyPerUnit + l.qtyPerUnit, costPerUnit: prev.costPerUnit + l.costPerUnit }
        : l,
    );
  }
  return [...merged.values()];
}
