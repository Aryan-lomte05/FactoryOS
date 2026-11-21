/**
 * Variance analysis -- Module 5, slides 29 to 35.
 *
 * A variance is the gap between what was planned and what happened, split so
 * that each piece names one cause. Sir's four formulas, used verbatim:
 *
 *     Material usage   = (Actual qty   - Standard qty  ) x Standard rate
 *     Material price   = (Actual rate  - Standard rate ) x Actual qty
 *     Labour efficiency= (Actual hours - Standard hours) x Standard rate
 *     Labour rate      = (Actual rate  - Standard rate ) x Actual hours
 *
 * The standard quantity is always the standard *for the output actually
 * achieved*, not the original plan -- otherwise a factory that simply made
 * fewer bags would look efficient.
 *
 * Sign convention: for a cost, spending more than standard is Adverse. For
 * revenue, earning more than standard is Favourable. Slide 29 defines both.
 */

import type { Factory, ActualPeriod } from '../model.js';
import { materialById, productById, workCentreById } from '../model.js';
import type { Traced, Verdict } from '../traced.js';
import { calc, leaf, sum } from '../traced.js';

export type VarianceKind =
  | 'material-usage'
  | 'material-price'
  | 'labour-efficiency'
  | 'labour-rate'
  | 'sales-quantity'
  | 'sales-price';

export interface Variance {
  readonly kind: VarianceKind;
  readonly label: string;
  /** What it applies to: a material name, a work centre name, a product name. */
  readonly subject: string;
  readonly figure: Traced;
  readonly verdict: Verdict;
  /** Sir's corrective actions, slides 32 and 34. */
  readonly actions: readonly string[];
  readonly explanation: string;
}

/* ------------------------------------------------------- corrective actions */

const ACTIONS: Record<VarianceKind, readonly string[]> = {
  'material-price': [
    'Renegotiate supplier contracts or seek alternative vendors to lower raw material purchasing rates.',
    'Buy in bulk or change order sizes to qualify for volume discounts.',
    'Substitute materials with comparable quality options if market prices for the primary material spike.',
  ],
  'material-usage': [
    'Cut waste and scrap on the production floor by recalibrating machinery or tightening quality checks.',
    'Train machine operators on proper handling and setup to reduce material spoilage.',
    'Inspect incoming material quality and reject sub-standard batches that generate excess scrap.',
  ],
  'labour-rate': [
    'Restructure wage and overtime policies if wage rates have drifted above standard benchmarks.',
    'Optimise the skill mix rather than over-relying on high-wage senior staff.',
    'Review collective bargaining agreements or local labour market rates to update outdated standards.',
  ],
  'labour-efficiency': [
    'Invest in employee training to close skill gaps and speed up task completion.',
    'Redesign the labour schedule or assembly line flow to eliminate bottlenecks and idle time.',
    'Introduce performance incentives to lift worker productivity and output speed.',
  ],
  'sales-price': [
    'Hold the achieved price if demand supports it, and revise the standard upward.',
    'Check whether the price gain came at the cost of volume.',
  ],
  'sales-quantity': [
    'Identify which channel or region drove the volume change and whether it is repeatable.',
    'Check that the extra volume was not bought with unplanned discounting.',
  ],
};

/** Positive cost variances are adverse; positive revenue variances are favourable. */
function verdictFor(kind: VarianceKind, value: number): Verdict {
  if (Math.abs(value) < 0.005) return 'NIL';
  const isRevenue = kind === 'sales-price' || kind === 'sales-quantity';
  const good = isRevenue ? value > 0 : value < 0;
  return good ? 'F' : 'A';
}

/**
 * Variances are reported as magnitudes with an F/A marking, exactly as Sir
 * writes them: "10,000 (A)", never "-10,000". The sign lives in the verdict.
 */
function makeVariance(
  kind: VarianceKind,
  label: string,
  subject: string,
  signedValue: number,
  formula: string,
  inputs: readonly Traced[],
  cite: string,
  explanation: string,
): Variance {
  const verdict = verdictFor(kind, signedValue);
  const figure = calc(label, Math.abs(signedValue), 'INR', formula, inputs, { verdict, cite });
  return { kind, label, subject, figure, verdict, actions: ACTIONS[kind], explanation };
}

