/**
 * The trail: how Foreman got from the question to the answer.
 *
 * Not a model's self-report. Every step here is something the code did and
 * can show: the words it read in the question, the parts of the company it
 * scored and why, the slides it considered and the ones it threw away, what
 * it sent to the model, and -- for every figure in the reply -- the exact
 * line of the engine's brief that figure was copied from.
 *
 * So the reader can follow the reasoning to its source: a figure in the
 * answer opens to "Cost sheet: Direct materials: standard ₹8,50,000.00 ...",
 * which is a line the engine wrote from the factory a moment ago.
 */

import { tokenize, type Hit } from '@factoryos/rag';
import type { BriefSection } from './brief.js';
import { figureMatches, figuresIn, normaliseNumber, extractNumbers } from './verify.js';

/* ----------------------------------------------------------------- shapes */

export interface SectionScore {
  readonly id: string;
  readonly title: string;
  /** The phrases in the question that pointed at this part of the company. */
  readonly matched: readonly string[];
  readonly lines: number;
  /** Sent to the model. */
  readonly used: boolean;
  /** Why it was sent, or why not. */
  readonly why: string;
}

export interface SlideConsidered {
  readonly cite: string;
  readonly heading: string;
  /** Which of the question's words this slide contains. */
  readonly matched: readonly string[];
  /** Share of the question's words it covers, 0 to 1. */
  readonly coverage: number;
  readonly used: boolean;
  readonly why: string;
}

/** Where one figure in the answer came from. */
export interface FigureSource {
  /** As the answer wrote it. */
  readonly figure: string;
  /** "company" (the engine's brief), "course" (a slide), or "none" (unsupported). */
  readonly from: 'company' | 'course' | 'none';
  /** The section of the brief, or the slide's citation. */
  readonly where?: string;
  /** The line it was copied from, in full. */
  readonly line?: string;
}

export interface Attempt {
  readonly n: number;
  readonly provider: string;
  readonly model?: string;
  readonly ms: number;
  /** How many figures this draft stated, and which the check rejected. */
  readonly figures: number;
  readonly rejected: readonly string[];
  readonly outcome: 'accepted' | 'rejected' | 'failed';
  readonly note?: string;
}

export interface Trail {
  /** 1. reading the question */
  readonly question: {
    readonly words: readonly string[];
    readonly kind: 'about the company' | 'about the subject';
    readonly product?: string;
    readonly followsUp?: string;
    /** A what-if the question asked, run by the engine on a copy of the factory. */
    readonly scenario?: string;
  };
  /** 2. the company, as the engine sees it now */
  readonly company: {
    readonly fingerprint: string;
    readonly sections: readonly SectionScore[];
    readonly chars: number;
  };
  /** 3. the course */
  readonly course: {
    readonly searched: boolean;
    readonly slides: readonly SlideConsidered[];
  };
  /** 4. the model, and each draft it wrote */
  readonly attempts: readonly Attempt[];
  /** 5. every figure in the answer shown, traced to its line */
  readonly figures: readonly FigureSource[];
  /** 6. how the answer was settled */
  readonly outcome: string;
}

/* ---------------------------------------------------------------- scoring */

/** Each section of the brief, with the question's phrases that point at it. */
export function scoreSections(
  all: readonly BriefSection[],
  chosen: readonly BriefSection[],
  question: string,
): SectionScore[] {
  const q = question.toLowerCase();
  const used = new Set(chosen.map((s) => s.id));
  return all.map((s) => {
    const matched = s.keywords.filter((k) => q.includes(k));
    const isUsed = used.has(s.id);
    const why = !isUsed
      ? matched.length > 0
        ? `The question mentions ${matched.slice(0, 4).map((m) => `“${m}”`).join(', ')}, but closer matches filled the model’s budget first.`
        : 'Left out to keep the brief within the model’s budget; nothing in the question pointed here.'
      : s.id === 'glance'
        ? 'Always sent first: the headline figures every answer may need.'
        : s.id === 'overview'
          ? 'Always sent: who the company is and what it makes.'
          : matched.length > 0
            ? `The question mentions ${matched.slice(0, 4).map((m) => `“${m}”`).join(', ')}.`
            : 'Nothing in the question pointed here; sent as background because there was room.';
    return { id: s.id, title: s.title, matched, lines: s.lines.length, used: isUsed, why };
  });
}

