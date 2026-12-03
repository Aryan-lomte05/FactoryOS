/**
 * The Foreman relay.
 *
 * Holds the project's Groq key in the deployment's environment and answers
 * every copy of FactoryOS: the website, a local dev server, the desktop app.
 * Nobody using the product is asked for a key.
 *
 * It also owns what happens under load. Groq's free tier gives each model its
 * own token-per-minute bucket, and a demo where several questions arrive
 * close together can empty one. So a 429 moves the request to the next model
 * in the chain instead of failing, and the client is told which model
 * actually answered.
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

interface Body {
  readonly model?: string;
  readonly messages?: Array<{ role: string; content: string }>;
  readonly temperature?: number;
  readonly max_tokens?: number;
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);

  const key = process.env['GROQ_API_KEY'];
  if (!key) return json({ error: 'This deployment has no GROQ_API_KEY configured.' }, 503);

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

  const call = (model: Model): Promise<Response> =>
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

  /* Two passes through the chain. If every bucket is momentarily full, the
   * shortest Retry-After among them is usually a few seconds -- a burst of
   * questions, not a sustained load -- and waiting it out is better than
   * answering without the model. Kept well inside the platform's time limit. */
  for (let pass = 0; pass < 2; pass++) {
    for (const model of order) {
      const upstream = await call(model);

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
      if (upstream.status >= 500) continue;
      // Anything else is our request, and retrying will not change it.
      pass = 2;
      break;
    }

    if (pass === 0 && Number.isFinite(waitSeconds) && waitSeconds <= 9) {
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
