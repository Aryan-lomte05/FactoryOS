/**
 * The basis strip: what every per-unit figure on the screen is stated for.
 *
 * One control, in one place -- under the form heading's rule -- on every
 * screen that shows a per-unit figure, and one setting behind all of them.
 * Each option carries its own count, so "Break-even" is never a mode the
 * reader has to work out: it says 91.
 *
 * An option that does not exist for this product (no selling price, so no
 * break-even; no actuals recorded) is shown but cannot be chosen, and says
 * why. One that this screen cannot show is left out.
 */

import type { ReactElement } from 'react';
import clsx from 'clsx';
import { useStore } from '../state/store';
import { BASIS_NAME, countOf, type Basis, type Quantity } from '../state/basis';

export function BasisToggle({
  options,
  value,
  caption,
}: {
  options: readonly Quantity[];
  /** The basis being shown, which is what is lit. */
  value: Basis;
  /** What the counts are counts of, e.g. the product's name. */
  caption?: string;
}): ReactElement {
  const setBasis = useStore((s) => s.setBasis);

  return (
    <div className="basis">
      <span className="basis-label" id="basis-label">
        Figures stated
      </span>
      <div className="basis-opts" role="radiogroup" aria-labelledby="basis-label">
        {options.map((q) => {
          const on = q.basis === value;
          const off = q.units === undefined;
          return (
            <button
              key={q.basis}
              type="button"
              role="radio"
              aria-checked={on}
              aria-disabled={off || undefined}
              disabled={off}
              title={off ? q.unavailable : undefined}
              className={clsx('basis-opt', on && 'basis-on', off && 'basis-off')}
              onClick={() => setBasis(q.basis)}
            >
              <span className="basis-name">{BASIS_NAME[q.basis]}</span>
              {q.basis !== 'unit' && q.units !== undefined && q.showCount !== false ? (
                <span className="basis-count num">{countOf(q.units)}</span>
              ) : null}
            </button>
          );
        })}
      </div>
      {caption ? <span className="basis-caption">{caption}</span> : null}
    </div>
  );
}
