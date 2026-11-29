/**
 * The command palette: Ctrl K (or /) from anywhere in the console.
 *
 * Every screen, every factory, every product and every workspace action is one
 * search away. It is a second door, not a replacement: each command here also
 * has a visible control somewhere on screen.
 */

import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import {
  Boxes,
  Copy,
  CornerDownLeft,
  Download,
  Factory as FactoryIcon,
  Home,
  PanelLeft,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStore } from '../state/store';
import { SCREENS } from './nav';
import type { FactoryActions } from './useFactoryActions';

interface Command {
  readonly id: string;
  readonly section: string;
  readonly label: string;
  readonly hint?: string;
  readonly icon: ReactNode;
  readonly run: () => void;
}

/** Subsequence match, scored so earlier and contiguous matches rank higher. */
function score(query: string, text: string): number {
  if (!query) return 1;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  const direct = t.indexOf(q);
  if (direct >= 0) return 100 - direct;
  let at = 0;
  let total = 0;
  let run = 0;
  for (const ch of q) {
    const found = t.indexOf(ch, at);
    if (found < 0) return 0;
    run = found === at ? run + 1 : 0;
    total += 1 + run;
    at = found + 1;
  }
  return total;
}

export function CommandPalette({
  open,
  onClose,
  actions,
  onToggleRail,
}: {
  open: boolean;
  onClose: () => void;
  actions: FactoryActions;
  onToggleRail: () => void;
}): ReactElement | null {
  const navigate = useNavigate();
  const factories = useStore((s) => s.factories);
  const activeId = useStore((s) => s.activeFactoryId);
  const setActive = useStore((s) => s.setActiveFactory);
  const setActiveProduct = useStore((s) => s.setActiveProduct);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const commands = useMemo((): Command[] => {
    const active = factories[activeId];
    return [
      ...SCREENS.map((s) => ({
        id: `go-${s.to}`,
        section: 'Go to',
        label: s.label,
        hint: s.hint,
        icon: <s.Icon size={15} />,
        run: () => navigate(s.to),
      })),
      ...Object.values(factories).map((f) => ({
        id: `factory-${f.id}`,
        section: 'Open factory',
        label: f.name,
        hint: f.id === activeId ? 'open now' : `${f.products.length} product${f.products.length === 1 ? '' : 's'}`,
        icon: <FactoryIcon size={15} />,
        run: () => setActive(f.id),
      })),
      ...(active?.products ?? []).map((p) => ({
        id: `product-${p.id}`,
        section: `Product in ${active?.name ?? 'this factory'}`,
        label: p.name,
        hint: p.id,
        icon: <Boxes size={15} />,
        run: () => setActiveProduct(p.id),
      })),
      { id: 'new', section: 'Workspace', label: 'New factory', icon: <Plus size={15} />, run: actions.create },
      { id: 'dup', section: 'Workspace', label: 'Duplicate this factory', icon: <Copy size={15} />, run: actions.duplicate },
      { id: 'imp', section: 'Workspace', label: 'Import a factory file', icon: <Upload size={15} />, run: actions.startImport },
      ...(actions.canExport
        ? [{ id: 'exp', section: 'Workspace', label: 'Export this factory', icon: <Download size={15} />, run: actions.exportActive }]
        : []),
      { id: 'reset', section: 'Workspace', label: 'Restore the sample factories', icon: <RotateCcw size={15} />, run: actions.restoreSamples },
      ...(actions.canRemove
        ? [{ id: 'del', section: 'Workspace', label: 'Delete this factory', icon: <Trash2 size={15} />, run: actions.removeActive }]
        : []),
      { id: 'rail', section: 'View', label: 'Toggle the navigation rail', icon: <PanelLeft size={15} />, run: onToggleRail },
      { id: 'home', section: 'View', label: 'Back to the landing page', icon: <Home size={15} />, run: () => navigate('/') },
    ];
  }, [factories, activeId, actions, navigate, setActive, setActiveProduct, onToggleRail]);

  const results = useMemo(() => {
    const q = query.trim();
    return commands
      .map((c) => ({ c, s: Math.max(score(q, c.label), score(q, `${c.section} ${c.label}`) * 0.6) }))
      .filter((r) => r.s > 0)
      .sort((a, b) => (q ? b.s - a.s : 0))
      .map((r) => r.c);
  }, [commands, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setCursor(0);
    const id = window.setTimeout(() => input.current?.focus(), 10);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => setCursor(0), [query]);

  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  if (!open) return null;

  const run = (c: Command | undefined): void => {
    if (!c) return;
    onClose();
    c.run();
  };

  let lastSection = '';

  return createPortal(
    <div className="palette-scrim" onMouseDown={onClose}>
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setCursor((i) => Math.min(results.length - 1, i + 1));
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            setCursor((i) => Math.max(0, i - 1));
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            run(results[cursor]);
          }
        }}
      >
        <div className="palette-search">
          <Search size={16} aria-hidden="true" />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a screen, open a factory, run an action…"
            aria-label="Search commands"
            aria-controls="palette-list"
            aria-activedescendant={results[cursor] ? `cmd-${results[cursor]?.id}` : undefined}
          />
          <kbd>Esc</kbd>
        </div>

        <div className="palette-list" id="palette-list" role="listbox" ref={list}>
          {results.length === 0 ? <p className="palette-empty">Nothing matches “{query}”.</p> : null}
          {results.map((c, i) => {
            const heading = c.section !== lastSection ? c.section : null;
            lastSection = c.section;
            return (
              <div key={c.id}>
                {heading ? <p className="palette-section">{heading}</p> : null}
                <button
                  type="button"
                  id={`cmd-${c.id}`}
                  role="option"
                  aria-selected={i === cursor}
                  data-index={i}
                  className={clsx('palette-item', i === cursor && 'palette-item-on')}
                  onMouseMove={() => setCursor(i)}
                  onClick={() => run(c)}
                >
                  <span className="palette-item-icon">{c.icon}</span>
                  <span className="palette-item-label">{c.label}</span>
                  {c.hint ? <span className="palette-item-hint">{c.hint}</span> : null}
                  {i === cursor ? <CornerDownLeft size={13} className="palette-item-enter" aria-hidden="true" /> : null}
                </button>
              </div>
            );
          })}
        </div>

        <div className="palette-foot">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> move
          </span>
          <span>
            <kbd>Enter</kbd> run
          </span>
          <span className="palette-foot-brand mono">FACTORY<em>OS</em></span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
