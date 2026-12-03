/**
 * Marginal costing and break-even -- Module 4, slides 36 to 41.
 *
 * The whole technique rests on one split: a cost either varies with output or
 * it does not. Contribution is what each unit leaves behind after its own
 * variable cost, and fixed costs are recovered out of contribution.
 *
 *     contribution per unit = selling price - variable cost per unit
 *     break-even units      = fixed cost / contribution per unit
 *     margin of safety      = planned sales - break-even sales
 *     units for target P    = (fixed cost + target profit) / contribution
 */

import type { Traced } from '../traced.js';
import { calc, diff, leaf, product as mul, quotient } from '../traced.js';
import { safeDiv } from '../money/index.js';

export interface MarginalInput {
  readonly sellingPricePerUnit: number;
  /** Either the total variable cost per unit, or its named components. */
  readonly variableCostPerUnit?: number;
  readonly variableComponents?: Readonly<Record<string, number>>;
  readonly fixedCosts: number;
  /** Planned or actual sales volume, needed for margin of safety. */
  readonly plannedUnits?: number;
  readonly targetProfit?: number;
  /** Normal capacity, for the capacity-utilisation reading. */
  readonly capacityUnits?: number;
}

export interface MarginalResult {
  readonly sellingPrice: Traced;
  readonly variableCost: Traced;
  readonly contributionPerUnit: Traced;
  readonly fixedCosts: Traced;
  /** Contribution as a fraction of sales. Shown as a percentage. */
  readonly pvRatio: Traced;
  readonly breakEvenUnits: Traced;
  readonly breakEvenRupees: Traced;
  readonly marginOfSafetyUnits?: Traced;
  readonly marginOfSafetyRupees?: Traced;
  readonly marginOfSafetyRatio?: Traced;
  readonly targetProfitUnits?: Traced;
  readonly targetProfitRupees?: Traced;
  readonly plannedContribution?: Traced;
  readonly plannedProfit?: Traced;
  readonly capacityUtilisation?: Traced;
}

