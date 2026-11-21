/**
 * Sir's classroom problems, run as tests.
 *
 * The suite is generated from `runProofs()`, the same array the Proof screen
 * renders. A case cannot pass here and fail on screen, because there is only
 * one definition of it.
 */

import { describe, expect, it } from 'vitest';
import { runProofs, summarise, checkPasses } from '../src/index.js';
import { format } from '@factoryos/engine';

const cases = runProofs();

describe.each(cases.map((c) => [`${c.module} ${c.slide} — ${c.title}`, c] as const))(
  '%s',
  (_name, proofCase) => {
    for (const check of proofCase.checks) {
      it(`${check.label} = ${check.expected}${check.expectedVerdict ? ` (${check.expectedVerdict})` : ''}`, () => {
        expect(check.actual).toBeCloseTo(check.expected, 2);
        if (check.expectedVerdict !== undefined) {
          expect(check.actualVerdict).toBe(check.expectedVerdict);
        }
        expect(checkPasses(check)).toBe(true);
      });
    }
  },
);

describe('proof suite as a whole', () => {
  it('every check passes', () => {
    const s = summarise(cases);
    const failures = cases.flatMap((c) =>
      c.checks.filter((k) => !checkPasses(k)).map((k) => `${c.title}: ${k.label} expected ${k.expected}, got ${k.actual}`),
    );
    expect(failures, failures.join('\n')).toEqual([]);
    expect(s.failed).toBe(0);
  });

  it('covers all three modules', () => {
    const modules = new Set(cases.map((c) => c.module));
    expect([...modules].sort()).toEqual(['Module 3', 'Module 4', 'Module 5']);
  });

  it('formats figures the way a cost sheet prints them', () => {
    expect(format({ value: 1085000, label: 'x', unit: 'INR', inputs: [] })).toBe('₹10,85,000.00');
  });
});
