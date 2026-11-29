/**
 * The FactoryOS mark.
 *
 * A figure, and the double rule an accountant draws beneath a final total.
 * The lower of the two rules is carbon, because in this product a total is
 * never just asserted: it can be opened, and what you find underneath is the
 * working that produced it.
 *
 * The slab sits in from the left while the rules run the full width, the way
 * a figure sits right-aligned in a money column. That asymmetry is what stops
 * it reading as a stack of generic bars.
 *
 * One component, used by the console rail and the landing nav, so the mark
 * cannot drift between them. The press-black parts are `currentColor`, so it
 * inherits whatever it is set on.
 *
 * The carbon rule takes `--mark-carbon`, falling back to `--accent`. Carbon
 * at full strength is nearly black, which is right on paper and invisible on
 * the dark rail, so a dark surface sets that variable to a lighter violet.
 * It is still carbon, still meaning the same thing; only the ink is thinned
 * so it can be seen on the ground it is printed on.
 */

import type { ReactElement } from 'react';

interface MarkProps {
  /** Rendered pixel size. The artwork is drawn on a 32-unit grid. */
  readonly size?: number;
  readonly className?: string;
  /** Give it a label only where it is the sole thing naming the product. */
  readonly title?: string;
}

export function Mark({ size = 22, className, title }: MarkProps): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className={className}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}

      {/* the figure */}
      <rect x="10" y="5" width="18" height="10" rx="1.5" fill="currentColor" />

      {/* the double rule: the total, and the carbon that proves it */}
      <rect x="4" y="19.5" width="24" height="2.8" rx="1.4" fill="currentColor" />
      <rect x="4" y="25" width="24" height="2.8" rx="1.4" fill="var(--mark-carbon, var(--accent))" />
    </svg>
  );
}