/** Every slide BM25 offered, and whether it cleared the coverage gate. */
export function considerSlides(question: string, offered: readonly Hit[], used: readonly Hit[]): SlideConsidered[] {
  const terms = new Set(tokenize(question));
  const usedIds = new Set(used.map((h) => h.chunk.id));
  return offered.map((h) => {
    const matched = h.matched.filter((t) => terms.has(t));
    const coverage = terms.size > 0 ? matched.length / terms.size : 0;
    const isUsed = usedIds.has(h.chunk.id);
    const why = isUsed
      ? `Covers ${Math.round(coverage * 100)}% of the question’s words, so it may be cited.`
      : coverage < 0.5 || matched.length < 2
        ? `Covers only ${Math.round(coverage * 100)}% of the question’s words (${matched.length} of ${terms.size}); a weak match is not a source.`
        : 'Cleared the bar, but a better slide was used instead.';
    return { cite: h.chunk.cite, heading: h.chunk.heading, matched, coverage, used: isUsed, why };
  });
}

/* ------------------------------------------------------------- provenance */

/**
 * For every figure in the answer, the line it was copied from.
 *
 * The company is searched first, line by line, because a figure that is in
 * both the brief and a slide is the company's figure. A slide match is
 * reported as course material, never as a fact about this company.
 *
 * When the question names one product, that product's lines are searched
 * before the rest and another product's lines last: ₹200 in an answer about
 * the table is the table's overhead, even if the bench's line has ₹200 too.
 */
export function traceFigures(
  answer: string,
  sections: readonly BriefSection[],
  slides: readonly Hit[],
  products: { readonly named?: string; readonly all?: ReadonlyArray<{ readonly id: string; readonly name: string }> } = {},
): FigureSource[] {
  const all = products.all ?? [];
  const named = all.find((p) => p.id === products.named);
  const others = all.filter((p) => p !== named);
  /** 0: about the named product; 1: about no product in particular; 2: about another. */
  const rank = (s: BriefSection, line: string): number => {
    if (!named) return 1;
    if (s.productId === named.id || line.includes(named.name)) return 0;
    if ((s.productId && s.productId !== named.id) || others.some((o) => line.includes(o.name))) return 2;
    return 1;
  };
  const company: Array<{ rank: number; line: string; where: string }> = [];
  for (const s of sections) for (const line of s.lines) company.push({ rank: rank(s, line), line, where: s.title });
  company.sort((a, b) => a.rank - b.rank); // stable: brief order within a rank

  const lines: Array<{ from: 'company' | 'course'; where: string; line: string; figs: Set<string> }> = [];
  for (const c of company) lines.push({ from: 'company', where: c.where, line: c.line, figs: withRounding(c.line) });
  for (const h of slides) {
    for (const line of h.chunk.text.split('\n')) {
      if (line.trim()) lines.push({ from: 'course', where: h.chunk.cite, line: line.trim(), figs: withRounding(line) });
    }
  }

  const seen = new Set<string>();
  const out: FigureSource[] = [];
  for (const f of figuresIn(answer)) {
    if (seen.has(f.norm)) continue;
    seen.add(f.norm);
    const hit = lines.find((l) => figureMatches(f.norm, l.figs));
    out.push(
      hit
        ? { figure: f.raw, from: hit.from, where: hit.where, line: hit.line }
        : { figure: f.raw, from: 'none' },
    );
  }
  return out;
}

function withRounding(text: string): Set<string> {
  const s = new Set(extractNumbers(text));
  for (const n of [...s]) if (n.includes('.')) s.add(String(Math.round(Number(n))));
  return s;
}

/** The words the question was read as, for step 1. */
export function questionWords(question: string): string[] {
  return [...new Set(tokenize(question))];
}

export { normaliseNumber };
