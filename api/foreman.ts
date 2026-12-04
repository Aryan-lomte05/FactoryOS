/**
 * The Foreman relay.
 *
 * Holds the project's Groq key in the deployment's environment and answers
 * every copy of FactoryOS: the website, a local dev server, the desktop app.
 * Nobody using the product is asked for a key.
 *
 * It also owns what happens under load. Groq's free tier gives each model its
 * own token-per-minute bucket, and a demo where several questions arrive
 * close together can empty one. So a 429 moves the request on instead of
 * failing, and the client is told which model actually answered.
 *
 * More than one key can be configured. Groq's limits belong to the account a
 * key was made in, so keys from different accounts are separate buckets: a
 * request tries the best model on every key before it settles for a smaller
 * model, and a key that has been revoked is simply passed over. Requests start
 * from a different key each time, so the load is spread rather than one key
 * emptied first.
 *
 *   GROQ_API_KEY                      one key
 *   GROQ_API_KEY_2 … GROQ_API_KEY_9   more keys, one per variable
 *   GROQ_API_KEYS                     or several in one, separated by commas
 */

export const config = { runtime: 'edge' };

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

/** Tried in order. Each has a separate rate-limit bucket. */
const CHAIN = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'] as const;
type Model = (typeof CHAIN)[number];

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

/** Every configured key, once each, in the order given. */
function keys(): string[] {
  const env = process.env;
  const raw = [
    env['GROQ_API_KEY'],
    ...Array.from({ length: 8 }, (_, i) => env[`GROQ_API_KEY_${i + 2}`]),
    ...(env['GROQ_API_KEYS'] ?? '').split(/[\s,]+/),
  ];
  return [...new Set(raw.map((k) => (k ?? '').trim()).filter(Boolean))];
}

interface Body {
  readonly model?: string;
  readonly messages?: Array<{ role: string; content: string }>;
  readonly temperature?: number;
  readonly max_tokens?: number;
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);

  const all = keys();
  if (all.length === 0) return json({ error: 'This deployment has no GROQ_API_KEY configured.' }, 503);
  const start = Math.floor(Math.random() * all.length);
  const pool = [...all.slice(start), ...all.slice(0, start)];

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return json({ error: 'Body is not valid JSON.' }, 400);
  }

  const messages = body.messages ?? [];
  if (!Array.isArray(messages) || messages.length === 0) return json({ error: 'No messages were sent.' }, 400);
  if (JSON.stringify(messages).length > 60_000) return json({ error: 'That request is too large.' }, 413);

  // Start from the requested model if it is one we allow, then the rest.
  const requested = CHAIN.find((m) => m === body.model) ?? CHAIN[0];
  const order: Model[] = [requested, ...CHAIN.filter((m) => m !== requested)];

  const call = (model: Model, key: string): Promise<Response> =>
    fetch(GROQ_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages,
        temperature: Math.min(1, Math.max(0, body.temperature ?? 0.2)),
        max_tokens: Math.min(1200, body.max_tokens ?? 600),
        // gpt-oss reasons before it answers; "low" keeps the answer and cuts
        // the reasoning tokens by about three quarters, which is most of what
        // spends the rate limit.
        ...(model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {}),
      }),
    });

  let last: Response | undefined;
  let waitSeconds = Infinity;
  const revoked = new Set<string>();

  /* Two passes. If every bucket on every key is momentarily full, the
   * shortest Retry-After among them is usually a few seconds -- a burst of
   * questions, not a sustained load -- and waiting it out is better than
   * answering without the model. Kept well inside the platform's time limit. */
  attempts: for (let pass = 0; pass < 2; pass++) {
    for (const model of order) {
      for (const key of pool) {
        if (revoked.has(key)) continue;
        const upstream = await call(model, key);

        if (upstream.ok) {
          const data = (await upstream.json()) as Record<string, unknown>;
          return json({ ...data, model }, 200);
        }

        last = upstream;
        if (upstream.status === 429) {
          const after = Number(upstream.headers.get('retry-after'));
          if (Number.isFinite(after) && after > 0) waitSeconds = Math.min(waitSeconds, after);
          continue;
        }
        // A key that is wrong or revoked is skipped for the rest of the request.
        if (upstream.status === 401 || upstream.status === 403) {
          revoked.add(key);
          continue;
        }
        if (upstream.status >= 500) continue;
        // Anything else is our request, and retrying will not change it.
        break attempts;
      }
    }

    if (pass === 0 && revoked.size < pool.length && Number.isFinite(waitSeconds) && waitSeconds <= 9) {
      await new Promise((r) => setTimeout(r, Math.ceil(waitSeconds * 1000) + 250));
      waitSeconds = Infinity;
      continue;
    }
    break;
  }

  const detail = last ? await last.text().catch(() => '') : '';
  return json({ error: 'The AI service is busy.', detail: detail.slice(0, 300) }, last?.status ?? 502);
}

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS },
  });
}
