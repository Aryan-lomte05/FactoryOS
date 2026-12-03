/**
 * Foreman's tools.
 *
 * The rule this whole package is built around: **the model never does
 * arithmetic**. It chooses which question is being asked and it writes the
 * prose. Every number in an answer comes from the engine, computed here,
 * and is handed to the model as a fact it may quote but not invent.
 *
 * That is not a stylistic preference. A language model asked "what is 13,680
 * divided by 1,000" will usually be right and occasionally be wrong, and a
 * costing tool that is occasionally wrong is worse than no tool. Separating
 * "which calculation" from "the calculation" means the arithmetic is as
 * reliable as the test suite and only the wording is generated.
 */

import {
  bottleneck,
  explodeBom,
  formatINR,
  rankByConstraint,
  reconcileToActual,
  runOverheads,
  runPlant,
  standardCostOf,
  validateFactory,
  varianceReport,
  type Factory,
  type PlanLine,
  type Traced,
} from '@factoryos/engine';

/** One figure the model is allowed to quote, with where it came from. */
export interface Fact {
  readonly label: string;
  readonly value: string;
  /** The formula, when the figure was derived rather than entered. */
  readonly derivation?: string;
  /** Module and slide, so an answer can cite the syllabus. */
  readonly cite?: string;
}

export interface FactSet {
  readonly topic: string;
  readonly facts: readonly Fact[];
  /** Plain sentences the model may use as the backbone of its answer. */
  readonly observations: readonly string[];
}

const fact = (t: Traced, label?: string): Fact => ({
  label: label ?? t.label,
  value: format(t),
  ...(t.formula ? { derivation: t.formula } : {}),
  ...(t.cite ? { cite: t.cite } : {}),
});

function format(t: Traced): string {
  switch (t.unit) {
    case 'units':
      return `${Math.round(t.value).toLocaleString('en-IN')} units`;
    case 'hours':
      return `${t.value} hours`;
    case 'percent':
      return `${(t.value * 100).toFixed(1)}%`;
    case 'INR/hour':
      return `${formatINR(t.value)} per hour`;
    case 'INR/unit':
      return `${formatINR(t.value)} per unit`;
    case 'count':
      return String(t.value);
    default:
      return formatINR(t.value) + (t.verdict && t.verdict !== 'NIL' ? ` (${t.verdict})` : '');
  }
}

/* ------------------------------------------------------------------- topics */

export type Topic =
  | 'concept'
  | 'standard-cost'
  | 'overheads'
  | 'break-even'
  | 'variances'
  | 'capacity'
  | 'what-if'
  | 'validation'
  | 'overview';

export const TOPICS: ReadonlyArray<{ topic: Topic; description: string }> = [
  { topic: 'concept', description: 'what a term means, taught from the syllabus rather than this factory' },
  { topic: 'standard-cost', description: 'what a unit costs to make, and which element dominates' },
  { topic: 'overheads', description: 'where the absorption rate comes from, allocation and apportionment' },
  { topic: 'break-even', description: 'contribution, P/V ratio, break-even volume, margin of safety' },
  { topic: 'variances', description: 'why actual cost differed from standard, and what to do' },
  { topic: 'capacity', description: 'whether the plan fits the plant, the bottleneck, the best product mix' },
  { topic: 'what-if', description: 'the effect of changing a price, a wage or a volume' },
  { topic: 'validation', description: 'problems with the data that has been entered' },
  { topic: 'overview', description: 'the plant as a whole: revenue, contribution, profit' },
];

/**
 * Pick a topic without a model.
 *
 * Keyword routing is crude, but it is instant, costs nothing, works offline,
 * and is right most of the time. The model is asked to choose only when this
 * finds nothing, so the common cases never depend on the network.
 */
