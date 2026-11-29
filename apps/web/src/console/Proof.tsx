/**
 * The Proof screen.
 *
 * Sir's classroom problems, executed against the engine in the browser while
 * he watches, and checked against the answer printed on his slide. This is the
 * answer to "how do I know your tool is right?" -- not a claim, a run.
 *
 * The cases come from @factoryos/proof, the same array the Vitest suite uses,
 * so this screen and the test suite can never disagree.
 */

import { useMemo, useState, type ReactElement } from 'react';
import clsx from 'clsx';
import { Check, ChevronRight, X } from 'lucide-react';
import { runProofs, summarise, checkPasses, type ProofCase, type ProofCheck } from '@factoryos/proof';
import { formatINR } from '@factoryos/engine';
import { Section, Segmented } from '../components/ui';
import './proof.css';

function renderValue(v: number, unit: ProofCheck['unit']): string {
  switch (unit) {
    case 'units':
      return `${Number.isInteger(v) ? v : v.toFixed(2)} units`;
    case 'hours':
      return `${v} hrs`;
    case 'INR/hour':
      return `${formatINR(v)}/hr`;
    case 'INR/unit':
      return `${formatINR(v)}/unit`;
    default:
      return formatINR(v);
  }
}

export function Proof(): ReactElement {
  const cases = useMemo(() => runProofs(), []);
  const summary = useMemo(() => summarise(cases), [cases]);
  const [openId, setOpenId] = useState<string | null>(cases[0]?.id ?? null);
  const [filter, setFilter] = useState<'all' | 'Module 3' | 'Module 4' | 'Module 5'>('all');

  const shown = filter === 'all' ? cases : cases.filter((c) => c.module === filter);
  const allPass = summary.failed === 0;

  return (
    <div className="screen proof">
      <Section
        title="Proof"
        lede={
          <>
            Every problem Ranjan Sir worked through in class, run against this engine right now and
            checked against the answer on his slide. Nothing here is stored; each figure is computed
            when the page loads.
          </>
        }
      />

      {/* The verdict banner, in the Black Box idiom: one word, with its own
          ghost echo behind it, and the evidence beneath. */}
      <section className={clsx('verdict-banner', allPass ? 'vb-pass' : 'vb-fail')}>
        <span className="vb-ghost" aria-hidden="true">
          {allPass ? 'PASS' : 'FAIL'}
        </span>
        <span className="vb-mark">{allPass ? 'PASS' : 'FAIL'}</span>
        <div className="vb-body">
          <p className="vb-line">
            {allPass
              ? 'Every checked figure matches the slide it came from.'
              : `${summary.failed} of ${summary.checks} checks do not match.`}
          </p>
          <dl className="vb-stats">
            <div>
              <dt>Problems</dt>
              <dd className="num">{summary.cases}</dd>
            </div>
            <div>
              <dt>Checks</dt>
              <dd className="num">{summary.checks}</dd>
            </div>
            <div>
              <dt>Passed</dt>
              <dd className="num vb-ok">{summary.passed}</dd>
            </div>
            <div>
              <dt>Failed</dt>
              <dd className={clsx('num', summary.failed > 0 && 'vb-bad')}>{summary.failed}</dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="proof-filter">
        <Segmented
          value={filter}
          ariaLabel="Filter by module"
          onChange={setFilter}
          options={(['all', 'Module 3', 'Module 4', 'Module 5'] as const).map((m) => ({
            value: m,
            label: (
              <>
                {m === 'all' ? 'All' : m}
                <span className="proof-count">
                  {m === 'all' ? cases.length : cases.filter((c) => c.module === m).length}
                </span>
              </>
            ),
          }))}
        />
      </div>

      <ol className="proof-list">
        {shown.map((c, i) => (
          <ProofRow
            key={c.id}
            index={i + 1}
            proofCase={c}
            open={openId === c.id}
            onToggle={() => setOpenId(openId === c.id ? null : c.id)}
          />
        ))}
      </ol>
    </div>
  );
}

function ProofRow({
  proofCase: c,
  index,
  open,
  onToggle,
}: {
  proofCase: ProofCase;
  index: number;
  open: boolean;
  onToggle: () => void;
}): ReactElement {
  const failed = c.checks.filter((k) => !checkPasses(k)).length;
  const ok = failed === 0;

  return (
    <li className={clsx('pcase panel', open && 'pcase-open')}>
      <button type="button" className="pcase-head" onClick={onToggle} aria-expanded={open}>
        <ChevronRight size={15} strokeWidth={2} className="pcase-chev" aria-hidden="true" />
        <span className="pcase-ord mono">{String(index).padStart(2, '0')}</span>
        <span className="pcase-main">
          <span className="pcase-title">{c.title}</span>
          <span className="pcase-cite mono">
            {c.module} &middot; {c.slide}
          </span>
        </span>
        <span className={clsx('pcase-badge', ok ? 'pb-ok' : 'pb-bad')}>
          {ok ? `${c.checks.length}/${c.checks.length}` : `${c.checks.length - failed}/${c.checks.length}`}
        </span>
      </button>

      {open ? (
        <div className="pcase-body">
          <p className="pcase-question">{c.question}</p>
          <table className="dtable">
            <thead>
              <tr>
                <th>Check</th>
                <th className="num">Sir&rsquo;s answer</th>
                <th className="num">FactoryOS</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {c.checks.map((k) => {
                const pass = checkPasses(k);
                return (
                  <tr key={k.label}>
                    <td>{k.label}</td>
                    <td className="num pcase-expected">
                      {renderValue(k.expected, k.unit)}
                      {k.expectedVerdict ? (
                        <span className={`verdict verdict-${k.expectedVerdict}`}>{k.expectedVerdict}</span>
                      ) : null}
                    </td>
                    <td className="num pcase-actual">
                      {renderValue(k.actual, k.unit)}
                      {k.actualVerdict ? (
                        <span className={`verdict verdict-${k.actualVerdict}`}>{k.actualVerdict}</span>
                      ) : null}
                    </td>
                    <td>
                      <span className={clsx('tick', pass ? 'tick-ok' : 'tick-bad')}>
                        {pass ? (
                          <Check size={12} strokeWidth={2.4} aria-hidden="true" />
                        ) : (
                          <X size={12} strokeWidth={2.4} aria-hidden="true" />
                        )}
                        {pass ? 'match' : 'differs'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </li>
  );
}
