/**
 * Retrieval quality.
 *
 * A search engine with no tests is a search engine nobody can change. These
 * fix the behaviour that matters: a question phrased the way a student would
 * phrase it must reach the slide that actually answers it — including when
 * the student writes an abbreviation the slide never uses, or quotes a figure
 * in a format the slide does not use either.
 */

import { describe, expect, it } from 'vitest';
import { syllabus, tokenize, CORPUS } from '../src/index.js';

const index = syllabus();

/** The modules a query's top hits landed in. */
const modulesFor = (q: string, n = 4): Array<number | null> =>
  index.search(q, { limit: n }).map((h) => h.chunk.module);

const topText = (q: string): string => index.search(q, { limit: 1 })[0]?.chunk.text.toLowerCase() ?? '';

describe('the corpus', () => {
  it('holds all five modules and the tutorials', () => {
    const modules = CORPUS.documents.filter((d) => d.kind === 'module').map((d) => d.module);
    expect(modules.sort()).toEqual([1, 2, 3, 4, 5]);
    expect(CORPUS.documents.filter((d) => d.kind === 'tutorial').length).toBeGreaterThanOrEqual(9);
  });

  it('is indexed', () => {
    expect(index.size).toBeGreaterThan(200);
    expect(index.vocabularySize).toBeGreaterThan(1500);
  });

  it('every chunk can cite itself', () => {
    for (const c of CORPUS.chunks) {
      expect(c.cite).toBeTruthy();
      expect(c.text.length).toBeGreaterThan(0);
    }
  });
});

describe('tokenisation', () => {
  it('expands abbreviations so a question reaches a slide that spells it out', () => {
    expect(tokenize('BEP')).toContain('break');
    expect(tokenize('BEP')).toContain('even');
    expect(tokenize('MoS')).toContain('margin');
    expect(tokenize('WIP')).toContain('progress');
    expect(tokenize('COGS')).toEqual(expect.arrayContaining(['cost', 'good', 'sold']));
  });

  it('normalises a figure however it is written', () => {
    const a = tokenize('₹10,85,000');
    const b = tokenize('1085000');
    const c = tokenize('10,85,000.00');
    expect(a).toEqual(b);
    expect(c).toEqual(b);
  });

  it('keeps spelling variants findable in both directions', () => {
    expect(tokenize('labor')).toContain('labour');
    expect(tokenize('labour')).toContain('labor');
  });

  it('drops stopwords but keeps the subject terms', () => {
    const t = tokenize('What is the formula for the break even point?');
    expect(t).not.toContain('what');
    expect(t).not.toContain('the');
    expect(t).toContain('break');
    expect(t).toContain('formula');
  });
});

describe('finding the right slide', () => {
  it('break-even goes to Module 4', () => {
    expect(modulesFor('what is the break even point formula')).toContain(4);
  });

  it('an abbreviation finds the slide that spells it out', () => {
    // No slide in the corpus writes "BEP" in the way the question does.
    expect(modulesFor('BEP calculation')).toContain(4);
  });

  it('margin of safety goes to Module 4', () => {
    expect(topText('margin of safety')).toContain('margin of safety');
  });

  it('apportionment goes to Module 3', () => {
    expect(modulesFor('difference between allocation and apportionment')).toContain(3);
    expect(topText('cost apportionment basis')).toMatch(/apportion/);
  });

  it('material variances go to Module 5', () => {
    expect(modulesFor('material price variance formula')).toContain(5);
    expect(topText('material usage variance')).toMatch(/usage variance/);
  });

  it('labour variances go to Module 5', () => {
    expect(topText('labour efficiency variance')).toMatch(/efficiency variance/);
  });

  it('accounting concepts go to Module 1', () => {
    expect(modulesFor('going concern concept')).toContain(1);
  });

  it('ratios go to Module 2', () => {
    expect(modulesFor('current ratio liquidity')).toContain(2);
  });

  it('a quoted figure finds the slide it is printed on', () => {
    const hit = index.search('cost of sales 10,85,000', { limit: 3 })[0];
    expect(hit?.chunk.module).toBe(3);
    expect(hit?.chunk.text).toContain('10,85,000');
  });

  it('the standard cost of the bench is findable', () => {
    const hit = index.search('standard cost bench teak wood routing', { limit: 1 })[0];
    expect(hit?.chunk.module).toBe(3);
    expect(hit?.chunk.text.toLowerCase()).toMatch(/teak|bench/);
  });

  it('an abbreviation only the tutorials use still resolves', () => {
    const hits = index.search('EBQ formula', { limit: 5 });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => /batch|ebq/i.test(h.chunk.text))).toBe(true);
  });
});

describe('result quality', () => {
  it('returns nothing for a query with no subject terms', () => {
    expect(index.search('the and of is')).toEqual([]);
    expect(index.search('')).toEqual([]);
  });

  it('returns nothing rather than noise for an off-topic question', () => {
    // "photosynthesis" shares no vocabulary with the corpus at all.
    expect(index.search('photosynthesis chlorophyll')).toEqual([]);
  });

  it('ranks a lecture slide above a tutorial question on the same term', () => {
    const hits = index.search('contribution per unit', { limit: 6 });
    const firstModule = hits.findIndex((h) => h.chunk.kind === 'module');
    const firstTutorial = hits.findIndex((h) => h.chunk.kind === 'tutorial');
    if (firstTutorial !== -1 && firstModule !== -1) {
      expect(firstModule).toBeLessThan(firstTutorial);
    }
    expect(firstModule).not.toBe(-1);
  });

  it('every hit reports which terms it matched, and a snippet', () => {
    for (const hit of index.search('overhead absorption rate machine hour')) {
      expect(hit.matched.length).toBeGreaterThan(0);
      expect(hit.snippet.length).toBeGreaterThan(0);
      expect(hit.snippet.length).toBeLessThanOrEqual(301);
      expect(hit.score).toBeGreaterThan(0);
    }
  });

  it('can be restricted to one module', () => {
    const hits = index.search('cost', { module: 5, limit: 8 });
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(h.chunk.module).toBe(5);
  });

  it('is fast enough to run on every keystroke', () => {
    const queries = [
      'break even point',
      'material price variance',
      'overhead absorption',
      'margin of safety',
      'cost sheet adjustments',
    ];
    const started = performance.now();
    for (let i = 0; i < 40; i++) for (const q of queries) index.search(q);
    const perQuery = (performance.now() - started) / (40 * queries.length);
    expect(perQuery).toBeLessThan(12);
  });
});
