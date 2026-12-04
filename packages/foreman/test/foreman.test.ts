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
  scoreSections,
  selectSections,
  suggestionsFor,
  tidy,
  type Answer,
} from '../src/index.js';
import { benchFactory, teakCompany } from '@factoryos/proof';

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

  it('puts the headline figures first, then the section the question is about', () => {
    // The glance always leads: models anchor on what they read first.
    const lead = (q: string): string | undefined => selectSections(brief, q)[1]?.id;
    expect(selectSections(brief, 'anything')[0]?.id).toBe('glance');
    expect(lead('why did actual cost differ from standard')).toBe('variances:PRD-BENCH');
    expect(lead('why did actual cost come in above standard?')).toBe('variances:PRD-BENCH');
    expect(lead('what should we do about the biggest adverse variance')).toBe('variances:PRD-BENCH');
    expect(lead('what does one teak bench cost to make')).toBe('product:PRD-BENCH');
    expect(lead('how many labour hours does a bench take')).toBe('product:PRD-BENCH');
    expect(lead('where does the overhead absorption rate come from')).toBe('overheads');
    expect(lead('how many must we sell to break even')).toBe('plant');
    expect(lead('is the plan within capacity')).toBe('plant');
    expect(lead('what profit did we actually make, compared with standard')).toBe('cost-sheet:PRD-BENCH');
  });

  it('states the unit cost, standard and actual, in the headline', () => {
    const glance = brief.sections.find((s) => s.id === 'glance')?.lines.join(' ') ?? '';
    expect(glance).toContain('₹2,300.00');
    expect(glance).toContain('₹2,350.00');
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

  it('ignores slide, module and step references written in prose', () => {
    // A model writing "as slide 44 shows" once had its whole answer rejected
    // for stating the figure 44.
    expect(extractNumbers('as slide 44 shows, and Module 3 explains in step 4, see M3 s47-48')).toEqual([]);
    expect(extractNumbers('Tutorial 9 covers it; slides 19 to 21 work the example')).toEqual([]);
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

/* ------------------------------------------------------------------ trail */

describe('a company of several products', () => {
  const plan = [
    { productId: 'PRD-BENCH', units: 500 },
    { productId: 'PRD-TABLE', units: 300 },
  ];
  const brief = buildBrief({ factory: teakCompany, productId: 'PRD-BENCH', plan });

  it('sends the part a question is about, even when it names a product with sections of its own', () => {
    const q = 'What does a Teak & Glass Coffee Table cost to make, and why is overhead absorbed at ₹40 an hour?';
    const sent = selectSections(brief, q).map((s) => s.id);
    expect(sent).toContain('overheads');
    expect(sent).toContain('product:PRD-TABLE');
    expect(sent).not.toContain('cost-sheet:PRD-BENCH');
  });

  it('says a matched part was left out for room, not that nothing pointed to it', () => {
    const q = 'Why is overhead absorbed at ₹40 an hour for the coffee table?';
    const tight = selectSections(brief, q, 3000);
    const scores = scoreSections(brief.sections, tight, q);
    // Overheads is what the question is about, so it outranks the table's
    // other sections even though they share the table's name.
    expect(scores.find((s) => s.id === 'overheads')?.used).toBe(true);
    const sheet = scores.find((s) => s.id === 'cost-sheet:PRD-TABLE');
    expect(sheet?.used).toBe(false);
    expect(sheet?.why).toMatch(/closer matches filled/);
    for (const s of scores.filter((x) => !x.used && x.matched.length === 0)) {
      expect(s.why).toMatch(/nothing in the question pointed here/);
    }
  });

  it('accounts for the whole variance on cost of sales, naming every overhead in it', () => {
    const lines = brief.sections.find((s) => s.id === 'variances:PRD-TABLE')!.lines;
    expect(lines).toContain(
      'On the cost sheet, cost of sales is ₹35,500.00 adverse in all: the material and labour variances above, plus factory overheads ₹2,000.00 adverse and selling & distribution overheads ₹500.00 adverse.',
    );
  });

  it("says where a service department's cost went, department by department", () => {
    const lines = brief.sections.find((s) => s.id === 'overheads')!.lines.join('\n');
    expect(lines).toContain('Maintenance passes on ₹20,000.00 to the departments it serves: Bench Works ₹16,000.00 (80.0%), Table Works ₹4,000.00 (20.0%).');
  });

  it('keeps a cost sheet and a variance account for every product', () => {
    const ids = brief.sections.map((s) => s.id);
    for (const p of ['PRD-BENCH', 'PRD-TABLE']) {
      expect(ids).toContain(`product:${p}`);
      expect(ids).toContain(`cost-sheet:${p}`);
      expect(ids).toContain(`variances:${p}`);
    }
  });

  it('answers a question about the table from the table, even with the bench in view', () => {
    const lead = (q: string) => selectSections(brief, q)[1]?.id;
    expect(lead('What does the coffee table cost to make?')).toBe('product:PRD-TABLE');
    expect(lead('Why did the table come in above standard?')).toBe('variances:PRD-TABLE');
    expect(lead('Why did the bench come in above standard?')).toBe('variances:PRD-BENCH');
  });

  it('carries the full sheet: WIP, scrap, stocks and the table’s scrap-driven usage variance', () => {
    const text = renderSections(brief.sections);
    expect(text).toContain('Less: Closing WIP');
    expect(text).toContain('Less: Sale of scrap');
    expect(text).toContain('Add: Opening finished goods');
    expect(text).toMatch(/Material usage variance — Premium Teak Wood: ₹15,000\.00 adverse/);
  });
});

describe('the trail', () => {
  it('traces every figure in the answer to the engine line it was copied from', async () => {
    mockRelay('One Teak Bench has a standard cost of ₹2,300.00, of which direct material is ₹1,700.00.');
    const a = await ask('What does one Teak Bench cost to make?', ctx, { settings });
    expect(a.trail.question.kind).toBe('about the company');
    expect(a.trail.question.product).toBe('Teak Bench');
    expect(a.trail.figures.map((f) => f.figure)).toEqual(['₹2,300.00', '₹1,700.00']);
    for (const f of a.trail.figures) {
      expect(f.from).toBe('company');
      // The line really holds the figure: it is a line of the brief, not a summary.
      expect(f.line).toContain(f.figure);
    }
    expect(a.trail.attempts).toHaveLength(1);
    expect(a.trail.attempts[0]?.outcome).toBe('accepted');
  });

  it('traces a figure to the product the question names, not the first product that has it', async () => {
    // ₹200.00 is the overhead in a bench and in a table alike.
    mockRelay('The coffee table absorbs ₹200.00 of overhead a piece at standard.');
    const plan = [
      { productId: 'PRD-BENCH', units: 500 },
      { productId: 'PRD-TABLE', units: 300 },
    ];
    const a = await ask('What overhead does a coffee table absorb?', { factory: teakCompany, productId: 'PRD-BENCH', plan }, { settings });
    expect(a.trail.question.product).toBe('Teak & Glass Coffee Table');
    const f = a.trail.figures.find((x) => x.figure === '₹200.00');
    expect(f?.from).toBe('company');
    expect(f?.line).toContain('Coffee Table');
    expect(f?.line).not.toMatch(/^Teak Bench/);
  });

  it('counts the figures it checked the same way the trail lists them', async () => {
    // ₹2,300.00 twice is one figure: the badge and the trail must agree.
    mockRelay('A bench costs ₹2,300.00. Yes, ₹2,300.00, of which material is ₹1,700.00.');
    const a = await ask('What does one Teak Bench cost to make?', ctx, { settings });
    expect(a.checkedFigures).toBe(2);
    expect(a.trail.figures).toHaveLength(a.checkedFigures);
  });

  it('records the rejected draft and the figure that sank it', async () => {
    mockRelay('One bench costs Rs. 875 per unit.', 'One bench costs ₹2,300.00 at standard.');
    const a = await ask('What does one unit cost?', ctx, { settings });
    expect(a.trail.attempts.map((x) => x.outcome)).toEqual(['rejected', 'accepted']);
    expect(a.trail.attempts[0]?.rejected).toEqual(['875']);
    expect(a.trail.outcome).toMatch(/second draft/);
  });

  it('shows the parts of the company it used and why', async () => {
    mockRelay('The net variance is ₹25,000.00 adverse.');
    const a = await ask('Why did actual cost come in above standard?', ctx, { settings });
    const variances = a.trail.company.sections.find((s) => s.id === 'variances:PRD-BENCH');
    expect(variances?.used).toBe(true);
    expect(variances?.matched).toContain('above standard');
    expect(a.trail.company.sections[0]?.id).toBe('glance');
  });

  it('keeps the slides it turned away, with the reason', async () => {
    mockRelay('Allocation charges a cost wholly to one department [Module 3, slide 44].');
    const a = await ask('What is the difference between allocation and apportionment?', ctx, { settings });
    expect(a.trail.question.kind).toBe('about the subject');
    expect(a.trail.course.slides.some((s) => s.used)).toBe(true);
    for (const s of a.trail.course.slides.filter((x) => !x.used)) expect(s.why).toMatch(/%|better slide/);
  });

  it('says plainly when no model was reached', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('fetch failed');
    }));
    const a = await ask('Is the plan within capacity?', ctx, { settings });
    expect(a.trail.attempts[0]?.outcome).toBe('failed');
    expect(a.trail.outcome).toMatch(/engine/);
    expect(a.trail.figures.every((f) => f.from === 'company')).toBe(true);
  });
});

/* ------------------------------------------------------------------- misc */

describe('presentation', () => {
  it('strips markdown and normalises citation brackets', () => {
    expect(tidy('**Total** is ₹2,300 【Module 3, slide 21】')).toBe('Total is ₹2,300 [Module 3, slide 21]');
  });

  it('writes digit groups the way the app does, not with narrow spaces', () => {
    expect(tidy('₹50 000 and ₹2 00 000 on 500 units')).toBe('₹50,000 and ₹2,00,000 on 500 units');
  });

  it("drops the prompt's section labels and closes up a spaced percent", () => {
    expect(tidy('a P/V ratio of 36.0 % [COMPANY]. As taught [COURSE].')).toBe('a P/V ratio of 36.0%. As taught.');
  });

  it('tells the model plainly that clean data is clean', () => {
    const lines = renderSections(buildBrief(ctx).sections.filter((s) => s.id === 'validation'));
    expect(lines).toMatch(/passes every check/);
    expect(lines).toMatch(/nothing inconsistent/);
  });

  it('composes an offline answer from the company, never a stray tutorial', () => {
    const brief = buildBrief(ctx);
    const q = 'is the plan within capacity';
    const r = composeOffline(selectSections(brief, q), [], q);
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
