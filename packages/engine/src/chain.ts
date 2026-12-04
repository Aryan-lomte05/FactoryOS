/**
 * The chain.
 *
 * This is the integration the project is really about: five topics from three
 * modules wired into one calculation, so that moving any input moves every
 * figure downstream of it and nothing else.
 *
 *   factory overheads -> absorption rate -> standard cost -> cost sheet
 *                                                        -> break-even
 *                        actual results  -> variances (against that standard)
 *
 * `runChain` is a pure function of the factory. A scenario is `runChain` on a
 * modified copy, and comparing scenarios is comparing two of these objects.
 */

import type { Factory } from './model.js';
import { periodCostsOf, productById, stocksOf } from './model.js';
import type { OverheadResult, ReapportionMethod } from './overhead/index.js';
import { runOverheads } from './overhead/index.js';
import type { StandardCost } from './standard-cost/index.js';
import { standardCostOf } from './standard-cost/index.js';
import type { CostSheet, CostSheetInput } from './cost-sheet/index.js';
import { buildCostSheet } from './cost-sheet/index.js';
import type { ComparativeCostSheet } from './cost-sheet/comparative.js';
import { buildComparativeCostSheet } from './cost-sheet/comparative.js';
import type { MarginalResult } from './marginal/index.js';
import { marginalCosting } from './marginal/index.js';
import type { VarianceReport } from './variance/index.js';
import { varianceReport } from './variance/index.js';
import type { Traced } from './traced.js';
import { sources } from './traced.js';

export interface ChainOptions {
  readonly productId: string;
  /** Units produced and sold in the period the cost sheet covers. */
  readonly periodUnits: number;
  readonly reapportionMethod?: ReapportionMethod;
  /** Overrides the product's own selling price for the break-even analysis. */
  readonly sellingPrice?: number;
  readonly targetProfit?: number;
}

export interface ChainResult {
  readonly factory: Factory;
  readonly options: ChainOptions;
  readonly overheads: OverheadResult;
  readonly standard: StandardCost;
  readonly costSheet: CostSheet;
  readonly marginal: MarginalResult;
  readonly variances: readonly VarianceReport[];
}

export function runChain(factory: Factory, options: ChainOptions): ChainResult {
  const { productId, periodUnits } = options;
  const product = productById(factory, productId);

  /* 1-4. Overheads: allocation through absorption rate. */
  const overheads = runOverheads(factory, options.reapportionMethod ?? 'reciprocal');

  /* 5. The standard cost, which picks up those rates through its routing. */
  const standard = standardCostOf(factory, productId, overheads);

  /* 6. The period cost sheet, scaled from the standard cost, with the
   *    product's own stocks and period costs. */
  const period = periodCostsOf(factory, productId);
  const costSheet = buildCostSheet(
    costSheetInputFor(factory, productId, periodUnits, standard, options.sellingPrice),
  );

  /* 7. Marginal costing. Variable cost per unit is the standard cost less the
   *    overhead that does not vary with this product's volume; we treat the
   *    absorbed factory overhead as fixed at the plant level, which is the
   *    distinction Module 4 rests on. */
  const fixedFromPeriod =
    standard.overheadCost.value * periodUnits +
    period.officeOverhead +
    period.sellingOverhead +
    period.distributionOverhead;

  const marginal = marginalCosting({
    sellingPricePerUnit: options.sellingPrice ?? product.sellingPrice ?? 0,
    variableComponents: {
      'Direct material': standard.materialCost.value,
      'Direct labour': standard.labourCost.value,
    },
    fixedCosts: fixedFromPeriod,
    plannedUnits: periodUnits,
    ...(options.targetProfit === undefined ? {} : { targetProfit: options.targetProfit }),
  });

  /* 8. Variances, measured against that same standard. */
  const variances = (factory.actuals ?? [])
    .filter((a) => a.productId === productId)
    .map((a) => varianceReport(factory, a));

  return { factory, options, overheads, standard, costSheet, marginal, variances };
}

/* ----------------------------------------------------------- impact analysis */

export interface Impact {
  readonly label: string;
  readonly before: number;
  readonly after: number;
  readonly delta: number;
  readonly deltaPct: number;
  readonly unit: string;
}

