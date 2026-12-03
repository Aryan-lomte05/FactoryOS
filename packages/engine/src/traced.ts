/**
 * Traced figures.
 *
 * The product's single law: no number is a dead end. Every figure the engine
 * publishes carries the formula that produced it and references to the figures
 * that fed it, all the way down to a leaf that names its source document --
 * a bill-of-materials line, a routing operation, an overhead ledger entry.
 *
 * Because the engine returns `Traced` and never a bare `number`, an untraceable
 * figure cannot reach the screen. The UI's "click any number" behaviour is not
 * a feature bolted on afterwards; it is a consequence of the type.
 */

import { round, formatINR, formatPct, formatQty } from './money/index.js';

export type Unit =
  | 'INR'
  | 'INR/unit'
  | 'INR/hour'
  | 'INR/kg'
  | 'hours'
  | 'units'
  | 'kg'
  | 'ratio'
  | 'percent'
  | 'count';

/** Where a leaf figure came from, so the UI can link back to the input screen. */
export interface SourceRef {
  readonly kind: 'bom' | 'routing' | 'overhead' | 'actuals' | 'stock' | 'assumption';
  /** Stable id of the record inside that part, e.g. a BOM line id. */
  readonly id: string;
  /** Human label, e.g. "Teak wood - 10 kg @ 150". */
  readonly label?: string;
}

/** Favourable / Adverse marking. Only variances carry this. */
export type Verdict = 'F' | 'A' | 'NIL';

export interface Traced {
  /** The numeric value, already rounded to its published precision. */
  readonly value: number;
  /** What this figure is, in the words a cost sheet would use. */
  readonly label: string;
  readonly unit: Unit;
  /** The formula in symbols, e.g. "Prime cost + Factory overhead". */
  readonly formula?: string;
  /** The figures this was computed from, in formula order. */
  readonly inputs: readonly Traced[];
  /** Set on leaves: the record this value was read from. */
  readonly source?: SourceRef;
  /** Set on variances only. */
  readonly verdict?: Verdict;
  /** A short explanation shown in the trace panel. */
  readonly note?: string;
  /** Which syllabus module and slide this step comes from, for the viva. */
  readonly cite?: string;
}

/* ------------------------------------------------------------------ builders */

export interface LeafOpts {
  readonly source?: SourceRef;
  readonly note?: string;
  readonly cite?: string;
  readonly dp?: number;
}

type Mutable = {
  value: number;
  label: string;
  unit: Unit;
  formula?: string;
  inputs: readonly Traced[];
  source?: SourceRef;
  note?: string;
  cite?: string;
  verdict?: Verdict;
};

/** A figure that was entered, not derived. The bottom of every trace. */
export function leaf(label: string, value: number, unit: Unit, opts: LeafOpts = {}): Traced {
  const t: Mutable = { value: round(value, opts.dp ?? 2), label, unit, inputs: [] };
  if (opts.source !== undefined) t.source = opts.source;
  if (opts.note !== undefined) t.note = opts.note;
  if (opts.cite !== undefined) t.cite = opts.cite;
  return t;
}

export interface CalcOpts extends LeafOpts {
  readonly verdict?: Verdict;
}

/** A derived figure: a value, the formula that made it, and its inputs. */
export function calc(
  label: string,
  value: number,
  unit: Unit,
  formula: string,
  inputs: readonly Traced[],
  opts: CalcOpts = {},
): Traced {
  const t: Mutable = { value: round(value, opts.dp ?? 2), label, unit, formula, inputs };
  if (opts.source !== undefined) t.source = opts.source;
  if (opts.note !== undefined) t.note = opts.note;
  if (opts.cite !== undefined) t.cite = opts.cite;
  if (opts.verdict !== undefined) t.verdict = opts.verdict;
  return t;
}

/* ------------------------------------------------------ arithmetic combinators
 * Each one keeps the operands as inputs, so the trace tree builds itself. */

