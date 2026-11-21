/**
 * Foreman's contract.
 *
 * None of these call a model. What is worth testing here is the part that
 * must hold whether or not a model is reachable: that a question is routed to
 * the right source, that the prompt carries only figures the engine computed,
 * and that with no model at all an answer is still produced and still cited.
 */

import { describe, expect, it } from 'vitest';
import { buildUserPrompt, composeOffline, normaliseCitations } from '../src/providers.js';
import { collectFacts, routeTopic } from '../src/facts.js';
import { benchFactory } from '@factoryos/proof';
import type { Hit } from '@factoryos/rag';

const slide: Hit = {
  chunk: {
    id: 'm3-s44',
    doc_id: 'm3',
    doc_title: 'Module 3',
    kind: 'module',
    module: 3,
    slide: 44,
    heading: 'Cost Allocation & Cost Apportionment',
    text: 'Apportionment splits a shared cost across departments on a base.',
    cite: 'Module 3, slide 44',
  },
  score: 1,
  matched: ['apportion'],
  snippet: 'Apportionment splits a shared cost across departments on a base.',
};

describe('citation normalisation', () => {
  it('rewrites the bracket glyphs a model reaches for', () => {
    expect(normaliseCitations('as taught 【Module 3, slide 44】.')).toBe(
      'as taught [Module 3, slide 44].',
    );
    expect(normaliseCitations('［Module 4］')).toBe('[Module 4]');
  });

  it('leaves ordinary brackets alone', () => {
    expect(normaliseCitations('already [Module 5, slide 31] fine')).toBe(
      'already [Module 5, slide 31] fine',
    );
  });
});

describe('topic routing', () => {
  it('sends a definitional question to the syllabus', () => {
    expect(routeTopic('What is apportionment?')).toBe('concept');
    expect(routeTopic('difference between allocation and apportionment')).toBe('concept');
    expect(routeTopic('define margin of safety')).toBe('concept');
    expect(routeTopic('what is the formula for break even')).toBe('concept');
  });

  it('sends a question about this factory to the engine', () => {
    // The possessive is what separates them: "our rate" is about this plant,
    // "the rate" is about the subject.
    expect(routeTopic('what is our overhead absorption rate')).not.toBe('concept');
    expect(routeTopic('why did actual cost differ from standard')).toBe('variances');
    expect(routeTopic('is the plan within capacity')).toBe('capacity');
    expect(routeTopic('how many must we sell to break even')).toBe('break-even');
  });
});

describe('facts come from the engine, and only from the engine', () => {
  const ctx = {
    factory: benchFactory,
    productId: 'PRD-BENCH',
    plan: [{ productId: 'PRD-BENCH', units: 500 }],
  };

  it('collects the real standard cost', () => {
    const set = collectFacts('standard-cost', ctx);
    const total = set.facts.find((f) => f.label.startsWith('Standard cost'));
    expect(total?.value).toBe('₹2,300.00 per unit');
    expect(set.observations.join(' ')).toContain('2,300');
  });

  it('collects the derived absorption rate, not a typed one', () => {
    const set = collectFacts('overheads', ctx);
    const rate = set.facts.find((f) => f.label.includes('absorption rate'));
    expect(rate?.value).toBe('₹50.00 per hour');
  });

  it('says plainly when there is nothing to report rather than inventing', () => {
    const set = collectFacts('variances', {
      ...ctx,
      factory: { ...benchFactory, actuals: [] },
    });
    expect(set.facts).toEqual([]);
    expect(set.observations.join(' ')).toMatch(/no actual results/i);
  });

  it('answers a concept question with no figures at all', () => {
    const set = collectFacts('concept', ctx);
    expect(set.facts).toEqual([]);
  });
});

describe('the prompt', () => {
  it('carries the figures and the sources the answer may use', () => {
    const prompt = buildUserPrompt(
      'why did it cost more?',
      {
        topic: 'variances',
        facts: [{ label: 'Net variance', value: '₹75.00 (A)' }],
        observations: ['The teak price rose.'],
      },
      [slide],
    );

    expect(prompt).toContain('Net variance: ₹75.00 (A)');
    expect(prompt).toContain('The teak price rose.');
    expect(prompt).toContain('[Module 3, slide 44]');
    expect(prompt).toContain('Apportionment splits a shared cost');
  });

  it('says "(none)" rather than omitting a section, so the model cannot mistake absence for licence', () => {
    const prompt = buildUserPrompt('x', { topic: 'concept', facts: [], observations: [] }, []);
    expect(prompt).toContain('FIGURES');
    expect(prompt).toContain('(none)');
  });
});

describe('the offline composer', () => {
  it('quotes the retrieved passage with its citation when there is no model', () => {
    const out = composeOffline(
      { topic: 'concept', facts: [], observations: ['Answered from the syllabus.'] },
      [slide],
    );
    expect(out.provider).toBe('offline');
    expect(out.text).toContain('[Module 3, slide 44]');
    expect(out.text).toContain('Apportionment splits a shared cost across departments on a base.');
  });

  it('leads with the engine figures when there are any', () => {
    const out = composeOffline(
      {
        topic: 'standard-cost',
        facts: [{ label: 'Standard cost', value: '₹2,300.00' }],
        observations: ['The bench costs ₹2,300.00 to make.'],
      },
      [],
    );
    expect(out.text).toContain('₹2,300.00');
  });

  it('never returns nothing', () => {
    const out = composeOffline({ topic: 'overview', facts: [], observations: [] }, []);
    expect(out.text.length).toBeGreaterThan(0);
    expect(out.provider).toBe('offline');
  });
});