/* ----------------------------------------------------------------- material */

export interface MaterialVarianceInput {
  readonly subject: string;
  /** Standard quantity allowed for the output actually achieved. */
  readonly standardQty: number;
  readonly standardRate: number;
  readonly actualQty: number;
  readonly actualRate: number;
}

export interface MaterialVariances {
  readonly subject: string;
  readonly standardCost: Traced;
  readonly actualCost: Traced;
  readonly usage: Variance;
  readonly price: Variance;
  /** Usage + price, which also equals actual cost - standard cost. */
  readonly total: Variance;
}

export function materialVariances(i: MaterialVarianceInput): MaterialVariances {
  const sq = leaf('Standard quantity', i.standardQty, 'count', {
    source: { kind: 'bom', id: `${i.subject}.sq`, label: `${i.subject} standard quantity` },
    cite: 'M5 s31',
  });
  const sr = leaf('Standard rate', i.standardRate, 'INR', {
    source: { kind: 'bom', id: `${i.subject}.sr`, label: `${i.subject} standard rate` },
    cite: 'M5 s31',
  });
  const aq = leaf('Actual quantity', i.actualQty, 'count', {
    source: { kind: 'actuals', id: `${i.subject}.aq`, label: `${i.subject} actual quantity` },
    cite: 'M5 s31',
  });
  const ar = leaf('Actual rate', i.actualRate, 'INR', {
    source: { kind: 'actuals', id: `${i.subject}.ar`, label: `${i.subject} actual rate` },
    cite: 'M5 s31',
  });

  const standardCost = calc('Total standard cost', sq.value * sr.value, 'INR', 'Standard qty × Standard rate', [sq, sr]);
  const actualCost = calc('Total actual cost', aq.value * ar.value, 'INR', 'Actual qty × Actual rate', [aq, ar]);

  const usageSigned = (i.actualQty - i.standardQty) * i.standardRate;
  const priceSigned = (i.actualRate - i.standardRate) * i.actualQty;

  const usage = makeVariance(
    'material-usage',
    `Material usage variance — ${i.subject}`,
    i.subject,
    usageSigned,
    '(Actual qty − Standard qty) × Standard rate',
    [aq, sq, sr],
    'M5 s31',
    `${i.actualQty} used against a standard of ${i.standardQty} for the output achieved, valued at the standard rate of ₹${i.standardRate}.`,
  );

  const price = makeVariance(
    'material-price',
    `Material price variance — ${i.subject}`,
    i.subject,
    priceSigned,
    '(Actual rate − Standard rate) × Actual qty',
    [ar, sr, aq],
    'M5 s31',
    `Paid ₹${i.actualRate} against a standard of ₹${i.standardRate}, on the ${i.actualQty} actually bought.`,
  );

  const total = makeVariance(
    'material-usage',
    `Total material cost variance — ${i.subject}`,
    i.subject,
    usageSigned + priceSigned,
    'Usage variance + Price variance',
    [usage.figure, price.figure],
    'M5 s30',
    'The two causes added back together; it equals actual cost less standard cost.',
  );

  return { subject: i.subject, standardCost, actualCost, usage, price, total };
}

/* ------------------------------------------------------------------- labour */

export interface LabourVarianceInput {
  readonly subject: string;
  /** Standard hours allowed for the output actually achieved. */
  readonly standardHours: number;
  readonly standardRate: number;
  readonly actualHours: number;
  readonly actualRate: number;
}

export interface LabourVariances {
  readonly subject: string;
  readonly standardCost: Traced;
  readonly actualCost: Traced;
  readonly efficiency: Variance;
  readonly rate: Variance;
  readonly total: Variance;
}