export function sum(label: string, unit: Unit, parts: readonly Traced[], opts: CalcOpts = {}): Traced {
  const value = parts.reduce((a, p) => a + p.value, 0);
  const formula = parts.length > 0 ? parts.map((p) => p.label).join(' + ') : '0';
  return calc(label, value, unit, formula, parts, opts);
}

export function diff(label: string, unit: Unit, a: Traced, b: Traced, opts: CalcOpts = {}): Traced {
  return calc(label, a.value - b.value, unit, `${a.label} − ${b.label}`, [a, b], opts);
}

export function product(label: string, unit: Unit, a: Traced, b: Traced, opts: CalcOpts = {}): Traced {
  return calc(label, a.value * b.value, unit, `${a.label} × ${b.label}`, [a, b], opts);
}

export function quotient(label: string, unit: Unit, a: Traced, b: Traced, opts: CalcOpts = {}): Traced {
  const value = b.value === 0 ? 0 : a.value / b.value;
  return calc(label, value, unit, `${a.label} ÷ ${b.label}`, [a, b], opts);
}

/* ------------------------------------------------------------------- display */

export function format(t: Traced): string {
  switch (t.unit) {
    case 'INR':
      return formatINR(t.value, { dp: 2 });
    case 'INR/unit':
      return `${formatINR(t.value, { dp: 2 })}/unit`;
    case 'INR/hour':
      return `${formatINR(t.value, { dp: 2 })}/hr`;
    case 'INR/kg':
      return `${formatINR(t.value, { dp: 2 })}/kg`;
    case 'percent':
      return formatPct(t.value);
    case 'ratio':
      return t.value.toFixed(4);
    case 'hours':
      return formatQty(t.value, 'hrs');
    case 'units':
      // Two places, trailing zeros dropped: "500 units", but "90.91 units" for
      // a break-even, which must not be printed as a whole 91.
      return formatQty(t.value, 'units');
    case 'kg':
      return formatQty(t.value, 'kg');
    case 'count':
      return String(round(t.value, 0));
  }
}

/** The figure plus its F/A marking, as a cost sheet would print it. */
export function formatWithVerdict(t: Traced): string {
  const base = format(t);
  if (t.verdict === undefined || t.verdict === 'NIL') return base;
  return `${base} (${t.verdict})`;
}

/* --------------------------------------------------------------- trace walking */

/** Depth-first walk over a trace tree, parents before children. */
export function walk(t: Traced, visit: (node: Traced, depth: number) => void, depth = 0): void {
  visit(t, depth);
  for (const child of t.inputs) walk(child, visit, depth + 1);
}

/** Every leaf under this figure -- i.e. every input it ultimately depends on. */
export function leaves(t: Traced): Traced[] {
  const out: Traced[] = [];
  walk(t, (n) => {
    if (n.inputs.length === 0) out.push(n);
  });
  return out;
}

/** Every distinct source record this figure depends on. Drives "what changes if...". */
export function sources(t: Traced): SourceRef[] {
  const seen = new Map<string, SourceRef>();
  walk(t, (n) => {
    if (n.source) seen.set(`${n.source.kind}:${n.source.id}`, n.source);
  });
  return [...seen.values()];
}

/** True if this figure depends on the given source record. */
export function dependsOn(t: Traced, kind: SourceRef['kind'], id: string): boolean {
  let found = false;
  walk(t, (n) => {
    if (n.source && n.source.kind === kind && n.source.id === id) found = true;
  });
  return found;
}

/** A plain-text derivation, used by Foreman's citations and by the trace panel. */
export function explain(t: Traced, maxDepth = 2): string {
  const lines: string[] = [];
  walk(t, (n, d) => {
    if (d > maxDepth) return;
    const indent = '  '.repeat(d);
    const rhs = n.formula ? ` = ${n.formula}` : '';
    const src = n.source ? `  [${n.source.kind}]` : '';
    lines.push(`${indent}${n.label}: ${formatWithVerdict(n)}${rhs}${src}`);
  });
  return lines.join('\n');
}
