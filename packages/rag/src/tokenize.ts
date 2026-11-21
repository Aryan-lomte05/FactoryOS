/**
 * Tokenisation, for a corpus that is almost entirely cost accounting.
 *
 * A general-purpose tokeniser does badly here for three reasons, and all three
 * are fixable with domain knowledge rather than with a bigger model:
 *
 *   1. The vocabulary is dense with abbreviations that never co-occur with
 *      their expansions. A slide says "BEP"; the question says "break even".
 *      Nothing matches unless one is rewritten into the other.
 *
 *   2. The figures matter. "10,85,000" and "1085000" and "₹10,85,000" are the
 *      same number, and someone asking about it will type any of the three.
 *
 *   3. Half the useful terms are two words long - "margin of safety", "prime
 *      cost", "work in progress" - and scoring them as independent unigrams
 *      loses exactly the thing that made them specific.
 *
 * This module handles the first two. Bigrams handle the third, in search.ts.
 */

/** Words that carry no signal in a corpus about one subject. */
const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'of', 'to', 'in', 'on', 'at', 'by',
  'for', 'with', 'from', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'it', 'its',
  'this', 'that', 'these', 'those', 'which', 'what', 'who', 'whom', 'how', 'why', 'when', 'where',
  'do', 'does', 'did', 'done', 'can', 'could', 'will', 'would', 'shall', 'should', 'may', 'might',
  'must', 'have', 'has', 'had', 'i', 'you', 'we', 'they', 'he', 'she', 'me', 'us', 'them', 'my',
  'our', 'your', 'their', 'there', 'here', 'all', 'any', 'each', 'some', 'such', 'no', 'not',
  'only', 'own', 'same', 'so', 'than', 'too', 'very', 'just', 'also', 'into', 'over', 'under',
  'about', 'between', 'during', 'before', 'after', 'above', 'below', 'up', 'down', 'out', 'off',
  'again', 'further', 'once', 'because', 'while', 'until', 'both', 'few', 'more', 'most', 'other',
  'please', 'explain', 'tell', 'give', 'show', 'mean', 'means',
]);

/**
 * Abbreviation and synonym expansion.
 *
 * Each key is rewritten to the tokens on the right *in addition to* itself, so
 * a question about "BEP" reaches a slide that only ever writes "break even
 * point", and vice versa. Deliberately one-directional pairs are listed both
 * ways where both forms appear in the corpus.
 */
const EXPANSIONS: Readonly<Record<string, readonly string[]>> = {
  // cost accounting
  oh: ['overhead'],
  overheads: ['overhead'],
  bep: ['break', 'even', 'point'],
  breakeven: ['break', 'even'],
  mos: ['margin', 'safety'],
  pv: ['profit', 'volume', 'contribution'],
  wip: ['work', 'progress'],
  cogs: ['cost', 'goods', 'sold'],
  fg: ['finished', 'goods'],
  rm: ['raw', 'material'],
  bom: ['bill', 'material'],
  uom: ['unit', 'measure'],
  oar: ['overhead', 'absorption', 'rate'],
  muv: ['material', 'usage', 'variance'],
  mpv: ['material', 'price', 'variance'],
  lev: ['labour', 'efficiency', 'variance'],
  lrv: ['labour', 'rate', 'variance'],
  ebq: ['economic', 'batch', 'quantity'],
  eoq: ['economic', 'order', 'quantity'],
  // financial accounting
  pl: ['profit', 'loss'],
  bs: ['balance', 'sheet'],
  roe: ['return', 'equity'],
  roce: ['return', 'capital', 'employed'],
  pe: ['price', 'earnings'],
  wdv: ['written', 'down', 'value'],
  ebit: ['earnings', 'before', 'interest', 'tax'],
  gaap: ['accounting', 'principles'],
  // spelling and voice
  labor: ['labour'],
  labour: ['labor'],
  favorable: ['favourable'],
  favourable: ['favorable'],
  apportion: ['apportionment'],
  apportionment: ['apportion'],
  allocate: ['allocation'],
  allocation: ['allocate'],
  absorb: ['absorption'],
  absorption: ['absorb'],
  reapportionment: ['reapportion', 'apportionment'],
  marginal: ['variable'],
  adverse: ['unfavourable'],
};

/**
 * Light suffix stripping.
 *
 * A full Porter stemmer would also conflate "costing" with "cost", which is
 * wrong here - costing is a named technique, not the gerund of a verb. This
 * does the plural and a couple of safe endings and stops.
 */
function stem(word: string): string {
  if (word.length <= 4) return word;
  if (word.endsWith('ies') && word.length > 5) return `${word.slice(0, -3)}y`;
  if (word.endsWith('sses')) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us')) return word.slice(0, -1);
  return word;
}

/**
 * Normalise a number the way a reader would say it.
 *
 * "₹10,85,000" and "1085000" and "10,85,000" all become "1085000", so a
 * question quoting a figure off a slide finds that slide.
 */
function normaliseNumber(raw: string): string | null {
  const digits = raw.replace(/[,₹\s]/g, '');
  if (!/^\d+(\.\d+)?$/.test(digits)) return null;
  // Drop a trailing ".00": slides write both 2300 and 2,300.00 for one figure.
  return digits.replace(/\.0+$/, '');
}

/** Split text into normalised, expanded, stemmed terms. */
export function tokenize(text: string): string[] {
  const out: string[] = [];

  // Keep digits, commas and the rupee sign together so figures survive to
  // normaliseNumber() instead of being split at every comma.
  const raw = text.toLowerCase().match(/[₹]?\d[\d,]*\.?\d*|[a-z]+/g) ?? [];

  for (const piece of raw) {
    const num = normaliseNumber(piece);
    if (num !== null) {
      if (num.length >= 2) out.push(num);
      continue;
    }

    if (piece.length < 2) continue;

    const expansions = EXPANSIONS[piece];
    if (expansions) {
      out.push(piece);
      for (const e of expansions) if (!STOPWORDS.has(e)) out.push(stem(e));
      continue;
    }

    if (STOPWORDS.has(piece)) continue;
    out.push(stem(piece));
  }

  return out;
}

/** Adjacent term pairs, used to reward a phrase match over two loose words. */
export function bigrams(terms: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i + 1 < terms.length; i++) out.push(`${terms[i]} ${terms[i + 1]}`);
  return out;
}

export { STOPWORDS, EXPANSIONS };
