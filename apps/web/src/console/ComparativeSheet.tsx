/**
 * The cost sheet in three columns.
 *
 * Slide 21's statement, applied to the whole ladder: every line of the cost
 * sheet carrying what it should have cost, what it did, and the gap. The
 * variance column is where the eye goes, so it is the only one that ever
 * carries a stamp ink.
 *
 * A line nobody recorded an actual for shows an empty actual cell rather than
 * a nil variance. Nil means measured and equal; blank means not measured, and
 * a sheet that cannot tell the reader which is which is lying by omission.
 */

import { type ReactElement } from 'react';
import clsx from 'clsx';
import {
  elementVariancesReachTheBottomLine,
  profitReconciles,
  type ComparativeCostSheet,
  type ComparativeRow,
  type Traced,
} from '@factoryos/engine';
import { Figure } from '../components/Figure';
import { Panel, Pill } from '../components/ui';
import { perUnitFigure } from '../state/basis';

export function ComparativeSheet({
  sheet,
  productName,
  perUnit = false,
}: {
  sheet: ComparativeCostSheet;
  productName: string;
  /** Every column divided by the output: what one unit should have cost, did, and missed by. */
  perUnit?: boolean;
}): ReactElement {
  const sound = elementVariancesReachTheBottomLine(sheet) && profitReconciles(sheet);
  const units = sheet.output.value;
  const show = (t: Traced): Traced => (perUnit && units > 0 ? perUnitFigure(t, units) : t);
  const inr = (v: number): string => v.toLocaleString('en-IN', { style: 'currency', currency: 'INR' });

  return (
    <Panel
      title={`Cost sheet: ${productName}`}
      subtitle={
        perUnit
          ? `Standard against actual for one unit, out of ${units.toLocaleString('en-IN')} produced. Every line can carry a variance, not only the four with textbook names.`
          : `Standard against actual for ${units.toLocaleString('en-IN')} units produced. Every line can carry a variance, not only the four with textbook names.`
      }
      flush
      actions={
        <Pill tone={sheet.netVerdict === 'A' ? 'adv' : sheet.netVerdict === 'F' ? 'fav' : 'neutral'}>
          net {inr(show(sheet.netVariance).value)}
          {perUnit ? ' a unit' : ''}
          {sheet.netVerdict !== 'NIL' ? ` ${sheet.netVerdict}` : ''}
        </Pill>
      }
    >
      <table className="dtable cs-table cs-compare">
        <thead>
          <tr>
            <th>Particulars</th>
            <th className="num">Standard{perUnit ? ' / unit' : ''}</th>
            <th className="num">Actual{perUnit ? ' / unit' : ''}</th>
            <th className="num">Variance{perUnit ? ' / unit' : ''}</th>
          </tr>
        </thead>
        <tbody>
          {sheet.rows.map((row, i) => (
            <Row key={`${row.label}-${i}`} row={row} show={show} />
          ))}

          <tr className="grand cs-net">
            <td>
              Net variance
              <span className="cs-net-note">
                {sheet.totalAdverse.value > 0 ? `${inr(show(sheet.totalAdverse).value)} adverse` : 'nothing adverse'}
                {sheet.totalFavourable.value > 0 ? ` less ${inr(show(sheet.totalFavourable).value)} favourable` : ''}
                {perUnit ? ', a unit' : ''}
              </span>
            </td>
            <td colSpan={2} className="num cell-dim">
              {perUnit
                ? `${inr(sheet.netVariance.value)} on ${units.toLocaleString('en-IN')} units`
                : units > 0
                  ? `${inr(sheet.netVariance.value / units)} a unit`
                  : ''}
            </td>
            <td className="num">
              <Figure of={show(sheet.netVariance)} tone="verdict" />
            </td>
          </tr>
        </tbody>
      </table>

      <p className={clsx('cs-invariant', sound ? 'cs-invariant-ok' : 'cs-invariant-bad')}>
        {sound
          ? 'The line variances add up to the variance on cost of sales, and profit moved by exactly what sales and cost moved. Every rupee of the gap is accounted for on one line.'
          : 'These lines do not add up to the bottom line, which means a variance is being counted twice or missed.'}
      </p>
    </Panel>
  );
}

function Row({ row, show }: { row: ComparativeRow; show: (t: Traced) => Traced }): ReactElement {
  return (
    <tr
      className={clsx(
        row.level === 'total' && 'grand',
        row.level === 'subtotal' && 'subtotal',
        row.isAdjustment && 'adjustment',
      )}
    >
      <td>{row.label}</td>

      <td className="num">
        <Figure of={show(row.standard)} size={row.level === 'total' ? 'md' : 'sm'} />
      </td>

      <td className="num">
        {row.actual ? (
          <Figure of={show(row.actual)} size={row.level === 'total' ? 'md' : 'sm'} />
        ) : (
          <span className="cs-unmeasured" title="No actual recorded for this line">
            &mdash;
          </span>
        )}
      </td>

      <td className="num">
        {row.variance && row.verdict !== 'NIL' ? (
          <>
            <Figure of={show(row.variance)} size="sm" tone="verdict" />
            <span className={`verdict verdict-${row.verdict}`}>{row.verdict}</span>
          </>
        ) : row.actual ? (
          <span className="cell-dim">nil</span>
        ) : null}
      </td>
    </tr>
  );
}
