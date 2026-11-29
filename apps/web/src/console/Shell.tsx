/**
 * The console shell: a grouped left rail, a top bar, and the atmosphere.
 *
 * The rail is grouped the way the work actually proceeds -- what a thing costs,
 * why it costs that, and what we do about it -- rather than by which module of
 * the syllabus a screen came from. A plant manager does not think in modules.
 *
 * The rail folds to icons (remembered), becomes a drawer on a narrow screen,
 * and every screen is also one Ctrl K away.
 */

import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import { runProofs, summarise } from '@factoryos/proof';
import { Forge } from '../components/Forge';
import { usePersisted } from '../components/usePersisted';
import { CommandPalette } from './CommandPalette';
import { GROUPS } from './nav';
import { useFactoryActions } from './useFactoryActions';
import { Workspace } from './Workspace';
import './shell.css';

const NARROW_QUERY = '(max-width: 900px)';

export function Shell(): ReactElement {
  // Counted, not written down: a hand-typed figure here would drift the
  // moment a proof case is added, on the one screen claiming to be exact.
  const proof = useMemo(() => summarise(runProofs()), []);
  const actions = useFactoryActions();
  const { pathname } = useLocation();

  const [narrowRail, setNarrowRail] = usePersisted('rail.narrow', false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const toggleRail = useCallback(() => {
    if (window.matchMedia(NARROW_QUERY).matches) setDrawerOpen((v) => !v);
    else setNarrowRail((v) => !v);
  }, [setNarrowRail]);

  /* A new screen starts at its top, and closes the drawer on a phone. */
  useEffect(() => {
    window.scrollTo({ top: 0 });
    setDrawerOpen(false);
  }, [pathname]);

  /* Ctrl K / Cmd K anywhere; "/" when not typing in a field. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null;
      const typing = target?.closest('input, textarea, select, [contenteditable="true"]') != null;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === '/' && !typing) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const allGreen = proof.failed === 0;

  return (
    <div className={clsx('shell', narrowRail && 'shell-narrow', drawerOpen && 'shell-drawer')}>
      <aside className="rail" aria-label="Console navigation">
        <div className="rail-top">
          <NavLink to="/" className="rail-brand" title="FactoryOS — back to the landing page">
            <span className="rail-mark" aria-hidden="true">
              <span className="rail-mark-pour" />
            </span>
            <span className="rail-name">
              FACTORY<em>OS</em>
            </span>
          </NavLink>
          <button
            type="button"
            className="rail-collapse"
            onClick={() => setNarrowRail((v) => !v)}
            aria-label={narrowRail ? 'Expand navigation' : 'Collapse navigation'}
            title={narrowRail ? 'Expand' : 'Collapse'}
          >
            {narrowRail ? <ChevronsRight size={14} /> : <ChevronsLeft size={14} />}
          </button>
        </div>

        <nav className="rail-nav">
          {GROUPS.map((g) => (
            <div key={g.title} className="rail-group">
              <p className="rail-group-title">{g.title}</p>
              {g.screens.map(({ to, label, ordinal, Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/app'}
                  title={narrowRail ? label : undefined}
                  className={({ isActive }) => clsx('rail-link', isActive && 'rail-link-on')}
                >
                  <span className="rail-link-icon">
                    <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <span className="rail-link-label">{label}</span>
                  <span className="rail-link-ord mono">{ordinal}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        {/* The status bar, in the Synapse idiom: the machine tells you what it
            is, offline or not, without being asked. */}
        <div className="rail-status">
          <div className="rail-status-card" title={`${proof.passed}/${proof.checks} proof checks green`}>
            <span className={clsx('dot', allGreen ? 'dot-ok' : 'dot-bad')} aria-hidden="true" />
            <div className="rail-status-text">
              <p className="rail-status-line">Engine local &middot; offline ready</p>
              <p className="rail-status-dim mono">
                v0.1.0 &middot; {proof.passed}/{proof.checks} checks green
              </p>
            </div>
          </div>
        </div>
      </aside>

      <button
        type="button"
        className="rail-scrim"
        aria-label="Close navigation"
        tabIndex={drawerOpen ? 0 : -1}
        onClick={() => setDrawerOpen(false)}
      />

      <main className="stage">
        <div className="stage-sky" aria-hidden="true">
          <Forge intensity={0.55} veins={0.55} embers={0.7} focus={[0.92, 1.05]} scale={0.45} />
        </div>
        <div className="floor" aria-hidden="true" />
        <Workspace actions={actions} onOpenPalette={() => setPaletteOpen(true)} onToggleRail={toggleRail} />
        <div className="stage-body" key={pathname}>
          <Outlet />
        </div>
      </main>

      <input
        ref={actions.fileInput}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void actions.onFile(file);
          e.target.value = '';
        }}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        actions={actions}
        onToggleRail={toggleRail}
      />
    </div>
  );
}

export default Shell;
