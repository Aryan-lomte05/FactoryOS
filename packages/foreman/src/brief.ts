/**
 * The company brief: everything the engine knows about this factory, written
 * down as short plain sentences.
 *
 * This is the retrieval corpus that matters most. The course slides say how
 * cost accounting works; this says what is true about *this company*, today,
 * with the figures as they stand after every edit the user has made. It is
 * rebuilt from the engine on every question, so it can never be stale and
 * never disagree with a screen.
 *
 * It exists because of a specific failure. Foreman used to decide from the
 * wording of a question whether it was "about the factory" or "about the
 * subject", and a question like "what does one unit cost to make?" was read
 * as a definition. The model was then given no figures about the company at
 * all, found a worked example on a slide, and answered with that example's
 * numbers -- confidently, with a citation. Now the company is always in the
 * context, so there is nothing for a slide's example to stand in for.
 *
 * Every figure here comes out of the engine already formatted. The brief adds
 * the obvious per-unit and percentage forms itself, so that a model restating
 * "25,000 on 500 units" as "50 a unit" is quoting, not calculating.
 */

import {
  bottleneck,
  comparativeCostSheetFor,
  formatINR,
  rankByConstraint,
  runOverheads,
  runPlant,
  productionDepartments,
  serviceDepartments,
  standardCostOf,
  validateFactory,
  varianceReport,
  type Factory,
  type PlanLine,
  type PlantResult,
  type StandardCost,
} from '@factoryos/engine';
import { insightSection } from './whatif.js';

export interface BriefSection {
  /** Stable id, e.g. `product:PRD-BENCH` or `variances`. */
  readonly id: string;
  readonly title: string;
  /** Plain sentences, one fact per line. */
  readonly lines: readonly string[];
  /** Words that say what this section is for, used to rank it. */
  readonly keywords: readonly string[];
  /** Set on a section about one product, so a question naming another can pass it over. */
  readonly productId?: string;
}

export interface CompanyBrief {
  readonly company: string;
  readonly sections: readonly BriefSection[];
  /** Changes whenever any figure in the brief changes. Keys the answer cache. */
  readonly fingerprint: string;
}

export interface BriefContext {
  readonly factory: Factory;
  readonly productId: string | null;
  readonly plan: readonly PlanLine[];
}

/* ------------------------------------------------------------------ format */

