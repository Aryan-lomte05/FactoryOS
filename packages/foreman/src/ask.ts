/**
 * One question, one answer, and the checks between them.
 *
 *   1. brief     what is true about this company now, from the engine
 *   2. retrieve  which lecture slides genuinely bear on the question
 *   3. generate  a model writes the answer from those two, nothing else
 *   4. verify    every figure in the answer is looked up in what it was given
 *   5. retry     once, naming the figures it could not support
 *   6. fall back to the brief's own sentences if it still cannot
 *
 * So an answer can be less fluent than hoped, but it cannot carry a number
 * the engine did not produce. The UI says which of these happened.
 */

import { syllabus, tokenize, type Hit } from '@factoryos/rag';
import type { Factory, PlanLine } from '@factoryos/engine';
import { buildBrief, productNamed, renderSections, selectSections, type BriefSection } from './brief.js';
import { mightBeWhatIf, readWhatIf, scenarioFromModel, scenarioPrompt, whatIfSection, type WhatIf } from './whatif.js';
import {
  buildMessages,
  composeOffline,
  generateOnce,
  renderCourse,
  type Message,
  type ProviderName,
  type ProviderSettings,
  type Turn,
} from './providers.js';
import { checkGrounding } from './verify.js';
import {
  considerSlides,
  questionWords,
  scoreSections,
  traceFigures,
  type Attempt,
  type Trail,
} from './trail.js';

export interface Context {
  readonly factory: Factory;
  readonly productId: string | null;
  readonly plan: readonly PlanLine[];
}

export interface Answer {
  readonly question: string;
  readonly text: string;
  readonly provider: ProviderName;
  readonly model?: string;
  readonly ms: number;
  /** The parts of the company brief the answer was written from. */
  readonly sections: readonly string[];
  /** Lecture slides it was given, which it may cite. */
  readonly sources: readonly Hit[];
  /** How many figures in the answer were checked, and whether all passed. */
  readonly checkedFigures: number;
  readonly verified: boolean;
  /** Set when the model's answer could not be shown and the brief was used. */
  readonly fellBack?: { readonly from: ProviderName; readonly reason: string };
  readonly cached?: boolean;
  /** Step by step, how this answer was reached. See trail.ts. */
  readonly trail: Trail;
}

export interface AnswerCache {
  get(key: string): Answer | undefined;
  set(key: string, answer: Answer): void;
}

export interface AskOptions {
  readonly settings: ProviderSettings;
  readonly signal?: AbortSignal;
  readonly history?: readonly Turn[];
  readonly cache?: AnswerCache;
  /** Told what Foreman is doing as it does it, for a live view. */
  readonly onStep?: (step: LiveStep) => void;
}

/** One stage of the work, reported while it happens. */
export interface LiveStep {
  readonly stage: 'read' | 'company' | 'course' | 'model' | 'check' | 'retry' | 'settle';
  readonly text: string;
}

/* ---------------------------------------------------------- course gating */

/**
 * Is this question about the subject rather than about the company?
 *
 * This only decides how many slides to include. It no longer decides whether
 * the company's figures are included -- they always are -- so a wrong guess
 * here costs a slide, not a correct answer.
 */
export function isConceptual(question: string, productNames: readonly string[] = []): boolean {
  const q = ` ${question.toLowerCase()} `;
  const aboutUs =
    /\b(our|we|us|my|this|these|the company|the factory|the plan|this month|planned)\b/.test(q) ||
    productNames.some((n) => n && q.includes(n.toLowerCase()));
  const defining = /\b(what is|what are|define|definition|meaning of|difference between|formula|explain|how is .* calculated|why do we)\b/.test(q);
  return defining && !aboutUs;
}

/**
 * Lecture slides that genuinely answer the question.
 *
 * BM25 always returns *something*, and a weak match presented as a source is
 * how a bus-fare exercise ended up quoted in answer to a capacity question.
 * So a slide must cover at least half of the question's content words to be
 * used, and only lecture decks qualify -- a tutorial sheet asks a question,
 * it does not explain anything.
 */
export function relevantSlides(question: string, max: number): Hit[] {
  return searchSlides(question, max).used;
}

