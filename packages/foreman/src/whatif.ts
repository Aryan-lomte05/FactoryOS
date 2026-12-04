/**
 * What if: the engine, run again on a copy.
 *
 * A question like "what is our margin of safety if we planned 400 benches?"
 * asks for figures the company does not hold. A language model asked to work
 * them out would do the arithmetic itself, and a costing tool whose analyst
 * does arithmetic is occasionally wrong. So the model never does. It reads
 * the question and names which of this factory's levers move, and to what;
 * this file checks that against the factory, applies it to a copy, runs the
 * whole plant again, and writes the comparison as sentences with every
 * figure -- now, in the scenario, and the difference -- already worked out.
 * The model then only explains. The figure check holds the answer to these
 * lines like any other. Without a model, a set of rules reads the question
 * instead.
 *
 * Beside it, the insights: patterns no single screen shows, worked out the
 * same way. Which lever profit is most sensitive to, how far break-even moves
 * when prices or fixed costs do, operating leverage, and what the variances
 * have in common across products.
 */

import {
  formatINR,
  runPlant,
  varianceReport,
  withLabourRateScaled,
  withMaterialRate,
  withOverheadAmount,
  type Factory,
  type PlanLine,
  type PlantResult,
} from '@factoryos/engine';
import type { BriefContext, BriefSection } from './brief.js';

/* ------------------------------------------------------------------ shapes */

export type Lever =
  | { readonly kind: 'units'; readonly productId: string; readonly to: number }
  | { readonly kind: 'volume'; readonly factor: number }
  | { readonly kind: 'price'; readonly productId: string; readonly to: number }
  | { readonly kind: 'material'; readonly materialId: string; readonly to: number }
  | { readonly kind: 'labour'; readonly factor: number }
  | { readonly kind: 'labour-delta'; readonly by: number }
  | { readonly kind: 'overhead'; readonly overheadId: string; readonly to: number }
  | { readonly kind: 'fixed'; readonly factor: number };

export interface WhatIf {
  readonly levers: readonly Lever[];
  /** A profit the question wants to reach, if it asks for one. */
  readonly targetProfit?: number;
  /** The product the question is about, for target-profit working. */
  readonly productId?: string;
  /** The scenario in words, e.g. "Teak Bench planned at 400 units". */
  readonly label: string;
}

/* ----------------------------------------------------------------- reading */

const NUM = String.raw`(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|crores?|cr\b|k\b)?`;
const UP = /\b(rise|rises|rose|risen|rising|increase[sd]?|increasing|up|raise[sd]?|raising|higher|grows?|grew|grown|more|dearer|costlier|goes up|went up)\b/;
const DOWN = /\b(fall|falls|fell|fallen|falling|drops?|dropped|dropping|decrease[sd]?|decreasing|down|cut|cuts|reduce[sd]?|reducing|lower|lowered|less|cheaper|slashe?[sd]?)\b/;
const CUE = /\b(if|suppose|supposing|assum\w*|scenario|were|instead|would|imagine|hypothetical\w*|what happens|how does|how would|how much would|shift|sensitivity)\b/;

function amount(n: string, suffix: string | undefined): number {
  const v = Number(n);
  const s = (suffix ?? '').trim();
  if (/^lakh|^lac/.test(s)) return v * 1e5;
  if (/^cr/.test(s)) return v * 1e7;
  if (s === 'k') return v * 1e3;
  return v;
}

