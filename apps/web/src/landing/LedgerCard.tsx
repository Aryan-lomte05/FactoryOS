/**
 * The ledger card: the bench's standard cost, shown the way the engine
 * actually holds it -- a figure carrying the figures that made it.
 *
 * Nothing here is written by hand. The rows are a walk of the engine's own
 * Traced tree for Sir's bench, and the total at the top is a live Figure:
 * click it and the same trace panel the console uses opens, down to the BOM
 * line and the routing step.
 *
 * On load, heat runs up the tree: the leaves glow first and the total last,
 * the way cost actually accumulates. Every row is visible from the first
 * frame; the glow is the only thing that moves.
 */

import { type CSSProperties, type ReactElement } from 'react';
import { format, walk, type Traced } from '@factoryos/engine';
import { Figure } from '../components/Figure';

const MAX_DEPTH = 2;
const MAX_ROWS = 16;
const STEP_MS = 140;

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

const delay = (ms: number): CSSProperties => ({ '--heat-delay': `${ms}ms` }) as CSSProperties;

export function LedgerCard({ of, title, cite }: { of: Traced; title: string; cite: string }): ReactElement {
  const rows = rowsOf(of);
  const last = rows.length;

  return (
    <figure className="ledger" aria-label={`${title}: how the engine derives it`}>
      <header className="ledger-head">
        <span className="ledger-title">{title}</span>
        <span className="ledger-cite mono">{cite}</span>
      </header>

      <div className="ledger-total" style={delay(last * STEP_MS + 200)}>
        <Figure of={of} size="lg" tone="ingot" />
        {of.formula ? <span className="ledger-formula mono">= {of.formula}</span> : null}
      </div>

      <ol className="ledger-rows">
        {rows.map((r, i) => (
          // Leaves warm first, the total last: cost accumulates upward.
          <li key={r.key} className={`ledger-row ledger-d${r.depth}`} style={delay((last - i) * STEP_MS)}>
            <span className="ledger-label">
              {r.node.label}
              {r.node.source?.label ? <em>{r.node.source.label}</em> : null}
            </span>
            <span className="ledger-value num">{format(r.node)}</span>
          </li>
        ))}
      </ol>

      <figcaption className="ledger-foot">
        Click the total. It opens the full derivation, down to the bill-of-materials line it was read from.
      </figcaption>
    </figure>
  );
}