/** What the search offered, and which of it passed the gate. */
export function searchSlides(question: string, max: number): { offered: Hit[]; used: Hit[] } {
  if (max <= 0) return { offered: [], used: [] };
  const terms = new Set(tokenize(question));
  if (terms.size === 0) return { offered: [], used: [] };

  let hits: Hit[] = [];
  try {
    hits = syllabus().search(question, { limit: 8, kind: 'module' });
  } catch {
    return { offered: [], used: [] };
  }

  const used = hits
    .filter((h) => {
      const covered = h.matched.filter((t) => terms.has(t)).length;
      return covered / terms.size >= 0.5 && covered >= 2;
    })
    .slice(0, max);
  return { offered: hits.slice(0, 5), used };
}

/* ---------------------------------------------------------------- the key */

function cacheKey(fingerprint: string, question: string, settings: ProviderSettings, history: readonly Turn[]): string {
  const q = question.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  const h = history.map((t) => t.question.toLowerCase().slice(0, 60)).join('|');
  return `${fingerprint}::${settings.preferred}:${settings.groqModel ?? ''}::${h}::${q}`;
}

/* --------------------------------------------------------------- what-if */

const SCENARIO_MODEL = 'openai/gpt-oss-20b';

/**
 * Which change, if any, the question asks about. The model reads it, shown
 * this factory's levers by id; its reply is checked against the factory and
 * the question before the engine runs anything. Offline, or if the model
 * cannot be reached or replies with something unusable, the rules read it.
 */
async function readScenario(
  question: string,
  ctx: Context,
  opts: AskOptions,
): Promise<{ scenario: WhatIf | undefined; by: 'model' | 'rules' }> {
  const rules = (): { scenario: WhatIf | undefined; by: 'rules' } => ({ scenario: readWhatIf(question, ctx), by: 'rules' });
  if (opts.settings.preferred === 'offline' || !mightBeWhatIf(question)) return rules();
  try {
    // Reading levers is a small job. On Groq it goes to the small model, whose
    // rate limit is its own, so the large model's budget is kept for answers.
    const reader = opts.settings.preferred === 'groq' ? { ...opts, settings: { ...opts.settings, groqModel: SCENARIO_MODEL } } : opts;
    const reply = await generateOnce(scenarioPrompt(question, ctx), reader);
    const json = reply.text.slice(reply.text.indexOf('{'), reply.text.lastIndexOf('}') + 1);
    const said = JSON.parse(json) as { scenario?: unknown };
    if (said.scenario !== true) return { scenario: undefined, by: 'model' };
    const scenario = scenarioFromModel(reply.text, question, ctx);
    return scenario ? { scenario, by: 'model' } : rules();
  } catch (e) {
    if (opts.signal?.aborted) throw e;
    return rules();
  }
}

/* -------------------------------------------------------------------- ask */

