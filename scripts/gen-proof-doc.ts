/**
 * Generate docs/PROOF.md from the proof suite itself.
 *
 * A verification table written by hand is a table that drifts. This one is
 * emitted from the same array Vitest runs and the Proof screen renders, so the
 * document cannot claim a result the engine does not produce.
 *
 *   npx tsx scripts/gen-proof-doc.ts
 */

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkPasses, runProofs, summarise, type ProofCheck } from '../packages/proof/src/index.js';
import { formatINR } from '../packages/engine/src/index.js';

function render(c: ProofCheck, which: 'expected' | 'actual'): string {
  const v = which === 'expected' ? c.expected : c.actual;
  const verdict = which === 'expected' ? c.expectedVerdict : c.actualVerdict;
  const tail = verdict && verdict !== 'NIL' ? ` (${verdict})` : '';

  switch (c.unit) {
    case 'holds':
      return v === 1 ? 'holds' : 'fails';
    case 'units':
      return `${Number.isInteger(v) ? v.toLocaleString('en-IN') : v.toFixed(2)} units${tail}`;
    case 'hours':
      return `${v} hrs${tail}`;
    case 'INR/hour':
      return `${formatINR(v)}/hr${tail}`;
    case 'INR/unit':
      return `${formatINR(v)}/unit${tail}`;
    default:
      return `${formatINR(v)}${tail}`;
  }
}

const cases = runProofs();
const s = summarise(cases);

const lines: string[] = [
  '# Proof',
  '',
  '> **This file is generated.** Run `npx tsx scripts/gen-proof-doc.ts` to rebuild it.',
  '',
  'Every problem worked through in class, executed against the engine and checked against the',
  'published answer. The same array drives Vitest, the in-app Proof screen and this document, so a',
  'case cannot pass in one and fail in another.',
  '',
  '```',
  `Problems  ${s.cases}`,
  `Checks    ${s.checks}`,
  `Passed    ${s.passed}`,
  `Failed    ${s.failed}`,
  '```',
  '',
  '---',
  '',
];

for (const [i, c] of cases.entries()) {
  const failed = c.checks.filter((k) => !checkPasses(k)).length;
  const mark = failed === 0 ? 'all pass' : `${failed} FAILING`;

  lines.push(
    `## ${String(i + 1).padStart(2, '0')} · ${c.title}`,
    '',
    `**${c.module} — ${c.slide}** · ${c.checks.length} checks, ${mark}`,
    '',
    `> ${c.question}`,
    '',
    '| Check | Published answer | FactoryOS | |',
    '|---|---:|---:|:--|',
  );

  for (const k of c.checks) {
    const ok = checkPasses(k) ? 'match' : '**differs**';
    lines.push(`| ${k.label} | ${render(k, 'expected')} | ${render(k, 'actual')} | ${ok} |`);
  }
  lines.push('');
}

lines.push(
  '---',
  '',
  '## Notes on the three that are not on any slide',
  '',
  '**Reciprocal service departments.** The textbook re-apportions on a fixed ratio, which only works',
  'when service departments serve production and nothing else. The case here has a canteen feeding',
  'the maintenance crew while maintenance services the canteen, so no ratio exists. The expected',
  'figures are hand-solved from `C = 10,000 + 0.10M` and `M = 6,000 + 0.20C` and asserted against the',
  "engine's Gaussian elimination.",
  '',
  '**The chain holds.** Raise one overhead pool and nothing else; the absorption rate, the overhead',
  'per unit and the standard cost must all move together. This is the integration claim the whole',
  'project rests on, checked rather than asserted.',
  '',
  '**Conservation.** Whatever the apportionment bases and however the service departments resolve,',
  'the production departments between them must absorb exactly the overhead the factory incurred —',
  'nothing created, nothing stranded. It holds across all three overhead fixtures.',
  '',
);

const out = fileURLToPath(new URL('../docs/PROOF.md', import.meta.url));
writeFileSync(out, lines.join('\n'), 'utf8');
console.log(`Wrote ${out}: ${s.cases} problems, ${s.passed}/${s.checks} checks passing.`);
