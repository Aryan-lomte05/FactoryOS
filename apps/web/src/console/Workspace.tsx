/**
 * The top bar: where you are, which factory and product are open, and how to
 * get a factory in or out.
 *
 * It used to be a row of seven buttons. The six workspace actions now sit
 * behind one menu (and in the command palette), so the bar reads as a
 * location and a context rather than a toolbar -- nothing was removed.
 *
 * The product switcher lives here, not only on the product master, because
 * the cost sheet, break-even and variances all read "the active product" and
 * a user on those screens should not have to leave to change it.
 */

import { type ReactElement } from 'react';
import { useLocation } from 'react-router-dom';
import {
  ChevronRight,
  Copy,
  Download,
  Ellipsis,
  Factory as FactoryIcon,
  PanelLeft,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Menu, Pill, Select } from '../components/ui';
import { useStore } from '../state/store';
import { useDiagnostics } from '../state/derive';
import { screenFor } from './nav';
import type { FactoryActions } from './useFactoryActions';

export function Workspace({
  actions,
  onOpenPalette,
  onToggleRail,
}: {
  actions: FactoryActions;
  onOpenPalette: () => void;
  onToggleRail: () => void;
}): ReactElement {
  const factories = useStore((s) => s.factories);
  const activeId = useStore((s) => s.activeFactoryId);
  const setActive = useStore((s) => s.setActiveFactory);
  const activeProductId = useStore((s) => s.activeProductId);
  const setActiveProduct = useStore((s) => s.setActiveProduct);
  const diagnostics = useDiagnostics();
  const { pathname } = useLocation();
  const here = screenFor(pathname);

  const active = factories[activeId];
  const ids = Object.keys(factories);
  const products = active?.products ?? [];

  const errors = diagnostics?.errors.length ?? 0;
  const warnings = diagnostics?.warnings.length ?? 0;

  return (
    <>
      <header className="topbar">
        <button type="button" className="topbar-icon topbar-rail-toggle" onClick={onToggleRail} aria-label="Toggle navigation">
          <PanelLeft size={16} />
        </button>

        {here ? (
          <nav className="crumbs" aria-label="Location">
            <span className="crumb-group">{here.group.title}</span>
            <ChevronRight size={12} className="crumb-sep" aria-hidden="true" />
            <span className="crumb-here">
              <span className="crumb-ord mono">{here.screen.ordinal}</span>
              {here.screen.label}
            </span>
          </nav>
        ) : null}

        <span className="topbar-spacer" />

        <div className="ctx">
          <span className="ctx-field">
            <FactoryIcon size={13} className="ctx-icon" aria-hidden="true" />
            <Select
              value={activeId}
              options={ids.map((id) => ({ value: id, label: factories[id]?.name ?? id }))}
              onChange={setActive}
              ariaLabel="Active factory"
              width={220}
            />
          </span>

          {products.length > 0 ? (
            <span className="ctx-field ctx-product">
              <span className="ctx-sep" aria-hidden="true">/</span>
              <Select
                value={activeProductId ?? products[0]?.id ?? ''}
                options={products.map((p) => ({ value: p.id, label: p.name }))}
                onChange={setActiveProduct}
                ariaLabel="Active product"
                width={180}
              />
            </span>
          ) : null}

          {/* The validator's verdict on this factory: an engine finding, so it may be green. */}
          {errors > 0 ? (
            <Pill tone="adv">
              {errors} error{errors === 1 ? '' : 's'}
            </Pill>
          ) : warnings > 0 ? (
            <Pill tone="info">
              {warnings} warning{warnings === 1 ? '' : 's'}
            </Pill>
          ) : (
            <Pill tone="fav">valid</Pill>
          )}
        </div>

        <button type="button" className="topbar-search" onClick={onOpenPalette} aria-label="Search and jump (Ctrl K)">
          <Search size={13} aria-hidden="true" />
          <span className="topbar-search-text">Jump to…</span>
          <kbd>Ctrl K</kbd>
        </button>

        <Menu
          label="Factory actions"
          trigger={<Ellipsis size={15} />}
          items={[
            { label: 'New factory', icon: <Plus size={14} />, hint: 'empty', onSelect: actions.create },
            { label: 'Duplicate', icon: <Copy size={14} />, hint: 'keep a scenario', onSelect: actions.duplicate },
            { label: 'Import…', icon: <Upload size={14} />, hint: '.json', onSelect: actions.startImport, divider: true },
            { label: 'Export', icon: <Download size={14} />, hint: '.json', onSelect: actions.exportActive, disabled: !actions.canExport },
            {
              label: 'Restore the samples',
              icon: <RotateCcw size={14} />,
              onSelect: actions.restoreSamples,
              divider: true,
            },
            {
              label: 'Delete this factory',
              icon: <Trash2 size={14} />,
              onSelect: actions.removeActive,
              disabled: !actions.canRemove,
              danger: true,
            },
          ]}
        />
      </header>

      {actions.problem ? (
        <div className="topbar-problem" role="alert">
          <span>That file could not be imported: {actions.problem}</span>
          <button type="button" className="topbar-icon" onClick={actions.dismissProblem} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      ) : null}
    </>
  );
}