/** Lowercase, rupee signs as "rs", digit groups closed up, "per cent" as "%". */
function normalise(q: string): string {
  return q
    .toLowerCase()
    .replace(/₹\s*/g, 'rs ')
    .replace(/\brs\.?\s*/g, 'rs ')
    .replace(/(\d),(?=\d)/g, '$1')
    .replace(/\s*(?:per\s*cent|percent)\b/g, '%')
    .replace(/[’']/g, "'");
}

/** The words of a name that no other name in the list shares. */
function ownWords(names: readonly { id: string; name: string }[]): Map<string, string[]> {
  const words = (n: string): string[] => n.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4);
  const all = names.flatMap((x) => words(x.name));
  return new Map(names.map((x) => [x.id, words(x.name).filter((w) => all.filter((y) => y === w).length === 1)]));
}

/** The clause after a keyword: up to the next full stop, question mark, semicolon or "and if". */
function after(q: string, i: number, len = 70): string {
  const rest = q.slice(i, i + len);
  const stop = rest.search(/[.?;]|\band (?:if|what)\b/);
  return stop > 0 ? rest.slice(0, stop) : rest;
}

/**
 * The new value of a quantity from the words around it: "to 170", "by 10%",
 * "by rs 20000", "a 10% rise in", "doubled". Undefined if the words give none.
 */
function changed(post: string, pre: string, current: number, allowAbsolute = true): number | undefined {
  const dirOf = (s: string): 1 | -1 | 0 => (DOWN.test(s) ? -1 : UP.test(s) ? 1 : 0);
  let m = post.match(new RegExp(String.raw`\bby\s+(?:rs\s+)?${NUM}\s*%`));
  if (m) return current * (1 + (dirOf(post) || 1) * (amount(m[1]!, m[2]) / 100));
  m = post.match(new RegExp(String.raw`\bby\s+(?:rs\s+)?${NUM}(?!\s*%)`));
  if (m) return current + (dirOf(post) || 1) * amount(m[1]!, m[2]);
  if (allowAbsolute) {
    m = post.match(new RegExp(String.raw`\b(?:to|at|of|is|was|were|becomes|became|=)\s+(?:rs\s+)?${NUM}(?!\s*%)`));
    if (m) return amount(m[1]!, m[2]);
  }
  m = post.match(new RegExp(String.raw`${NUM}\s*%`));
  if (m) return current * (1 + (dirOf(post) || 1) * (amount(m[1]!, m[2]) / 100));
  m = pre.match(new RegExp(String.raw`${NUM}\s*%\s+(?:\w+\s+){0,3}$`));
  if (m) return current * (1 + (dirOf(pre) || 1) * (amount(m[1]!, m[2]) / 100));
  if (/\bdoubl/.test(post) || /\bdoubl/.test(pre)) return current * 2;
  if (/\bhalv/.test(post) || /\bhalv/.test(pre)) return current / 2;
  return undefined;
}

/** The product a part of the question is about: named near it, else named anywhere, else the one in view. */
function productFor(q: string, near: string, factory: Factory, focus: string | null): string | undefined {
  const own = ownWords(factory.products);
  const named = (text: string): string | undefined => {
    for (const p of factory.products) if ((own.get(p.id) ?? []).some((w) => text.includes(w))) return p.id;
    return undefined;
  };
  return named(near) ?? named(q) ?? focus ?? factory.products[0]?.id;
}

export function readWhatIf(question: string, ctx: BriefContext): WhatIf | undefined {
  const { factory } = ctx;
  const q = normalise(question);
  const levers: Lever[] = [];
  const words: string[] = [];
  const productName = (id: string): string => factory.products.find((p) => p.id === id)?.name ?? id;
  const planUnits = (id: string): number => ctx.plan.find((l) => l.productId === id)?.units ?? 1;

  /* A target profit: "to earn a profit of 10 lakh", "for rs 1000000 profit". */
  let targetProfit: number | undefined;
  const tp =
    q.match(new RegExp(String.raw`(?:target(?:ed)? profit|profit (?:target )?of|earn(?:ing)?(?: a profit of)?|make a profit of|profit to (?:reach|be))\s+(?:rs\s+)?${NUM}(?!\s*%)`)) ??
    q.match(new RegExp(String.raw`(?:rs\s+)?${NUM}\s+(?:of\s+)?(?:planned\s+)?profit`));
  if (tp && /\b(profit)\b/.test(q)) targetProfit = amount(tp[1]!, tp[2]);

  const hasCue = CUE.test(q) || targetProfit !== undefined;
  if (!hasCue) return undefined;

  /* Is the word at i part of a product's name here ("teak" in "teak bench")?
   * Read from this factory's own product names, never from a list. */
  const productNames = factory.products.map((p) => p.name.toLowerCase());
  const productSpans = (i: number): boolean =>
    productNames.some((name) => {
      for (let at = q.indexOf(name); at >= 0; at = q.indexOf(name, at + 1)) if (i >= at && i < at + name.length) return true;
      // the name shortened, as people say it: "the teak bench", "teak & glass table"
      const lead = name.split(/\s+/)[0]!;
      const next = q.slice(i).replace(/^[a-z]+\s*/, '').replace(/^&\s*[a-z]+\s*/, '');
      return q.startsWith(lead, i) && name.split(/\s+/).slice(1).some((w) => w.length >= 4 && next.startsWith(w));
    });

  /* Materials, by the words only their own name has: "teak", "glass", "polish". */
  const matWords = ownWords(factory.materials);
  for (const m of factory.materials) {
    for (const w of matWords.get(m.id) ?? []) {
      const i = q.indexOf(w);
      if (i < 0 || productSpans(i)) continue;
      const to = changed(after(q, i), q.slice(Math.max(0, i - 30), i), m.standardRate);
      if (to !== undefined && Number.isFinite(to) && to > 0 && Math.abs(to - m.standardRate) > 1e-9) {
        levers.push({ kind: 'material', materialId: m.id, to });
        words.push(`${m.name} at ${formatINR(to)} instead of ${formatINR(m.standardRate)}`);
        break;
      }
    }
  }

  /* Selling price, unless it is a material's price ("the price of teak"). */
  const priceAt = q.search(/\b(?:selling price|price|(?:sell(?:s|ing)?|sold)\s+(?:it\s+|them\s+|each\s+|the\s+\w+\s+|\w+\s+)?(?:at|for))\b/);
  if (priceAt >= 0) {
    const around = q.slice(Math.max(0, priceAt - 20), priceAt + 25);
    const aboutMaterial = [...matWords.values()].flat().some((w) => around.includes(w) && !productSpans(around.indexOf(w)));
    const pid = productFor(q, around, factory, ctx.productId);
    const p = factory.products.find((x) => x.id === pid);
    if (!aboutMaterial && p && p.sellingPrice) {
      const to = changed(after(q, priceAt), q.slice(Math.max(0, priceAt - 30), priceAt), p.sellingPrice);
      if (to !== undefined && to > 0 && Math.abs(to - p.sellingPrice) > 1e-9) {
        levers.push({ kind: 'price', productId: p.id, to });
        words.push(`${p.name} sold at ${formatINR(to)} instead of ${formatINR(p.sellingPrice)}`);
      }
    }
  }

  /* Volume as a percentage: "if volume falls 10%", "sales up by 20%". */
  const volAt = q.search(/\b(volume|output|sales volume|production|demand|units sold)\b/);
  if (volAt >= 0) {
    const post = after(q, volAt);
    if (/%|doubl|halv/.test(post) || /%\s+(?:\w+\s+){0,3}$/.test(q.slice(Math.max(0, volAt - 30), volAt))) {
      const to = changed(post, q.slice(Math.max(0, volAt - 30), volAt), 1, false);
      if (to !== undefined && to > 0 && Math.abs(to - 1) > 1e-9) {
        levers.push({ kind: 'volume', factor: to });
        words.push(`every planned volume at ${(to * 100).toFixed(1)}% of plan`);
      }
    }
  }

  /* Units: "if we planned 400 benches", "if planned was 600", "sell 350 tables". */
  if (!levers.some((l) => l.kind === 'volume')) {
    const re = new RegExp(
      String.raw`\b(?:plan(?:ned)?|planning|make|made|making|sell|sold|selling|produce[ds]?|producing|output of|volume of|volume (?:was|were|is)|planned (?:was|were|is))\s+(?:only\s+|just\s+|about\s+|(?:was|were|is|of)\s+)?(\d+(?:\.\d+)?)(?!\s*(?:%|hours?|hrs?|kg|lakh|lac|crore|k\b))(\s+[a-z]+)?`,
      'g',
    );
    for (const m of q.matchAll(re)) {
      const before = q.slice(Math.max(0, (m.index ?? 0) - 12), m.index ?? 0);
      if (/\b(?:at|for)\s*$/.test(before) || /profit/.test(after(q, m.index ?? 0, 40))) continue;
      const pid = productFor(q, m[0], factory, ctx.productId);
      if (!pid) continue;
      const to = Number(m[1]);
      if (to > 0 && to !== planUnits(pid) && !levers.some((l) => l.kind === 'units' && l.productId === pid)) {
        levers.push({ kind: 'units', productId: pid, to });
        words.push(`${productName(pid)} planned at ${to.toLocaleString('en-IN')} units instead of ${planUnits(pid).toLocaleString('en-IN')}`);
      }
    }
  }

  /* Labour: "if wages rise 10%", "labour rate up by rs 10". */
  const labAt = q.search(/\b(labour|labor|wage|wages|pay)\b/);
  if (labAt >= 0) {
    const post = after(q, labAt);
    const pre = q.slice(Math.max(0, labAt - 30), labAt);
    const pct = changed(post, pre, 1, false);
    const byRs = post.match(new RegExp(String.raw`\bby\s+(?:rs\s+)?${NUM}(?!\s*%)`));
    if (byRs) {
      const by = (DOWN.test(post) ? -1 : 1) * amount(byRs[1]!, byRs[2]);
      levers.push({ kind: 'labour-delta', by });
      words.push(`every labour rate ${by > 0 ? 'up' : 'down'} by ${formatINR(Math.abs(by))} an hour`);
    } else if (pct !== undefined && Math.abs(pct - 1) > 1e-9 && /%|doubl|halv/.test(post + pre)) {
      levers.push({ kind: 'labour', factor: pct });
      words.push(`every labour rate ${pct > 1 ? 'up' : 'down'} ${(Math.abs(pct - 1) * 100).toFixed(1)}%`);
    }
  }

  /* One overhead by name: "if rent rose to rs 60000". */
  // An overhead is named by its own words, never by a product's: "Depreciation --
  // table machinery" must not answer to "the coffee table" or "benches".
  const productWords = new Set(factory.products.flatMap((p) => p.name.toLowerCase().split(/[^a-z]+/)));
  const ohWords = new Map(
    [...ownWords(factory.overheads)].map(([id, ws]) => [id, ws.filter((w) => !productWords.has(w) && !productWords.has(w.replace(/e?s$/, '')))] as const),
  );
  for (const o of factory.overheads) {
    for (const w of ohWords.get(o.id) ?? []) {
      const i = q.indexOf(w);
      if (i < 0) continue;
      const to = changed(after(q, i), q.slice(Math.max(0, i - 30), i), o.amount);
      if (to !== undefined && to >= 0 && Math.abs(to - o.amount) > 1e-9) {
        levers.push({ kind: 'overhead', overheadId: o.id, to });
        words.push(`${o.name} at ${formatINR(to)} instead of ${formatINR(o.amount)}`);
        break;
      }
    }
  }

  /* Fixed costs as a whole: "if fixed costs rise 10%", "fixed costs up by 50000". */
  const fixAt = q.search(/\bfixed (?:costs?|overheads?|expenses?)\b/);
  if (fixAt >= 0) {
    let fixed = 0;
    try {
      fixed = runPlant(factory, [...ctx.plan]).fixedCosts.value;
    } catch {
      fixed = 0;
    }
    const to = fixed > 0 ? changed(after(q, fixAt), q.slice(Math.max(0, fixAt - 30), fixAt), fixed) : undefined;
    if (to !== undefined && to >= 0 && Math.abs(to - fixed) > 1e-9) {
      levers.push({ kind: 'fixed', factor: to / fixed });
      words.push(`fixed costs at ${formatINR(to)} instead of ${formatINR(fixed)}`);
    }
  }

  if (levers.length === 0 && targetProfit === undefined) return undefined;
  const pid = productFor(q, q, factory, null);
  return {
    levers,
    ...(targetProfit !== undefined ? { targetProfit } : {}),
    ...(pid && ownWords(factory.products).get(pid)?.some((w) => q.includes(w)) ? { productId: pid } : {}),
    label:
      words.length > 0
        ? words.join('; ')
        : `a planned profit of ${formatINR(targetProfit ?? 0)}`,
  };
}

/* ------------------------------------------------------- reading, by the model
 * The rules above read the phrasings someone thought of. The model reads the
 * rest. It is shown this factory's own levers by id and asked only to say
 * which the question changes and to what, in the question's own numbers; it
 * computes nothing. Every id it names must exist here, and every number it
 * gives must be one the question contains, or the change is dropped. */

export interface ScenarioMessage {
  readonly role: 'system' | 'user';
  readonly content: string;
}

export function scenarioPrompt(question: string, ctx: BriefContext): ScenarioMessage[] {
  const { factory } = ctx;
  let fixed: number | undefined;
  try {
    fixed = runPlant(factory, [...ctx.plan]).fixedCosts.value;
  } catch {
    fixed = undefined;
  }
  const units = (id: string): number => ctx.plan.find((l) => l.productId === id)?.units ?? 1;
  const catalogue = [
    'PRODUCTS (id | name | selling price | planned units):',
    ...factory.products.map((p) => `${p.id} | ${p.name} | ${p.sellingPrice ?? 0} | ${units(p.id)}`),
    'MATERIALS (id | name | rate):',
    ...factory.materials.map((m) => `${m.id} | ${m.name} | ${m.standardRate}`),
    'OVERHEADS (id | name | amount):',
    ...factory.overheads.map((o) => `${o.id} | ${o.name} | ${o.amount}`),
    'LABOUR: the labour rates of every work centre, changed together.',
    `FIXED COSTS: ${fixed ?? 'unknown'} in total.`,
    ctx.productId ? `PRODUCT IN VIEW: ${ctx.productId}` : '',
  ].filter(Boolean);
  return [
    {
      role: 'system',
      content: `You read a cost-accounting question and say which hypothetical change it asks about, so a costing engine can run it. You never compute anything.

Reply with one JSON object and nothing else:
{"scenario": true|false,
 "changes": [ {"lever": "units"|"price"|"material"|"overhead", "id": "<an id from the lists>", "to": <number>|null, "by": <number>|null, "percent": <number>|null}
            | {"lever": "volume"|"labour"|"fixed", "to": <number>|null, "by": <number>|null, "percent": <number>|null} ],
 "targetProfit": <number>|null,
 "product": "<the product id the question is about, if it names one>"|null}

Rules:
- "scenario" is false unless the question asks what would happen under a change, or what it takes to reach a profit. A question about what did happen is not a scenario.
- Use only ids from the lists. "units" and "price" take a product id, "material" a material id, "overhead" an overhead id. "units" sets one product's planned quantity ("if we planned 400 of them" is units for that product, to 400). "volume" is only for every product's planned units changing together by a percentage ("if sales fell 10%").
- Copy numbers from the question exactly. "to" is a new value, "by" an amount added (negative if it falls), "percent" a percentage change (negative if it falls). Set exactly one of them. 10 lakh is 1000000; 1 crore is 10000000. Doubling is percent 100; halving is percent -50.
- If the question gives a planned quantity without naming a product, use the product in view.
- "targetProfit" is a profit the question wants to reach, else null.`,
    },
    { role: 'user', content: `${catalogue.join('\n')}\n\nQUESTION: ${question}` },
  ];
}

/** Every number the question states, as the model is allowed to quote it:
 * amounts, and percentages kept apart so "up 10%" cannot become "up ₹10". */
function numbersIn(question: string): { amounts: Set<number>; percents: Set<number> } {
  const q = normalise(question);
  const amounts = new Set<number>();
  const percents = new Set<number>();
  for (const m of q.matchAll(new RegExp(NUM, 'g'))) {
    if (q.slice((m.index ?? 0) + m[0].length).trimStart().startsWith('%')) percents.add(Number(m[1]));
    else {
      amounts.add(amount(m[1]!, m[2]));
      amounts.add(Number(m[1]));
    }
  }
  if (/doubl/.test(q)) percents.add(100);
  if (/halv/.test(q)) percents.add(50);
  if (/tripl/.test(q)) percents.add(200);
  return { amounts, percents };
}

/** The model's reply, checked against the factory and the question, as a scenario the engine can run. */
export function scenarioFromModel(reply: string, question: string, ctx: BriefContext): WhatIf | undefined {
  const json = reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1);
  let raw: { scenario?: unknown; changes?: unknown; targetProfit?: unknown; product?: unknown };
  try {
    raw = JSON.parse(json) as typeof raw;
  } catch {
    return undefined;
  }
  if (raw.scenario !== true) return undefined;
  const { factory } = ctx;
  const { amounts, percents } = numbersIn(question);
  const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
  const amt = (n: unknown): n is number => isNum(n) && amounts.has(Math.abs(n));
  const per = (n: unknown): n is number => isNum(n) && percents.has(Math.abs(n));
  /** The change as the question states it. A "by" the question wrote as a
   * percentage is read as one; a number the question never wrote is dropped. */
  const read = (c: Record<string, unknown>): { to?: number; by?: number; percent?: number } =>
    amt(c.to) ? { to: c.to } : amt(c.by) ? { by: c.by } : per(c.percent) ? { percent: c.percent } : per(c.by) ? { percent: c.by } : {};
  const next = (current: number, c: Record<string, unknown>): number | undefined => {
    const r = read(c);
    return r.to !== undefined ? r.to : r.by !== undefined ? current + r.by : r.percent !== undefined ? current * (1 + r.percent / 100) : undefined;
  };

  const levers: Lever[] = [];
  const words: string[] = [];
  const planUnits = (id: string): number => ctx.plan.find((l) => l.productId === id)?.units ?? 1;
  let fixed = 0;
  try {
    fixed = runPlant(factory, [...ctx.plan]).fixedCosts.value;
  } catch {
    fixed = 0;
  }

  for (const c of Array.isArray(raw.changes) ? (raw.changes as Array<Record<string, unknown>>) : []) {
    let id = typeof c.id === 'string' ? c.id : '';
    let lever = c.lever;
    // A "volume" given as a quantity, not a percentage, is one product's
    // planned units: "400 benches" read as the whole plant's volume.
    if (lever === 'volume' && read(c).percent === undefined) {
      lever = 'units';
      const named = [id, raw.product, ctx.productId].find((x) => typeof x === 'string' && factory.products.some((p) => p.id === x));
      id = typeof named === 'string' ? named : '';
    }
    switch (lever) {
      case 'units': {
        const p = factory.products.find((x) => x.id === id);
        const to = p ? next(planUnits(p.id), c) : undefined;
        if (p && to !== undefined && to > 0) {
          levers.push({ kind: 'units', productId: p.id, to });
          words.push(`${p.name} planned at ${qty(to)} units instead of ${qty(planUnits(p.id))}`);
        }
        break;
      }
      case 'price': {
        const p = factory.products.find((x) => x.id === id);
        const to = p?.sellingPrice ? next(p.sellingPrice, c) : undefined;
        if (p && to !== undefined && to > 0) {
          levers.push({ kind: 'price', productId: p.id, to });
          words.push(`${p.name} sold at ${formatINR(to)} instead of ${formatINR(p.sellingPrice ?? 0)}`);
        }
        break;
      }
      case 'material': {
        const m = factory.materials.find((x) => x.id === id);
        const to = m ? next(m.standardRate, c) : undefined;
        if (m && to !== undefined && to > 0) {
          levers.push({ kind: 'material', materialId: m.id, to });
          words.push(`${m.name} at ${formatINR(to)} instead of ${formatINR(m.standardRate)}`);
        }
        break;
      }
      case 'overhead': {
        const o = factory.overheads.find((x) => x.id === id);
        const to = o ? next(o.amount, c) : undefined;
        if (o && to !== undefined && to >= 0) {
          levers.push({ kind: 'overhead', overheadId: o.id, to });
          words.push(`${o.name} at ${formatINR(to)} instead of ${formatINR(o.amount)}`);
        }
        break;
      }
      case 'volume': {
        const r = read(c);
        const f = r.percent !== undefined ? 1 + r.percent / 100 : undefined;
        if (f !== undefined && f > 0) {
          levers.push({ kind: 'volume', factor: f });
          words.push(`every planned volume at ${(f * 100).toFixed(1)}% of plan`);
        }
        break;
      }
      case 'labour': {
        const r = read(c);
        if (r.percent !== undefined) {
          const f = 1 + r.percent / 100;
          levers.push({ kind: 'labour', factor: f });
          words.push(`every labour rate ${f > 1 ? 'up' : 'down'} ${Math.abs(r.percent)}%`);
        } else if (r.by !== undefined) {
          levers.push({ kind: 'labour-delta', by: r.by });
          words.push(`every labour rate ${r.by > 0 ? 'up' : 'down'} by ${formatINR(Math.abs(r.by))} an hour`);
        }
        break;
      }
      case 'fixed': {
        const to = fixed > 0 ? next(fixed, c) : undefined;
        if (to !== undefined && to >= 0) {
          levers.push({ kind: 'fixed', factor: to / fixed });
          words.push(`fixed costs at ${formatINR(to)} instead of ${formatINR(fixed)}`);
        }
        break;
      }
    }
  }

  const targetProfit = amt(raw.targetProfit) ? raw.targetProfit : undefined;
  if (levers.length === 0 && targetProfit === undefined) return undefined;
  const about = factory.products.find((p) => p.id === raw.product)?.id ?? ctx.productId;
  return {
    levers,
    ...(targetProfit !== undefined ? { targetProfit } : {}),
    ...(about ? { productId: about } : {}),
    label: words.length > 0 ? words.join('; ') : `a planned profit of ${formatINR(targetProfit ?? 0)}`,
  };
}

