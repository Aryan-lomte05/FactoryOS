/**
 * One question, one answer.
 *
 * The orchestration is deliberately small enough to read in a screen, because
 * the division of labour is the whole claim:
 *
 *   route     which kind of question is this          keywords, instant, offline
 *   compute   run the engine for it                   arithmetic, never a model
 *   retrieve  find what the course actually taught     BM25, never a model
 *   generate  put the two into sentences               a model, never a figure
 *
 * Both of the middle steps happen before any model is consulted, and the model
 * is handed their output as material it may quote but not extend. So an answer
 * can be unfluent, or can admit it does not know, but it cannot invent a
 * number or attribute something to the syllabus that is not in it.
 */

import { syllabus, type Hit } from '@factoryos/rag';
import { collectFacts, routeTopic, type Context, type FactSet, type Topic } from './facts.js';
import { generate, type AskOptions, type ProviderName } from './providers.js';

export interface Answer {
  readonly question: string;
  readonly topic: Topic;
  readonly text: string;
  /** The figures the answer was allowed to quote, shown beneath it. */
  readonly facts: FactSet['facts'];
  /** The passages it was grounded in, shown beneath it and linkable. */
  readonly sources: readonly Hit[];
  readonly provider: ProviderName;
  readonly model?: string;
  readonly ms: number;
  /** Set when a provider failed and a fallback was used. */
  readonly fellBackFrom?: { readonly provider: ProviderName; readonly reason: string };
  readonly error?: string;
}

/**
 * How many passages to retrieve.
 *
 * A definitional question is answered *from* the slides, so it gets more of
 * them. A question about this factory is answered from the engine, and the
 * slides are only there to let the answer cite the method it used — two is
 * plenty, and more would crowd out the figures in the prompt.
 */
function passageCount(topic: Topic): number {
  return topic === 'concept' ? 4 : 2;
}

export async function ask(question: string, ctx: Context, opts: AskOptions): Promise<Answer> {
  const topic: Topic = routeTopic(question) ?? 'overview';

  /* ---- retrieve: what the course says about this ------------------------ */

  let sources: Hit[] = [];
  try {
    sources = syllabus().search(question, { limit: passageCount(topic) });
  } catch {
    // Retrieval is an enhancement, not a dependency. A corpus that fails to
    // load must not stop the engine from answering about this factory.
    sources = [];
  }

  /* ---- compute: what this factory says ---------------------------------- */

  let facts: FactSet;
  try {
    facts = collectFacts(topic, ctx);
  } catch (e) {
    // The engine refused to compute. Say so plainly rather than asking a
    // model to talk around a factory that cannot be costed.
    const reason = e instanceof Error ? e.message : String(e);
    return {
      question,
      topic,
      text: `I cannot answer that from this factory, because it will not cost: ${reason}`,
      facts: [],
      sources,
      provider: 'offline',
      ms: 0,
      error: reason,
    };
  }

  /* ---- generate: put them into sentences -------------------------------- */

  let fellBack: Answer['fellBackFrom'];
  const result = await generate(
    question,
    facts,
    {
      ...opts,
      onFallback: (provider, reason) => {
        fellBack ??= { provider, reason };
        opts.onFallback?.(provider, reason);
      },
    },
    sources,
  );

  return {
    question,
    topic,
    text: result.text,
    facts: facts.facts.slice(0, 6),
    sources,
    provider: result.provider,
    ...(result.model ? { model: result.model } : {}),
    ms: result.ms,
    ...(fellBack ? { fellBackFrom: fellBack } : {}),
  };
}

/** Questions worth offering before the user has typed anything. */
export const SUGGESTIONS: readonly string[] = [
  'What does one unit cost to make, and which element dominates?',
  'What is the difference between allocation and apportionment?',
  'Where does the overhead absorption rate come from?',
  'Why did actual cost differ from standard?',
  'What is the formula for margin of safety?',
  'Is the plan within the plant’s capacity?',
];
