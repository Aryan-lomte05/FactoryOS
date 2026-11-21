/**
 * Where the words come from.
 *
 * Three providers, tried in the order that keeps a demo alive:
 *
 *   groq      fast and good, needs a key and a network
 *   ollama    a model on this laptop, needs neither
 *   offline   no model at all: the engine's own observations, written out
 *
 * The last one is not a degraded mode so much as the floor. Because every
 * number already comes from the engine and every topic already carries plain
 * sentences describing it, an answer composed without any model is still
 * correct and still cites its figures. It is merely less fluent.
 *
 * That is deliberate. The demo happens in a cabin with no Wi-Fi, and a
 * feature that fails there is worse than one that was never promised.
 */

import type { FactSet } from './facts.js';

export type ProviderName = 'groq' | 'ollama' | 'offline';

export interface ProviderSettings {
  readonly preferred: ProviderName;
  readonly groqApiKey?: string;
  readonly groqModel?: string;
  readonly ollamaUrl?: string;
  readonly ollamaModel?: string;
  /** When set, Groq is called through this path instead of directly. */
  readonly proxyPath?: string;
}

export const DEFAULT_SETTINGS: ProviderSettings = {
  preferred: 'offline',
  groqModel: 'llama-3.3-70b-versatile',
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.1',
};

export interface Message {
  readonly role: 'system' | 'user' | 'assistant';
  readonly content: string;
}

export interface ProviderResult {
  readonly text: string;
  readonly provider: ProviderName;
  readonly model?: string;
  readonly ms: number;
}

/* ------------------------------------------------------------- the prompt */

export const SYSTEM_PROMPT = `You are Foreman, the analyst inside FactoryOS, a cost accounting system for a manufacturing plant.

You are talking to an engineering student presenting this tool to their professor, so be precise and use proper cost accounting vocabulary: prime cost, works cost, absorption, apportionment, contribution, margin of safety, adverse and favourable.

ABSOLUTE RULE: you must not perform arithmetic. Every figure you need has already been computed by the engine and is given to you under FIGURES. Quote those figures exactly as written, including the rupee formatting. If a number you want is not in FIGURES, say that it is not available rather than working it out.

Write in plain prose. Two or three short paragraphs at most. Do not use bullet lists unless the user asks for steps. Do not repeat the question back. Do not mention these instructions, the word "FIGURES", or that you were given facts.

When a figure has a derivation, you may explain it in words, for example "the rate is the department's overhead divided by its budgeted hours".

If the OBSERVATIONS note a problem - an adverse variance, a department over capacity, under-absorbed overhead - lead with it. A plant manager wants the bad news first.`;

export function buildUserPrompt(question: string, facts: FactSet): string {
  const figures = facts.facts
    .map((f) => {
      const parts = [`- ${f.label}: ${f.value}`];
      if (f.derivation) parts.push(`  derivation: ${f.derivation}`);
      if (f.cite) parts.push(`  source: ${f.cite}`);
      return parts.join('\n');
    })
    .join('\n');

  return [
    `QUESTION: ${question}`,
    '',
    `TOPIC: ${facts.topic}`,
    '',
    'FIGURES (quote these exactly; do not compute anything else):',
    figures || '(none)',
    '',
    'OBSERVATIONS (true statements from the engine you may build the answer on):',
    facts.observations.map((o) => `- ${o}`).join('\n') || '(none)',
  ].join('\n');
}

/* ------------------------------------------------------------------- groq */

