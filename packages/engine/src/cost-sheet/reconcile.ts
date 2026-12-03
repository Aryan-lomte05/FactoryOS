/**
 * From standard to actual.
 *
 * A cost sheet built on standard cost says what the period *should* have
 * cost. The business spent something else. The bridge between the two is the
 * variances, and without it a standard cost sheet quietly reports a profit
 * nobody earned:
 *
 *     Cost of sales at standard
 *   + adverse variances          we spent more than the standard allowed
 *   - favourable variances       we spent less
 *   ─────────────────────────────
 *   = Cost of sales at actual
 *
 * and the same ladder, with the signs reversed, carries standard profit to
 * actual profit. This is what a textbook means by transferring variances to
 * the Costing Profit & Loss Account.
 *
 * It is also the join between Module 3 and Module 5. The cost sheet comes
 * from one and the variances from the other, and until they are added
 * together the product has two numbers for the same period and no opinion
 * about which is true.
 *
 * One rule this module enforces, because getting it wrong is silent and
 * expensive: **the reconciliation is only valid at the output the variances
 * were measured on.** A cost sheet drawn for 500 benches cannot be reconciled
 * with variances measured on one. So the standard cost here is always
 * recomputed at the actual output rather than taken from a cost sheet drawn
 * for some other volume.
 */

import type { Traced } from '../traced.js';
import { calc, diff, leaf, sum } from '../traced.js';
import type { VarianceReport } from '../variance/index.js';

export interface ReconciliationLine {
  readonly label: string;
  readonly figure: Traced;
  /** `add` is adverse, `less` is favourable, and the rest are totals. */
  readonly kind: 'opening' | 'add' | 'less' | 'total';
}

export interface Reconciliation {
  readonly output: Traced;
  /** Standard cost of the output actually achieved. */
  readonly standardCost: Traced;
  readonly adverse: Traced;
  readonly favourable: Traced;
  readonly netVariance: Traced;
  /** Standard, carried across by the variances. */
  readonly actualCost: Traced;
  /** The ladder, ready to print. */
  readonly lines: readonly ReconciliationLine[];

  /** Present when a selling price was given. */
  readonly revenue?: Traced;
  readonly standardProfit?: Traced;
  readonly actualProfit?: Traced;
}

export interface ReconcileInput {
  /** Standard cost of one unit, from the standard cost engine. */
  readonly standardCostPerUnit: number;
  /** The period's variances. Its `actualOutput` sets the volume. */
  readonly variances: VarianceReport;
  /** Selling price per unit, to carry standard profit across as well. */
  readonly sellingPricePerUnit?: number;
  /** Period costs not covered by the variances, e.g. admin and selling. */
  readonly periodCosts?: number;
}

export function reconcileToActual(input: ReconcileInput): Reconciliation {
  const { variances: v } = input;

  const output = leaf('Actual output', v.actualOutput, 'units', {
    source: { kind: 'actuals', id: 'output', label: 'Units actually produced' },
  });

  const perUnit = leaf('Standard cost per unit', input.standardCostPerUnit, 'INR/unit', {
    cite: 'M3 s21',
  });

  const standardCost = calc(
    'Cost of sales at standard',
    input.standardCostPerUnit * v.actualOutput + (input.periodCosts ?? 0),
    'INR',
    input.periodCosts
      ? 'Standard cost per unit × Actual output + Period costs'
      : 'Standard cost per unit × Actual output',
    input.periodCosts
      ? [perUnit, output, leaf('Period costs', input.periodCosts, 'INR')]
      : [perUnit, output],
    { note: 'What this output should have cost, at the standards in force.' },
  );

  /* The variances, already totalled and marked by the variance engine. */
  const adverse = calc(
    'Add: adverse variances',
    v.totalAdverse.value,
    'INR',
    'Every variance where we spent more than standard',
    [v.totalAdverse],
    { verdict: 'A', cite: 'M5 s29' },
  );

  const favourable = calc(
    'Less: favourable variances',
    v.totalFavourable.value,
    'INR',
    'Every variance where we spent less than standard',
    [v.totalFavourable],
    { verdict: 'F', cite: 'M5 s29' },
  );

  const netVariance = calc(
    'Net variance',
    v.totalAdverse.value - v.totalFavourable.value,
    'INR',
    'Adverse − Favourable',
    [adverse, favourable],
    v.netVariance.verdict === undefined ? {} : { verdict: v.netVariance.verdict },
  );

  const actualCost = calc(
    'Cost of sales at actual',
    standardCost.value + netVariance.value,
    'INR',
    'Cost of sales at standard + Adverse − Favourable',
    [standardCost, adverse, favourable],
    { note: 'What the period actually cost, once the variances are carried across.' },
  );

  const lines: ReconciliationLine[] = [
    { label: 'Cost of sales at standard', figure: standardCost, kind: 'opening' },
    { label: 'Add: adverse variances', figure: adverse, kind: 'add' },
    { label: 'Less: favourable variances', figure: favourable, kind: 'less' },
    { label: 'Cost of sales at actual', figure: actualCost, kind: 'total' },
  ];

  const result: Reconciliation = {
    output,
    standardCost,
    adverse,
    favourable,
    netVariance,
    actualCost,
    lines,
  };

  if (input.sellingPricePerUnit === undefined) return result;

  /* The same bridge, carrying profit. An adverse variance costs profit, so the
   * signs are the other way round -- which is the half students reverse. */
  const price = leaf('Selling price per unit', input.sellingPricePerUnit, 'INR/unit');
  const revenue = calc(
    'Sales',
    input.sellingPricePerUnit * v.actualOutput,
    'INR',
    'Selling price × Actual output',
    [price, output],
  );
  const standardProfit = diff('Profit at standard', 'INR', revenue, standardCost);
  const actualProfit = diff('Profit at actual', 'INR', revenue, actualCost, {
    note: 'Standard profit, less what the variances took out of it.',
  });

  return { ...result, revenue, standardProfit, actualProfit };
}

/**
 * The identity that must hold, exposed so a caller can assert it.
 *
 * Standard cost plus the net variance *is* actual cost. If the two sides ever
 * disagree, a variance is being double counted or missed, and every figure on
 * the reconciliation is wrong by the same amount.
 */
export function reconciliationHolds(r: Reconciliation, actualCostIncurred: number): boolean {
  return Math.abs(r.actualCost.value - actualCostIncurred) < 0.01;
}

/** The sum of the variance report's own components, for that assertion. */
export function actualCostFromVariances(v: VarianceReport, standardCostOfOutput: number): number {
  return standardCostOfOutput + v.totalAdverse.value - v.totalFavourable.value;
}

/** Totals a period's actual spend straight from the recorded quantities. */
export function actualSpend(
  materials: ReadonlyArray<{ actualQty: number; actualRate: number }>,
  labour: ReadonlyArray<{ actualHours: number; actualRate: number }>,
  otherCosts = 0,
): number {
  const m = materials.reduce((a, x) => a + x.actualQty * x.actualRate, 0);
  const l = labour.reduce((a, x) => a + x.actualHours * x.actualRate, 0);
  return sum('Actual spend', 'INR', [
    leaf('Actual material', m, 'INR'),
    leaf('Actual labour', l, 'INR'),
    leaf('Other costs', otherCosts, 'INR'),
  ]).value;
}
