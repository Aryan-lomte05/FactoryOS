/**
 * One question, one answer.
 *
 * Kept separate from the providers so the orchestration is readable in one
 * screen: route, compute, narrate, and report honestly which of those steps
 * used a model and which did not.
 */

import { collectFacts, routeTopic, type Context, type FactSet, type Topic } from './facts.js';
import { generate, type AskOptions, type ProviderName } from './providers.js';

export interface Answer {
  readonly question: string;
  readonly topic: Topic;
  readonly text: string;
  /** The figures the answer was allowed to quote, shown beneath it. */
  readonly facts: FactSet['facts'];
  readonly provider: ProviderName;
  readonly model?: string;
  readonly ms: number;
  /** Set when a provider failed and a fallback was used. */
  readonly fellBackFrom?: { readonly provider: ProviderName; readonly reason: string };
  readonly error?: string;
}

export async function ask(question: string, ctx: Context, opts: AskOptions): Promise<Answer> {
  const topic: Topic = routeTopic(question) ?? 'overview';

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
      text: `I cannot answer that yet, because the factory will not cost: ${reason}`,
      facts: [],
      provider: 'offline',
      ms: 0,
      error: reason,
    };
  }

  let fellBack: Answer['fellBackFrom'];
  const result = await generate(question, facts, {
    ...opts,
    onFallback: (provider, reason) => {
      fellBack ??= { provider, reason };
      opts.onFallback?.(provider, reason);
    },
  });

  return {
    question,
    topic,
    text: result.text,
    facts: facts.facts.slice(0, 6),
    provider: result.provider,
    ...(result.model ? { model: result.model } : {}),
    ms: result.ms,
    ...(fellBack ? { fellBackFrom: fellBack } : {}),
  };
}

/** Questions worth offering before the user has typed anything. */
export const SUGGESTIONS: readonly string[] = [
  'What does one unit cost to make, and which element dominates?',
  'Where does the overhead absorption rate come from?',
  'Why did actual cost differ from standard?',
  'How many must we sell to break even?',
  'Is the plan within the plant\u2019s capacity?',
  'What is wrong with the data I have entered?',
];
