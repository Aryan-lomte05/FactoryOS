/**
 * Foreman's contract.
 *
 * The model is mocked: what is under test is everything around it. That the
 * company brief carries the right figures, that a slide only appears when it
 * genuinely answers the question, and above all that an answer carrying a
 * figure the engine did not produce never reaches the screen.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ask,
  buildBrief,
  checkGrounding,
  composeOffline,
  extractNumbers,
  isConceptual,
  relevantSlides,
  renderSections,
  selectSections,
  suggestionsFor,
  tidy,
  type Answer,
} from '../src/index.js';
import { benchFactory } from '@factoryos/proof';

const ctx = {
  factory: benchFactory,
  productId: 'PRD-BENCH',
  plan: [{ productId: 'PRD-BENCH', units: 500 }],
};

const settings = { preferred: 'groq' as const, groqModel: 'openai/gpt-oss-120b', relayUrl: 'https://relay.test/api' };

/** A relay that answers with whatever text each call is given. */
function mockRelay(...replies: string[]): ReturnType<typeof vi.fn> {
  let i = 0;
  const fn = vi.fn(async () => {
    const text = replies[Math.min(i, replies.length - 1)] ?? '';
    i++;
    return new Response(
      JSON.stringify({ model: 'openai/gpt-oss-120b', choices: [{ message: { content: text } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

/* ------------------------------------------------------------------ brief */

describe('the company brief', () => {
  const brief = buildBrief(ctx);
  const text = renderSections(brief.sections);

  it('names the company and its product', () => {
    expect(text).toContain('Teak & Co. Furniture Works');
    expect(text).toContain('Teak Bench');
  });

  it('carries the standard cost and its elements, from the engine', () => {
    expect(text).toContain('₹2,300.00');
    expect(text).toContain('₹1,700.00');
    expect(text).toContain('₹400.00');
    expect(text).toContain('₹200.00');
  });

  it('carries every bill-of-materials line and routing step', () => {
    expect(text).toContain('Premium Teak Wood');
    expect(text).toContain('Wood Polish');
    expect(text).toMatch(/Sanding/);
  });

  it('carries the absorption rate, as calculated rather than typed', () => {
    expect(text).toContain('₹50.00 per labour hour');
  });

  it('carries the comparative cost sheet with per-unit forms', () => {
    expect(text).toContain('₹11,75,000.00');
    expect(text).toMatch(/₹25,000\.00 adverse, which is ₹50\.00 a unit/);
  });

  it('carries the variances and a corrective action', () => {
    expect(text).toMatch(/Material price variance/);
    expect(text).toMatch(/Corrective action/);
  });

  it('changes its fingerprint when a figure changes', () => {
    const dearer = {
      ...benchFactory,
      materials: benchFactory.materials.map((m) => (m.id === 'MAT-001' ? { ...m, standardRate: 160 } : m)),
    };
    expect(buildBrief({ ...ctx, factory: dearer }).fingerprint).not.toBe(brief.fingerprint);
  });

  it('leads with the section a question is about, however it is phrased', () => {
    expect(selectSections(brief, 'why did actual cost differ from standard')[0]?.id).toBe('variances');
    expect(selectSections(brief, 'why did actual cost come in above standard?')[0]?.id).toBe('variances');
    expect(selectSections(brief, 'what should we do about the biggest adverse variance')[0]?.id).toBe('variances');
    expect(selectSections(brief, 'what does one teak bench cost to make')[0]?.id).toBe('product:PRD-BENCH');
    expect(selectSections(brief, 'how many must we sell to break even')[0]?.id).toBe('plant');
    expect(selectSections(brief, 'is the plan within capacity')[0]?.id).toBe('plant');
    expect(selectSections(brief, 'where does the overhead absorption rate come from')[0]?.id).toBe('overheads');
    expect(selectSections(brief, 'what is our margin of safety')[0]?.id).toBe('plant');
  });
});

/* ------------------------------------------------------------ verification */

describe('number verification', () => {
  const material = 'Standard cost ₹2,300.00. Net variance ₹25,000.00 adverse, ₹50.00 a unit. P/V ratio 34.4%.';

  it('reads Indian and western grouping, rupee signs and decimals as one number', () => {
    expect(extractNumbers('₹10,85,000.00 and 1,085,000 and Rs. 2,300')).toEqual(['1085000', '1085000', '2300']);
  });

  it('reads the thin spaces gpt-oss puts inside numbers', () => {
    expect(extractNumbers('a 2 000 hour pool')).toEqual(['2000']);
  });

  it('ignores citations and small words-as-numbers', () => {
    expect(extractNumbers('as taught [Module 3, slide 44], in 2 steps')).toEqual([]);
  });

  it('passes an answer that quotes the material', () => {
    expect(checkGrounding('It costs ₹2,300 a bench; the variance is ₹50.00 a unit.', material).grounded).toBe(true);
  });

  it('catches a figure the material does not contain', () => {
    // The exact failure that started this: a slide example's 900 stated as
    // the bench's cost.
    const g = checkGrounding('One bench costs Rs. 900 per unit.', material);
    expect(g.grounded).toBe(false);
    expect(g.ungrounded).toEqual(['900']);
  });

  it('catches arithmetic the model did itself', () => {
    expect(checkGrounding('That is ₹2,350 in all.', material).grounded).toBe(false);
  });
});

/* ------------------------------------------------------------- retrieval */

describe('which slides are used', () => {
  it('uses the allocation slide for a question about allocation', () => {
    const cites = relevantSlides('What is the difference between allocation and apportionment?', 3).map(
      (h) => h.chunk.module,
    );
    expect(cites).toContain(3);
  });

  it('uses no slide rather than a bad one', () => {
    // This once returned a bus-fare exercise.
    const hits = relevantSlides('Is the plan within the plant’s capacity?', 2);
    for (const h of hits) expect(h.chunk.text.toLowerCase()).not.toMatch(/bus/);
  });

  it('never uses a tutorial question sheet as a source', () => {
    for (const q of ['material price variance', 'break even point', 'overhead absorption rate']) {
      for (const h of relevantSlides(q, 3)) expect(h.chunk.kind).toBe('module');
    }
  });

  it('tells a definition from a question about the company', () => {
    expect(isConceptual('What is the difference between allocation and apportionment?')).toBe(true);
    expect(isConceptual('What does one Teak Bench cost to make?', ['Teak Bench'])).toBe(false);
    expect(isConceptual('What is our margin of safety?')).toBe(false);
  });
});

/* ----------------------------------------------------------------- answers */

describe('asking', () => {
  it('answers the cost question with the company figure, not a slide example', async () => {
    mockRelay('One Teak Bench has a standard cost of ₹2,300.00, of which direct material is ₹1,700.00.');
    const a = await ask('What does one Teak Bench cost to make, and which element dominates?', ctx, { settings });
    expect(a.verified).toBe(true);
    expect(a.provider).toBe('groq');
    expect(a.text).toContain('2,300');
  });

  it('retries once when the model invents a figure, and keeps the corrected answer', async () => {
    // 875 appears nowhere in the company's figures. (900 would not do: it is
    // a real Teak & Co. figure -- profit per bench at standard -- and the
    // verifier proves a figure came from the engine, not that it was
    // attributed to the right line.)
    const relay = mockRelay(
      'One bench costs Rs. 875 per unit.',
      'One bench costs ₹2,300.00 at standard.',
    );
    const a = await ask('What does one unit cost?', ctx, { settings });
    expect(relay).toHaveBeenCalledTimes(2);
    expect(a.verified).toBe(true);
    expect(a.text).toContain('2,300');
    expect(a.text).not.toContain('875');
  });

  it('replaces an answer that still invents a figure with the engine’s own', async () => {
    mockRelay('It costs 875.', 'It still costs 875.');
    const a = await ask('What does one unit cost?', ctx, { settings });
    expect(a.provider).toBe('offline');
    expect(a.fellBack?.reason).toMatch(/did not produce/);
    expect(a.text).not.toMatch(/\b875\b/);
    expect(a.verified).toBe(true);
  });

  it('answers from the brief when the network is down', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('fetch failed');
    }));
    const a = await ask('Why did actual cost come in above standard?', ctx, { settings });
    expect(a.provider).toBe('offline');
    expect(a.text).toMatch(/variance/i);
    expect(a.text).toContain('25,000');
  });

  it('serves a repeated question from the cache without calling the model', async () => {
    const relay = mockRelay('₹2,300.00 at standard.');
    const store = new Map<string, Answer>();
    const cache = { get: (k: string) => store.get(k), set: (k: string, v: Answer) => void store.set(k, v) };
    await ask('What does one unit cost?', ctx, { settings, cache });
    const again = await ask('What does one unit cost?', ctx, { settings, cache });
    expect(relay).toHaveBeenCalledTimes(1);
    expect(again.cached).toBe(true);
  });

  it('does not serve a cached answer once a figure has changed', async () => {
    const relay = mockRelay('₹2,300.00 at standard.', '₹2,400.00 at standard.');
    const store = new Map<string, Answer>();
    const cache = { get: (k: string) => store.get(k), set: (k: string, v: Answer) => void store.set(k, v) };
    await ask('What does one unit cost?', ctx, { settings, cache });
    const dearer = {
      ...benchFactory,
      materials: benchFactory.materials.map((m) => (m.id === 'MAT-001' ? { ...m, standardRate: 160 } : m)),
    };
    await ask('What does one unit cost?', { ...ctx, factory: dearer }, { settings, cache });
    expect(relay).toHaveBeenCalledTimes(2);
  });
});

/* ------------------------------------------------------------------- misc */

describe('presentation', () => {
  it('strips markdown and normalises citation brackets', () => {
    expect(tidy('**Total** is ₹2,300 【Module 3, slide 21】')).toBe('Total is ₹2,300 [Module 3, slide 21]');
  });

  it('composes an offline answer from the company, never a stray tutorial', () => {
    const brief = buildBrief(ctx);
    const r = composeOffline(selectSections(brief, 'is the plan within capacity'));
    expect(r.text).toMatch(/Bench Works/);
    expect(r.text).not.toMatch(/bus/i);
  });

  it('offers suggestions that name the product and only ask what can be answered', () => {
    const s = suggestionsFor(ctx);
    expect(s[0]).toContain('Teak Bench');
    expect(s.some((q) => /above standard/.test(q))).toBe(true);
    const none = suggestionsFor({ ...ctx, factory: { ...benchFactory, actuals: [] } });
    expect(none.some((q) => /above standard/.test(q))).toBe(false);
  });
});