/** Worth asking the model at all: the question states a number or a hypothetical. */
export function mightBeWhatIf(question: string): boolean {
  const q = normalise(question);
  return /\d/.test(q) || CUE.test(q) || /\b(doubl|halv|target)/.test(q);
}

/* ----------------------------------------------------------------- running */

function scaleFixed(f: Factory, k: number): Factory {
  const scale = <T extends object>(o: T | undefined): T | undefined =>
    o === undefined
      ? undefined
      : (Object.fromEntries(Object.entries(o).map(([key, v]) => [key, typeof v === 'number' && key !== 'targetProfit' ? v * k : v])) as T);
  return {
    ...f,
    overheads: f.overheads.map((o) => ({ ...o, amount: o.amount * k })),
    ...(f.periodCosts ? { periodCosts: scale(f.periodCosts)! } : {}),
    products: f.products.map((p) => (p.periodCosts ? { ...p, periodCosts: scale(p.periodCosts)! } : p)),
  };
}

export function applyWhatIf(factory: Factory, plan: readonly PlanLine[], levers: readonly Lever[]): { factory: Factory; plan: PlanLine[] } {
  let f = factory;
  let p: PlanLine[] = plan.map((l) => ({ ...l }));
  for (const l of levers) {
    switch (l.kind) {
      case 'units':
        p = p.map((x) => (x.productId === l.productId ? { ...x, units: l.to } : x));
        break;
      case 'volume':
        p = p.map((x) => ({ ...x, units: Math.round(x.units * l.factor * 100) / 100 }));
        break;
      case 'price':
        p = p.map((x) => (x.productId === l.productId ? { ...x, sellingPrice: l.to } : x));
        break;
      case 'material':
        f = withMaterialRate(f, l.materialId, l.to);
        break;
      case 'labour':
        f = withLabourRateScaled(f, l.factor);
        break;
      case 'labour-delta':
        f = { ...f, workCentres: f.workCentres.map((w) => ({ ...w, labourRate: Math.max(0, w.labourRate + l.by) })) };
        break;
      case 'overhead':
        f = withOverheadAmount(f, l.overheadId, l.to);
        break;
      case 'fixed':
        f = scaleFixed(f, l.factor);
        break;
    }
  }
  return { factory: f, plan: p };
}

