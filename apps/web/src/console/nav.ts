/**
 * The console's screens, in one list.
 *
 * The rail, the breadcrumb in the top bar and the command palette all read
 * this, so a screen added here appears in all three and cannot be reachable
 * from one and missing from another.
 *
 * Grouped by the work, not the syllabus:
 *   Build    what a thing costs
 *   Report   what that adds up to
 *   Control  what happened, and what if
 *   Assure   how we know it is right
 */

import {
  BookOpen,
  Boxes,
  Flame,
  GitCompareArrows,
  LayoutDashboard,
  MessageSquareText,
  Receipt,
  ShieldCheck,
  Split,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';

export interface Screen {
  readonly to: string;
  readonly label: string;
  readonly ordinal: string;
  readonly hint: string;
  readonly Icon: LucideIcon;
}

export interface Group {
  readonly title: string;
  readonly screens: readonly Screen[];
}

export const GROUPS: readonly Group[] = [
  {
    title: 'Build',
    screens: [
      { to: '/app', label: 'Cost flow', ordinal: '01', hint: 'The whole plant on one screen', Icon: LayoutDashboard },
      { to: '/app/product', label: 'Product master', ordinal: '02', hint: 'Bill of materials and routing', Icon: Boxes },
      { to: '/app/overheads', label: 'Overheads', ordinal: '03', hint: 'The five steps, and the solver', Icon: Flame },
    ],
  },
  {
    title: 'Report',
    screens: [
      { to: '/app/cost-sheet', label: 'Cost sheet', ordinal: '04', hint: 'Prime to cost of sales', Icon: Receipt },
      { to: '/app/break-even', label: 'Break-even', ordinal: '05', hint: 'Contribution, P/V, margin of safety', Icon: TrendingUp },
    ],
  },
  {
    title: 'Control',
    screens: [
      { to: '/app/variances', label: 'Variances', ordinal: '06', hint: 'Planned against what happened', Icon: GitCompareArrows },
      { to: '/app/scenarios', label: 'Scenarios', ordinal: '07', hint: 'Move one input, see the chain', Icon: Split },
    ],
  },
  {
    title: 'Assure',
    screens: [
      { to: '/app/foreman', label: 'Foreman', ordinal: '08', hint: 'Ask the engine in words', Icon: MessageSquareText },
      { to: '/app/syllabus', label: 'Syllabus', ordinal: '09', hint: 'Search what was taught', Icon: BookOpen },
      { to: '/app/proof', label: 'Proof', ordinal: '10', hint: 'The textbook, reproduced live', Icon: ShieldCheck },
    ],
  },
];

export const SCREENS: readonly Screen[] = GROUPS.flatMap((g) => g.screens);

/** The screen a path belongs to, and the group it sits in. */
export function screenFor(pathname: string): { screen: Screen; group: Group } | undefined {
  const clean = pathname.replace(/\/+$/, '') || '/app';
  for (const group of GROUPS) {
    const screen = group.screens.find((s) => s.to === clean);
    if (screen) return { screen, group };
  }
  return undefined;
}
