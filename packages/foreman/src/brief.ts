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
  serviceDepartments,
  standardCostOf,
  validateFactory,
  varianceReport,
  type Factory,
  type PlanLine,
  type PlantResult,
  type StandardCost,
} from '@factoryos/engine';

export interface BriefSection {
  /** Stable id, e.g. `product:PRD-BENCH` or `variances`. */
  readonly id: string;
  readonly title: string;
  /** Plain sentences, one fact per line. */
  readonly lines: readonly string[];
  /** Words that say what this section is for, used to rank it. */
  readonly keywords: readonly string[];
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

function productSection(sc: StandardCost, plant: PlantResult | undefined): BriefSection {
  const p = sc.product;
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
    const issued = l.grossQty.value !== l.qty.value ? ` (issued ${units(l.grossQty.value)} after expected scrap)` : '';
    lines.push(
      `Bill of materials: ${l.materialName}, ${units(l.qty.value)} ${per}${issued} at ${inr(l.rate.value)}, costing ${inr(l.cost.value)}${l.kind === 'sub-assembly' ? ' (a sub-assembly made in-house)' : ''}.`,
    );
  }

  for (const o of sc.operations) {
    lines.push(
      `Routing: ${o.operationName} at ${o.workCentreName}, ${units(o.hours.value)} hours ${per}; labour at ${inr(o.labourRate.value)} an hour is ${inr(o.labourCost.value)}, overhead absorbed at ${inr(o.overheadRate.value)} an hour is ${inr(o.overheadCost.value)}.`,
    );
  }
  lines.push(`Total standard hours are ${units(sc.totalHours.value)} ${per}.`);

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
    lines,
    // Phrases, not bare words: "cost" and "standard" appear in nearly every
    // question, and as keywords they made this section win questions about
    // variances.
    keywords: [
      'cost to make', 'standard cost', 'one unit', 'per unit', 'unit cost', 'bill of material', 'bom',
      'routing', 'element', 'dominate', 'made of', 'prime cost', 'conversion', 'selling price',
      p.name.toLowerCase(), ...sc.materialLines.map((l) => l.materialName.toLowerCase()),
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
      lines.push(`${name} passes on ${inr(t.value)} to the departments it serves.`);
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
      'overhead', 'absorption', 'rate', 'allocation', 'allocate', 'apportion', 'apportionment', 'department',
      'service', 'reapportion', 'hour', 'rent', 'power', 'basis', 'come from', 'pool',
    ],
  };
}

function costSheetSection(ctx: BriefContext, sc: StandardCost | undefined): BriefSection | undefined {
  if (!ctx.productId || !sc) return undefined;
  const cs = comparativeCostSheetFor(ctx.factory, ctx.productId);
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
      lines.push(`${r.label}: standard ${inr(r.standard.value)}, actual ${inr(r.actual.value)}${v}.`);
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
    const plan = ctx.plan.find((l) => l.productId === ctx.productId);
    const q = plan?.units ?? 1;
    lines.push(
      `No actual results are recorded for ${sc.product.name}, so the cost sheet is at standard for ${units(q)} planned units.`,
    );
    lines.push(
      `At standard, ${units(q)} units cost ${inr(sc.materialCost.value * q)} in material, ${inr(sc.labourCost.value * q)} in labour and ${inr(sc.overheadCost.value * q)} in overhead: ${inr(sc.standardCost.value * q)} in all.`,
    );
  }

  return {
    id: 'cost-sheet',
    title: 'Cost sheet',
    lines,
    keywords: [
      'cost sheet', 'prime cost', 'works cost', 'cost of production', 'cost of sales', 'profit', 'compare',
      'column', 'period', 'month', 'spent', 'reconcile', 'actually cost', 'in fact',
    ],
  };
}

