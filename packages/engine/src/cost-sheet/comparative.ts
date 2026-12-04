/**
 * The cost sheet in three columns: standard, actual, variance.
 *
 * Module 3 slide 21 shows a three-column statement for one product, and
 * Module 3 slide 39 shows a one-column cost sheet for a period. This is the
 * two put together: the full cost sheet ladder, every line of it carrying
 * what it should have cost, what it did, and the gap between.
 *
 * Why this rather than a variance report beside a cost sheet. A variance
 * report answers "which of the four classical variances fired". A comparative
 * cost sheet answers "where in the cost of this period did the money go",
 * which includes lines no classical variance covers: administration, selling,
 * distribution, direct expenses, and the overhead the plant failed to absorb.
 * Every line of cost is capable of a variance, and only some of them have a
 * textbook name.
 *
 * Built by running the ordinary cost sheet twice and zipping the two ladders.
 * That is deliberate: the standard column and the actual column are then the
 * *same calculation* over different inputs, so a line cannot be defined one
 * way on one side and another way on the other. It also means `buildCostSheet`
 * stays exactly as it was, and everything already proved about it still holds.
 *
 * Both columns are at the output actually achieved. A standard column at a
 * budgeted volume compared against an actual column at a different one would
 * put volume into every variance on the sheet and call it efficiency.
 */

import type { Traced, Verdict } from '../traced.js';
import { calc, leaf } from '../traced.js';
import { buildCostSheet, type CostSheet, type CostSheetInput, type CostSheetRow } from './index.js';

/**
 * Whether a bigger actual is good news.
 *
 * On a cost line, spending more than standard is Adverse. On sales and on
 * profit, earning more is Favourable. Getting this backwards on the last two
 * rows is the classic error, so it is data on the row rather than a rule the
 * reader has to remember.
 */
export type Polarity = 'cost' | 'revenue';

export interface ComparativeRow {
  readonly label: string;
  readonly level: CostSheetRow['level'];
  readonly isAdjustment: boolean;
  readonly polarity: Polarity;

  readonly standard: Traced;
  /** Absent when no actual was recorded for this line. */
  readonly actual?: Traced;
  /** Absent with the actual. Always a magnitude; the sign lives in `verdict`. */
  readonly variance?: Traced;
  readonly verdict?: Verdict;
}

export interface ComparativeCostSheet {
  readonly rows: readonly ComparativeRow[];
  readonly standard: CostSheet;
  /** Present once any actual at all was recorded. */
  readonly actual?: CostSheet;
  readonly output: Traced;

  /** The bottom line, in all three columns. */
  readonly costOfSales: ComparativeRow;
  readonly profit: ComparativeRow;

  readonly totalAdverse: Traced;
  readonly totalFavourable: Traced;
  readonly netVariance: Traced;
  readonly netVerdict: Verdict;
}

/** Rows whose variance is a revenue judgement rather than a cost one. */
const REVENUE_LINES = new Set(['Sales', 'Add: Profit']);

/**
 * A line's variance is already counted in the subtotal below it, so adding
 * every row would count the same rupee several times over. Only the cost
 * elements are totalled.
 *
 * `polarity` matters as much as `level` here. Profit sits on the sheet as an
 * element, but it is not a cost: it is what is left after the costs. Counting
 * it alongside them adds the consequence to its own causes and doubles the
 * net variance, which is exactly what this did before the invariant caught it.
 */
function countsTowardTotal(row: CostSheetRow, polarity: Polarity): boolean {
  if (polarity !== 'cost') return false;
  // The raw-material lines are the working of Direct materials, whose own
  // variance already carries their gap. Counting both would count it twice.
  if (RAW_MATERIAL_LINES.has(row.label)) return false;
  return row.level === 'element' || row.level === 'adjustment';
}

const RAW_MATERIAL_LINES = new Set([
  'Opening stock of raw materials',
  'Add: Purchases of raw materials',
  'Less: Closing stock of raw materials',
  'Add: Inward freight',
]);

export interface ComparativeInput {
  /** The standard cost sheet's inputs, already flexed to actual output. */
  readonly standard: CostSheetInput;
  /**
   * The same shape, holding what was actually spent. Any field left out is
   * taken from the standard, which makes that line's variance nil rather
   * than reporting the whole standard as a saving.
   */
  readonly actual?: Partial<CostSheetInput>;
  readonly output: number;
}