const headline = (c: ChainResult): Array<{ label: string; t: Traced }> => [
  { label: 'Standard cost per unit', t: c.standard.standardCost },
  { label: 'Material cost per unit', t: c.standard.materialCost },
  { label: 'Overhead per unit', t: c.standard.overheadCost },
  { label: 'Cost of sales', t: c.costSheet.costOfSales },
  { label: 'Profit', t: c.costSheet.profit },
  { label: 'Contribution per unit', t: c.marginal.contributionPerUnit },
  { label: 'Break-even (units)', t: c.marginal.breakEvenUnits },
];

/**
 * What moved between two runs. This is what the demo shows when the teak price
 * goes from 150 to 160: one input changed, and here is every figure it touched.
 */
export function compare(before: ChainResult, after: ChainResult): Impact[] {
  const a = headline(before);
  const b = headline(after);
  return a.map((row, i) => {
    const other = b[i];
    const beforeV = row.t.value;
    const afterV = other?.t.value ?? beforeV;
    return {
      label: row.label,
      before: beforeV,
      after: afterV,
      delta: afterV - beforeV,
      deltaPct: beforeV === 0 ? 0 : (afterV - beforeV) / beforeV,
      unit: row.t.unit,
    };
  });
}

/** Every figure in this result that depends on the given input record. */
export function figuresAffectedBy(
  result: ChainResult,
  kind: 'bom' | 'routing' | 'overhead' | 'actuals' | 'stock' | 'assumption',
  id: string,
): string[] {
  const out: string[] = [];
  for (const { label, t } of headline(result)) {
    if (sources(t).some((s) => s.kind === kind && s.id === id)) out.push(label);
  }
  return out;
}

/* ------------------------------------------------------------------ scenarios */

/** A deep, structurally-shared copy with one material's rate changed. */
export function withMaterialRate(factory: Factory, materialId: string, rate: number): Factory {
  return {
    ...factory,
    materials: factory.materials.map((m) => (m.id === materialId ? { ...m, standardRate: rate } : m)),
  };
}

export function withLabourRate(factory: Factory, workCentreId: string, rate: number): Factory {
  return {
    ...factory,
    workCentres: factory.workCentres.map((w) => (w.id === workCentreId ? { ...w, labourRate: rate } : w)),
  };
}

/** Scale every labour rate, e.g. a 10% wage settlement across the plant. */
export function withLabourRateScaled(factory: Factory, factor: number): Factory {
  return {
    ...factory,
    workCentres: factory.workCentres.map((w) => ({ ...w, labourRate: w.labourRate * factor })),
  };
}

export function withOverheadAmount(factory: Factory, overheadId: string, amount: number): Factory {
  return {
    ...factory,
    overheads: factory.overheads.map((o) => (o.id === overheadId ? { ...o, amount } : o)),
  };
}

/* ------------------------------------------- the comparative cost sheet
 * Assembling one needs the standard cost engine, the factory's period costs
 * and the recorded actuals, so it lives here with the rest of the wiring
 * rather than inside the cost sheet, which knows nothing about products. */

/**
 * The period's cost sheet in three columns, for a product that has actuals.
 *
 * Both columns are stated at the output actually achieved. The standard
 * column is the standard cost flexed to that output, which is the only
 * comparison that isolates efficiency and price from volume.
 *
 * Returns undefined when the product has no recorded actuals: there is then
 * nothing to compare against, and the ordinary cost sheet is the right answer.
 */
