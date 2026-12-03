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
import { AlertTriangle, ChevronDown, Info, OctagonAlert } from 'lucide-react';
import type { Diagnostic, ValidationResult } from '@factoryos/engine';
import { usePersisted } from './usePersisted';
import './ui.css';

/* ------------------------------------------------------------------ section */

export function Section({
  title,
  lede,
  actions,
  basis,
  children,
}: {
  title: string;
  lede?: ReactNode;
  actions?: ReactNode;
  /** The basis strip, printed under the heading's rule on every screen that has one. */
  basis?: ReactNode;
  children?: ReactNode;
}): ReactElement {
  return (
    <section className="section">
      <header className="section-head">
        <div className="section-head-main">
          <h2 className="display section-title">{title}</h2>
          {lede ? <p className="section-lede">{lede}</p> : null}
        </div>
        {actions ? <div className="section-actions">{actions}</div> : null}
      </header>
      {basis ? <div className="section-basis">{basis}</div> : null}
      {children}
    </section>
  );
}

/* -------------------------------------------------------------------- panel
 * A panel may fold. A folded panel keeps its title, its actions and a one-line
 * summary, so the screen stays readable without losing what is inside --
 * nothing is removed, only put away. The fold is remembered per panel. */

export function Panel({
  title,
  subtitle,
  actions,
  flush,
  children,
  className,
  collapsible,
  defaultOpen = true,
  persistKey,
  summary,
  step,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  flush?: boolean;
  children: ReactNode;
  className?: string;
  /** Let the user fold the body away. */
  collapsible?: boolean;
  defaultOpen?: boolean;
  /** Remember the fold under this key. */
  persistKey?: string;
  /** Shown beside the title while folded. */
  summary?: ReactNode;
  /** A step ordinal shown before the title, e.g. "3". */
  step?: string;
}): ReactElement {
  const [open, setOpen] = usePersisted<boolean>(
    collapsible && persistKey ? `panel.${persistKey}` : undefined,
    defaultOpen,
  );
  const bodyId = useId();
  const isOpen = !collapsible || open;

  return (
    <div className={clsx('panel', 'ui-panel', collapsible && 'ui-panel-fold', !isOpen && 'ui-panel-closed', className)}>
      {title ? (
        <div className="ui-panel-head">
          {collapsible ? (
            <button
              type="button"
              className="ui-panel-toggle"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={isOpen}
              aria-controls={bodyId}
            >
              <ChevronDown size={15} className="ui-panel-chevron" aria-hidden="true" />
              <PanelHeading title={title} subtitle={isOpen ? subtitle : undefined} step={step} />
              {!isOpen && summary ? <span className="ui-panel-summary">{summary}</span> : null}
            </button>
          ) : (
            <PanelHeading title={title} subtitle={subtitle} step={step} />
          )}
          {actions ? <div className="ui-panel-actions">{actions}</div> : null}
        </div>
      ) : null}
      <div id={bodyId} className="ui-panel-fold-body" aria-hidden={!isOpen || undefined}>
        <div className="ui-panel-fold-inner">
          <div className={clsx('ui-panel-body', flush && 'ui-panel-body-flush')}>{children}</div>
        </div>
      </div>
    </div>
  );
}

function PanelHeading({
  title,
  subtitle,
  step,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  step?: string | undefined;
}): ReactElement {
  return (
    <span className="ui-panel-heading">
      <span className="ui-panel-title">
        {step ? <span className="ui-panel-step mono">{step}</span> : null}
        {title}
      </span>
      {subtitle ? <span className="ui-panel-sub">{subtitle}</span> : null}
    </span>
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
        className={clsx('nin-field', 'num', align === 'left' && 'nin-left', draft !== null && 'nin-dirty')}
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
      className={clsx('tin', draft !== null && 'nin-dirty')}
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
    <span className="sel-wrap" style={width ? { width } : undefined}>
      <select
        className="sel"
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
      <ChevronDown size={13} className="sel-chevron" aria-hidden="true" />
    </span>
  );
}