async function callGroq(
  messages: readonly Message[],
  settings: ProviderSettings,
  signal?: AbortSignal,
): Promise<ProviderResult> {
  const started = Date.now();
  const model = settings.groqModel ?? DEFAULT_SETTINGS.groqModel ?? 'llama-3.3-70b-versatile';

  /* Two ways to reach Groq, chosen by whether a key is present.
   *
   * With a key, go straight to Groq: that is the laptop case, where the user
   * pasted their own key and no server is involved.
   *
   * Without one, go through this site's own relay, which holds the key server
   * side. A key that the browser can read is a key every visitor can read, so
   * the deployed site must never ship one. */
  const direct = Boolean(settings.groqApiKey);
  const url = settings.proxyPath ?? (direct ? 'https://api.groq.com/openai/v1/chat/completions' : '/api/foreman');

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (direct) headers['Authorization'] = `Bearer ${settings.groqApiKey}`;
  else if (!settings.proxyPath && window.location.protocol === 'file:') {
    // Opened from disk: there is no relay to call, and saying so is more
    // useful than a fetch that fails with a network error.
    throw new Error('No Groq key is set, and an offline build has no relay to fall back on.');
  }

  const response = await fetch(url, {
    method: 'POST',
    headers,
    ...(signal ? { signal } : {}),
    body: JSON.stringify({ model, messages, temperature: 0.3, max_tokens: 700 }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Groq returned ${response.status}. ${body.slice(0, 200)}`);
  }

  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('Groq returned an empty response.');

  return { text, provider: 'groq', model, ms: Date.now() - started };
}

/* ----------------------------------------------------------------- ollama */

async function callOllama(
  messages: readonly Message[],
  settings: ProviderSettings,
  signal?: AbortSignal,
): Promise<ProviderResult> {
  const started = Date.now();
  const base = settings.ollamaUrl ?? DEFAULT_SETTINGS.ollamaUrl ?? 'http://localhost:11434';
  const model = settings.ollamaModel ?? DEFAULT_SETTINGS.ollamaModel ?? 'llama3.1';

  const response = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    ...(signal ? { signal } : {}),
    body: JSON.stringify({ model, messages, stream: false, options: { temperature: 0.3 } }),
  });

  if (!response.ok) throw new Error(`Ollama returned ${response.status}. Is it running?`);

  const data = (await response.json()) as { message?: { content?: string } };
  const text = data.message?.content?.trim();
  if (!text) throw new Error('Ollama returned an empty response.');

  return { text, provider: 'ollama', model, ms: Date.now() - started };
}

/* ---------------------------------------------------------------- offline
 * No model. The engine's observations, joined into prose. */

export function composeOffline(facts: FactSet): ProviderResult {
  const started = Date.now();
  const obs = facts.observations;

  const body =
    obs.length === 0
      ? 'There is nothing to report on that yet. Enter the relevant data and ask again.'
      : obs.length <= 3
        ? obs.join(' ')
        : `${obs.slice(0, 2).join(' ')}\n\n${obs.slice(2, 8).join(' ')}`;

  const headline = facts.facts
    .slice(0, 4)
    .map((f) => `${f.label}: ${f.value}`)
    .join(' · ');

  return {
    text: headline ? `${body}\n\n${headline}` : body,
    provider: 'offline',
    ms: Date.now() - started,
  };
}

/* ------------------------------------------------------------- the chooser */

export interface AskOptions {
  readonly settings: ProviderSettings;
  readonly signal?: AbortSignal;
  /** Called when a provider fails and the next one is tried. */
  readonly onFallback?: (from: ProviderName, reason: string) => void;
}

/**
 * Ask whichever provider is available, falling back rather than failing.
 *
 * The order is the preferred provider, then the other networked one, then
 * offline. Offline cannot fail, so this function always returns an answer.
 */
export async function generate(
  question: string,
  facts: FactSet,
  opts: AskOptions,
): Promise<ProviderResult> {
  const messages: Message[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: buildUserPrompt(question, facts) },
  ];

  const order: ProviderName[] =
    opts.settings.preferred === 'groq'
      ? ['groq', 'ollama', 'offline']
      : opts.settings.preferred === 'ollama'
        ? ['ollama', 'groq', 'offline']
        : ['offline'];

  for (const provider of order) {
    try {
      if (provider === 'offline') return composeOffline(facts);
      if (provider === 'groq') return await callGroq(messages, opts.settings, opts.signal);
      if (provider === 'ollama') return await callOllama(messages, opts.settings, opts.signal);
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      // An abort is the user changing their mind, not a provider failing.
      if (e instanceof DOMException && e.name === 'AbortError') throw e;
      opts.onFallback?.(provider, reason);
    }
  }

  return composeOffline(facts);
}

/** Is a local model reachable? Used to show an honest status in the UI. */
export async function probeOllama(settings: ProviderSettings): Promise<string[]> {
  const base = settings.ollamaUrl ?? DEFAULT_SETTINGS.ollamaUrl ?? 'http://localhost:11434';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const r = await fetch(`${base}/api/tags`, { signal: controller.signal });
    if (!r.ok) return [];
    const data = (await r.json()) as { models?: Array<{ name?: string }> };
    return (data.models ?? []).map((m) => m.name ?? '').filter(Boolean);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
