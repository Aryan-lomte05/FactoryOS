/**
 * Every number in an answer is checked before anyone sees it.
 *
 * The prompt tells the model to quote figures and not compute them, and a
 * prompt is a request, not a guarantee. This is the guarantee: each figure in
 * the reply must appear in the material the model was given -- the company
 * brief or a cited slide -- or the reply is not shown as written.
 *
 * What counts as a figure. Money, decimals, percentages and any number of 10
 * or more. Small whole numbers are left alone: "two departments" or "step 4"
 * are words, and flagging them would reject correct prose. Citations are
 * stripped first, so "[Module 3, slide 44]" never counts as a claim about the
 * factory.
 */

/** "₹11,75,000.00" → "1175000", "2 000" → "2000", "50.0" → "50". */
export function normaliseNumber(raw: string): string {
  const cleaned = raw
    .replace(/[₹,\s   ]/g, '')
    .replace(/^Rs\.?/i, '');
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return cleaned;
  return cleaned.includes('.') ? cleaned.replace(/0+$/, '').replace(/\.$/, '') : cleaned;
}

/**
 * Pull the figures out of a passage.
 *
 * Indian grouping (10,85,000), western grouping (1,085,000), and the thin
 * spaces gpt-oss likes to put inside numbers ("2 000") are all read as one
 * number rather than as several.
 */
export interface FigureToken {
  /** As written in the text, e.g. "₹1,700.00". */
  readonly raw: string;
  /** Normalised for comparison, e.g. "1700". */
  readonly norm: string;
}

/** The figures in a passage, each as written and as compared. */
export function figuresIn(text: string): FigureToken[] {
  const withoutCitations = text
    .replace(/\[[^\]]{0,80}\]/g, ' ')
    .replace(/【[^】]{0,80}】/g, ' ')
    // "slide 44", "Module 3", "step 4", "Tutorial 9", "slides 19 to 21" and
    // "M3 s47-48" written in prose are references, not claims about the
    // factory. A model writing "as slide 44 shows" once had its whole answer
    // rejected for stating the figure 44.
    .replace(/\b(?:slides?|modules?|tutorials?|steps?|chapters?)\s*\d+(?:\s*(?:[-–,&]|and|to)\s*\d+)*/gi, ' ')
    .replace(/\bM\d+\s*s\d+(?:\s*[-–]\s*\d+)?/gi, ' ');
  const pattern = /(?:₹|Rs\.?\s?)?\d{1,3}(?:[,    ]\d{2,3})+(?:\.\d+)?|(?:₹|Rs\.?\s?)?\d+(?:\.\d+)?%?/g;
  const out: FigureToken[] = [];
  for (const m of withoutCitations.matchAll(pattern)) {
    const token = m[0];
    const isMoney = /₹|Rs/i.test(token);
    const isPct = token.endsWith('%');
    const n = normaliseNumber(token.replace('%', ''));
    if (!/^\d+(\.\d+)?$/.test(n)) continue;
    const value = Number(n);
    const hasDecimal = n.includes('.');
    // Small whole numbers in prose are words, not claims.
    if (!isMoney && !isPct && !hasDecimal && value < 10) continue;
    out.push({ raw: token.trim(), norm: n });
  }
  return out;
}

export function extractNumbers(text: string): string[] {
  return figuresIn(text).map((f) => f.norm);
}

export interface Grounding {
  /** Every figure in the answer appears in the material it was given. */
  readonly grounded: boolean;
  /** The figures that do not, for the retry prompt and for the UI. */
  readonly ungrounded: readonly string[];
  readonly checked: number;
}

/**
 * Check an answer against the passages it was allowed to use.
 *
 * Both sides are normalised the same way, so "₹2,300.00" in the brief
 * grounds "2,300" in the answer. A value also counts as grounded when it is a
 * rounded form of one in the material (2,300.004 and 2,300), which is how a
 * person would restate it.
 */
/** Does a figure, normalised, stand for one in this set (allowing whole-rupee rounding)? */
export function figureMatches(norm: string, allowed: ReadonlySet<string>): boolean {
  return allowed.has(norm) || allowed.has(String(Math.round(Number(norm))));
}

/** The figures a passage makes available, with whole-rupee forms of decimals. */
export function allowedFigures(material: string): Set<string> {
  const allowed = new Set(extractNumbers(material));
  for (const n of [...allowed]) {
    if (n.includes('.')) allowed.add(String(Math.round(Number(n))));
  }
  return allowed;
}

export function checkGrounding(answer: string, material: string): Grounding {
  const allowed = allowedFigures(material);

  const found = extractNumbers(answer);
  const ungrounded = found.filter((n) => !figureMatches(n, allowed));
  // Distinct figures, so the count agrees with the trail: a figure stated twice is one figure checked.
  return { grounded: ungrounded.length === 0, ungrounded: [...new Set(ungrounded)], checked: new Set(found).size };
}
