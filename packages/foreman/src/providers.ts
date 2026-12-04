/**
 * Where the words come from.
 *
 *   groq      the default. Every copy of FactoryOS -- the website, a local dev
 *             server, the desktop app -- reaches the same relay, which holds
 *             the project's Groq key server side. Nobody is asked for a key.
 *   ollama    a model on this laptop, for working with no network at all.
 *   offline   no model: the company brief, written out. Cannot fail.
 *
 * The relay owns model choice under load. Each model on the free tier has its
 * own token-per-minute bucket, so when one is exhausted the relay moves to the
 * next rather than the app collapsing to offline after a handful of questions.
 */

import { tokenize, type Hit } from '@factoryos/rag';
import type { BriefSection } from './brief.js';

export type ProviderName = 'groq' | 'ollama' | 'offline';

export interface ProviderSettings {
  readonly preferred: ProviderName;
  readonly groqModel?: string;
  readonly ollamaUrl?: string;
  readonly ollamaModel?: string;
  /** Override where the relay lives. Tests and previews only. */
  readonly relayUrl?: string;
}

export const PRODUCTION_HOST = 'factoryos-lilac.vercel.app';
export const PRODUCTION_RELAY = `https://${PRODUCTION_HOST}/api/foreman`;

export const DEFAULT_SETTINGS: ProviderSettings = {
  preferred: 'groq',
  groqModel: 'openai/gpt-oss-120b',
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

/**
 * The relay to call from wherever this code is running.
 *
 * Served from the deployment itself, the relay is same-origin. Anywhere else
 * -- `npm run dev`, the Electron app loading from disk -- there is no `/api`
 * beside the page, so the production relay is called directly; it answers
 * any origin.
 */
export function resolveRelay(settings: ProviderSettings): string {
  if (settings.relayUrl) return settings.relayUrl;
  const loc = (globalThis as { location?: { protocol: string; hostname: string } }).location;
  if (loc && /^https?:$/.test(loc.protocol) && (loc.hostname === PRODUCTION_HOST || loc.hostname.endsWith('.vercel.app'))) {
    return '/api/foreman';
  }
  return PRODUCTION_RELAY;
}

/* ------------------------------------------------------------- the prompt */

export const SYSTEM_PROMPT = `You are Foreman, the analyst inside FactoryOS, a cost accounting system. You are answering a professor or a student about one specific company, using its live figures.

RULES
1. Every figure you state must be copied exactly from COMPANY or COURSE below. Do not add, subtract, multiply, divide, round or estimate. If a figure you need is not there, say it is not available.
2. COMPANY is the truth about this company right now, and "At a glance" holds its headline figures. Whenever a question can be answered for this company -- even one phrased generally, like "where does the absorption rate come from?" -- answer it for this company first, with its own figures from COMPANY, then explain the method.
3. COURSE holds this course's own lecture slides. When asked what a term means or how a method works, define it exactly as COURSE does, in its terms and with its example, and cite it inline as [Module N, slide M]. Do not substitute a textbook definition from general knowledge: if COURSE and general knowledge differ, COURSE is right for this reader. COURSE numbers belong to classroom examples, never to this company; you may quote one only as the slide's example, never as this company's figure.
4. Every figure in COMPANY was computed and reconciled by the engine. Never call them inconsistent, incomplete or wrong, and never question the data yourself: when asked whether the data is right, report what "Data checks" says.
5. When asked what something costs, give the standard figure, and where an actual is recorded give that too, saying which is which.
6. Write plain prose for an accounting reader: 2 to 4 short paragraphs, the direct answer first, bad news first. Use the terms the course uses: prime cost, works cost, absorption, apportionment, contribution, margin of safety, adverse, favourable.
7. No markdown headings, tables or bold. A short list only if the question asks for steps or actions.
8. A section titled "What if" holds a scenario the engine ran for this question, with every figure now and in the scenario and every difference already worked out. Answer a what-if from it: state the figures as now and in the scenario, explain what moved and why in costing terms (contribution, fixed costs, break-even, margin of safety, capacity, absorption), and never work out a difference, ratio or new figure yourself. "Insights" holds sensitivities and patterns worked out the same way; use them for questions about trends, risks, priorities or what matters most.
9. Apart from citing slides as in rule 3, never mention COMPANY, COURSE, sections, the engine's working or where a figure came from, and never repeat the figures as a list after answering: the reader sees the sources separately. Answer the question that was asked first, in one sentence, then explain.`;

export function courseExcerpt(hit: Hit, maxChars = 480): string {
  const text = hit.chunk.text.replace(/\s+\n/g, '\n').trim();
  if (text.length <= maxChars) return text;
  const at = text.indexOf(hit.snippet.slice(0, 40));
  const start = at > 0 ? Math.max(0, at - 80) : 0;
  return `${start > 0 ? '…' : ''}${text.slice(start, start + maxChars).trim()}…`;
}

export function renderCourse(hits: readonly Hit[], maxChars = 480): string {
  return hits.map((h) => `[${h.chunk.cite}] ${h.chunk.heading}\n${courseExcerpt(h, maxChars)}`).join('\n\n');
}

export interface Turn {
  readonly question: string;
  readonly answer: string;
}

export function buildMessages(
  question: string,
  company: string,
  course: string,
  history: readonly Turn[] = [],
): Message[] {
  const messages: Message[] = [{ role: 'system', content: SYSTEM_PROMPT }];

  // The last two exchanges, trimmed, so a follow-up such as "and labour?"
  // still knows what it follows.
  for (const t of history.slice(-2)) {
    messages.push({ role: 'user', content: t.question });
    messages.push({ role: 'assistant', content: t.answer.slice(0, 600) });
  }

  messages.push({
    role: 'user',
    content: [
      `COMPANY (computed by the engine just now)\n${company}`,
      course ? `COURSE (lecture slides; their numbers are classroom examples)\n${course}` : 'COURSE\n(none relevant)',
      `QUESTION\n${question}`,
    ].join('\n\n'),
  });

  return messages;
}

/**
 * Tidy a model's citation brackets. gpt-oss reaches for the fullwidth
 * 【 】 glyphs whatever it is asked, so normalise in code rather than
 * negotiate in the prompt.
 */
export function normaliseCitations(text: string): string {
  return text.replace(/【/g, '[').replace(/】/g, ']').replace(/［/g, '[').replace(/］/g, ']');
}

/** Strip the markdown a model adds anyway, so the UI renders clean prose. */
export function tidy(text: string): string {
  return normaliseCitations(text)
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/\u2011/g, '-')
    // The prompt's section labels are not citations: "[COMPANY]" means
    // nothing to the reader.
    .replace(/\s?\[(?:COMPANY|COURSE)\]/g, '')
    // Nor is talk about them: "(See the 'What if' data for the figures.)" or
    // "These figures come directly from the What if section." The trail
    // shows where every figure came from. Only sentences with no figure of
    // their own go: one that carries a figure is kept, whatever it says.
    .replace(/\s*\((?:see|from|source)[^()\d]*\)\s*$/i, '')
    .replace(/(^|[.!?]\s+|\n)([^.!?\n]*(?:\bCOMPANY\b|\bCOURSE\b|[“"‘']What if[”"’']|\bWhat if section\b|^What if\s*[–—:-])[^.!?\n]*[.!?])/gm, (all, lead: string, sentence: string) =>
      /\d/.test(sentence) ? all : lead.includes('\n') ? lead : lead.trimEnd() + ' ',
    )
    .replace(/([.!?]) {2,}(?=\S)/g, '$1 ')
    // gpt-oss groups digits with narrow no-break spaces ("₹50\u202f000"); write
    // them the way the rest of the app does.
    .replace(/(\d)[\u202f\u2009\u00a0](?=\d{2,3}(?!\d))/g, '$1,')
    .replace(/[\u202f\u00a0]/g, ' ')
    .replace(/(\d) %/g, '$1%')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/* ------------------------------------------------------------------- groq */

async function callRelay(
  messages: readonly Message[],
  settings: ProviderSettings,
  signal?: AbortSignal,
): Promise<ProviderResult> {
  const started = Date.now();
  const model = settings.groqModel ?? DEFAULT_SETTINGS.groqModel ?? 'openai/gpt-oss-120b';

  let response: Response;
  try {
    response = await fetch(resolveRelay(settings), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      ...(signal ? { signal } : {}),
      body: JSON.stringify({ model, messages, temperature: 0.2, max_tokens: 600 }),
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new Error('the AI service could not be reached (no network)');
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`the AI service returned ${response.status}${body ? `: ${body.slice(0, 160)}` : ''}`);
  }

  const data = (await response.json()) as {
    model?: string;
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('the AI service returned an empty answer');

  return { text: tidy(text), provider: 'groq', model: data.model ?? model, ms: Date.now() - started };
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

  let response: Response;
  try {
    response = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      ...(signal ? { signal } : {}),
      body: JSON.stringify({ model, messages, stream: false, options: { temperature: 0.2 } }),
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new Error(
      `cannot reach Ollama at ${base}: start it with OLLAMA_ORIGINS=* ollama serve (it refuses browser pages otherwise)`,
    );
  }
  if (!response.ok) throw new Error(`Ollama returned ${response.status}`);

  const data = (await response.json()) as { message?: { content?: string } };
  const text = data.message?.content?.trim();
  if (!text) throw new Error('Ollama returned an empty answer');
  return { text: tidy(text), provider: 'ollama', model, ms: Date.now() - started };
}

/* ---------------------------------------------------------------- offline
 * No model. The most relevant part of the company brief, as it stands, plus a
 * slide only when it genuinely matches the question. */

export function composeOffline(
  sections: readonly BriefSection[],
  course: readonly Hit[] = [],
  question = '',
  conceptual = false,
): ProviderResult {
  const started = Date.now();
  const parts: string[] = [];

  /* For a definition the slide is the answer, so it leads, in full. */
  const lead = conceptual ? course[0] : undefined;
  if (lead) parts.push(`As the course defines it [${lead.chunk.cite}]: ${courseExcerpt(lead, 900)}`);

  /* Rank every line of the brief by how much of the question it answers, and
   * keep the best few in the brief's own order. Answering with a whole section
   * meant "and labour?" was given the material breakdown. */
  const wanted = new Set(tokenize(question));
  const all = sections.filter((s) => s.id !== 'overview').flatMap((s) => s.lines);
  const termsOf = all.map((line) => new Set(tokenize(line)));
  // A word on every other line ("cost") says little about which line answers;
  // a rare one ("sensitive", "pattern") says a lot. Weigh each by its rarity.
  const weight = new Map<string, number>();
  for (const t of wanted) {
    const df = termsOf.filter((terms) => terms.has(t)).length;
    weight.set(t, df === 0 ? 0 : Math.log(1 + all.length / df));
  }
  const scored = all.map((line, i) => {
    let hit = 0;
    for (const t of wanted) if (termsOf[i]!.has(t)) hit += weight.get(t) ?? 0;
    return { line, i, hit };
  });
  // The best match leads: the line that answers the question comes first.
  const best = scored
    .filter((x) => x.hit > 0)
    .sort((a, b) => b.hit - a.hit || a.i - b.i)
    .slice(0, 5)
    .map((x) => x.line);

  if (best.length > 0) parts.push(best.join(' '));
  else {
    const primary = sections.find((s) => s.id !== 'overview') ?? sections[0];
    if (primary) parts.push(primary.lines.slice(0, 4).join(' '));
  }

  const slide = lead ? undefined : course[0];
  if (slide) parts.push(`As the course puts it [${slide.chunk.cite}]: ${courseExcerpt(slide, 360)}`);

  if (parts.length === 0) parts.push('There is nothing recorded for that yet.');
  return { text: parts.join('\n\n'), provider: 'offline', ms: Date.now() - started };
}

/* ------------------------------------------------------------- the chooser */

export interface GenerateOptions {
  readonly settings: ProviderSettings;
  readonly signal?: AbortSignal;
}

/** One call to the preferred provider. Fallback and checking live in ask(). */
export async function generateOnce(messages: readonly Message[], opts: GenerateOptions): Promise<ProviderResult> {
  if (opts.settings.preferred === 'ollama') return callOllama(messages, opts.settings, opts.signal);
  return callRelay(messages, opts.settings, opts.signal);
}

/** Is a local model reachable? Used to show an honest status. */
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
