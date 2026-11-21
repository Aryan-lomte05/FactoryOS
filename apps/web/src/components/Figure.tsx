/**
 * A figure on screen.
 *
 * Every number the product displays goes through this component, and every one
 * of them opens its own derivation. That is the product's law made concrete:
 * because the engine hands us a `Traced` and never a bare number, there is no
 * way to render a figure that cannot explain itself.
 */

import { useState, type ReactElement } from 'react';
import clsx from 'clsx';
import { format, formatWithVerdict, walk, type Traced } from '@factoryos/engine';
import './figure.css';

interface FigureProps {
  readonly of: Traced;
  /** Visual weight. `hero` is the one big number on a screen. */
  readonly size?: 'sm' | 'md' | 'lg' | 'hero';
  /** Copper for a cost in motion, ingot for a settled total. */
  readonly tone?: 'default' | 'cost' | 'ingot' | 'verdict';
  readonly showVerdict?: boolean;
  readonly className?: string;
}

export function Figure({
  of,
  size = 'md',
  tone = 'default',
  showVerdict = true,
  className,
}: FigureProps): ReactElement {
  const [open, setOpen] = useState(false);
  const text = showVerdict ? formatWithVerdict(of) : format(of);
  const traceable = of.inputs.length > 0 || of.source !== undefined;

  return (
    <span className={clsx('fig-wrap', className)}>
      <button
        type="button"
        className={clsx('fig', `fig-${size}`, `fig-tone-${tone}`, {
          'fig-F': of.verdict === 'F',
          'fig-A': of.verdict === 'A',
          'fig-flat': !traceable,
        })}
        onClick={() => traceable && setOpen((v) => !v)}
        aria-expanded={traceable ? open : undefined}
        title={traceable ? `${of.label} — click to trace` : of.label}
        disabled={!traceable}
      >
        <span className="num">{text}</span>
      </button>
      {open ? <TracePanel of={of} onClose={() => setOpen(false)} /> : null}
    </span>
  );
}

/* ------------------------------------------------------------- trace panel */

interface Row {
  readonly node: Traced;
  readonly depth: number;
}

function TracePanel({ of, onClose }: { of: Traced; onClose: () => void }): ReactElement {
  const rows: Row[] = [];
  walk(of, (node, depth) => {
    if (depth <= 3) rows.push({ node, depth });
  });

  return (
    <span className="trace" role="dialog" aria-label={`Derivation of ${of.label}`}>
      <span className="trace-head">
        <span className="trace-title">{of.label}</span>
        <button type="button" className="trace-close" onClick={onClose} aria-label="Close">
          &times;
        </button>
      </span>

      {of.formula ? (
        <span className="trace-formula mono">{of.formula}</span>
      ) : (
        <span className="trace-formula mono">entered value</span>
      )}

      {of.note ? <span className="trace-note">{of.note}</span> : null}

      <span className="trace-rows">
        {rows.slice(1).map((r, i) => (
          <span key={i} className="trace-row" style={{ paddingLeft: `${(r.depth - 1) * 14}px` }}>
            <span className="trace-row-label">
              {r.node.label}
              {r.node.source ? <em className="trace-src">{r.node.source.kind}</em> : null}
            </span>
            <span className="num trace-row-value">{formatWithVerdict(r.node)}</span>
          </span>
        ))}
      </span>

      {of.cite ? <span className="trace-cite">{of.cite}</span> : null}
    </span>
  );
}