export function comparativeCostSheetFor(
  factory: Factory,
  productId: string,
): ComparativeCostSheet | undefined {
  const period = (factory.actuals ?? []).find((a) => a.productId === productId);
  if (!period) return undefined;

  const sc = standardCostOf(factory, productId, runOverheads(factory));
  const units = period.actualOutput;
  const p = periodCostsOf(factory, productId);
  const standard = costSheetInputFor(factory, productId, units, sc);

  /* Only the lines actually recorded are written over the standard. A line
   * left unmeasured keeps its standard and shows no variance. Stock positions
   * are facts of the period, the same in both columns. */
  const consumed = period.materials.reduce((a, m) => a + m.actualQty * m.actualRate, 0);
  const actual: Partial<CostSheetInput> = {
    // With raw-material stocks on the sheet, what was consumed is reached
    // through purchases, so the purchases line carries the material gap.
    ...(standard.rawMaterialPurchases !== undefined
      ? {
          rawMaterialPurchases:
            consumed -
            (standard.openingRawMaterial ?? 0) +
            (standard.closingRawMaterial ?? 0) -
            (standard.inwardFreight ?? 0),
        }
      : { directMaterials: consumed }),
    directLabour: period.labour.reduce((a, l) => a + l.actualHours * l.actualRate, 0),
    ...(period.actualFactoryOverhead === undefined ? {} : { factoryOverheads: period.actualFactoryOverhead }),
    ...(period.actualDirectExpenses === undefined ? {} : { directExpenses: period.actualDirectExpenses }),
    ...(period.actualAdminOverhead === undefined ? {} : { adminOverheads: period.actualAdminOverhead }),
    ...(period.actualSellingOverhead !== undefined || period.actualDistributionOverhead !== undefined
      ? {
          sellingAndDistributionOverheads:
            (period.actualSellingOverhead ?? p.sellingOverhead) +
            (period.actualDistributionOverhead ?? p.distributionOverhead),
        }
      : {}),
    ...(period.actualSales === undefined ? {} : { sales: period.actualSales }),
  };

  return buildComparativeCostSheet({ standard, actual, output: units });
}

/* ------------------------------------------------- one product's cost sheet */

/**
 * The cost sheet's inputs for one product at a volume: the manufacturing
 * elements from the standard cost, the stocks and period costs the product
 * carries, and sales at its price.
 *
 * Every cost sheet in the product is built from this -- the chain's, the
 * Cost sheet screen's and the standard column of the comparative sheet -- so
 * they cannot disagree about what goes on one.
 *
 * Raw-material purchases, when not entered, are whatever makes consumption
 * equal the standard: opening + purchases − closing + freight = standard
 * material. That keeps the sheet's direct materials on the product master's
 * figure while still printing the stock movement.
 */
export function costSheetInputFor(
  factory: Factory,
  productId: string,
  units: number,
  standard?: StandardCost,
  sellingPrice?: number,
): CostSheetInput {
  const sc = standard ?? standardCostOf(factory, productId, runOverheads(factory));
  const stocks = stocksOf(factory, productId);
  const period = periodCostsOf(factory, productId);
  const material = sc.materialCost.value * units;
  const price = sellingPrice ?? sc.product.sellingPrice ?? 0;

  const rawForm =
    stocks.rawMaterialPurchases !== undefined ||
    stocks.openingRawMaterial !== undefined ||
    stocks.closingRawMaterial !== undefined ||
    stocks.carriageInward !== undefined;

  return {
    productionQty: units,
    ...(rawForm
      ? {
          openingRawMaterial: stocks.openingRawMaterial ?? 0,
          rawMaterialPurchases:
            stocks.rawMaterialPurchases ??
            material - (stocks.openingRawMaterial ?? 0) + (stocks.closingRawMaterial ?? 0) - (stocks.carriageInward ?? 0),
          closingRawMaterial: stocks.closingRawMaterial ?? 0,
          ...(stocks.carriageInward === undefined ? {} : { inwardFreight: stocks.carriageInward }),
        }
      : { directMaterials: material }),
    directLabour: sc.labourCost.value * units,
    factoryOverheads: sc.overheadCost.value * units,
    ...(stocks.openingWip === undefined ? {} : { openingWip: stocks.openingWip }),
    ...(stocks.closingWip === undefined ? {} : { closingWip: stocks.closingWip }),
    ...(stocks.saleOfScrap === undefined ? {} : { saleOfScrap: stocks.saleOfScrap }),
    adminOverheads: period.officeOverhead,
    ...(stocks.openingFinishedGoods === undefined ? {} : { openingFinishedGoods: stocks.openingFinishedGoods }),
    ...(stocks.closingFinishedGoods === undefined ? {} : { closingFinishedGoods: stocks.closingFinishedGoods }),
    sellingAndDistributionOverheads: period.sellingOverhead + period.distributionOverhead,
    ...(price > 0 ? { sales: price * units } : { profit: 0 }),
  };
}
