/**
 * The console shell: a grouped left rail, a status bar, and the atmosphere.
 *
 * The rail is grouped the way the work actually proceeds -- what a thing costs,
 * why it costs that, and what we do about it -- rather than by which module of
 * the syllabus a screen came from. A plant manager does not think in modules.
 */

import type { ReactElement } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import clsx from 'clsx';
import {
  Boxes,
  Flame,
  GitCompareArrows,
  LayoutDashboard,
  BookOpen,
  MessageSquareText,
  Receipt,
  ShieldCheck,
  Split,
  TrendingUp,
} from 'lucide-react';
import { useMemo } from 'react';
import { runProofs, summarise } from '@factoryos/proof';
import { Workspace } from './Workspace';
import './shell.css';

interface Item {
  readonly to: string;
  readonly label: string;
  readonly Icon: typeof Boxes;
}

interface Group {
  readonly title: string;
  readonly items: readonly Item[];
}

const GROUPS: readonly Group[] = [
  {
    title: 'Build',
    items: [
      { to: '/app', label: 'Cost flow', Icon: LayoutDashboard },
      { to: '/app/product', label: 'Product master', Icon: Boxes },
      { to: '/app/overheads', label: 'Overheads', Icon: Flame },
    ],
  },
  {
    title: 'Report',
    items: [
      { to: '/app/cost-sheet', label: 'Cost sheet', Icon: Receipt },
      { to: '/app/break-even', label: 'Break-even', Icon: TrendingUp },
    ],
  },
  {
    title: 'Control',
    items: [
      { to: '/app/variances', label: 'Variances', Icon: GitCompareArrows },
      { to: '/app/scenarios', label: 'Scenarios', Icon: Split },
    ],
  },
  {
    title: 'Assure',
    items: [
      { to: '/app/syllabus', label: 'Syllabus', Icon: BookOpen },
      { to: '/app/proof', label: 'Proof', Icon: ShieldCheck },
      { to: '/app/foreman', label: 'Foreman', Icon: MessageSquareText },
    ],
  },
];

export function Shell(): ReactElement {
  // Counted, not written down: a hand-typed figure here would drift the
  // moment a proof case is added, on the one screen claiming to be exact.
  const proof = useMemo(() => summarise(runProofs()), []);

  return (
    <div className="shell">
      <aside className="rail">
        <NavLink to="/" className="rail-brand">
          <span className="rail-mark" aria-hidden="true" />
          <span className="rail-name">FACTORY<em>OS</em></span>
        </NavLink>

        <nav className="rail-nav">
          {GROUPS.map((g) => (
            <div key={g.title} className="rail-group">
              <p className="rail-group-title">{g.title}</p>
              {g.items.map(({ to, label, Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/app'}
                  className={({ isActive }) => clsx('rail-link', isActive && 'rail-link-on')}
                >
                  <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        {/* The status bar, in the Synapse idiom: the machine tells you what it
            is, offline or not, without being asked. */}
        <div className="rail-status">
          <p className="rail-status-line">
            <span className={`dot ${proof.failed === 0 ? 'dot-ok' : 'dot-bad'}`} aria-hidden="true" />
            Engine local &middot; offline ready
          </p>
          <p className="rail-status-line rail-status-dim mono">
            v0.1.0 &middot; {proof.passed}/{proof.checks} checks green
          </p>
        </div>
      </aside>

      <main className="stage">
        <div className="floor" aria-hidden="true" />
        <Workspace />
        <Outlet />
      </main>
    </div>
  );
}

export default Shell;