export function routeTopic(question: string): Topic | undefined {
  const q = question.toLowerCase();
  const has = (...words: string[]): boolean => words.some((w) => q.includes(w));

  /* A definitional question is about the subject, not about this factory.
   * "What is apportionment?" wants the lecture slide; "what is our overhead
   * rate?" wants the engine. The possessives are what separate them. */
  const aboutThisFactory = has(' our ', ' my ', ' this factory', ' we ', ' us ');
  if (!aboutThisFactory && has('what is', 'what are', 'define', 'definition', 'meaning of',
      'difference between', 'explain the concept', 'types of', 'what does', 'formula for')) {
    return 'concept';
  }

  if (
    has(
      'variance', 'adverse', 'favourable', 'favorable', 'overspend', 'went wrong',
      // The phrasings a student actually uses for the same question. The
      // shipped suggestion chip is "Why did actual cost differ from standard?",
      // which none of the words above would have caught.
      'why did it cost', 'differ from standard', 'against standard', 'than standard',
      'actual cost', 'actual vs', 'versus standard', 'over standard', 'off standard',
    )
  )
    return 'variances';
  if (has('break even', 'break-even', 'bep', 'margin of safety', 'contribution', 'p/v', 'pv ratio'))
    return 'break-even';
  if (has('overhead', 'absorption', 'apportion', 'allocat', 'rate per hour', 'service department'))
    return 'overheads';
  if (has('capacity', 'bottleneck', 'constraint', 'utilisation', 'utilization', 'mix', 'fit'))
    return 'capacity';
  if (has('what if', 'what-if', 'if the', 'suppose', 'increase', 'decrease', 'rises', 'falls', 'goes up'))
    return 'what-if';
  if (has('wrong with', 'error', 'invalid', 'check my', 'validate', 'problem with the data'))
    return 'validation';
  if (has('standard cost', 'cost per unit', 'what does it cost', 'bom', 'bill of material', 'routing'))
    return 'standard-cost';
  if (has('profit', 'revenue', 'overview', 'summary', 'how are we doing')) return 'overview';
  return undefined;
}

/* --------------------------------------------------------------- collection */

export interface Context {
  readonly factory: Factory;
  readonly productId: string | null;
  readonly plan: readonly PlanLine[];
}

/**
 * Run the engine for a topic and return only what the model may quote.
 *
 * Everything here is a real computation. If it throws, the caller reports the
 * failure rather than letting the model improvise around a missing number.
 */