const inr = (v: number): string => formatINR(v);
const units = (v: number): string =>
  `${(Math.round(v * 100) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const pct = (ratio: number): string => `${(ratio * 100).toFixed(1)}%`;
const verdictWord = (v: string | undefined): string =>
  v === 'A' ? 'adverse' : v === 'F' ? 'favourable' : 'nil';

/* --------------------------------------------------------------- sections */

function productSection(
  sc: StandardCost,
  plant: PlantResult | undefined,
  factory: Factory,
): BriefSection {
  const p = sc.product;
  const materialUnit = (bomLineId: string): string => {
    const line = p.bom.find((b) => b.id === bomLineId);
    const m = line?.materialId ? factory.materials.find((x) => x.id === line.materialId) : undefined;
    return m ? ` ${m.unit}` : '';
  };
  const lines: string[] = [];
  const per = `per ${p.uom}`;

  lines.push(
    `${p.name} has a standard cost of ${inr(sc.standardCost.value)} ${per}: direct material ${inr(sc.materialCost.value)}, direct labour ${inr(sc.labourCost.value)} and manufacturing overhead ${inr(sc.overheadCost.value)}.`,
  );
  lines.push(
    `Its prime cost (material plus labour) is ${inr(sc.primeCost.value)} and its conversion cost (labour plus overhead) is ${inr(sc.conversionCost.value)} ${per}.`,
  );

  const total = sc.standardCost.value || 1;
  const elements = [
    { name: 'direct material', v: sc.materialCost.value },
    { name: 'direct labour', v: sc.labourCost.value },
    { name: 'manufacturing overhead', v: sc.overheadCost.value },
  ].sort((a, b) => b.v - a.v);
  const top = elements[0];
  if (top) {
    lines.push(
      `The largest element is ${top.name} at ${inr(top.v)}, which is ${pct(top.v / total)} of the standard cost.`,
    );
  }

  for (const l of sc.materialLines) {
    const mu = materialUnit(l.bomLineId);
    const issued = l.grossQty.value !== l.qty.value ? ` (issued ${units(l.grossQty.value)}${mu} after expected scrap)` : '';
    lines.push(
      `Bill of materials: ${l.materialName}, ${units(l.qty.value)}${mu} ${per}${issued} at ${inr(l.rate.value)}${mu ? ` per${mu}` : ''}, costing ${inr(l.cost.value)} ${per}${l.kind === 'sub-assembly' ? ' (a sub-assembly made in-house)' : ''}.`,
    );
  }

  for (const o of sc.operations) {
    lines.push(
      `Routing: ${o.operationName} at ${o.workCentreName}, ${units(o.hours.value)} hours ${per}; labour at ${inr(o.labourRate.value)} an hour is ${inr(o.labourCost.value)}, overhead absorbed at ${inr(o.overheadRate.value)} an hour is ${inr(o.overheadCost.value)}.`,
    );
  }
  lines.push(
    `In all, one ${p.name} takes ${units(sc.totalHours.value)} standard labour hours, costing ${inr(sc.labourCost.value)} in labour.`,
  );

  const pp = plant?.products.find((x) => x.productId === p.id);
  if (pp && pp.sellingPrice.value > 0) {
    const pv = pp.contributionPerUnit.value / pp.sellingPrice.value;
    lines.push(
      `It sells at ${inr(pp.sellingPrice.value)} ${per}. Its variable cost (prime cost) is ${inr(pp.variableCostPerUnit.value)}, leaving a contribution of ${inr(pp.contributionPerUnit.value)} ${per} and a P/V ratio of ${pct(pv)}.`,
    );
    lines.push(`The plan for this period is ${units(pp.units)} units, giving revenue of ${inr(pp.revenue.value)} and contribution of ${inr(pp.totalContribution.value)}.`);
  } else {
    lines.push(`No selling price is set for ${p.name}, so it has no contribution or break-even point.`);
  }

  return {
    id: `product:${p.id}`,
    title: `${p.name}: standard cost`,
    productId: p.id,
    lines,
    // Phrases, not bare words: "cost" and "standard" appear in nearly every
    // question, and as keywords they made this section win questions about
    // variances.
    keywords: [
      'cost to make', 'standard cost', 'one unit', 'per unit', 'unit cost', 'bill of material', 'bom', 'p/v',
      'routing', 'element', 'dominate', 'made of', 'prime cost', 'conversion', 'selling price',
      'labour hours', 'how many hours', 'how long', 'take', 'operation', 'work centre', 'material',
      ...nameWords(p.name), ...sc.materialLines.map((l) => l.materialName.toLowerCase()),
    ],
  };
}

function overheadSection(factory: Factory): BriefSection {
  const oh = runOverheads(factory);
  const lines: string[] = [];

  lines.push(`Total overhead incurred across the factory is ${inr(oh.primary.grandTotal.value)}.`);

  for (const line of oh.primary.lines) {
    const parts = [...line.byDepartment.entries()]
      .map(([deptId, t]) => {
        const name = factory.departments.find((d) => d.id === deptId)?.name ?? deptId;
        return `${name} ${inr(t.value)}`;
      })
      .join(', ');
    lines.push(`${line.item.name} of ${inr(line.item.amount)} is charged by ${line.basisLabel.toLowerCase()}: ${parts}.`);
  }

  for (const d of factory.departments) {
    const t = oh.primary.totals.get(d.id);
    if (t) lines.push(`${d.name} (${d.kind} department) has primary overhead of ${inr(t.value)}.`);
  }

  if (serviceDepartments(factory).length > 0) {
    lines.push(
      oh.reapportionment.isReciprocal
        ? 'The service departments serve each other, so their costs are re-apportioned by solving simultaneous equations (the reciprocal method).'
        : 'Service department costs are re-apportioned to production in fixed shares (the direct method).',
    );
    for (const [id, t] of oh.reapportionment.servicePassedOn) {
      const name = factory.departments.find((d) => d.id === id)?.name ?? id;
      // Where it went, department by department: the split is what a
      // question about re-apportionment is really asking for.
      const split = productionDepartments(factory)
        .map((d) => {
          const part = oh.reapportionment.totals.get(d.id)?.inputs.find((x) => x.label === `from ${name}`);
          return part && part.value > 0 ? `${d.name} ${inr(part.value)} (${pct(part.value / t.value)})` : null;
        })
        .filter((x): x is string => x !== null);
      lines.push(
        split.length > 0
          ? `${name} passes on ${inr(t.value)} to the departments it serves: ${split.join(', ')}.`
          : `${name} passes on ${inr(t.value)} to the departments it serves.`,
      );
    }
  }

  for (const r of oh.rates.values()) {
    const basis = r.basis === 'machine-hour' ? 'machine hour' : 'labour hour';
    lines.push(
      `${r.department.name} ends with overhead of ${inr(r.overhead.value)} over ${units(r.activity.value)} budgeted ${basis}s, an absorption rate of ${inr(r.rate.value)} per ${basis}.`,
    );
  }
  lines.push('The absorption rate is calculated by the overhead engine; it is never typed in on a routing.');

  return {
    id: 'overheads',
    title: 'Overheads and absorption rates',
    lines,
    keywords: [
      'overhead', 'absorption', 'absorption rate', 'overhead rate', 'allocation', 'allocate', 'apportion',
      'apportionment', 'department', 'service', 're-apportion', 'reapportion', 'rent', 'power', 'basis',
      'come from', 'pool', 'absorbed', 'absorb', 'an hour', 'per hour', 'hourly', 'machine hour', 'labour hour',
    ],
  };
}

function costSheetSection(ctx: BriefContext, sc: StandardCost | undefined): BriefSection | undefined {
  if (!sc) return undefined;
  const productId = sc.product.id;
  const cs = comparativeCostSheetFor(ctx.factory, productId);
  const lines: string[] = [];

  if (cs) {
    const n = cs.output.value;
    lines.push(
      `The cost sheet for ${sc.product.name} compares standard and actual for ${units(n)} units actually produced.`,
    );
    for (const r of cs.rows) {
      if (r.standard.value === 0 && (!r.actual || r.actual.value === 0)) continue;
      if (!r.actual) {
        lines.push(`${r.label}: standard ${inr(r.standard.value)}; no actual recorded.`);
        continue;
      }
      const v =
        r.variance && r.verdict !== 'NIL'
          ? `, variance ${inr(r.variance.value)} ${verdictWord(r.verdict)} (${inr(r.variance.value / n)} a unit)`
          : ', no variance';
      lines.push(
        `${r.label}: standard ${inr(r.standard.value)} (${inr(r.standard.value / n)} a unit), actual ${inr(r.actual.value)} (${inr(r.actual.value / n)} a unit)${v}.`,
      );
    }
    lines.push(
      `Net variance across the cost lines is ${inr(cs.netVariance.value)} ${verdictWord(cs.netVerdict)}, which is ${inr(cs.netVariance.value / n)} a unit: ${inr(cs.totalAdverse.value)} adverse less ${inr(cs.totalFavourable.value)} favourable.`,
    );
    const costStd = cs.costOfSales.standard.value;
    const costAct = cs.costOfSales.actual?.value ?? costStd;
    lines.push(
      `Cost of sales was ${inr(costStd)} at standard (${inr(costStd / n)} a unit) and ${inr(costAct)} in fact (${inr(costAct / n)} a unit).`,
    );
    if (cs.profit.actual) {
      lines.push(
        `Profit was ${inr(cs.profit.standard.value)} at standard and ${inr(cs.profit.actual.value)} in fact (${inr(cs.profit.standard.value / n)} and ${inr(cs.profit.actual.value / n)} a unit).`,
      );
    }
  } else {
    const plan = ctx.plan.find((l) => l.productId === productId);
    const q = plan?.units ?? 1;
    lines.push(
      `No actual results are recorded for ${sc.product.name}, so the cost sheet is at standard for ${units(q)} planned units.`,
    );
    lines.push(
      `At standard, ${units(q)} units cost ${inr(sc.materialCost.value * q)} in material, ${inr(sc.labourCost.value * q)} in labour and ${inr(sc.overheadCost.value * q)} in overhead: ${inr(sc.standardCost.value * q)} in all.`,
    );
  }

  return {
    id: `cost-sheet:${productId}`,
    title: `Cost sheet: ${sc.product.name}`,
    productId,
    lines,
    keywords: [
      ...nameWords(sc.product.name),
      'wip', 'work in progress', 'scrap', 'stock', 'finished goods', 'raw material', 'purchases',
      'administration', 'selling', 'distribution',
      'cost sheet', 'prime cost', 'works cost', 'cost of production', 'cost of sales', 'actual profit',
      'actually make', 'actually made', 'profit did', 'compared with standard', 'against actual', 'compare',
      'column', 'period', 'month', 'spent', 'reconcile', 'actually cost', 'in fact',
    ],
  };
}

function varianceSection(ctx: BriefContext, productId: string, name: string): BriefSection | undefined {
  const period = (ctx.factory.actuals ?? []).find((a) => a.productId === productId);
  if (!period) {
    return {
      id: `variances:${productId}`,
      title: `Variances: ${name}`,
      productId,
      lines: [`No actual results have been recorded for ${name}, so it has no variances yet.`],
      keywords: ['variance', 'adverse', 'favourable', 'actual', 'differ', 'why', 'above standard', 'more than'],
    };
  }

  const r = varianceReport(ctx.factory, period);
  const n = r.actualOutput;
  const lines: string[] = [];

  lines.push(
    `Against ${units(n)} units of ${r.productName}, the material and labour variances net to ${inr(r.netVariance.value)} ${verdictWord(r.netVariance.verdict)}: ${inr(r.totalAdverse.value)} adverse less ${inr(r.totalFavourable.value)} favourable.`,
  );

  // The rest of the gap on cost of sales, each piece by its own name, so the
  // whole variance is accounted for here and no overhead figure is left for
  // the reader (or the model) to guess the meaning of.
  const cs = comparativeCostSheetFor(ctx.factory, productId);
  const cos = cs?.costOfSales;
  if (cs && cos?.variance && cos.verdict) {
    const others = cs.rows
      .filter((row) => /overhead/i.test(row.label) && row.variance && row.verdict && row.verdict !== 'NIL')
      .map((row) => `${row.label.replace(/^(Add|Less):\s*/, '').toLowerCase()} ${inr(row.variance!.value)} ${verdictWord(row.verdict!)}`);
    if (others.length > 0) {
      lines.push(
        `On the cost sheet, cost of sales is ${inr(cos.variance.value)} ${verdictWord(cos.verdict)} in all: the material and labour variances above, plus ${others.join(' and ')}.`,
      );
    }
  }

  for (const v of r.ranked) {
    if (v.verdict === 'NIL') continue;
    lines.push(
      `${v.label}: ${inr(v.figure.value)} ${verdictWord(v.verdict)} (${inr(v.figure.value / n)} a unit). ${v.explanation}`,
    );
  }

  const worst = r.ranked.find((v) => v.verdict === 'A');
  if (worst) {
    lines.push(`The largest adverse cause is the ${worst.label.toLowerCase()}.`);
    for (const a of worst.actions.slice(0, 3)) lines.push(`Corrective action for it: ${a}`);
  }

  const zero = r.ranked.filter((v) => v.verdict === 'NIL').length;
  if (zero > 0) lines.push(`${zero} other variances are nil: those quantities and rates matched standard.`);

  return {
    id: `variances:${productId}`,
    title: `Variances: ${name}`,
    productId,
    lines,
    keywords: [
      ...nameWords(name),
      'variance', 'adverse', 'favourable', 'favorable', 'actual cost', 'actual', 'differ', 'why', 'above standard',
      'below standard', 'over standard', 'came in', 'more than', 'higher than', 'exceed', 'overspend',
      'over budget', 'usage', 'efficiency', 'corrective', 'action', 'what should we do', 'fix', 'cause',
      'went wrong', 'worst', 'biggest',
    ],
  };
}

function plantSection(plant: PlantResult): BriefSection {
  const lines: string[] = [];

  lines.push(
    `Planned revenue is ${inr(plant.revenue.value)}, total contribution ${inr(plant.totalContribution.value)}, fixed costs ${inr(plant.fixedCosts.value)} and planned profit ${inr(plant.profit.value)}.`,
  );
  lines.push(
    `Break-even revenue is ${inr(plant.breakEvenRevenue.value)}, so the margin of safety is ${inr(plant.marginOfSafety.value)}${plant.revenue.value > 0 ? `, ${pct(plant.marginOfSafety.value / plant.revenue.value)} of planned revenue` : ''}.`,
  );
  for (const p of plant.products) {
    const be = plant.breakEvenByProduct.get(p.productId)?.value ?? 0;
    lines.push(
      `${p.productName} breaks even at ${units(be)} units (${units(Math.ceil(be - 1e-9))} whole units) against a plan of ${units(p.units)}.`,
    );
  }

  for (const l of plant.loads) {
    lines.push(
      `${l.departmentName} capacity: the plan needs ${units(l.plannedHours.value)} hours against ${units(l.budgetedHours.value)} budgeted, ${pct(l.utilisation.value)} utilised, ${l.overloaded ? 'which is over capacity' : 'so the plan fits within capacity'}.`,
    );
  }
  const b = bottleneck(plant);
  if (b) {
    lines.push(`The constraint is ${b.departmentName}.`);
    const ranked = rankByConstraint(plant, b.departmentId).filter((r) => r.hoursOnConstraint > 0);
    const first = ranked[0];
    if (first && ranked.length > 1) {
      lines.push(
        `Per hour of ${b.departmentName}, ${first.productName} earns the most contribution: ${inr(first.contributionPerConstraintHour)} an hour, so it is the product to make more of.`,
      );
    } else if (first) {
      lines.push(
        `Only ${first.productName} passes through ${b.departmentName}, earning ${inr(first.contributionPerConstraintHour)} of contribution an hour there, so there is no choice of product to make: more of it needs more ${b.departmentName} hours.`,
      );
    }
  }
  lines.push(
    plant.absorption.verdict === 'exact'
      ? `Overhead absorbed (${inr(plant.absorption.absorbed.value)}) equals overhead incurred.`
      : `Overhead absorbed is ${inr(plant.absorption.absorbed.value)} against ${inr(plant.absorption.incurred.value)} incurred, ${plant.absorption.verdict === 'under-absorbed' ? 'under' : 'over'}-absorbed by ${inr(Math.abs(plant.absorption.difference.value))}.`,
  );
  for (const w of plant.warnings) lines.push(`Warning: ${w}`);

  return {
    id: 'plant',
    title: 'The plan: break-even, margin of safety and capacity',
    lines,
    keywords: [
      'break even', 'break-even', 'breakeven', 'bep', 'margin of safety', 'safety', 'sell', 'revenue',
      'planned profit', 'fixed cost', 'contribution', 'p/v', 'pv ratio', 'capacity', 'plan', 'bottleneck',
      'constraint', 'utilisation', 'under-absorbed', 'over-absorbed', 'under absorbed', 'over absorbed', 'fit',
      'within', 'make more of',
    ],
  };
}

function validationSection(factory: Factory): BriefSection | undefined {
  const v = validateFactory(factory);
  if (v.diagnostics.length === 0) {
    return {
      id: 'validation',
      title: 'Data checks',
      lines: [
        'The factory data passes every check the engine runs, with no errors, warnings or notices: every bill-of-materials line names a known material, every operation a known department, every overhead has a basis, and the departments, rates and plan are complete.',
        'Every figure in this brief was computed by the engine from that data, and the cost sheet reconciles: standard plus the variances equals actual, line by line and at the bottom line. There is nothing inconsistent to report.',
      ],
      keywords: ['error', 'wrong', 'invalid', 'check', 'data', 'problem', 'mistake', 'consistent', 'entered'],
    };
  }
  return {
    id: 'validation',
    title: 'Data checks',
    lines: v.diagnostics.map((d) => `${d.severity}: ${d.message}${d.fix ? ` ${d.fix}` : ''}`),
    keywords: ['error', 'wrong', 'invalid', 'check', 'data', 'problem', 'mistake', 'warning'],
  };
}

/* ------------------------------------------------------------------ build */

export function buildBrief(ctx: BriefContext): CompanyBrief {
  const { factory } = ctx;
  const sections: BriefSection[] = [];

  let plant: PlantResult | undefined;
  try {
    plant = runPlant(factory, [...ctx.plan]);
  } catch {
    plant = undefined;
  }

  const overview: string[] = [
    `The company is ${factory.name}. It makes ${factory.products.length} product${factory.products.length === 1 ? '' : 's'}: ${factory.products.map((p) => p.name).join(', ') || 'none yet'}.`,
    `It has ${factory.departments.length} department${factory.departments.length === 1 ? '' : 's'} (${factory.departments.map((d) => `${d.name}, ${d.kind}`).join('; ')}) and ${factory.materials.length} material${factory.materials.length === 1 ? '' : 's'} on file.`,
  ];
  const active = factory.products.find((p) => p.id === ctx.productId);
  if (active) overview.push(`The product being looked at is ${active.name}.`);
  overview.push(
    'All figures are for the current period. FactoryOS holds no earlier periods, budgets for other years, or market data.',
  );
  sections.push({ id: 'overview', title: 'Company', lines: overview, keywords: ['company', 'factory', 'products', 'what'] });

  /* The product in view first, then the rest. */
  const ordered = [...factory.products].sort((a, b) =>
    a.id === ctx.productId ? -1 : b.id === ctx.productId ? 1 : 0,
  );
  let activeCost: StandardCost | undefined;
  const costs: StandardCost[] = [];
  try {
    const oh = runOverheads(factory);
    for (const p of ordered) {
      try {
        const sc = standardCostOf(factory, p.id, oh);
        costs.push(sc);
        if (p.id === ctx.productId) activeCost = sc;
        sections.push(productSection(sc, plant, factory));
      } catch (e) {
        sections.push({
          id: `product:${p.id}`,
          title: `${p.name}: standard cost`,
          lines: [`${p.name} cannot be costed yet: ${e instanceof Error ? e.message : String(e)}`],
          keywords: ['cost', p.name.toLowerCase()],
        });
      }
    }
  } catch {
    /* Overheads cannot run; the validation section says why. */
  }

  try {
    sections.push(overheadSection(factory));
  } catch {
    /* reported by validation */
  }

  /* A cost sheet and a variance account for every product, the one in view
   * first. Only the product in view used to be covered, so a question about
   * the coffee table was answered from the bench's variances. */
  for (const sc of costs) {
    try {
      const cs = costSheetSection(ctx, sc);
      if (cs) sections.push(cs);
    } catch {
      /* reported by validation */
    }
    try {
      const v = varianceSection(ctx, sc.product.id, sc.product.name);
      if (v) sections.push(v);
    } catch {
      /* reported by validation */
    }
  }

  if (plant) sections.push(plantSection(plant));

  /* Patterns no single screen shows, each worked out by running the engine
   * again on a copy: sensitivity, break-even movement, variance patterns. */
  const insights = insightSection(ctx);
  if (insights) sections.push(insights);

  const val = validationSection(factory);
  if (val) sections.push(val);

  /* At a glance, placed first. Models anchor on what they read first, and
   * even the strongest one, given the unit cost three sections down, once
   * answered that the cost per bench "cannot be quoted". */
  const glance = atAGlance(ctx, costs, plant);
  void activeCost;
  if (glance) sections.unshift(glance);

  return { company: factory.name, sections, fingerprint: fingerprintOf(sections) };
}

function atAGlance(
  ctx: BriefContext,
  costs: readonly StandardCost[],
  plant: PlantResult | undefined,
): BriefSection | undefined {
  if (costs.length === 0) return undefined;
  const lines: string[] = [];

  for (const sc of costs) {
    const p = sc.product;
    const per = `per ${p.uom}`;
    lines.push(
      `${p.name} standard cost to make: ${inr(sc.standardCost.value)} ${per} (material ${inr(sc.materialCost.value)}, labour ${inr(sc.labourCost.value)}, overhead ${inr(sc.overheadCost.value)}).`,
    );

    try {
      const cs = comparativeCostSheetFor(ctx.factory, p.id);
      if (cs && cs.costOfSales.actual) {
        const n = cs.output.value;
        const row = (label: string) => cs.rows.find((r) => r.label === label);
        const m = row('Direct materials');
        const l = row('Direct labour');
        const o = row('Add: Factory overheads');
        if (m?.actual && l?.actual && o?.actual) {
          lines.push(
            `${p.name} actual cost to make this period, ${per}: material ${inr(m.actual.value / n)} (standard ${inr(m.standard.value / n)}), labour ${inr(l.actual.value / n)} (standard ${inr(l.standard.value / n)}), overhead ${inr(o.actual.value / n)} (standard ${inr(o.standard.value / n)}).`,
          );
        }
        lines.push(
          `${p.name} cost of sales this period, which adds stock movements and administration, selling and distribution overheads to the cost to make: ${inr(cs.costOfSales.actual.value / n)} ${per} actual against ${inr(cs.costOfSales.standard.value / n)} at standard, over ${units(n)} units, ${inr(cs.netVariance.value / n)} ${verdictWord(cs.netVerdict)} ${per}.`,
        );
      }
    } catch {
      /* no actuals line */
    }

    const pp = plant?.products.find((x) => x.productId === p.id);
    if (pp && pp.sellingPrice.value > 0) {
      lines.push(
        `${p.name} sells at ${inr(pp.sellingPrice.value)}, contributing ${inr(pp.contributionPerUnit.value)} ${per}: a P/V ratio of ${pct(pp.contributionPerUnit.value / pp.sellingPrice.value)}.`,
      );
    }
  }

  if (plant) {
    lines.push(
      `Plan: ${inr(plant.revenue.value)} revenue, ${inr(plant.profit.value)} planned profit, break-even at ${inr(plant.breakEvenRevenue.value)} of revenue.`,
    );
  }

  return {
    id: 'glance',
    title: 'At a glance',
    lines,
    keywords: ['cost', 'unit', 'make', 'price', 'profit', 'p/v', 'overall', 'summary', 'how are we'],
  };
}

/**
 * The words that pick out a product in a question: those of its name that no
 * other product shares, so "teak" (in both names) points at neither and
 * "table" points at the coffee table.
 */
function nameWords(name: string): string[] {
  return [name.toLowerCase(), ...name.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3)];
}

/** Which product, if any, a question names. */
export function productNamed(brief: CompanyBrief, question: string): string | undefined {
  const q = question.toLowerCase();
  const byProduct = new Map<string, string[]>();
  for (const s of brief.sections) {
    if (s.id.startsWith('product:') && s.productId) byProduct.set(s.productId, nameWords(s.title.replace(/: standard cost$/, '')));
  }
  const all = [...byProduct.values()].flat();
  let best: { id: string; hits: number } | undefined;
  for (const [id, words] of byProduct) {
    const own = words.filter((w) => all.filter((x) => x === w).length === 1);
    const hits = own.filter((w) => q.includes(w)).length;
    if (hits > 0 && (!best || hits > best.hits)) best = { id, hits };
  }
  return best?.id;
}

/* -------------------------------------------------------------- selection */

/**
 * The sections that answer a question, most relevant first.
 *
 * Small factories send everything: the whole brief for the sample company is
 * well under a thousand tokens, and a section left out is a fact the model
 * cannot use. Larger factories are ranked by keyword overlap and trimmed to a
 * budget, always keeping the overview and the product in view.
 */
export function selectSections(brief: CompanyBrief, question: string, budgetChars = 7000): BriefSection[] {
  const total = brief.sections.reduce((a, s) => a + s.lines.join(' ').length, 0);
  const q = question.toLowerCase();
  const named = productNamed(brief, question);

  // A product's name says which product, not what about it: once the
  // product is named, its name words are counted by `aim` below, not again
  // as topic. Otherwise "why is overhead absorbed for the coffee table" sends
  // the table's variances ahead of the overheads it asks about.
  const nameWordSet = new Set(
    brief.sections.filter((s) => s.id.startsWith('product:')).flatMap((s) => nameWords(s.title.replace(/: standard cost$/, ''))),
  );

  const scored = brief.sections.map((s, i) => {
    const hits = s.keywords.filter((k) => q.includes(k) && !(named && s.productId && nameWordSet.has(k))).length;
    // A question that names one product is about that product: its sections
    // rise, and another product's sections only go if there is room.
    // A scenario computed for this very question goes straight after the glance.
    const aim = s.id === 'whatif' ? 1000 : !named || !s.productId ? 0 : s.productId === named ? 25 : -40;
    return { s, score: hits * 10 + aim - i * 0.1 };
  });

  const pinFirst = (list: BriefSection[]): BriefSection[] => {
    const g = list.find((s) => s.id === 'glance');
    return g ? [g, ...list.filter((s) => s !== g)] : list;
  };

  if (total <= budgetChars) {
    // Everything fits: the glance first, then by relevance.
    return pinFirst(scored.sort((a, b) => b.score - a.score).map((x) => x.s));
  }

  const keep = new Set(['overview', 'glance', 'whatif']);
  const first = named
    ? brief.sections.find((s) => s.id === `product:${named}`)
    : brief.sections.find((s) => s.id.startsWith('product:'));
  if (first) keep.add(first.id);

  const out: BriefSection[] = [];
  let used = 0;
  for (const { s } of scored.sort((a, b) => b.score - a.score)) {
    const len = s.lines.join(' ').length;
    if (keep.has(s.id) || used + len <= budgetChars) {
      out.push(s);
      used += len;
    }
  }
  return pinFirst(out);
}

export function renderSections(sections: readonly BriefSection[]): string {
  return sections.map((s) => `## ${s.title}\n${s.lines.map((l) => `- ${l}`).join('\n')}`).join('\n\n');
}

function fingerprintOf(sections: readonly BriefSection[]): string {
  const s = sections.map((x) => x.lines.join('|')).join('#');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
