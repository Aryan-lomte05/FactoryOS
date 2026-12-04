/**
 * How Foreman got here.
 *
 * The trail under every answer, as six numbered steps in the order they
 * happened: what the question was read as, which parts of the company were
 * taken and why, which slides were considered and which were turned away,
 * each draft the model wrote and what the check made of it, every figure in
 * the answer with the engine line it was copied from, and how the answer was
 * settled. Printed like the working on a voucher: ruled, numbered, carbon
 * where it can be traced and stamped where it was rejected.
 *
 * And while Foreman is still working, the same steps arrive one at a time.
 */

import { type ReactElement, type ReactNode } from 'react';
import clsx from 'clsx';
import type { LiveStep, Trail } from '@factoryos/foreman';

const STAGE_ORDINAL: Record<LiveStep['stage'], string> = {
  read: '01',
  company: '02',
  course: '03',
  model: '04',
  check: '05',
  retry: '05',
  settle: '06',
};

/** The steps so far, the last one still in progress. */
export function LiveTrail({ steps }: { steps: readonly LiveStep[] }): ReactElement {
  return (
    <ol className="tr-live" aria-live="polite">
      {steps.map((s, i) => (
        <li key={i} className={clsx('tr-live-step', i === steps.length - 1 && 'tr-live-now', s.stage === 'retry' && 'tr-live-retry')}>
          <span className="tr-n mono">{STAGE_ORDINAL[s.stage]}</span>
          <span>{s.text}</span>
          {i === steps.length - 1 ? (
            <span className="fm-thinking" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export function ForemanTrail({ trail, open }: { trail: Trail; open?: boolean }): ReactElement {
  const used = trail.company.sections.filter((s) => s.used);
  const left = trail.company.sections.filter((s) => !s.used);
  const traced = trail.figures.filter((f) => f.from !== 'none').length;
  const slides = trail.course.slides.filter((s) => s.used).length;
  const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

  return (
    <details className="tr" open={open}>
      <summary className="tr-summary">
        <span className="tr-summary-title">How Foreman got here</span>
        <span className="tr-summary-meta mono">
          {plural(used.length, 'part', 'parts')} of the company · {plural(slides, 'slide', 'slides')} ·{' '}
          {plural(trail.attempts.length, 'draft', 'drafts')} · {traced}/{trail.figures.length} figures traced
        </span>
      </summary>

      <ol className="tr-steps">
        {/* 01 ---------------------------------------------------------- */}
        <Step n="01" title="Read the question">
          <p>
            Read as a question <strong>{trail.question.kind}</strong>
            {trail.question.product ? (
              <>
                , naming <strong>{trail.question.product}</strong>
              </>
            ) : null}
            .
            {trail.question.followsUp ? <> It follows on from &ldquo;{trail.question.followsUp}&rdquo;.</> : null}
            {trail.question.scenario ? (
              <>
                {' '}
                It asks what if: <strong>{trail.question.scenario}</strong>. The engine ran the whole plant again on a copy of the
                factory with that change and handed over both sets of figures; the company itself was not touched.
              </>
            ) : null}
          </p>
          <p className="tr-words">
            {trail.question.words.map((w) => (
              <span key={w} className="tr-word mono">
                {w}
              </span>
            ))}
          </p>
        </Step>

        {/* 02 ---------------------------------------------------------- */}
        <Step n="02" title="Rebuilt the company from the engine">
          <p>
            Every figure below was recomputed from the factory for this question (snapshot{' '}
            <span className="mono">{trail.company.fingerprint}</span>, {trail.company.chars.toLocaleString('en-IN')}{' '}
            characters). These are the parts sent to the model, in the order sent:
          </p>
          <table className="tr-table">
            <tbody>
              {used.map((s) => (
                <tr key={s.id}>
                  <td className="tr-take">sent</td>
                  <td className="tr-what">
                    {s.title}
                    <span className="tr-dim"> · {s.lines} lines</span>
                  </td>
                  <td className="tr-why">{s.why}</td>
                </tr>
              ))}
              {left.map((s) => (
                <tr key={s.id} className="tr-skipped">
                  <td className="tr-take">left out</td>
                  <td className="tr-what">{s.title}</td>
                  <td className="tr-why">{s.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Step>

        {/* 03 ---------------------------------------------------------- */}
        <Step n="03" title="Searched the course material">
          {trail.course.slides.length === 0 ? (
            <p>No slide in Modules 3 to 5 shares enough of the question&rsquo;s words to be worth reading.</p>
          ) : (
            <table className="tr-table">
              <tbody>
                {trail.course.slides.map((s) => (
                  <tr key={s.cite + s.heading} className={s.used ? undefined : 'tr-skipped'}>
                    <td className="tr-take">{s.used ? 'used' : 'turned away'}</td>
                    <td className="tr-what">
                      <span className="mono">{s.cite}</span> {s.heading}
                    </td>
                    <td className="tr-why">{s.why}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Step>

        {/* 04 ---------------------------------------------------------- */}
        <Step n="04" title="Asked the model to write from those, and only those">
          {trail.attempts.length === 0 ? (
            <p>No model was asked: this answer is the engine&rsquo;s own.</p>
          ) : (
            <table className="tr-table">
              <tbody>
                {trail.attempts.map((a) => (
                  <tr key={a.n} className={a.outcome === 'accepted' ? undefined : 'tr-rejected'}>
                    <td className="tr-take">draft {a.n}</td>
                    <td className="tr-what">
                      {a.model ?? a.provider}
                      <span className="tr-dim"> · {(a.ms / 1000).toFixed(1)} s</span>
                    </td>
                    <td className="tr-why">
                      {a.outcome === 'failed'
                        ? `Could not be reached: ${a.note ?? 'no reply'}.`
                        : a.outcome === 'accepted'
                          ? `${a.figures} figure${a.figures === 1 ? '' : 's'} stated, all found in what it was given. Accepted.`
                          : `${a.figures} figures stated; ${a.rejected.join(', ')} appear${a.rejected.length === 1 ? 's' : ''} nowhere in the company or the slides. Rejected.`}
                      {a.note && a.outcome !== 'failed' ? <span className="tr-dim"> {a.note}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Step>

        {/* 05 ---------------------------------------------------------- */}
        <Step n="05" title="Traced every figure in the answer">
          {trail.figures.length === 0 ? (
            <p>The answer states no figures.</p>
          ) : (
            <table className="tr-table tr-figures">
              <tbody>
                {trail.figures.map((f) => (
                  <tr key={f.figure} className={f.from === 'none' ? 'tr-rejected' : undefined}>
                    <td className="tr-fig mono">{f.figure}</td>
                    <td className="tr-what">
                      {f.from === 'company' ? 'engine' : f.from === 'course' ? 'course' : 'not found'}
                      {f.where ? <span className="tr-dim"> · {f.where}</span> : null}
                    </td>
                    <td className="tr-why tr-line">{f.line ?? 'This figure is not in anything Foreman was given.'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Step>

        {/* 06 ---------------------------------------------------------- */}
        <Step n="06" title="Settled">
          <p>{trail.outcome}</p>
        </Step>
      </ol>
    </details>
  );
}

function Step({ n, title, children }: { n: string; title: string; children: ReactNode }): ReactElement {
  return (
    <li className="tr-step">
      <p className="tr-step-head">
        <span className="tr-n mono">{n}</span>
        {title}
      </p>
      <div className="tr-body">{children}</div>
    </li>
  );
}
