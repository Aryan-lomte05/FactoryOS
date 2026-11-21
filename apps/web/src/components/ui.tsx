/**
 * The shared pieces every console screen is built from.
 *
 * Kept in one file on purpose: these are small, they change together, and a
 * design system that is scattered across twelve files stops being consulted.
 */

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import clsx from 'clsx';
import { AlertTriangle, Info, OctagonAlert } from 'lucide-react';
import type { Diagnostic, ValidationResult } from '@factoryos/engine';
import './ui.css';

/* ------------------------------------------------------------------ section */

export function Section({
  ordinal,
  kicker,
  title,
  lede,
  actions,
  children,
}: {
  ordinal: string;
  kicker: string;
  title: string;
  lede?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}): ReactElement {
  return (
    <section className="section">
      <header className="section-head">
        <div className="section-head-main">
          <p className="eyebrow">
            <span className="ord">{ordinal}</span> {kicker}
          </p>
          <h2 className="display section-title">{title}</h2>
          {lede ? <p className="section-lede">{lede}</p> : null}
        </div>
        {actions ? <div className="section-actions">{actions}</div> : null}
      </header>
      {children}
    </section>
  );
}

/* -------------------------------------------------------------------- panel */

export function Panel({
  title,
  subtitle,
  actions,
  flush,
  children,
  className,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  flush?: boolean;
  children: ReactNode;
  className?: string;
}): ReactElement {
  return (
    <div className={clsx('panel', 'ui-panel', className)}>
      {title ? (
        <div className="ui-panel-head">
          <div>
            <h3 className="ui-panel-title">{title}</h3>
            {subtitle ? <p className="ui-panel-sub">{subtitle}</p> : null}
          </div>
          {actions ? <div className="ui-panel-actions">{actions}</div> : null}
        </div>
      ) : null}
      <div className={clsx('ui-panel-body', flush && 'ui-panel-body-flush')}>{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------- button */

export function Button({
  children,
  onClick,
  variant = 'ghost',
  size = 'md',
  disabled,
  title,
  type = 'button',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'ghost' | 'primary' | 'quiet' | 'danger';
  size?: 'sm' | 'md';
  disabled?: boolean;
  title?: string;
  type?: 'button' | 'submit';
}): ReactElement {
  return (
    <button
      type={type}
      className={clsx('btn', `btn-${variant}`, `btn-${size}`)}
      onClick={onClick}
      disabled={disabled}
      title={title}
    >
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------- input
 * A number field that lets you type.
 *
 * The naive controlled number input fights the user: parse on every keystroke
 * and "1." or "-" or an empty box becomes 0 or NaN mid-typing, and the cursor
 * jumps. This keeps the raw text while focused and only commits a parsed
 * number on blur or Enter, which is the behaviour a spreadsheet has. */

export function NumberInput({
  value,
  onCommit,
  step,
  min,
  suffix,
  align = 'right',
  width,
  disabled,
  ariaLabel,
}: {
  value: number;
  onCommit: (next: number) => void;
  step?: number;
  min?: number;
  suffix?: string;
  align?: 'left' | 'right';
  width?: number;
  disabled?: boolean;
  ariaLabel?: string;
}): ReactElement {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(value);

  const commit = (): void => {
    if (draft === null) return;
    const parsed = Number(draft.replace(/,/g, '').trim());
    setDraft(null);
    if (!Number.isFinite(parsed)) return;
    if (min !== undefined && parsed < min) {
      onCommit(min);
      return;
    }
    if (parsed !== value) onCommit(parsed);
  };

  return (
    <span className={clsx('nin', suffix && 'nin-has-suffix')} style={width ? { width } : undefined}>
      <input
        className={clsx('nin-field', 'num', align === 'left' && 'nin-left')}
        value={shown}
        inputMode="decimal"
        aria-label={ariaLabel}
        disabled={disabled}
        step={step}
        onChange={(e: ChangeEvent<HTMLInputElement>) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit();
            (e.target as HTMLInputElement).blur();
          }
          if (e.key === 'Escape') setDraft(null);
        }}
      />
      {suffix ? <span className="nin-suffix">{suffix}</span> : null}
    </span>
  );
}

export function TextInput({
  value,
  onCommit,
  placeholder,
  ariaLabel,
  width,
}: {
  value: string;
  onCommit: (next: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  width?: number;
}): ReactElement {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className="tin"
      style={width ? { width } : undefined}
      value={draft ?? value}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null && draft !== value) onCommit(draft);
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setDraft(null);
      }}
    />
  );
}

export function Select<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  width,
}: {
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (next: T) => void;
  ariaLabel?: string;
  width?: number;
}): ReactElement {
  return (
    <select
      className="sel"
      style={width ? { width } : undefined}
      value={value}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.value as T)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/* --------------------------------------------------------------- statistics */

export function Stat({
  label,
  children,
  hint,
  tone,
}: {
  label: string;
  children: ReactNode;
  hint?: ReactNode;
  tone?: 'cost' | 'ingot' | 'fav' | 'adv';
}): ReactElement {
  return (
    <div className={clsx('stat', tone && `stat-${tone}`)}>
      <p className="stat-label">{label}</p>
      <div className="stat-value">{children}</div>
      {hint ? <p className="stat-hint">{hint}</p> : null}
    </div>
  );
}

export function StatRow({ children }: { children: ReactNode }): ReactElement {
  return <div className="stat-row">{children}</div>;
}

/* -------------------------------------------------------------- diagnostics */

const ICONS = {
  error: OctagonAlert,
  warning: AlertTriangle,
  notice: Info,
} as const;

export function Diagnostics({ result }: { result: ValidationResult | undefined }): ReactElement | null {
  if (!result || result.diagnostics.length === 0) return null;

  const order: Array<Diagnostic['severity']> = ['error', 'warning', 'notice'];
  const sorted = [...result.diagnostics].sort(
    (a, b) => order.indexOf(a.severity) - order.indexOf(b.severity),
  );

  return (
    <div className="diags">
      {sorted.map((d, i) => {
        const Icon = ICONS[d.severity];
        return (
          <div key={`${d.code}-${i}`} className={clsx('diag', `diag-${d.severity}`)}>
            <Icon size={15} strokeWidth={1.9} className="diag-icon" aria-hidden="true" />
            <div className="diag-body">
              <p className="diag-msg">{d.message}</p>
              {d.fix ? <p className="diag-fix">{d.fix}</p> : null}
            </div>
            <code className="diag-code">{d.code}</code>
          </div>
        );
      })}
    </div>
  );
}

/* --------------------------------------------------------------------- misc */

export function Empty({ children }: { children: ReactNode }): ReactElement {
  return <p className="empty">{children}</p>;
}

export function Pill({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'cost' | 'fav' | 'adv' | 'info';
}): ReactElement {
  return <span className={clsx('pill', `pill-${tone}`)}>{children}</span>;
}

/** A horizontal bar whose width is a share of a total. Used in the flow views. */
export function Bar({
  share,
  color,
  label,
}: {
  share: number;
  color: string;
  label?: string;
}): ReactElement {
  const pct = Math.max(0, Math.min(1, share)) * 100;
  return (
    <span className="bar" title={label}>
      <span className="bar-fill" style={{ width: `${pct}%`, background: color }} />
    </span>
  );
}

/** Reveals its children once they scroll into view. Decoration only. */
export function Reveal({ children, delay = 0 }: { children: ReactNode; delay?: number }): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  const id = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setShown(true);
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [id]);

  return (
    <div ref={ref} className={clsx('reveal', shown && 'reveal-on')} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}