export function collectFacts(topic: Topic, ctx: Context): FactSet {
  const { factory, productId, plan } = ctx;

  switch (topic) {
    case 'standard-cost': {
      const oh = runOverheads(factory);
      const id = productId ?? factory.products[0]?.id;
      if (!id) return { topic, facts: [], observations: ['This factory has no products.'] };
      const sc = standardCostOf(factory, id, oh);

      const elements = [
        { name: 'direct material', v: sc.materialCost.value },
        { name: 'direct labour', v: sc.labourCost.value },
        { name: 'manufacturing overhead', v: sc.overheadCost.value },
      ].sort((a, b) => b.v - a.v);
      const biggest = elements[0];
      const share = biggest ? (biggest.v / (sc.standardCost.value || 1)) * 100 : 0;

      const dearest = [...sc.materialLines].sort((a, b) => b.cost.value - a.cost.value)[0];

      return {
        topic,
        facts: [
          fact(sc.materialCost),
          fact(sc.labourCost),
          fact(sc.overheadCost),
          fact(sc.primeCost),
          fact(sc.standardCost),
          fact(sc.totalHours),
          ...sc.materialLines.slice(0, 8).map((l) => fact(l.cost, `${l.materialName} (BOM line)`)),
          ...sc.operations.slice(0, 8).map((o) => fact(o.overheadRate, `${o.workCentreName} overhead rate`)),
        ],
        observations: [
          `${sc.product.name} has a standard cost of ${formatINR(sc.standardCost.value)} per ${sc.product.uom}.`,
          biggest
            ? `The largest element is ${biggest.name} at ${formatINR(biggest.v)}, which is ${share.toFixed(0)}% of the total.`
            : '',
          dearest ? `The dearest single component is ${dearest.materialName} at ${formatINR(dearest.cost.value)}.` : '',
          sc.bomDepth > 1
            ? `The bill of materials is ${sc.bomDepth} levels deep, so some components are made in-house rather than bought.`
            : 'The bill of materials is a flat list of bought-in materials.',
          `The overhead element is absorbed through the departmental rates, not entered on the routing.`,
        ].filter(Boolean),
      };
    }

    case 'overheads': {
      const oh = runOverheads(factory);
      const rates = [...oh.rates.values()];
      return {
        topic,
        facts: [
          fact(oh.primary.grandTotal, 'Total overhead incurred'),
          ...factory.departments.map((d) =>
            fact(oh.primary.totals.get(d.id) ?? oh.primary.grandTotal, `${d.name} primary overhead`),
          ),
          ...rates.map((r) => fact(r.rate)),
          ...rates.map((r) => fact(r.overhead, `${r.department.name} overhead after re-apportionment`)),
        ],
        observations: [
          `The factory incurred ${formatINR(oh.primary.grandTotal.value)} of overhead in total.`,
          oh.reapportionment.isReciprocal
            ? 'The service departments serve each other, so their totals are interdependent and were solved as simultaneous equations rather than applied as a fixed ratio.'
            : 'No service department serves another, so each one distributes exactly its own primary cost.',
          ...oh.reapportionment.workings,
          ...rates.map(
            (r) =>
              `${r.department.name} absorbs ${formatINR(r.rate.value)} per ${r.basis === 'machine-hour' ? 'machine' : 'labour'} hour: ${formatINR(r.overhead.value)} over ${r.activity.value} hours.`,
          ),
        ],
      };
    }

    case 'break-even': {
      const p = runPlant(factory, [...plan]);
      return {
        topic,
        facts: [
          fact(p.contributionPerBasket),
          fact(p.breakEvenBaskets),
          fact(p.breakEvenRevenue),
          fact(p.marginOfSafety),
          fact(p.fixedCosts),
          fact(p.revenue),
          ...p.products.map((x) => fact(x.contributionPerUnit, `${x.productName} contribution per unit`)),
        ],
        observations: [
          p.products.length > 1
            ? `This plant makes ${p.products.length} products, so break-even depends on the mix. One basket of the planned mix contributes ${formatINR(p.contributionPerBasket.value)}.`
            : `Each unit contributes ${formatINR(p.contributionPerBasket.value)} towards fixed costs.`,
          `Fixed costs of ${formatINR(p.fixedCosts.value)} are covered at ${formatINR(p.breakEvenRevenue.value)} of revenue.`,
          `Planned revenue is ${formatINR(p.revenue.value)}, a margin of safety of ${formatINR(p.marginOfSafety.value)}.`,
          p.marginOfSafety.value < 0
            ? 'The plan is below break-even: at this volume the plant loses money.'
            : `Sales could fall by ${formatINR(p.marginOfSafety.value)} before the plant starts losing money.`,
        ],
      };
    }

    case 'variances': {
      const id = productId ?? factory.products[0]?.id;
      const period = (factory.actuals ?? []).find((a) => a.productId === id);
      if (!period) {
        return {
          topic,
          facts: [],
          observations: ['No actual results have been recorded, so there is nothing to compare against the standard.'],
        };
      }
      const r = varianceReport(factory, period);
      const worst = r.ranked.find((v) => v.verdict === 'A');

      /* The variances on their own say what went wrong. Carried across the
       * standard cost they say what the period actually cost, which is the
       * question anyone asking about variances is really asking. */
      const sc = standardCostOf(factory, period.productId, runOverheads(factory));
      const price = sc.product.sellingPrice ?? 0;
      const rec = reconcileToActual({
        standardCostPerUnit: sc.standardCost.value,
        variances: r,
        ...(price > 0 ? { sellingPricePerUnit: price } : {}),
      });

      return {
        topic,
        facts: [
          fact(r.totalAdverse),
          fact(r.totalFavourable),
          fact(r.netVariance),
          fact(rec.standardCost),
          fact(rec.actualCost),
          ...(rec.standardProfit ? [fact(rec.standardProfit)] : []),
          ...(rec.actualProfit ? [fact(rec.actualProfit)] : []),
          ...r.ranked.map((v) => fact(v.figure)),
        ],
        observations: [
          `Against ${r.actualOutput.toLocaleString('en-IN')} units of ${r.productName}, the net variance is ${formatINR(r.netVariance.value)} ${r.netVariance.verdict === 'A' ? 'adverse' : 'favourable'}.`,
          `Carried across the standard: ${formatINR(rec.standardCost.value)} at standard, ${r.totalAdverse.value > 0 ? `plus ${formatINR(r.totalAdverse.value)} adverse` : 'no adverse variances'}, ${r.totalFavourable.value > 0 ? `less ${formatINR(r.totalFavourable.value)} favourable` : 'no favourable variances'}, gives ${formatINR(rec.actualCost.value)} actually spent.`,
          ...(rec.standardProfit && rec.actualProfit
            ? [
                `Profit was ${formatINR(rec.standardProfit.value)} at standard but ${formatINR(rec.actualProfit.value)} in fact; the variances took the difference.`,
              ]
            : []),
          ...r.ranked.map((v) => `${v.label}: ${formatINR(v.figure.value)} ${v.verdict === 'A' ? 'adverse' : 'favourable'}. ${v.explanation}`),
          worst ? `The largest single cause is ${worst.label}.` : '',
          ...(worst?.actions.map((a) => `Suggested action for ${worst.kind}: ${a}`) ?? []),
        ].filter(Boolean),
      };
    }

    case 'capacity': {
      const p = runPlant(factory, [...plan]);
      const b = bottleneck(p);
      const ranked = b ? rankByConstraint(p, b.departmentId) : [];
      return {
        topic,
        facts: [
          ...p.loads.map((l) => fact(l.plannedHours, `${l.departmentName} hours required`)),
          ...p.loads.map((l) => fact(l.budgetedHours, `${l.departmentName} hours budgeted`)),
          ...p.loads.map((l) => fact(l.utilisation, `${l.departmentName} utilisation`)),
          fact(p.absorption.difference),
        ],
        observations: [
          b
            ? `${b.departmentName} is the constraint, running at ${(b.utilisation.value * 100).toFixed(0)}% of its budgeted hours.`
            : 'No production department is loaded.',
          ...p.warnings,
          ranked[0]
            ? `Per hour of the constraint, ${ranked[0].productName} earns the most contribution at ${formatINR(ranked[0].contributionPerConstraintHour)} per hour, so it is the product to make more of.`
            : '',
          p.absorption.verdict === 'under-absorbed'
            ? `The plan under-absorbs overhead by ${formatINR(Math.abs(p.absorption.difference.value))}: the rates were set on budgeted hours this plan does not use.`
            : p.absorption.verdict === 'over-absorbed'
              ? `The plan over-absorbs overhead by ${formatINR(p.absorption.difference.value)}.`
              : 'Overhead absorbed matches overhead incurred.',
        ].filter(Boolean),
      };
    }

    case 'concept': {
      // Nothing is computed. The answer is what was taught, and the passages
      // are supplied by the retriever rather than by this function.
      return {
        topic,
        facts: [],
        observations: [
          'This is a question about the subject rather than about this factory, so it is answered from the syllabus.',
        ],
      };
    }

    case 'validation': {
      const v = validateFactory(factory);
      return {
        topic,
        facts: [],
        observations:
          v.diagnostics.length === 0
            ? ['The factory data is internally consistent: no errors, warnings or notices.']
            : v.diagnostics.map((d) => `${d.severity}: ${d.message}${d.fix ? ` Fix: ${d.fix}` : ''}`),
      };
    }

    case 'what-if':
    case 'overview':
    default: {
      const p = runPlant(factory, [...plan]);
      const id = productId ?? factory.products[0]?.id;
      const sc = id ? standardCostOf(factory, id, p.overheads) : undefined;
      return {
        topic: 'overview',
        facts: [
          fact(p.revenue),
          fact(p.totalContribution),
          fact(p.fixedCosts),
          fact(p.profit),
          fact(p.marginOfSafety),
          ...(sc ? [fact(sc.standardCost)] : []),
          ...p.products.map((x) => fact(x.standard.standardCost, `${x.productName} standard cost`)),
        ],
        observations: [
          `Planned revenue is ${formatINR(p.revenue.value)} against fixed costs of ${formatINR(p.fixedCosts.value)}, giving a planned profit of ${formatINR(p.profit.value)}.`,
          ...(sc ? [`${sc.product.name} costs ${formatINR(sc.standardCost.value)} per ${sc.product.uom} to make.`] : []),
          ...p.warnings,
        ],
      };
    }
  }
}

/* ------------------------------------------------- the purchase-impact query
 * Used by the what-if box, which needs to know what a given input touches
 * before any model is involved. */

export function materialImpact(factory: Factory, materialId: string): string[] {
  const out: string[] = [];
  const oh = runOverheads(factory);
  for (const p of factory.products) {
    try {
      const sc = standardCostOf(factory, p.id, oh);
      const line = explodeBom(sc).find((l) => l.materialName === factory.materials.find((m) => m.id === materialId)?.name);
      if (line) {
        out.push(
          `${p.name} uses ${line.qtyPerUnit} per unit${line.via.length > 0 ? ` (through ${line.via.join(' → ')})` : ''}, costing ${formatINR(line.costPerUnit)}.`,
        );
      }
    } catch {
      /* A product that cannot be costed is reported elsewhere. */
    }
  }
  return out;
}
