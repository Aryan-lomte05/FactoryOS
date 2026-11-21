/**
 * The Foreman relay.
 *
 * On the deployed site there is no good place to put a Groq key: anything the
 * browser can read, a visitor can read. This function holds the key server
 * side and forwards the conversation, so the hosted demo can use a model
 * without handing its credentials to everyone who opens the page.
 *
 * The desktop and offline builds never call this. They either use a key the
 * user pasted in themselves, a model on their own machine, or no model at all.
 */

export const config = { runtime: 'edge' };

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

/** Models this relay will forward to. An open `model` field is an open wallet. */
const ALLOWED_MODELS = new Set([
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
  'allam-2-7b',
]);

interface Body {
  readonly model?: string;
  readonly messages?: Array<{ role: string; content: string }>;
  readonly temperature?: number;
  readonly max_tokens?: number;
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return json({ error: 'Use POST.' }, 405);
  }

  const key = process.env['GROQ_API_KEY'];
  if (!key) {
    // Say so plainly: the client falls back to a local model or to no model,
    // and a clear reason is more useful than a generic 500.
    return json({ error: 'This deployment has no GROQ_API_KEY configured.' }, 503);
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return json({ error: 'Body is not valid JSON.' }, 400);
  }

  const model = body.model ?? 'openai/gpt-oss-120b';
  if (!ALLOWED_MODELS.has(model)) {
    return json({ error: `Model "${model}" is not available through this relay.` }, 400);
  }

  const messages = body.messages ?? [];
  if (!Array.isArray(messages) || messages.length === 0) {
    return json({ error: 'No messages were sent.' }, 400);
  }

  // Cap the request so a crafted payload cannot run up a bill.
  const size = JSON.stringify(messages).length;
  if (size > 60_000) {
    return json({ error: 'That request is too large.' }, 413);
  }

  const upstream = await fetch(GROQ_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages,
      temperature: Math.min(1, Math.max(0, body.temperature ?? 0.3)),
      max_tokens: Math.min(1200, body.max_tokens ?? 700),
    }),
  });

  // Pass the upstream body through unchanged: the client already knows how to
  // read an OpenAI-shaped response, and rewriting it here would only hide
  // whatever Groq is actually saying.
  return new Response(upstream.body, {
    status: upstream.status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