export function labourVariances(i: LabourVarianceInput): LabourVariances {
  const sh = leaf('Standard hours', i.standardHours, 'hours', {
    source: { kind: 'routing', id: `${i.subject}.sh`, label: `${i.subject} standard hours` },
    cite: 'M5 s33',
  });
  const sr = leaf('Standard rate', i.standardRate, 'INR/hour', {
    source: { kind: 'routing', id: `${i.subject}.sr`, label: `${i.subject} standard labour rate` },
    cite: 'M5 s33',
  });
  const ah = leaf('Actual hours', i.actualHours, 'hours', {
    source: { kind: 'actuals', id: `${i.subject}.ah`, label: `${i.subject} actual hours` },
    cite: 'M5 s33',
  });
  const ar = leaf('Actual rate', i.actualRate, 'INR/hour', {
    source: { kind: 'actuals', id: `${i.subject}.ar`, label: `${i.subject} actual labour rate` },
    cite: 'M5 s33',
  });

  const standardCost = calc('Total standard amount', sh.value * sr.value, 'INR', 'Standard hours × Standard rate', [sh, sr]);
  const actualCost = calc('Total actual amount', ah.value * ar.value, 'INR', 'Actual hours × Actual rate', [ah, ar]);

  const effSigned = (i.actualHours - i.standardHours) * i.standardRate;
  const rateSigned = (i.actualRate - i.standardRate) * i.actualHours;

  const efficiency = makeVariance(
    'labour-efficiency',
    `Labour efficiency variance — ${i.subject}`,
    i.subject,
    effSigned,
    '(Actual hours − Standard hours) × Standard rate',
    [ah, sh, sr],
    'M5 s33',
    `${i.actualHours} hours taken against a standard of ${i.standardHours} for the output achieved, valued at ₹${i.standardRate} per hour.`,
  );

  const rate = makeVariance(
    'labour-rate',
    `Labour rate variance — ${i.subject}`,
    i.subject,
    rateSigned,
    '(Actual rate − Standard rate) × Actual hours',
    [ar, sr, ah],
    'M5 s33',
    `Paid ₹${i.actualRate} per hour against a standard of ₹${i.standardRate}, on the ${i.actualHours} hours actually worked.`,
  );

  const total = makeVariance(
    'labour-efficiency',
    `Total labour cost variance — ${i.subject}`,
    i.subject,
    effSigned + rateSigned,
    'Efficiency variance + Rate variance',
    [efficiency.figure, rate.figure],
    'M5 s30',
    'The two causes added back together; it equals actual wages less standard wages.',
  );

  return { subject: i.subject, standardCost, actualCost, efficiency, rate, total };
}

/* -------------------------------------------------------------------- sales */

export interface SalesVarianceInput {
  readonly subject: string;
  readonly budgetedQty: number;
  readonly budgetedPrice: number;
  readonly actualQty: number;
  readonly actualPrice: number;
}

export interface SalesVariances {
  readonly subject: string;
  readonly quantity: Variance;
  readonly price: Variance;
}

export function salesVariances(i: SalesVarianceInput): SalesVariances {
  const bq = leaf('Budgeted quantity', i.budgetedQty, 'units', {
    source: { kind: 'assumption', id: `${i.subject}.bq`, label: 'Budgeted quantity' },
    cite: 'M5 s35',
  });
  const bp = leaf('Budgeted price', i.budgetedPrice, 'INR', {
    source: { kind: 'assumption', id: `${i.subject}.bp`, label: 'Budgeted selling price' },
    cite: 'M5 s35',
  });
  const aq = leaf('Actual quantity', i.actualQty, 'units', {
    source: { kind: 'actuals', id: `${i.subject}.saq`, label: 'Actual quantity sold' },
    cite: 'M5 s35',
  });
  const ap = leaf('Actual price', i.actualPrice, 'INR', {
    source: { kind: 'actuals', id: `${i.subject}.sap`, label: 'Actual selling price' },
    cite: 'M5 s35',
  });

  return {
    subject: i.subject,
    quantity: makeVariance(
      'sales-quantity',
      `Sales quantity variance — ${i.subject}`,
      i.subject,
      (i.actualQty - i.budgetedQty) * i.budgetedPrice,
      '(Actual qty − Budgeted qty) × Budgeted price',
      [aq, bq, bp],
      'M5 s35',
      `Sold ${i.actualQty} against a budget of ${i.budgetedQty}, valued at the budgeted price.`,
    ),
    price: makeVariance(
      'sales-price',
      `Sales price variance — ${i.subject}`,
      i.subject,
      (i.actualPrice - i.budgetedPrice) * i.actualQty,
      '(Actual price − Budgeted price) × Actual qty',
      [ap, bp, aq],
      'M5 s35',
      `Achieved ₹${i.actualPrice} against a budget of ₹${i.budgetedPrice}, on the ${i.actualQty} actually sold.`,
    ),
  };
}

