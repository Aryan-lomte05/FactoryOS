/**
 * Retrieval: Okapi BM25, with three domain adjustments.
 *
 * BM25 rather than embeddings, deliberately. Embeddings would mean either a
 * paid API (this has to be free) or downloading a model at runtime (this has
 * to work in a room with no network). BM25 is a few dozen lines, needs no
 * model, runs in under a millisecond over this corpus, and on a 27,000-word
 * single-subject corpus full of exact technical terms it is genuinely the
 * better tool: someone asking about "margin of safety" wants the slide that
 * says "margin of safety", not the one that is semantically nearby.
 *
 * What it cannot do is match a paraphrase with no shared vocabulary. That gap
 * is closed in tokenize.ts by expanding abbreviations and spelling variants,
 * which is where almost all of the real paraphrasing in this domain lives.
 *
 * The three adjustments on top of standard BM25:
 *
 *   heading bonus    a term in the slide's title is worth more than one buried
 *                    in a table of figures
 *   phrase bonus     "margin of safety" as a phrase beats three loose words
 *   kind weighting   lecture slides rank above tutorial question sheets, since
 *                    a tutorial asks the question and a lecture answers it
 */

import { bigrams, tokenize } from './tokenize.js';

export interface Chunk {
  readonly id: string;
  readonly doc_id: string;
  readonly doc_title: string;
  readonly kind: 'module' | 'tutorial' | 'reference';
  readonly module: number | null;
  readonly slide: number | null;
  readonly heading: string;
  readonly text: string;
  readonly cite: string;
}

export interface CorpusFile {
  readonly version: number;
  readonly builtAt: string;
  readonly digest: string;
  readonly documents: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly kind: string;
    readonly module: number | null;
    readonly source: string;
    readonly units: number;
    readonly chunks: number;
  }>;
  readonly chunks: readonly Chunk[];
}

export interface Hit {
  readonly chunk: Chunk;
  readonly score: number;
  /** Which query terms this chunk actually matched, for the UI to highlight. */
  readonly matched: readonly string[];
  /** A short extract centred on the best-matching line. */
  readonly snippet: string;
}

export interface SearchOptions {
  readonly limit?: number;
  /** Restrict to one module, e.g. when a question names it. */
  readonly module?: number;
  readonly kind?: Chunk['kind'];
  /** Drop hits below this fraction of the top score. Keeps noise out. */
  readonly minRelative?: number;
}

/* ------------------------------------------------------------- the index */

interface Posting {
  readonly doc: number;
  readonly tf: number;
}

const K1 = 1.4;
const B = 0.72;

const KIND_WEIGHT: Record<Chunk['kind'], number> = {
  // A lecture slide explains; a tutorial sheet asks. Both are worth having,
  // but when they tie, the explanation is the better answer.
  module: 1.0,
  reference: 0.92,
  tutorial: 0.82,
};

export class SyllabusIndex {
  private readonly chunks: readonly Chunk[];
  private readonly postings = new Map<string, Posting[]>();
  private readonly headingTerms: Array<Set<string>> = [];
  private readonly bigramSets: Array<Set<string>> = [];
  private readonly lengths: number[] = [];
  private avgLength = 0;

  readonly documents: CorpusFile['documents'];
  readonly builtAt: string;
  readonly digest: string;

  constructor(corpus: CorpusFile) {
    this.chunks = corpus.chunks;
    this.documents = corpus.documents;
    this.builtAt = corpus.builtAt;
    this.digest = corpus.digest;

    const frequencies = new Map<string, Map<number, number>>();

    this.chunks.forEach((chunk, i) => {
      const terms = tokenize(`${chunk.heading}\n${chunk.text}`);
      this.lengths[i] = terms.length;

      for (const term of terms) {
        let perDoc = frequencies.get(term);
        if (!perDoc) {
          perDoc = new Map();
          frequencies.set(term, perDoc);
        }
        perDoc.set(i, (perDoc.get(i) ?? 0) + 1);
      }

      this.headingTerms[i] = new Set(tokenize(chunk.heading));
      this.bigramSets[i] = new Set(bigrams(terms));
    });

    for (const [term, perDoc] of frequencies) {
      this.postings.set(
        term,
        [...perDoc.entries()].map(([doc, tf]) => ({ doc, tf })),
      );
    }

    this.avgLength = this.lengths.reduce((a, b) => a + b, 0) / Math.max(1, this.lengths.length);
  }