export function buildComparativeCostSheet(input: ComparativeInput): ComparativeCostSheet {
  const standardSheet = buildCostSheet(input.standard);

  const output = leaf('Output', input.output, 'units', {
    source: { kind: 'actuals', id: 'output', label: 'Units actually produced' },
    note: 'Both columns are stated at the output actually achieved, so no variance on this sheet is a volume difference.',
  });

  if (!input.actual || Object.keys(input.actual).length === 0) {
    /* Nothing to compare against. Return the standard column alone rather
     * than a sheet full of nil variances pretending to be information. */
    const rows: ComparativeRow[] = standardSheet.rows.map((r) => ({
      label: r.label,
      level: r.level,
      isAdjustment: r.isAdjustment,
      polarity: REVENUE_LINES.has(r.label) ? ('revenue' as const) : ('cost' as const),
      standard: r.figure,
    }));
    const zero = leaf('Nil', 0, 'INR');
    const find = (label: string): ComparativeRow =>
      rows.find((r) => r.label === label) ?? {
        label,
        level: 'total',
        isAdjustment: false,
        polarity: 'cost',
        standard: zero,
      };

    return {
      rows,
      standard: standardSheet,
      output,
      costOfSales: find('Cost of sales'),
      profit: find('Add: Profit'),
      totalAdverse: zero,
      totalFavourable: zero,
      netVariance: zero,
      netVerdict: 'NIL',
    };
  }

  /* The actual column is the standard's inputs with the recorded actuals
   * written over them, so a line nobody measured simply equals its standard. */
  const actualSheet = buildCostSheet({ ...input.standard, ...input.actual });

  const actualByLabel = new Map(actualSheet.rows.map((r) => [r.label, r.figure]));

  let adverse = 0;
  let favourable = 0;

  const rows: ComparativeRow[] = standardSheet.rows.map((r) => {
    const polarity: Polarity = REVENUE_LINES.has(r.label) ? 'revenue' : 'cost';
    const actual = actualByLabel.get(r.label);

    if (!actual) {
      return { label: r.label, level: r.level, isAdjustment: r.isAdjustment, polarity, standard: r.figure };
    }

    const signed = actual.value - r.figure.value;
    const good = polarity === 'revenue' ? signed > 0 : signed < 0;
    const verdict: Verdict = Math.abs(signed) < 0.005 ? 'NIL' : good ? 'F' : 'A';

    const variance = calc(
      `${r.label} variance`,
      Math.abs(signed),
      'INR',
      polarity === 'revenue' ? 'Actual − Standard' : 'Standard − Actual',
      [r.figure, actual],
      { verdict },
    );

    if (countsTowardTotal(r, polarity)) {
      if (verdict === 'A') adverse += variance.value;
      if (verdict === 'F') favourable += variance.value;
    }

    return {
      label: r.label,
      level: r.level,
      isAdjustment: r.isAdjustment,
      polarity,
      standard: r.figure,
      actual,
      variance,
      verdict,
    };
  });

  const totalAdverse = leaf('Total adverse', adverse, 'INR', { note: 'Every cost line that came in over its standard.' });
  const totalFavourable = leaf('Total favourable', favourable, 'INR', { note: 'Every cost line that came in under.' });

  const netSigned = adverse - favourable;
  const netVerdict: Verdict = Math.abs(netSigned) < 0.005 ? 'NIL' : netSigned > 0 ? 'A' : 'F';
  const netVariance = calc(
    'Net variance',
    Math.abs(netSigned),
    'INR',
    'Total adverse − Total favourable',
    [totalAdverse, totalFavourable],
    { verdict: netVerdict },
  );

  const find = (label: string): ComparativeRow => {
    const row = rows.find((r) => r.label === label);
    if (!row) throw new Error(`The cost sheet has no "${label}" line.`);
    return row;
  };

  return {
    rows,
    standard: standardSheet,
    actual: actualSheet,
    output,
    costOfSales: find('Cost of sales'),
    profit: find('Add: Profit'),
    totalAdverse,
    totalFavourable,
    netVariance,
    netVerdict,
  };
}

/* ------------------------------------------------------------- invariants */

/**
 * The sum of the element variances must equal the variance on cost of sales.
 *
 * Every rupee of difference has to land on exactly one line. If these two
 * disagree, a line is being counted twice or missed, and the sheet is wrong
 * everywhere below the first bad row.
 */
export function elementVariancesReachTheBottomLine(sheet: ComparativeCostSheet): boolean {
  const bottom = sheet.costOfSales.variance;
  if (!bottom) return sheet.netVariance.value === 0;
  const signed = sheet.costOfSales.verdict === 'A' ? bottom.value : -bottom.value;
  const net = sheet.netVerdict === 'A' ? sheet.netVariance.value : -sheet.netVariance.value;
  return Math.abs(signed - net) < 0.01;
}

/**
 * Profit must move by exactly what cost and sales moved, in opposite senses.
 *
 * An adverse cost variance takes profit away; a favourable sales variance
 * adds to it. A sheet where profit does not reconcile to its own lines is
 * reporting a profit that came from nowhere.
 */
export function profitReconciles(sheet: ComparativeCostSheet): boolean {
  const { profit, costOfSales } = sheet;
  if (!profit.actual || !costOfSales.actual) return true;

  const salesRow = sheet.rows.find((r) => r.label === 'Sales');
  const salesMove = salesRow?.actual ? salesRow.actual.value - salesRow.standard.value : 0;
  const costMove = costOfSales.actual.value - costOfSales.standard.value;
  const profitMove = profit.actual.value - profit.standard.value;

  return Math.abs(profitMove - (salesMove - costMove)) < 0.01;
}
