/**
 * Money and rounding.
 *
 * Every figure in this engine is a plain `number` of rupees, rounded to two
 * decimals at each published step. Cost accounting is not float-sensitive at
 * the scale of a single plant, but rounding *when* a figure is published (and
 * not before) is what makes our output match a textbook answer exactly.
 */

/** Round to `dp` decimal places, half away from zero (the convention a ledger uses). */
export function round(value: number, dp = 2): number {
  if (!Number.isFinite(value)) return value;
  const f = 10 ** dp;
  const scaled = value * f;
  // Nudge past the binary-representation gap before rounding, so 1.005 -> 1.01.
  const nudged = scaled >= 0 ? scaled + Number.EPSILON * Math.abs(scaled) : scaled - Number.EPSILON * Math.abs(scaled);
  return (nudged >= 0 ? Math.round(nudged) : -Math.round(-nudged)) / f;
}

/** Round to whole rupees. */
export const rupees = (value: number): number => round(value, 0);

/**
 * Indian digit grouping: 10,85,000 — not 1,085,000.
 * Sir's cost sheets are written this way and so are ours.
 */
export function formatINR(value: number, opts: { dp?: number; symbol?: boolean } = {}): string {
  const { dp = 2, symbol = true } = opts;
  const negative = value < 0;
  const fixed = Math.abs(round(value, dp)).toFixed(dp);
  const parts = fixed.split('.');
  const whole = parts[0] ?? '0';
  const frac = parts[1];

  let grouped: string;
  if (whole.length <= 3) {
    grouped = whole;
  } else {
    const last3 = whole.slice(-3);
    const rest = whole.slice(0, -3);
    grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3;
  }

  const body = frac === undefined ? grouped : `${grouped}.${frac}`;
  return `${negative ? '-' : ''}${symbol ? '\u20B9' : ''}${body}`;
}

/** Format a quantity with its unit, e.g. "10 kg", "1.5 hrs". */
export function formatQty(value: number, unit: string, dp = 2): string {
  const n = round(value, dp);
  const text = Number.isInteger(n) ? String(n) : n.toFixed(dp).replace(/\.?0+$/, '');
  return `${text} ${unit}`;
}

/** Percentage with one decimal, e.g. "66.7%". */
export function formatPct(ratio: number, dp = 1): string {
  return `${round(ratio * 100, dp).toFixed(dp)}%`;
}

/** Divide, returning 0 rather than Infinity when the denominator is zero. */
export function safeDiv(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}
