import type { ReactElement } from 'react';

/** A screen that is scaffolded but not yet built. Honest about it. */
export function Placeholder({ title, ordinal }: { title: string; ordinal: string }): ReactElement {
  return (
    <div style={{ position: 'relative', zIndex: 1, padding: '40px var(--gutter)' }}>
      <p className="eyebrow">
        <span className="ord">{ordinal}</span> NOT BUILT YET
      </p>
      <h1 className="display" style={{ fontSize: 'clamp(2.2rem, 5vw, 3.4rem)', margin: '10px 0 10px' }}>
        {title}
      </h1>
      <p style={{ color: 'var(--muted)', maxWidth: '58ch', margin: 0 }}>
        The engine behind this screen is written and tested. The screen itself is next.
      </p>
    </div>
  );
}