export async function ask(question: string, ctx: Context, opts: AskOptions): Promise<Answer> {
  const started = Date.now();
  const history = opts.history ?? [];

  const step = (stage: LiveStep['stage'], text: string): void => opts.onStep?.({ stage, text });

  /* 1. the company, as the engine sees it now */
  step('read', `Reading the question: ${questionWords(question).slice(0, 8).join(', ') || 'no content words'}.`);
  const plainBrief = buildBrief(ctx);
  /* A what-if: the model reads which of this factory's levers the question
   * moves, the plant is run again on a copy, and the comparison goes straight
   * after the glance. The model never works out a scenario figure; it is
   * handed every one. */
  const { scenario, by } = await readScenario(question, ctx, opts);
  const scenarioSection = scenario ? whatIfSection(ctx, scenario) : undefined;
  const brief =
    scenario && scenarioSection
      ? {
          ...plainBrief,
          sections: [...plainBrief.sections.slice(0, 1), scenarioSection, ...plainBrief.sections.slice(1)],
          fingerprint: `${plainBrief.fingerprint}:${scenario.label}`,
        }
      : plainBrief;
  if (scenario) {
    const reader = by === 'model' ? 'The model read' : 'Read';
    step(
      'company',
      scenario.levers.length > 0
        ? `${reader} a what-if: ${scenario.label}. Ran the whole plant again on a copy of the factory and compared it with the plan.`
        : `${reader} a target: ${scenario.label}. Worked out the volume and price that would reach it.`,
    );
  }
  const followUp = history.length > 0 ? `${history[history.length - 1]?.question ?? ''} ${question}` : question;
  const sections = selectSections(brief, followUp);
  const company = renderSections(sections);
  step(
    'company',
    `Rebuilt ${ctx.factory.name} from the engine and took ${sections.length} part${sections.length === 1 ? '' : 's'}: ${sections
      .slice(0, 4)
      .map((s) => s.title)
      .join(', ')}${sections.length > 4 ? ', …' : ''}.`,
  );

  /* 2. slides, only where they genuinely bear on the question */
  const productNames = ctx.factory.products.map((p) => p.name);
  const conceptual = !scenario && isConceptual(question, productNames);
  const search = searchSlides(question, conceptual ? 2 : 1);
  const slides = search.used;
  step(
    'course',
    slides.length > 0
      ? `Found ${slides.map((h) => h.chunk.cite).join(' and ')} in the course material.`
      : search.offered.length > 0
        ? `Searched the course: ${search.offered.length} slide${search.offered.length === 1 ? '' : 's'} came up, none close enough to cite.`
        : 'Searched the course: nothing relevant.',
  );
  // A definition needs the slide's own example, which is rarely in its first
  // few lines, so conceptual questions are given more of each slide.
  const course = renderCourse(slides, conceptual ? 1100 : 480);

  const key = cacheKey(brief.fingerprint, question, opts.settings, history);
  const hit = opts.cache?.get(key);
  if (hit) return { ...hit, cached: true, ms: 0 };

  const base = {
    question,
    sections: sections.map((s) => s.title),
    sources: slides,
  };

  const finish = (a: Answer): Answer => {
    opts.cache?.set(key, a);
    return a;
  };

  /* The trail, steps 1 to 3: settled before any model is called. */
  const namedId = productNamed(brief, question) ?? productNamed(brief, followUp);
  const named = ctx.factory.products.find((p) => p.id === namedId)?.name;
  const lastQuestion = history[history.length - 1]?.question;
  const attempts: Attempt[] = [];
  const trailFor = (text: string, outcome: string): Trail => ({
    question: {
      words: questionWords(question),
      kind: conceptual ? 'about the subject' : 'about the company',
      ...(named ? { product: named } : {}),
      ...(lastQuestion ? { followsUp: lastQuestion } : {}),
      ...(scenario ? { scenario: scenario.label } : {}),
    },
    company: {
      fingerprint: brief.fingerprint,
      sections: scoreSections(brief.sections, sections, followUp),
      chars: company.length,
    },
    course: { searched: true, slides: considerSlides(question, search.offered, slides) },
    attempts: [...attempts],
    figures: traceFigures(text, sections, slides, {
      ...(namedId ? { named: namedId } : {}),
      all: ctx.factory.products.map((p) => ({ id: p.id, name: p.name })),
    }),
    outcome,
  });

  const offline = (from?: ProviderName, reason?: string): Answer => {
    const r = composeOffline(rank(sections), slides, followUp, conceptual);
    const g = checkGrounding(r.text, `${company}\n${course}`);
    return {
      ...base,
      text: r.text,
      provider: 'offline',
      ms: Date.now() - started,
      checkedFigures: g.checked,
      verified: g.grounded,
      ...(from && reason ? { fellBack: { from, reason } } : {}),
      trail: trailFor(
        r.text,
        from && reason
          ? `No model answer was shown: ${reason}. Instead the engine's own lines that best match the question were written out, so every figure is the engine's.`
          : 'Answered by the engine alone, with no model: the lines of the brief that best match the question, in the brief’s order.',
      ),
    };
  };

  if (opts.settings.preferred === 'offline') return finish(offline());

  /* 3. generate */
  const material = `${company}\n${course}`;
  let messages: Message[] = buildMessages(question, company, course, history);

  try {
    step('model', `Asking ${opts.settings.preferred === 'ollama' ? 'the local model' : (opts.settings.groqModel ?? 'the model')} to write from those, and only those.`);
    let result = await generateOnce(messages, opts);
    let grounding = checkGrounding(result.text, material);
    step('check', `Checking the ${grounding.checked} figure${grounding.checked === 1 ? '' : 's'} in its draft against the engine.`);
    attempts.push({
      n: 1,
      provider: result.provider,
      ...(result.model ? { model: result.model } : {}),
      ms: result.ms,
      figures: grounding.checked,
      rejected: grounding.ungrounded,
      outcome: grounding.grounded ? 'accepted' : 'rejected',
    });

    /* 4-5. verify, and give it one chance to correct itself */
    if (!grounding.grounded) {
      step('retry', `${grounding.ungrounded.join(', ')} is not an engine figure. Sending the draft back to be rewritten.`);
      messages = [
        ...messages,
        { role: 'assistant', content: result.text },
        {
          role: 'user',
          content: `These figures in your answer do not appear in COMPANY or COURSE: ${grounding.ungrounded.join(', ')}. Rewrite the answer using only figures that appear there, copied exactly. If a figure is not available, say so instead of working it out.`,
        },
      ];
      result = await generateOnce(messages, opts);
      grounding = checkGrounding(result.text, material);
      attempts.push({
        n: 2,
        provider: result.provider,
        ...(result.model ? { model: result.model } : {}),
        ms: result.ms,
        figures: grounding.checked,
        rejected: grounding.ungrounded,
        outcome: grounding.grounded ? 'accepted' : 'rejected',
        note: 'Told which figures could not be found and asked to rewrite using only figures in COMPANY or COURSE.',
      });
    }

    /* 6. still unsupported: show the engine's own words instead */
    if (!grounding.grounded) {
      return finish(
        offline(
          result.provider,
          `the AI stated figures the engine did not produce (${grounding.ungrounded.slice(0, 3).join(', ')}), so this answer is the engine's own`,
        ),
      );
    }

    return finish({
      ...base,
      text: result.text,
      provider: result.provider,
      ...(result.model ? { model: result.model } : {}),
      ms: Date.now() - started,
      checkedFigures: grounding.checked,
      verified: true,
      trail: trailFor(
        result.text,
        attempts.length > 1
          ? 'The second draft stated only figures the engine produced, so it was shown.'
          : grounding.checked > 0
            ? 'Every figure in the draft was found in the material it was given, so it was shown as written.'
            : 'The draft stated no figures to check, so it was shown as written.',
      ),
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    const reason = e instanceof Error ? e.message : String(e);
    attempts.push({
      n: attempts.length + 1,
      provider: opts.settings.preferred,
      ms: Date.now() - started,
      figures: 0,
      rejected: [],
      outcome: 'failed',
      note: reason,
    });
    // A network failure is not cached: the next attempt may well succeed.
    return offline(opts.settings.preferred, reason);
  }
}

/** Overview last: the offline composer should lead with the substance. */
function rank(sections: readonly BriefSection[]): BriefSection[] {
  return [...sections].sort((a, b) => (a.id === 'overview' ? 1 : b.id === 'overview' ? -1 : 0));
}

/* ------------------------------------------------------------ suggestions */

/** Questions worth offering before anything has been typed, for this company. */
export function suggestionsFor(ctx: Context): string[] {
  const product = ctx.factory.products.find((p) => p.id === ctx.productId)?.name ?? 'one unit';
  const hasActuals = (ctx.factory.actuals ?? []).some((a) => a.productId === ctx.productId);
  // What-ifs drawn from this factory: a fifth fewer of the product in view,
  // and its costliest material dearer. Each is run by the engine when asked.
  const planned = ctx.plan.find((l) => l.productId === ctx.productId)?.units ?? 0;
  const fewer = Math.round(planned * 0.8);
  const bom = ctx.factory.products.find((p) => p.id === ctx.productId)?.bom ?? [];
  const costliest = bom
    .map((b) => ({ m: ctx.factory.materials.find((x) => x.id === b.materialId), spend: b.standardQty }))
    .filter((x): x is { m: NonNullable<typeof x.m>; spend: number } => !!x.m)
    .sort((a, b) => b.spend * b.m.standardRate - a.spend * a.m.standardRate)[0]?.m;
  return [
    `What does one ${product} cost to make, and which element dominates?`,
    ...(hasActuals
      ? [`Why did actual cost come in above standard?`, 'What should we do about the biggest adverse variance?']
      : []),
    'Where does the overhead absorption rate come from?',
    `How many must we sell to break even, and what is our margin of safety?`,
    ...(planned > 1 && fewer > 0 && fewer !== planned
      ? [`If we planned only ${fewer.toLocaleString('en-IN')} units of ${product} instead of ${planned.toLocaleString('en-IN')}, how do break-even and margin of safety shift?`]
      : []),
    ...(costliest ? [`What if ${costliest.name} cost 10% more?`] : []),
    'Which cost is profit most sensitive to, and what pattern do the variances show?',
    'Is the plan within the plant’s capacity?',
    'What is the difference between allocation and apportionment?',
  ];
}

/** Kept for callers that want a fixed list. */
export const SUGGESTIONS: readonly string[] = [
  'What does one unit cost to make, and which element dominates?',
  'Why did actual cost come in above standard?',
  'Where does the overhead absorption rate come from?',
  'How many must we sell to break even, and what is our margin of safety?',
  'Is the plan within the plant’s capacity?',
  'What is the difference between allocation and apportionment?',
];