function varianceSection(ctx: BriefContext): BriefSection | undefined {
  const period = (ctx.factory.actuals ?? []).find((a) => a.productId === ctx.productId);
  if (!period) {
    return {
      id: 'variances',
      title: 'Variances',
      lines: ['No actual results have been recorded for this product, so there are no variances yet.'],
      keywords: ['variance', 'adverse', 'favourable', 'actual', 'differ', 'why', 'above standard', 'more than'],
    };
  }

  const r = varianceReport(ctx.factory, period);
  const n = r.actualOutput;
  const lines: string[] = [];

  lines.push(
    `Against ${units(n)} units of ${r.productName}, the material and labour variances net to ${inr(r.netVariance.value)} ${verdictWord(r.netVariance.verdict)}: ${inr(r.totalAdverse.value)} adverse less ${inr(r.totalFavourable.value)} favourable.`,
  );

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
    id: 'variances',
    title: 'Variances',
    lines,
    keywords: [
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
    lines.push(`${p.productName} breaks even at ${units(Math.ceil(be))} units against a plan of ${units(p.units)}.`);
  }

  for (const l of plant.loads) {
    lines.push(
      `${l.departmentName} needs ${units(l.plannedHours.value)} hours against ${units(l.budgetedHours.value)} budgeted: ${pct(l.utilisation.value)} utilised${l.overloaded ? ', which is over capacity' : ''}.`,
    );
  }
  const b = bottleneck(plant);
  if (b) {
    lines.push(`The constraint is ${b.departmentName}.`);
    const ranked = rankByConstraint(plant, b.departmentId);
    const first = ranked[0];
    if (first && first.hoursOnConstraint > 0) {
      lines.push(
        `Per hour of ${b.departmentName}, ${first.productName} earns the most contribution: ${inr(first.contributionPerConstraintHour)} an hour.`,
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
      'break even', 'break-even', 'breakeven', 'bep', 'margin of safety', 'safety', 'sell', 'sales', 'revenue',
      'profit', 'fixed', 'contribution', 'capacity', 'plan', 'bottleneck', 'constraint', 'utilisation',
      'absorbed', 'absorption', 'fit', 'within',
    ],
  };
}

function validationSection(factory: Factory): BriefSection | undefined {
  const v = validateFactory(factory);
  if (v.diagnostics.length === 0) {
    return {
      id: 'validation',
      title: 'Data checks',
      lines: ['The factory data passes every check: no errors, warnings or notices.'],
      keywords: ['error', 'wrong', 'invalid', 'check', 'data', 'problem', 'mistake'],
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
  sections.push({ id: 'overview', title: 'Company', lines: overview, keywords: ['company', 'factory', 'products', 'what'] });

  /* The product in view first, then the rest. */
  const ordered = [...factory.products].sort((a, b) =>
    a.id === ctx.productId ? -1 : b.id === ctx.productId ? 1 : 0,
  );
  let activeCost: StandardCost | undefined;
  try {
    const oh = runOverheads(factory);
    for (const p of ordered) {
      try {
        const sc = standardCostOf(factory, p.id, oh);
        if (p.id === ctx.productId) activeCost = sc;
        sections.push(productSection(sc, plant));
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

  const cs = (() => {
    try {
      return costSheetSection(ctx, activeCost);
    } catch {
      return undefined;
    }
  })();
  if (cs) sections.push(cs);

  try {
    const v = varianceSection(ctx);
    if (v) sections.push(v);
  } catch {
    /* reported by validation */
  }

  if (plant) sections.push(plantSection(plant));

  const val = validationSection(factory);
  if (val) sections.push(val);

  return { company: factory.name, sections, fingerprint: fingerprintOf(sections) };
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
export function selectSections(brief: CompanyBrief, question: string, budgetChars = 5200): BriefSection[] {
  const total = brief.sections.reduce((a, s) => a + s.lines.join(' ').length, 0);
  const q = question.toLowerCase();

  const scored = brief.sections.map((s, i) => {
    const hits = s.keywords.filter((k) => q.includes(k)).length;
    return { s, score: hits * 10 - i * 0.1 };
  });

  if (total <= budgetChars) {
    // Everything fits: order by relevance so the model reads the right part first.
    return scored.sort((a, b) => b.score - a.score).map((x) => x.s);
  }

  const keep = new Set(['overview']);
  const first = brief.sections.find((s) => s.id.startsWith('product:'));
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
  return out;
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
