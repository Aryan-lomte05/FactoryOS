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
import { productById } from './model.js';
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

  /* 6. The period cost sheet, scaled from the standard cost. Stock movements
   *    and period costs come from the factory; the manufacturing elements come
   *    from the standard, so the sheet cannot contradict the standard. */
  const stocks = factory.stocks ?? {};
  const period = factory.periodCosts ?? {};

  const costSheet = buildCostSheet({
    productionQty: periodUnits,
    ...(stocks.rawMaterialPurchases !== undefined ||
    stocks.openingRawMaterial !== undefined ||
    stocks.closingRawMaterial !== undefined
      ? {
          openingRawMaterial: stocks.openingRawMaterial ?? 0,
          rawMaterialPurchases: stocks.rawMaterialPurchases ?? standard.materialCost.value * periodUnits,
          closingRawMaterial: stocks.closingRawMaterial ?? 0,
          inwardFreight: stocks.carriageInward ?? 0,
        }
      : { directMaterials: standard.materialCost.value * periodUnits }),
    directLabour: standard.labourCost.value * periodUnits,
    factoryOverheads: standard.overheadCost.value * periodUnits,
    ...(stocks.openingWip === undefined ? {} : { openingWip: stocks.openingWip }),
    ...(stocks.closingWip === undefined ? {} : { closingWip: stocks.closingWip }),
    ...(stocks.saleOfScrap === undefined ? {} : { saleOfScrap: stocks.saleOfScrap }),
    ...(period.officeOverhead === undefined ? {} : { adminOverheads: period.officeOverhead }),
    ...(stocks.openingFinishedGoods === undefined ? {} : { openingFinishedGoods: stocks.openingFinishedGoods }),
    ...(stocks.closingFinishedGoods === undefined ? {} : { closingFinishedGoods: stocks.closingFinishedGoods }),
    sellingAndDistributionOverheads: (period.sellingOverhead ?? 0) + (period.distributionOverhead ?? 0),
    ...(options.sellingPrice ?? product.sellingPrice
      ? { sales: (options.sellingPrice ?? product.sellingPrice ?? 0) * periodUnits }
      : { profit: 0 }),
  });

  /* 7. Marginal costing. Variable cost per unit is the standard cost less the
   *    overhead that does not vary with this product's volume; we treat the
   *    absorbed factory overhead as fixed at the plant level, which is the
   *    distinction Module 4 rests on. */
  const fixedFromPeriod =
    standard.overheadCost.value * periodUnits +
    (period.officeOverhead ?? 0) +
    (period.sellingOverhead ?? 0) +
    (period.distributionOverhead ?? 0);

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

  const overheads = runOverheads(factory);
  const sc = standardCostOf(factory, productId, overheads);
  const units = period.actualOutput;
  const p = factory.periodCosts ?? {};

  const standard: CostSheetInput = {
    productionQty: units,
    directMaterials: sc.materialCost.value * units,
    directLabour: sc.labourCost.value * units,
    factoryOverheads: sc.overheadCost.value * units,
    ...(p.officeOverhead === undefined ? {} : { adminOverheads: p.officeOverhead }),
    sellingAndDistributionOverheads: (p.sellingOverhead ?? 0) + (p.distributionOverhead ?? 0),
    ...(sc.product.sellingPrice ? { sales: sc.product.sellingPrice * units } : { profit: 0 }),
  };

  /* Only the lines actually recorded are written over the standard. A line
   * left unmeasured keeps its standard and shows no variance. */
  const actual: Partial<CostSheetInput> = {
    directMaterials: period.materials.reduce((a, m) => a + m.actualQty * m.actualRate, 0),
    directLabour: period.labour.reduce((a, l) => a + l.actualHours * l.actualRate, 0),
    ...(period.actualFactoryOverhead === undefined ? {} : { factoryOverheads: period.actualFactoryOverhead }),
    ...(period.actualDirectExpenses === undefined ? {} : { directExpenses: period.actualDirectExpenses }),
    ...(period.actualAdminOverhead === undefined ? {} : { adminOverheads: period.actualAdminOverhead }),
    ...(period.actualSellingOverhead !== undefined || period.actualDistributionOverhead !== undefined
      ? {
          sellingAndDistributionOverheads:
            (period.actualSellingOverhead ?? p.sellingOverhead ?? 0) +
            (period.actualDistributionOverhead ?? p.distributionOverhead ?? 0),
        }
      : {}),
    ...(period.actualSales === undefined ? {} : { sales: period.actualSales }),
  };

  return buildComparativeCostSheet({ standard, actual, output: units });
}
