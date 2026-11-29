/**
 * A figure on screen.
 *
 * Every number the product displays goes through this component, and every one
 * of them opens its own derivation. That is the product's law made concrete:
 * because the engine hands us a `Traced` and never a bare number, there is no
 * way to render a figure that cannot explain itself.
 *
 * Two behaviours on top of the trace:
 *
 *  - The trace opens in a layer above the page, anchored to the figure, so a
 *    figure deep inside a scrolling table is never clipped by its container.
 *  - When a figure's value changes (because an input upstream moved) it does
 *    not snap. It settles to the new value over half a second, with weight,
 *    and is pressed in carbon while it moves. That is the chain made visible:
 *    change the teak price and watch every figure downstream of it travel.
 */

import { useEffect, useLayoutEffect, useRef, useState, type ReactElement, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { Check, Copy, X } from 'lucide-react';
import { explain, format, formatWithVerdict, walk, type Traced } from '@factoryos/engine';
import './figure.css';
import { plain } from './text';

interface FigureProps {
  readonly of: Traced;
  /** Visual weight. `hero` is the one big number on a screen. */
  readonly size?: 'sm' | 'md' | 'lg' | 'hero';
  /** Copper for a cost in motion, ingot for a settled total. */
  readonly tone?: 'default' | 'cost' | 'ingot' | 'verdict';
  readonly showVerdict?: boolean;
  readonly className?: string;
}

const PULSE_MS = 1100;

export function Figure({
  of,
  size = 'md',
  tone = 'default',
  showVerdict = true,
  className,
}: FigureProps): ReactElement {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const shown = useSettle(of.value);
  const live = shown === of.value ? of : { ...of, value: shown };
  const text = showVerdict ? formatWithVerdict(live) : format(live);
  const traceable = of.inputs.length > 0 || of.source !== undefined;
  const pulsing = usePulse(of.value);

  return (
    <span className={clsx('fig-wrap', className)}>
      <button
        ref={anchor}
        type="button"
        className={clsx('fig', `fig-${size}`, `fig-tone-${tone}`, {
          'fig-F': of.verdict === 'F',
          'fig-A': of.verdict === 'A',
          'fig-flat': !traceable,
          'fig-open': open,
          'fig-pulse': pulsing,
        })}
        onClick={() => traceable && setOpen((v) => !v)}
        aria-expanded={traceable ? open : undefined}
        aria-haspopup={traceable ? 'dialog' : undefined}
        title={traceable ? `${plain(of.label)}: click to see how it was made` : plain(of.label)}
        disabled={!traceable}
      >
        <span className="num">{text}</span>
      </button>
      {open ? <TracePanel of={of} anchor={anchor} onClose={() => setOpen(false)} /> : null}
    </span>
  );
}

const SETTLE_MS = 560;

/**
 * The displayed value travels to a new value instead of jumping: an
 * exponential ease-out, so it moves fast and lands softly. Never on first
 * render, and not at all under reduced motion.
 */
function useSettle(value: number): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);

  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (start === value || !Number.isFinite(start) || !Number.isFinite(value)) {
      setShown(value);
      return;
    }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setShown(value);
      return;
    }
    const t0 = performance.now();
    let frame = 0;
    const tick = (now: number): void => {
      const t = Math.min(1, (now - t0) / SETTLE_MS);
      const eased = 1 - Math.pow(2, -10 * t);
      setShown(t >= 1 ? value : start + (value - start) * eased);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return shown;
}

/** True for a moment after `value` changes, never on first render. */
function usePulse(value: number): boolean {
  const previous = useRef(value);
  const [pulsing, setPulsing] = useState(false);

  useEffect(() => {
    if (previous.current === value) return;
    previous.current = value;
    setPulsing(true);
    const id = window.setTimeout(() => setPulsing(false), PULSE_MS);
    return () => window.clearTimeout(id);
  }, [value]);

  return pulsing;
}

/* ------------------------------------------------------------- trace panel */

interface Row {
  readonly node: Traced;
  readonly depth: number;
}

const PANEL_W = 460;
const GAP = 8;
const MARGIN = 12;

function TracePanel({
  of,
  anchor,
  onClose,
}: {
  of: Traced;
  anchor: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}): ReactElement {
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; above: boolean } | null>(null);
  const [copied, setCopied] = useState(false);

  const rows: Row[] = [];
  walk(of, (node, depth) => {
    if (depth <= 3) rows.push({ node, depth });
  });

  /* Anchor to the figure, flipping above it when there is no room below. */
  useLayoutEffect(() => {
    const place = (): void => {
      const a = anchor.current?.getBoundingClientRect();
      const p = panel.current;
      if (!a || !p) return;
      const width = Math.min(PANEL_W, window.innerWidth - MARGIN * 2);
      const height = p.offsetHeight;
      const roomBelow = window.innerHeight - a.bottom;
      const above = roomBelow < height + GAP + MARGIN && a.top > roomBelow;
      const top = above ? Math.max(MARGIN, a.top - height - GAP) : a.bottom + GAP;
      const left = Math.max(MARGIN, Math.min(a.right - width, window.innerWidth - width - MARGIN));
      setPos({ top, left, above });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor]);

  /* Escape closes; a click anywhere else closes; focus goes into the panel. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        onClose();
        anchor.current?.focus();
      }
    };
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || anchor.current?.contains(t)) return;
      onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    panel.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [anchor, onClose]);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(explain(of, 4));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      /* Clipboard blocked (insecure context, permissions): nothing to undo. */
    }
  };

  return createPortal(
    <div
      ref={panel}
      className={clsx('trace', pos?.above && 'trace-above')}
      role="dialog"
      aria-label={`Derivation of ${of.label}`}
      tabIndex={-1}
      style={{
        top: pos?.top ?? -9999,
        left: pos?.left ?? -9999,
        width: Math.min(PANEL_W, window.innerWidth - MARGIN * 2),
        visibility: pos ? 'visible' : 'hidden',
      }}
    >
      <div className="trace-head">
        <div className="trace-headline">
          <span className="trace-title">{plain(of.label)}</span>
          <span className="trace-formula mono">= {plain(of.formula) ?? 'entered value'}</span>
        </div>
        <span className="trace-value num">{formatWithVerdict(of)}</span>
      </div>

      {of.note ? <p className="trace-note">{plain(of.note)}</p> : null}

      {rows.length > 1 ? (
        <div className="trace-rows">
          {rows.slice(1).map((r, i) => (
            <div key={i} className="trace-row">
              <span className="trace-row-n mono" aria-hidden="true">
                {String(i + 1).padStart(2, '0')}
              </span>
              <span className="trace-row-label" style={{ paddingLeft: `${(r.depth - 1) * 16}px` }}>
                <span className="trace-row-dot" aria-hidden="true" />
                <span className="trace-row-text">{plain(r.node.label)}</span>
                {r.node.source ? <em className="trace-src">{r.node.source.kind}</em> : null}
              </span>
              <span className="num trace-row-value">{formatWithVerdict(r.node)}</span>
            </div>
          ))}
        </div>
      ) : null}

      <div className="trace-foot">
        <span className="trace-cite">{plain(of.cite) ?? 'traced by the engine'}</span>
        <span className="trace-actions">
          <button type="button" className="trace-btn" onClick={() => void copy()} title="Copy the derivation as text">
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button type="button" className="trace-btn" onClick={onClose} aria-label="Close">
            <X size={13} />
          </button>
        </span>
      </div>
    </div>,
    document.body,
  );
}
