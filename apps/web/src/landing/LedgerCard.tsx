/**
 * The working slip: the bench's standard cost written out the way the copy in
 * a duplicate book carries it, every line numbered in the margin.
 *
 * Nothing here is written by hand. The lines are a walk of the engine's own
 * Traced tree for Sir's bench, and the total is a live Figure: click it and the
 * same carbon slip the console uses opens, down to the BOM line and the
 * routing step.
 */

import { type ReactElement } from 'react';
import { format, walk, type Traced } from '@factoryos/engine';
import { Figure } from '../components/Figure';
import { plain } from '../components/text';

const MAX_DEPTH = 2;
const MAX_ROWS = 16;

interface Row {
  readonly key: string;
  readonly node: Traced;
  readonly depth: number;
}

function rowsOf(root: Traced): Row[] {
  const rows: Row[] = [];
  walk(root, (node, depth) => {
    if (depth === 0 || depth > MAX_DEPTH || rows.length >= MAX_ROWS) return;
    rows.push({ key: `${depth}-${rows.length}-${node.label}`, node, depth });
  });
  return rows;
}

export function LedgerCard({ of, title, cite }: { of: Traced; title: string; cite: string }): ReactElement {
  const rows = rowsOf(of);

  return (
    <figure className="slip" aria-label={`${title}: how the engine derives it`}>
      <header className="slip-head">
        <span className="slip-title">{title}</span>
        <span className="slip-cite mono">{cite}</span>
      </header>

      <ol className="slip-rows">
        {rows.map((r, i) => (
          <li key={r.key} className={`slip-row slip-d${r.depth}`}>
            <span className="slip-n mono" aria-hidden="true">
              {String(i + 1).padStart(2, '0')}
            </span>
            <span className="slip-label">
              <span>{plain(r.node.label)}</span>
              {r.node.formula ? <span className="slip-formula mono">= {plain(r.node.formula)}</span> : null}
            </span>
            <span className="slip-value num">{format(r.node)}</span>
          </li>
        ))}
      </ol>

      <div className="slip-total">
        <span className="slip-total-label">Standard cost per unit</span>
        <Figure of={of} size="lg" tone="cost" />
      </div>

      <figcaption className="slip-foot">
        The total above is live. Click it: the derivation opens down to the bill-of-materials line it was
        read from.
      </figcaption>
    </figure>
  );
}