  get size(): number {
    return this.chunks.length;
  }

  /** Inverse document frequency, the BM25 (Robertson/Sparck Jones) form. */
  private idf(term: string): number {
    const n = this.postings.get(term)?.length ?? 0;
    if (n === 0) return 0;
    const N = this.chunks.length;
    return Math.log(1 + (N - n + 0.5) / (n + 0.5));
  }

  search(query: string, options: SearchOptions = {}): Hit[] {
    const { limit = 6, minRelative = 0.28 } = options;

    const terms = tokenize(query);
    if (terms.length === 0) return [];
    const queryBigrams = new Set(bigrams(terms));
    const unique = [...new Set(terms)];

    const scores = new Map<number, number>();
    const matched = new Map<number, Set<string>>();

    for (const term of unique) {
      const postings = this.postings.get(term);
      if (!postings) continue;
      const idf = this.idf(term);

      for (const { doc, tf } of postings) {
        const length = this.lengths[doc] ?? 1;
        const norm = tf * (K1 + 1) / (tf + K1 * (1 - B + (B * length) / this.avgLength));
        let gain = idf * norm;

        // A term in the slide's own title is a much stronger signal than the
        // same term appearing once inside a table of figures.
        if (this.headingTerms[doc]?.has(term)) gain *= 1.6;

        scores.set(doc, (scores.get(doc) ?? 0) + gain);
        let set = matched.get(doc);
        if (!set) {
          set = new Set();
          matched.set(doc, set);
        }
        set.add(term);
      }
    }

    // Phrase bonus: reward chunks containing the query's adjacent pairs.
    if (queryBigrams.size > 0) {
      for (const [doc, score] of scores) {
        const docBigrams = this.bigramSets[doc];
        if (!docBigrams) continue;
        let hits = 0;
        for (const bg of queryBigrams) if (docBigrams.has(bg)) hits++;
        if (hits > 0) scores.set(doc, score * (1 + 0.42 * (hits / queryBigrams.size)));
      }
    }

    const results: Hit[] = [];
    for (const [doc, raw] of scores) {
      const chunk = this.chunks[doc];
      if (!chunk) continue;
      if (options.module !== undefined && chunk.module !== options.module) continue;
      if (options.kind !== undefined && chunk.kind !== options.kind) continue;

      const hitTerms = [...(matched.get(doc) ?? [])];
      results.push({
        chunk,
        score: raw * KIND_WEIGHT[chunk.kind],
        matched: hitTerms,
        snippet: snippetFor(chunk, hitTerms),
      });
    }

    results.sort((a, b) => b.score - a.score);

    // Cut the long tail relative to the best hit. An absolute threshold would
    // need retuning every time the corpus changed.
    const best = results[0]?.score ?? 0;
    const kept = results.filter((r) => r.score >= best * minRelative);

    return kept.slice(0, limit);
  }

  /** Every chunk of one document, in order. Used by the corpus browser. */
  byDocument(docId: string): Chunk[] {
    return this.chunks.filter((c) => c.doc_id === docId);
  }

  /** The terms the corpus knows, for "did you mean" and for diagnostics. */
  get vocabularySize(): number {
    return this.postings.size;
  }
}

/* ------------------------------------------------------------- snippets */

/**
 * The best line or two of a chunk for the matched terms.
 *
 * Slides are already line-oriented, so the most useful extract is the line
 * with the most query terms in it, plus the one after it for context.
 */
function snippetFor(chunk: Chunk, terms: readonly string[]): string {
  const lines = chunk.text.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length === 0) return chunk.text.slice(0, 280);
  if (terms.length === 0) return lines.slice(0, 3).join(' · ').slice(0, 280);

  const wanted = new Set(terms);
  let bestIndex = 0;
  let bestCount = -1;

  lines.forEach((line, i) => {
    const got = new Set(tokenize(line).filter((t) => wanted.has(t)));
    // Prefer a line that is informative, not just one that is long.
    const count = got.size + (line.length > 24 ? 0.25 : 0);
    if (count > bestCount) {
      bestCount = count;
      bestIndex = i;
    }
  });

  const picked = lines.slice(bestIndex, bestIndex + 2).join(' · ');
  return picked.length > 300 ? `${picked.slice(0, 297)}…` : picked;
}
