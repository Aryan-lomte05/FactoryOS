/**
 * Standard to actual.
 *
 * A cost sheet built on standard cost says what the period should have cost.
 * The variance screen says what went wrong. Until the two are added together
 * the product holds two numbers for the same period and no opinion about
 * which one is true, so this panel does the adding — in front of the reader,
 * one line at a time, the way it would be written on paper.
 *
 * It appears only when there are actuals to reconcile against. With none
 * recorded there is no second number, and inventing a reassuring blank row
 * would be worse than saying nothing.
 */

import { type ReactElement } from 'react';
import clsx from 'clsx';
import {
  actualSpend,
  reconcileToActual,
  reconciliationHolds,
  runOverheads,
  standardCostOf,
  varianceReport,
  type Factory,
} from '@factoryos/engine';
import { Figure } from '../components/Figure';
import { Panel, Pill } from '../components/ui';

export function Reconciliation({
  factory,
  productId,
}: {
  factory: Factory;
  productId: string | null;
}): ReactElement | null {
  const period = (factory.actuals ?? []).find((a) => a.productId === productId);
  if (!period || !productId) return null;

  let body: ReactElement;
  let holds = false;
  let output = 0;

  try {
    const sc = standardCostOf(factory, productId, runOverheads(factory));
    const vr = varianceReport(factory, period);
    const price = sc.product.sellingPrice ?? 0;

    const r = reconcileToActual({
      standardCostPerUnit: sc.standardCost.value,
      variances: vr,
      ...(price > 0 ? { sellingPricePerUnit: price } : {}),
    });

    /* Counted straight from the quantities recorded, owing nothing to the
     * variance engine. Showing both is the point: if they ever disagree, a
     * variance is being double counted and the reader should see that. */
    const spent = actualSpend(
      period.materials,
      period.labour,
      sc.overheadCost.value * period.actualOutput,
    );
    holds = reconciliationHolds(r, spent);
    output = period.actualOutput;

    body = (
      <>
        <table className="dtable cs-table">
          <tbody>
            {r.lines.map((line) => (
              <tr
                key={line.label}
                className={clsx(
                  line.kind === 'total' && 'grand',
                  line.kind === 'opening' && 'subtotal',
                  (line.kind === 'add' || line.kind === 'less') && 'adjustment',
                )}
              >
                <td>{line.label}</td>
                <td className="num">
                  <Figure
                    of={line.figure}
                    size={line.kind === 'total' ? 'md' : 'sm'}
                    tone={line.kind === 'total' ? 'ingot' : 'default'}
                  />
                </td>
              </tr>
            ))}

            {r.standardProfit && r.actualProfit ? (
              <>
                <tr className="subtotal">
                  <td>Profit at standard</td>
                  <td className="num">
                    <Figure of={r.standardProfit} size="sm" />
                  </td>
                </tr>
                <tr className="grand">
                  <td>Profit at actual</td>
                  <td className="num">
                    <Figure of={r.actualProfit} tone="ingot" />
                  </td>
                </tr>
              </>
            ) : null}
          </tbody>
        </table>

        <p className="cs-note">
          <span className="cs-swatch" />
          Counted straight from the quantities recorded, the period cost{' '}
          <strong>{spent.toLocaleString('en-IN', { style: 'currency', currency: 'INR' })}</strong> &mdash;
          reached without the variance engine, and{' '}
          {holds ? 'it agrees to the rupee.' : 'it does not agree, which means a variance is being double counted.'}
        </p>
      </>
    );
  } catch (e) {
    body = (
      <p style={{ color: 'var(--adv)', margin: 0, fontSize: 13 }}>
        {e instanceof Error ? e.message : String(e)}
      </p>
    );
  }

  return (
    <Panel
      title="Standard to actual"
      subtitle="A cost sheet at standard says what this output should have cost. The variances say what it did. This is the bridge, and it is where Module 3 meets Module 5."
      flush
      className="mt"
      actions={
        <Pill tone={holds ? 'fav' : 'adv'}>
          {holds ? 'reconciles' : 'does not reconcile'}
          {output ? ` · ${output} unit${output === 1 ? '' : 's'}` : ''}
        </Pill>
      }
    >
      {body}
    </Panel>
  );
}