export function marginalCosting(input: MarginalInput): MarginalResult {
  const sellingPrice = leaf('Selling price per unit', input.sellingPricePerUnit, 'INR/unit', {
    source: { kind: 'assumption', id: 'sellingPrice', label: 'Selling price per unit' },
    cite: 'M4 s41',
  });

  let variableCost: Traced;
  if (input.variableComponents) {
    const parts = Object.entries(input.variableComponents).map(([name, value]) =>
      leaf(name, value, 'INR/unit', {
        source: { kind: 'assumption', id: `vc.${name}`, label: name },
      }),
    );
    variableCost = calc(
      'Marginal cost per unit',
      parts.reduce((a, p) => a + p.value, 0),
      'INR/unit',
      parts.map((p) => p.label).join(' + '),
      parts,
      { cite: 'M4 s41 — marginal cost per unit', note: 'The variable cost of making one more unit.' },
    );
  } else {
    variableCost = leaf('Marginal cost per unit', input.variableCostPerUnit ?? 0, 'INR/unit', {
      source: { kind: 'assumption', id: 'variableCost', label: 'Variable cost per unit' },
      cite: 'M4 s40',
    });
  }

  const contributionPerUnit = diff('Contribution per unit', 'INR/unit', sellingPrice, variableCost, {
    cite: 'M4 s38 — Sales less Variable Cost is Contribution',
    note: 'What each unit leaves behind towards fixed costs and profit.',
  });

  const fixedCosts = leaf('Fixed costs', input.fixedCosts, 'INR', {
    source: { kind: 'assumption', id: 'fixedCosts', label: 'Total fixed costs' },
    cite: 'M4 s40',
  });

  const pvRatio = quotient('P/V ratio', 'percent', contributionPerUnit, sellingPrice, {
    note: 'Contribution as a share of sales value. Unaffected by volume.',
  });

  /* A break-even volume is multiplied by the selling price to give the
   * break-even revenue, so it is carried at working precision and rounded only
   * for display -- as the plant's mix break-even already is. Rounded to 90.91
   * first, the teak bench's break-even revenue came out at ₹2,90,912 instead
   * of ₹2,90,909.09, and disagreed with the plant's figure for the same thing. */
  const breakEvenUnits = quotient('Break-even point (units)', 'units', fixedCosts, contributionPerUnit, {
    cite: 'M4 s38 — BEP = Fixed Cost / Contribution per unit',
    dp: 6,
  });

  const breakEvenRupees = mul('Break-even point (₹)', 'INR', breakEvenUnits, sellingPrice, {
    cite: 'M4 s41',
  });

  const result: MarginalResult = {
    sellingPrice,
    variableCost,
    contributionPerUnit,
    fixedCosts,
    pvRatio,
    breakEvenUnits,
    breakEvenRupees,
  };

  const extras: { -readonly [K in keyof MarginalResult]?: MarginalResult[K] } = {};

  if (input.plannedUnits !== undefined) {
    const planned = leaf('Planned sales (units)', input.plannedUnits, 'units', {
      source: { kind: 'assumption', id: 'plannedUnits', label: 'Planned sales volume' },
      cite: 'M4 s41',
    });

    extras.marginOfSafetyUnits = diff('Margin of safety (units)', 'units', planned, breakEvenUnits, {
      cite: 'M4 s39 — MoS = actual sales volume − break-even volume',
      note: 'How far sales can fall before the plant starts losing money.',
      dp: 6,
    });
    extras.marginOfSafetyRupees = mul(
      'Margin of safety (₹)',
      'INR',
      extras.marginOfSafetyUnits,
      sellingPrice,
    );
    extras.marginOfSafetyRatio = calc(
      'Margin of safety (% of planned sales)',
      safeDiv(extras.marginOfSafetyUnits.value, planned.value),
      'percent',
      'Margin of safety ÷ Planned sales',
      [extras.marginOfSafetyUnits, planned],
    );
    extras.plannedContribution = mul('Planned contribution', 'INR', planned, contributionPerUnit);
    extras.plannedProfit = diff('Planned profit', 'INR', extras.plannedContribution, fixedCosts, {
      note: 'Contribution earned, less the fixed costs it must first recover.',
    });

    if (input.capacityUnits !== undefined && input.capacityUnits > 0) {
      const capacity = leaf('Normal capacity (units)', input.capacityUnits, 'units', {
        source: { kind: 'assumption', id: 'capacityUnits', label: 'Normal monthly capacity' },
      });
      extras.capacityUtilisation = calc(
        'Capacity utilisation',
        safeDiv(planned.value, capacity.value),
        'percent',
        'Planned sales ÷ Normal capacity',
        [planned, capacity],
      );
    }
  }

  if (input.targetProfit !== undefined) {
    const target = leaf('Target profit', input.targetProfit, 'INR', {
      source: { kind: 'assumption', id: 'targetProfit', label: 'Target net profit' },
      cite: 'M4 s41',
    });
    const required = calc(
      'Units for target profit',
      safeDiv(fixedCosts.value + target.value, contributionPerUnit.value),
      'units',
      '(Fixed costs + Target profit) ÷ Contribution per unit',
      [fixedCosts, target, contributionPerUnit],
      { cite: 'M4 s41' },
    );
    extras.targetProfitUnits = required;
    extras.targetProfitRupees = mul('Revenue for target profit', 'INR', required, sellingPrice);
  }

  return { ...result, ...extras };
}

/* ----------------------------------------------------------- the chart series */

export interface BreakEvenPoint {
  readonly units: number;
  readonly sales: number;
  readonly totalCost: number;
  readonly fixedCost: number;
  readonly variableCost: number;
  readonly profit: number;
}

/**
 * Points for the break-even chart. The series is generated from the same
 * figures as the numbers above, so the chart can never disagree with the table.
 */
export function breakEvenSeries(r: MarginalResult, maxUnits?: number, steps = 40): BreakEvenPoint[] {
  const upper = maxUnits ?? Math.max(r.breakEvenUnits.value * 2, 1);
  const out: BreakEvenPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const units = (upper * i) / steps;
    const sales = units * r.sellingPrice.value;
    const variableCost = units * r.variableCost.value;
    const totalCost = r.fixedCosts.value + variableCost;
    out.push({
      units,
      sales,
      totalCost,
      fixedCost: r.fixedCosts.value,
      variableCost,
      profit: sales - totalCost,
    });
  }
  return out;
}