/* --------------------------------------------- the whole period, from a Factory */

export interface VarianceReport {
  readonly productName: string;
  readonly actualOutput: number;
  readonly materials: readonly MaterialVariances[];
  readonly labour: readonly LabourVariances[];
  /** Every individual variance, worst adverse first -- the forensics ranking. */
  readonly ranked: readonly Variance[];
  readonly totalAdverse: Traced;
  readonly totalFavourable: Traced;
  readonly netVariance: Traced;
}

/**
 * Run every variance for one period. Standard quantities and hours are flexed
 * to the output actually achieved, taken from the product's BOM and routing --
 * the same records the standard cost engine uses, so the two cannot drift apart.
 */
export function varianceReport(factory: Factory, period: ActualPeriod): VarianceReport {
  const prod = productById(factory, period.productId);
  const output = period.actualOutput;

  const materials = period.materials.map((am) => {
    const material = materialById(factory, am.materialId);
    const bomLine = prod.bom.find((b) => b.materialId === am.materialId);
    if (!bomLine) throw new Error(`${material.name} is not on the bill of materials for ${prod.name}.`);
    // The standard allowed is the gross quantity: expected scrap is part of the
    // standard, so losing exactly the expected amount is not a variance.
    const perUnit = bomLine.standardQty / (1 - (bomLine.scrapRate ?? 0));
    return materialVariances({
      subject: material.name,
      standardQty: perUnit * output,
      standardRate: material.standardRate,
      actualQty: am.actualQty,
      actualRate: am.actualRate,
    });
  });

  const labour = period.labour.map((al) => {
    const wc = workCentreById(factory, al.workCentreId);
    const stdHours = prod.routing
      .filter((op) => op.workCentreId === al.workCentreId)
      .reduce((a, op) => a + op.standardHours, 0);
    return labourVariances({
      subject: wc.name,
      standardHours: stdHours * output,
      standardRate: wc.labourRate,
      actualHours: al.actualHours,
      actualRate: al.actualRate,
    });
  });

  const all: Variance[] = [
    ...materials.flatMap((m) => [m.usage, m.price]),
    ...labour.flatMap((l) => [l.efficiency, l.rate]),
  ];

  // Worst adverse first; that is the order a plant manager wants to read.
  const ranked = [...all].sort((a, b) => {
    const weight = (v: Variance): number => (v.verdict === 'A' ? v.figure.value : -v.figure.value);
    return weight(b) - weight(a);
  });

  const adverse = all.filter((v) => v.verdict === 'A');
  const favourable = all.filter((v) => v.verdict === 'F');

  const totalAdverse = sum('Total adverse', 'INR', adverse.map((v) => v.figure), { verdict: 'A' });
  const totalFavourable = sum('Total favourable', 'INR', favourable.map((v) => v.figure), { verdict: 'F' });
  const netSigned = totalAdverse.value - totalFavourable.value;
  const netVariance = calc(
    'Net variance',
    Math.abs(netSigned),
    'INR',
    'Total adverse − Total favourable',
    [totalAdverse, totalFavourable],
    { verdict: verdictFor('material-usage', netSigned) },
  );

  return {
    productName: prod.name,
    actualOutput: output,
    materials,
    labour,
    ranked,
    totalAdverse,
    totalFavourable,
    netVariance,
  };
}