/** A row of mutually exclusive chips: a filter, a mode. */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T;
  options: ReadonlyArray<{ value: T; label: ReactNode }>;
  onChange: (next: T) => void;
  ariaLabel: string;
}): ReactElement {
  return (
    <div className="seg" role="radiogroup" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={clsx('seg-opt', value === o.value && 'seg-on')}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* --------------------------------------------------------------------- menu
 * A dropdown of actions. Used to keep a toolbar to one control when it would
 * otherwise be a row of six buttons. */

export interface MenuItem {
  readonly label: string;
  readonly icon?: ReactNode;
  readonly hint?: string;
  readonly onSelect: () => void;
  readonly disabled?: boolean;
  readonly danger?: boolean;
  readonly divider?: boolean;
}

export function Menu({
  trigger,
  items,
  label,
  align = 'right',
}: {
  trigger: ReactNode;
  items: readonly MenuItem[];
  label: string;
  align?: 'left' | 'right';
}): ReactElement {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent): void => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    list.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const move = (dir: 1 | -1): void => {
    const buttons = [...(list.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(at + dir + buttons.length) % buttons.length]?.focus();
  };

  return (
    <div className="menu" ref={root}>
      <button
        type="button"
        className={clsx('btn btn-ghost btn-sm menu-trigger', open && 'menu-trigger-on')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
      >
        {trigger}
      </button>
      {open ? (
        <div
          className={clsx('menu-list', `menu-${align}`)}
          role="menu"
          ref={list}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              move(1);
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              move(-1);
            }
          }}
        >
          {items.map((item) => (
            <div key={item.label}>
              {item.divider ? <div className="menu-divider" role="separator" /> : null}
              <button
                type="button"
                role="menuitem"
                className={clsx('menu-item', item.danger && 'menu-item-danger')}
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                <span className="menu-item-icon">{item.icon}</span>
                <span className="menu-item-label">{item.label}</span>
                {item.hint ? <span className="menu-item-hint">{item.hint}</span> : null}
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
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

/* -------------------------------------------------------------- diagnostics
 * Errors always show. Warnings and notices fold behind a one-line count once
 * there are more than two, so a factory mid-edit is not a wall of yellow. */

const ICONS = {
  error: OctagonAlert,
  warning: AlertTriangle,
  notice: Info,
} as const;

const DIAG_FOLD_AT = 2;

export function Diagnostics({ result }: { result: ValidationResult | undefined }): ReactElement | null {
  const [expanded, setExpanded] = useState(false);
  if (!result || result.diagnostics.length === 0) return null;

  const order: Array<Diagnostic['severity']> = ['error', 'warning', 'notice'];
  const sorted = [...result.diagnostics].sort(
    (a, b) => order.indexOf(a.severity) - order.indexOf(b.severity),
  );
  const errors = sorted.filter((d) => d.severity === 'error');
  const rest = sorted.filter((d) => d.severity !== 'error');
  const fold = rest.length > DIAG_FOLD_AT;
  const shown = fold && !expanded ? errors : sorted;

  return (
    <div className="diags">
      {shown.map((d, i) => {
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
      {fold ? (
        <button type="button" className="diag-more" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
          <AlertTriangle size={13} aria-hidden="true" />
          {expanded ? 'Hide warnings and notices' : `Show ${rest.length} warnings and notices`}
          <ChevronDown size={13} className={clsx('diag-more-chev', expanded && 'diag-more-chev-on')} />
        </button>
      ) : null}
    </div>
  );
}

/* --------------------------------------------------------------------- misc */

export function Empty({ children }: { children: ReactNode }): ReactElement {
  return (
    <div className="empty">
      <p className="empty-text">{children}</p>
    </div>
  );
}

/** An engine error rendered in place: an invalid factory is a normal state mid-edit. */
export function ErrorNote({ children }: { children: ReactNode }): ReactElement {
  return (
    <p className="error-note" role="alert">
      <OctagonAlert size={15} strokeWidth={1.9} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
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
      <span className="bar-fill" style={{ width: `${pct}%`, background: color, color }} />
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