/* ----------------------------------------------------------------- writing */

const inr = (v: number): string => formatINR(v);
const qty = (v: number): string => (Math.round(v * 100) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const pct = (r: number): string => `${(r * 100).toFixed(1)}%`;
const moved = (now: number, then: number, fmt: (v: number) => string): string => {
  const d = then - now;
  if (Math.abs(d) < 0.005) return 'no change';
  return `${fmt(Math.abs(d))} ${d > 0 ? 'higher' : 'lower'}`;
};
/** "up ₹30.00, or 20.0%": the size of a change, both ways a question might put it. */
const by = (now: number, then: number, fmt: (v: number) => string): string => {
  const d = then - now;
  const share = now !== 0 ? `, or ${pct(Math.abs(d / now))}` : '';
  return `${d >= 0 ? 'up' : 'down'} ${fmt(Math.abs(d))}${share}`;
};

/** Each change the scenario makes, from what it is now to what it becomes. */
function changeLines(ctx: BriefContext, base: PlantResult, scen: PlantResult, levers: readonly Lever[]): string[] {
  const { factory } = ctx;
  const out: string[] = [];
  for (const l of levers) {
    switch (l.kind) {
      case 'units': {
        const p = factory.products.find((x) => x.id === l.productId);
        const now = ctx.plan.find((x) => x.productId === l.productId)?.units ?? 0;
        if (p) out.push(`${p.name} planned units: ${qty(now)} now, ${qty(l.to)} in the scenario (${by(now, l.to, qty)}).`);
        break;
      }
      case 'price': {
        const p = factory.products.find((x) => x.id === l.productId);
        if (p?.sellingPrice) out.push(`${p.name} selling price: ${inr(p.sellingPrice)} now, ${inr(l.to)} in the scenario (${by(p.sellingPrice, l.to, inr)}).`);
        break;
      }
      case 'material': {
        const m = factory.materials.find((x) => x.id === l.materialId);
        if (m) out.push(`${m.name} rate: ${inr(m.standardRate)} now, ${inr(l.to)} in the scenario (${by(m.standardRate, l.to, inr)}).`);
        break;
      }
      case 'overhead': {
        const o = factory.overheads.find((x) => x.id === l.overheadId);
        if (o) out.push(`${o.name}: ${inr(o.amount)} now, ${inr(l.to)} in the scenario (${by(o.amount, l.to, inr)}).`);
        break;
      }
      case 'volume':
        out.push(`Every planned volume ${l.factor >= 1 ? 'up' : 'down'} ${pct(Math.abs(l.factor - 1))}.`);
        break;
      case 'labour':
        out.push(`Every labour rate ${l.factor >= 1 ? 'up' : 'down'} ${pct(Math.abs(l.factor - 1))}.`);
        break;
      case 'labour-delta':
        out.push(`Every labour rate ${l.by >= 0 ? 'up' : 'down'} ${inr(Math.abs(l.by))} an hour.`);
        break;
      case 'fixed':
        out.push(`Fixed costs: ${inr(base.fixedCosts.value)} now, ${inr(scen.fixedCosts.value)} in the scenario (${by(base.fixedCosts.value, scen.fixedCosts.value, inr)}).`);
        break;
    }
  }
  return out;
}

/** The scenario against the plan, every figure and every difference worked out. */
export function whatIfSection(ctx: BriefContext, w: WhatIf): BriefSection | undefined {
  let base: PlantResult;
  let scen: PlantResult;
  let applied: { factory: Factory; plan: PlanLine[] };
  try {
    base = runPlant(ctx.factory, [...ctx.plan]);
    applied = applyWhatIf(ctx.factory, ctx.plan, w.levers);
    scen = runPlant(applied.factory, applied.plan);
  } catch (e) {
    return {
      id: 'whatif',
      title: `What if: ${w.label}`,
      lines: [`The engine could not run this scenario: ${e instanceof Error ? e.message : String(e)}`],
      keywords: [],
    };
  }
  const lines: string[] = [];
  const has = w.levers.length > 0;

  if (has) {
    lines.push(
      `This scenario was computed by the engine for this question: ${w.label}, everything else as planned. The whole plant was run again on a copy; the company itself is unchanged. "Now" is the plan as it stands.`,
    );
    lines.push(...changeLines(ctx, base, scen, w.levers));
    for (const sp of scen.products) {
      const bp = base.products.find((x) => x.productId === sp.productId);
      if (!bp) continue;
      const parts: string[] = [];
      if (Math.abs(bp.units - sp.units) > 1e-9) parts.push(`planned units ${qty(bp.units)} now, ${qty(sp.units)} in the scenario`);
      if (Math.abs(bp.sellingPrice.value - sp.sellingPrice.value) > 1e-9)
        parts.push(`selling price ${inr(bp.sellingPrice.value)} now, ${inr(sp.sellingPrice.value)} in the scenario`);
      if (Math.abs(bp.standard.standardCost.value - sp.standard.standardCost.value) > 0.004)
        parts.push(
          `standard cost to make ${inr(bp.standard.standardCost.value)} now, ${inr(sp.standard.standardCost.value)} in the scenario (${moved(bp.standard.standardCost.value, sp.standard.standardCost.value, inr)})`,
        );
      parts.push(
        `contribution ${inr(bp.contributionPerUnit.value)} a piece now, ${inr(sp.contributionPerUnit.value)} in the scenario (${moved(bp.contributionPerUnit.value, sp.contributionPerUnit.value, inr)})`,
      );
      if (bp.sellingPrice.value > 0 && sp.sellingPrice.value > 0)
        parts.push(
          `P/V ratio ${pct(bp.contributionPerUnit.value / bp.sellingPrice.value)} now, ${pct(sp.contributionPerUnit.value / sp.sellingPrice.value)} in the scenario`,
        );
      lines.push(`${sp.productName}: ${parts.join('; ')}.`);
    }

    if (Math.abs(base.revenue.value - scen.revenue.value) > 0.004)
      lines.push(`Planned revenue: ${inr(base.revenue.value)} now, ${inr(scen.revenue.value)} in the scenario (${moved(base.revenue.value, scen.revenue.value, inr)}).`);
    lines.push(
      `Total contribution: ${inr(base.totalContribution.value)} now, ${inr(scen.totalContribution.value)} in the scenario (${moved(base.totalContribution.value, scen.totalContribution.value, inr)}).`,
    );
    if (Math.abs(base.fixedCosts.value - scen.fixedCosts.value) > 0.004)
      lines.push(`Fixed costs: ${inr(base.fixedCosts.value)} now, ${inr(scen.fixedCosts.value)} in the scenario (${moved(base.fixedCosts.value, scen.fixedCosts.value, inr)}).`);
    const dp = scen.profit.value - base.profit.value;
    lines.push(
      `Planned profit: ${inr(base.profit.value)} now, ${inr(scen.profit.value)} in the scenario (${moved(base.profit.value, scen.profit.value, inr)}${base.profit.value !== 0 && Math.abs(dp) > 0.004 ? `, ${pct(Math.abs(dp / base.profit.value))} ${dp > 0 ? 'more' : 'less'}` : ''}).`,
    );
    lines.push(
      `Break-even revenue: ${inr(base.breakEvenRevenue.value)} now, ${inr(scen.breakEvenRevenue.value)} in the scenario (${moved(base.breakEvenRevenue.value, scen.breakEvenRevenue.value, inr)}).`,
    );
    if (base.revenue.value > 0 && scen.revenue.value > 0) {
      // Why break-even moved, so the reason is the engine's and not a guess.
      const pv = (p: PlantResult): number => p.totalContribution.value / p.revenue.value;
      const pv2 = (r: number): string => `${(r * 100).toFixed(2)}%`;
      const fixedSame = Math.abs(base.fixedCosts.value - scen.fixedCosts.value) < 0.005;
      const pvSame = Math.abs(pv(base) - pv(scen)) < 0.00005;
      // When no price or variable cost moved, a change in the ratio is the mix
      // alone: name the product the mix moves towards and away from.
      const unitTermsSame = scen.products.every((sp) => {
        const bp = base.products.find((x) => x.productId === sp.productId);
        return bp && Math.abs(bp.sellingPrice.value - sp.sellingPrice.value) < 0.005 && Math.abs(bp.contributionPerUnit.value - sp.contributionPerUnit.value) < 0.005;
      });
      const share = (p: PlantResult, id: string): number => {
        const x = p.products.find((y) => y.productId === id);
        return x ? (x.units * x.sellingPrice.value) / p.revenue.value : 0;
      };
      const shifts = scen.products.map((sp) => ({ p: sp, d: share(scen, sp.productId) - share(base, sp.productId) })).sort((a, b) => b.d - a.d);
      const towards = shifts[0]?.p;
      const away = shifts[shifts.length - 1]?.p;
      const pvOf = (x: PlantResult['products'][number]): string => (x.sellingPrice.value > 0 ? pct(x.contributionPerUnit.value / x.sellingPrice.value) : '');
      const mix =
        unitTermsSame && towards && away && towards !== away
          ? ` No price or variable cost changes, so this is the mix alone: revenue moves towards ${towards.productName} (P/V ${pvOf(towards)}) and away from ${away.productName} (P/V ${pvOf(away)}).`
          : '';
      const rises = pv(scen) > pv(base);
      const cause = fixedSame && !pvSame
        ? ` Fixed costs are unchanged, so break-even revenue ${rises ? 'falls' : 'rises'} only because the weighted P/V ratio ${rises ? 'rises' : 'falls'}.${mix}`
        : !fixedSame && pvSame
          ? ' The weighted P/V ratio is unchanged, so break-even revenue moves only with fixed costs.'
          : '';
      lines.push(
        `Break-even revenue is fixed costs divided by the weighted P/V ratio (total contribution ÷ revenue): ${pv2(pv(base))} now, ${pv2(pv(scen))} in the scenario.${cause}`,
      );
    }
    for (const sp of scen.products) {
      const b = base.breakEvenByProduct.get(sp.productId)?.value;
      const s = scen.breakEvenByProduct.get(sp.productId)?.value;
      const bp = base.products.find((x) => x.productId === sp.productId);
      if (b === undefined || s === undefined || !bp) continue;
      lines.push(
        `${sp.productName} break-even: ${qty(b)} units (${qty(Math.ceil(b - 1e-9))} whole) now, ${qty(s)} units (${qty(Math.ceil(s - 1e-9))} whole) in the scenario; margin of safety ${qty(bp.units - b)} units now, ${qty(sp.units - s)} units in the scenario.`,
      );
    }
    const mosShare = (p: PlantResult): string => (p.revenue.value > 0 ? `, ${pct(p.marginOfSafety.value / p.revenue.value)} of revenue` : '');
    lines.push(
      `Margin of safety: ${inr(base.marginOfSafety.value)}${mosShare(base)} now, ${inr(scen.marginOfSafety.value)}${mosShare(scen)} in the scenario (${moved(base.marginOfSafety.value, scen.marginOfSafety.value, inr)}).`,
    );
    for (const sl of scen.loads) {
      const bl = base.loads.find((x) => x.departmentId === sl.departmentId);
      if (!bl || Math.abs(bl.plannedHours.value - sl.plannedHours.value) < 1e-9) continue;
      lines.push(
        `${sl.departmentName} would need ${qty(sl.plannedHours.value)} hours against ${qty(sl.budgetedHours.value)} budgeted (now ${qty(bl.plannedHours.value)}): ${pct(sl.utilisation.value)} of capacity, ${sl.overloaded ? `over capacity by ${qty(sl.plannedHours.value - sl.budgetedHours.value)} hours, so the plan cannot be made as it stands` : 'within capacity'}.`,
      );
    }
    const ab = scen.absorption;
    if (ab.verdict !== base.absorption.verdict || Math.abs(ab.difference.value - base.absorption.difference.value) > 0.004) {
      // A remainder this small is the hourly rates rounding, not a volume
      // effect: the rates are worked out again from the scenario's own
      // overheads, so a change in overheads alone moves the rates with it.
      const rounding = Math.abs(ab.difference.value) <= Math.max(10, 0.001 * ab.incurred.value);
      lines.push(
        ab.verdict === 'exact'
          ? `Overhead absorbed would equal overhead incurred (${inr(ab.incurred.value)}).`
          : rounding
            ? `Overhead absorbed would match overhead incurred (${inr(ab.incurred.value)}) apart from ${inr(Math.abs(ab.difference.value))} of rounding in the hourly rates, which are worked out again from the scenario's own overheads and budgeted hours.`
            : `Overhead would be ${ab.verdict} by ${inr(Math.abs(ab.difference.value))}: ${inr(ab.absorbed.value)} absorbed against ${inr(ab.incurred.value)} incurred, because the absorption rates are set on budgeted hours and the scenario works a different number of hours. This is already inside the planned profit above, which is worked on contribution after the whole of the fixed costs; it is not a further loss, only how much the standard cost sheets would ${ab.verdict === 'under-absorbed' ? 'under' : 'over'}-recover.`,
      );
    }
  }

  /* A target profit: what it takes, at the mix, for one product, or by price. */
  if (w.targetProfit !== undefined) {
    const p = has ? scen : base;
    const T = w.targetProfit;
    const need = p.fixedCosts.value + T;
    const where = has ? ' in the scenario' : '';
    const focus = p.products.find((x) => x.productId === (w.productId ?? ctx.productId)) ?? p.products[0];
    // The direct answer to "how many X for a profit of T" first.
    if (focus && focus.contributionPerUnit.value > 0) {
      const others = p.totalContribution.value - focus.totalContribution.value;
      const n = (need - others) / focus.contributionPerUnit.value;
      const rest = p.products.length > 1 ? `, the other products kept at their planned volumes` : '';
      lines.push(
        n > 0
          ? `${focus.productName} units needed for a planned profit of ${inr(T)}${where}${rest}: ${qty(n)} (${qty(Math.ceil(n - 1e-9))} whole units), against ${qty(focus.units)} planned. Working: fixed costs ${inr(p.fixedCosts.value)} plus profit ${inr(T)} is ${inr(need)} of contribution to earn${p.products.length > 1 ? `; the other products earn ${inr(others)} of it, leaving ${inr(need - others)}` : ''}, at ${inr(focus.contributionPerUnit.value)} a ${focus.productName}.`
          : `${focus.productName} need not be made at all for a planned profit of ${inr(T)}${where}: the other products at their planned volumes already contribute ${inr(others)}, more than fixed costs of ${inr(p.fixedCosts.value)} plus the profit.`,
      );
    }
    lines.push(
      `To earn a planned profit of ${inr(T)}${where}, contribution must cover fixed costs of ${inr(p.fixedCosts.value)} plus ${inr(T)}: ${inr(need)}, against ${inr(p.totalContribution.value)} planned.`,
    );
    if (p.totalContribution.value > 0 && p.products.length > 1) {
      const k = need / p.totalContribution.value;
      lines.push(
        `Alternatively, keeping the planned mix, every volume must be ${pct(k)} of plan: ${p.products.map((x) => `${x.productName} ${qty(x.units * k)} units (${qty(Math.ceil(x.units * k - 1e-9))} whole)`).join(', ')}, revenue ${inr(p.revenue.value * k)}.`,
      );
    }
    if (focus && focus.units > 0) {
      const price = focus.sellingPrice.value + (T - p.profit.value) / focus.units;
      lines.push(
        `At the planned volumes, the same profit needs ${focus.productName} to sell at ${inr(price)} instead of ${inr(focus.sellingPrice.value)}, other prices unchanged.`,
      );
    }
  }

  return {
    id: 'whatif',
    title: `What if: ${w.label}`,
    lines,
    keywords: [],
  };
}

/* ---------------------------------------------------------------- insights */

/** Patterns across the company, each worked out by running the engine on a copy. */
export function insightSection(ctx: BriefContext): BriefSection | undefined {
  let base: PlantResult;
  try {
    base = runPlant(ctx.factory, [...ctx.plan]);
  } catch {
    return undefined;
  }
  if (base.products.length === 0) return undefined;
  const run = (levers: Lever[]): PlantResult | undefined => {
    try {
      const a = applyWhatIf(ctx.factory, ctx.plan, levers);
      return runPlant(a.factory, a.plan);
    } catch {
      return undefined;
    }
  };
  const lines: string[] = [];

  /* 1. Which lever matters most: a 10% adverse move in each, one at a time. */
  const used = new Set(ctx.factory.products.flatMap((p) => p.bom.map((b) => b.materialId)));
  const tests: Array<{ what: string; levers: Lever[] }> = [
    ...base.products.map((p) => ({ what: `${p.productName} selling price`, levers: [{ kind: 'price', productId: p.productId, to: p.sellingPrice.value * 0.9 } as Lever] })),
    { what: 'sales volume, every product', levers: [{ kind: 'volume', factor: 0.9 }] },
    ...ctx.factory.materials
      .filter((m) => used.has(m.id))
      .map((m) => ({ what: `${m.name} rate`, levers: [{ kind: 'material', materialId: m.id, to: m.standardRate * 1.1 } as Lever] })),
    { what: 'labour rates', levers: [{ kind: 'labour', factor: 1.1 }] },
    { what: 'fixed costs', levers: [{ kind: 'fixed', factor: 1.1 }] },
  ];
  const hits = tests
    .map((t) => ({ what: t.what, loss: base.profit.value - (run(t.levers)?.profit.value ?? base.profit.value) }))
    .filter((h) => h.loss > 0.004)
    .sort((a, b) => b.loss - a.loss);
  if (hits.length > 0) {
    // One line, most sensitive first, so whoever reads it -- the model, the
    // engine's own answer, the trail -- gets the whole ranking or none of it.
    const share = (loss: number): string => (base.profit.value > 0 ? ` (${pct(loss / base.profit.value)})` : '');
    const top = hits[0]!;
    lines.push(
      `Planned profit of ${inr(base.profit.value)} is most sensitive to ${top.what}: a 10% adverse move in it alone takes ${inr(top.loss)}${share(top.loss)} off profit. The engine moved one lever at a time by 10% against the company (prices and volume down, costs up), everything else as planned; profit falls by ${hits.map((h) => `${inr(h.loss)}${share(h.loss)} for ${h.what}`).join(', ')}. The least sensitive is ${hits[hits.length - 1]!.what}.`,
    );
  }

  /* 2. How far break-even travels. */
  const priceCut = run(base.products.map((p) => ({ kind: 'price', productId: p.productId, to: p.sellingPrice.value * 0.9 }) as Lever));
  const fixedUp = run([{ kind: 'fixed', factor: 1.1 }]);
  const varUp = run([
    ...ctx.factory.materials.map((m) => ({ kind: 'material', materialId: m.id, to: m.standardRate * 1.1 }) as Lever),
    { kind: 'labour', factor: 1.1 },
  ]);
  const be = (p: PlantResult | undefined): string => (p ? inr(p.breakEvenRevenue.value) : 'not computable');
  lines.push(
    `Break-even revenue is ${inr(base.breakEvenRevenue.value)} now. A 10% cut in every selling price moves it to ${be(priceCut)}; 10% higher fixed costs move it to ${be(fixedUp)}; 10% higher material and labour rates move it to ${be(varUp)}.`,
  );

  /* 3. Operating leverage. */
  if (base.profit.value > 0) {
    const dol = base.totalContribution.value / base.profit.value;
    lines.push(
      `Operating leverage: contribution of ${inr(base.totalContribution.value)} is ${dol.toFixed(2)} times planned profit of ${inr(base.profit.value)}, so each 1% change in volume at the planned mix moves profit by ${dol.toFixed(2)}%.`,
    );
  }

  /* 4. Products side by side. */
  if (base.products.length > 1) {
    const byCont = [...base.products].sort((a, b) => b.contributionPerUnit.value - a.contributionPerUnit.value);
    const best = byCont[0]!;
    const next = byCont[1]!;
    const pv = (p: (typeof base.products)[number]): string => (p.sellingPrice.value > 0 ? pct(p.contributionPerUnit.value / p.sellingPrice.value) : 'n/a');
    lines.push(
      `${best.productName} earns ${inr(best.contributionPerUnit.value)} of contribution a piece, ${inr(best.contributionPerUnit.value - next.contributionPerUnit.value)} more than ${next.productName} (${inr(next.contributionPerUnit.value)}); P/V ratios ${pv(best)} and ${pv(next)}. Of total contribution, ${best.productName} brings ${pct(best.totalContribution.value / base.totalContribution.value)}.`,
    );
  }

  /* 5. What the variances have in common. */
  const reports = (ctx.factory.actuals ?? []).flatMap((a) => {
    try {
      return [varianceReport(ctx.factory, a)];
    } catch {
      return [];
    }
  });
  if (reports.length > 0) {
    const adverse = reports.flatMap((r) => r.ranked.filter((v) => v.verdict === 'A'));
    const total = adverse.reduce((s, v) => s + v.figure.value, 0);
    const byKind = new Map<string, number>();
    for (const v of adverse) byKind.set(v.kind, (byKind.get(v.kind) ?? 0) + v.figure.value);
    const kinds = [...byKind.entries()].sort((a, b) => b[1] - a[1]);
    if (total > 0 && kinds.length > 0) {
      const name = (k: string): string => k.replace('-', ' ') + ' variances';
      lines.push(
        `The variance pattern across ${reports.length === 1 ? 'the product' : `all ${reports.length} products`}: adverse variances total ${inr(total)}, of which ${kinds.map(([k, v]) => `${name(k)} ${inr(v)} (${pct(v / total)})`).join(', ')}.`,
      );
    }
    const worst = reports.map((r) => ({ product: r.productName, v: r.ranked.find((x) => x.verdict === 'A') })).filter((x) => x.v);
    if (worst.length > 1 && worst.every((x) => x.v!.label === worst[0]!.v!.label)) {
      lines.push(
        `The same pattern in every product, a shared trend: the largest adverse cause everywhere is ${worst[0]!.v!.label.toLowerCase()} (${worst.map((x) => `${x.product} ${inr(x.v!.figure.value)}`).join(', ')}). A cause shared across products points to purchasing or rates set for the whole plant, not to one shop floor.`,
      );
    } else if (worst.length > 0) {
      lines.push(`The variance pattern differs by product; largest adverse cause: ${worst.map((x) => `${x.product}, ${x.v!.label.toLowerCase()} ${inr(x.v!.figure.value)}`).join('; ')}.`);
    }
  }

  return {
    id: 'insights',
    title: 'Insights: sensitivity, break-even movement and patterns',
    lines,
    keywords: [
      'insight', 'trend', 'pattern', 'sensitiv', 'lever', 'risk', 'most', 'drive', 'analysis', 'analys', 'analyz',
      'strategy', 'improve', 'recommend', 'focus', 'impact', 'vulnerable', 'depend', 'compare', 'which product',
      'better', 'worse', 'leverage', 'matters', 'priority', 'advice', 'suggest', 'what if', 'shift', 'common',
      'overall', 'summary', 'summar', 'health', 'performance', 'opportunit',
    ],
  };
}
