/**
 * Application state.
 *
 * The engine is pure, so the store's only job is to hold factories, hand them
 * to the engine, and remember them between sessions. Everything derived --
 * standard costs, rates, break-even, variances -- is recomputed from the
 * factory on every render rather than stored, because a cached figure is a
 * figure that can disagree with its own inputs.
 *
 * Persistence is localStorage, deliberately: the demo runs from a laptop in a
 * room with no network, and a saved factory must survive a refresh without a
 * server being involved. Every read and write is guarded, because storage can
 * be unavailable (private window, blocked site data) and the app must still work.
 */

import { useMemo } from 'react';
import { create } from 'zustand';
import type { Factory, PlanLine } from '@factoryos/engine';
import { validateFactory } from '@factoryos/engine';
import { teakCompany, clothFactory, abxFactory, reciprocalFactory } from '@factoryos/proof';
import { emptyFactory } from './templates';

const STORAGE_KEY = 'factoryos.workspace.v1';

export interface Workspace {
  readonly factories: Record<string, Factory>;
  readonly activeFactoryId: string;
  readonly activeProductId: string | null;
  readonly plans: Record<string, PlanLine[]>;
  /**
   * Fingerprint of each shipped sample as this app last wrote it, so a later
   * build can tell an untouched sample (safe to refresh) from an edited one.
   */
  readonly shipped?: Record<string, string>;
  /**
   * What every per-unit figure in the console is stated for: one unit, or a
   * number of them. One setting for the whole console, so a figure read on
   * one screen means the same on the next.
   */
  readonly basis?: Basis;
}

/** The quantity per-unit figures are multiplied by. See state/basis.ts. */
export type Basis = 'unit' | 'planned' | 'breakeven' | 'safety' | 'actual';

interface Actions {
  readonly setActiveFactory: (id: string) => void;
  readonly setActiveProduct: (id: string | null) => void;
  /** Replace the active factory with a modified copy. The only way to edit. */
  readonly updateFactory: (fn: (f: Factory) => Factory) => void;
  readonly replaceFactory: (f: Factory) => void;
  readonly addFactory: (f: Factory) => void;
  readonly removeFactory: (id: string) => void;
  readonly duplicateFactory: (id: string, name: string) => string;
  readonly setPlan: (factoryId: string, plan: PlanLine[]) => void;
  /**
   * Set one product's planned volume. The only way a screen edits the plan,
   * so the rest of the plan is always kept, whatever was stored before.
   */
  readonly setUnits: (productId: string, units: number) => void;
  readonly setBasis: (basis: Basis) => void;
  readonly resetToSamples: () => void;
}

export type Store = Workspace & Actions;

/* ------------------------------------------------------------- the samples */

/**
 * The factories the app ships with: Teak & Co. in full (slide 21's bench
 * inside a two-product plant), Sir's other problems, and a blank one.
 */
export const SAMPLE_FACTORIES: readonly Factory[] = [
  teakCompany,
  clothFactory,
  abxFactory,
  reciprocalFactory,
  emptyFactory(),
];

/** Each sample's own plan: the volumes its budget and capacity are set for. */
const SAMPLE_PLANS: Readonly<Record<string, PlanLine[]>> = {
  [teakCompany.id]: [
    { productId: 'PRD-BENCH', units: 500 },
    { productId: 'PRD-TABLE', units: 300 },
  ],
};

function defaultWorkspace(): Workspace {
  const factories: Record<string, Factory> = {};
  for (const f of SAMPLE_FACTORIES) factories[f.id] = f;
  return {
    factories,
    shipped: Object.fromEntries(SAMPLE_FACTORIES.map((f) => [f.id, fingerprint(f)])),
    activeFactoryId: teakCompany.id,
    activeProductId: teakCompany.products[0]?.id ?? null,
    plans: { ...SAMPLE_PLANS },
    basis: 'unit',
  };
}

/* ------------------------------------------------------------- persistence */

/**
 * A cheap content hash, used only to tell "the user edited this sample" from
 * "this sample changed in a new build". Not a checksum against tampering.
 */
export function fingerprint(f: Factory): string {
  const s = JSON.stringify(f);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function load(): Workspace {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultWorkspace();
    const parsed = JSON.parse(raw) as Partial<Workspace>;
    if (!parsed.factories || typeof parsed.factories !== 'object') return defaultWorkspace();
    return mergeStored(parsed);
  } catch {
    // Corrupt or unavailable storage must never stop the app from opening.
    return defaultWorkspace();
  }
}

/**
 * A stored workspace, brought up to this build.
 *
 * A stored workspace from an older build may be missing samples added since.
 * Merge rather than discard: the user's own factories are the part that
 * matters, and losing them to a version bump is unforgivable.
 *
 * Shipped samples are refreshed. Without this a sample is frozen at whatever
 * it was the first time the app was ever opened, so a correction to the
 * bench's figures never reaches anyone who has used the app before -- and the
 * Proof screen, which reads the fixtures directly rather than from storage,
 * goes on reporting every check green while the console shows different
 * numbers. Two sources of truth for the same factory is precisely what this
 * product claims to be incapable of.
 *
 * We know an untouched sample from an edited one because the fingerprint of
 * the sample as we last wrote it is stored beside it. An untouched sample is
 * simply replaced. An edited one is kept, but only where it stands: if this
 * build ships a different sample under the same id, the edited copy moves
 * aside under its own name and the new sample takes the id. Leaving the edited
 * copy in place hid every later improvement to the sample from that browser,
 * for good.
 */
export function mergeStored(parsed: Partial<Workspace>): Workspace {
  const merged: Record<string, Factory> = { ...(parsed.factories ?? {}) };
  const shipped: Record<string, string> = { ...(parsed.shipped ?? {}) };
  const plans: Record<string, PlanLine[]> = { ...(parsed.plans ?? {}) };
  let activeFactoryId = parsed.activeFactoryId;

  for (const f of SAMPLE_FACTORIES) {
    const current = merged[f.id];
    const now = fingerprint(f);
    if (current !== undefined && fingerprint(current) === now) {
      shipped[f.id] = now;
      continue;
    }
    const untouched = current === undefined || shipped[f.id] === fingerprint(current);
    const sampleChanged = shipped[f.id] !== now;

    if (!untouched && !sampleChanged) continue; // edited, and the sample has not moved on

    if (!untouched && current !== undefined) {
      // Keep the user's edits, under their own id and name.
      let n = 1;
      while (merged[`${f.id}-edited-${n}`]) n++;
      const id = `${f.id}-edited-${n}`;
      merged[id] = { ...current, id, name: `${current.name} (your earlier edits)` };
      if (plans[f.id]) plans[id] = plans[f.id]!;
    }

    // A refreshed sample takes its own plan with it: the plan saved for the
    // older version may not name the products the new one has.
    if (current !== undefined) {
      const plan = SAMPLE_PLANS[f.id];
      if (plan) plans[f.id] = plan;
      else delete plans[f.id];
    }
    merged[f.id] = f;
    shipped[f.id] = now;
  }

  if (!activeFactoryId || !merged[activeFactoryId]) activeFactoryId = teakCompany.id;
  const activeProducts = merged[activeFactoryId]?.products ?? [];
  const activeProductId =
    parsed.activeProductId && activeProducts.some((p) => p.id === parsed.activeProductId)
      ? parsed.activeProductId
      : (activeProducts[0]?.id ?? null);

  return {
    factories: merged,
    activeFactoryId,
    activeProductId,
    plans,
    shipped,
    basis: isBasis(parsed.basis) ? parsed.basis : 'unit',
  };
}

function save(w: Workspace): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        factories: w.factories,
        activeFactoryId: w.activeFactoryId,
        activeProductId: w.activeProductId,
        plans: w.plans,
        shipped: w.shipped,
        basis: w.basis,
      }),
    );
  } catch {
    /* Storage full or blocked. The session still works; it just will not persist. */
  }
}

/* ------------------------------------------------------------------- store */

export const useStore = create<Store>((set, get) => ({
  ...load(),

  setActiveFactory: (id) =>
    set((s) => {
      const f = s.factories[id];
      const next = {
        ...s,
        activeFactoryId: id,
        activeProductId: f?.products[0]?.id ?? null,
      };
      save(next);
      return next;
    }),

  setActiveProduct: (id) =>
    set((s) => {
      const next = { ...s, activeProductId: id };
      save(next);
      return next;
    }),

  updateFactory: (fn) =>
    set((s) => {
      const current = s.factories[s.activeFactoryId];
      if (!current) return s;
      const updated = fn(current);
      const next = {
        ...s,
        factories: { ...s.factories, [updated.id]: updated },
      };
      // An edit may rename the id; drop the old key so it does not linger.
      if (updated.id !== current.id) delete next.factories[current.id];
      if (updated.id !== current.id) next.activeFactoryId = updated.id;
      save(next);
      return next;
    }),

  replaceFactory: (f) =>
    set((s) => {
      const next = { ...s, factories: { ...s.factories, [f.id]: f } };
      save(next);
      return next;
    }),

  addFactory: (f) =>
    set((s) => {
      const next = {
        ...s,
        factories: { ...s.factories, [f.id]: f },
        activeFactoryId: f.id,
        activeProductId: f.products[0]?.id ?? null,
      };
      save(next);
      return next;
    }),

  removeFactory: (id) =>
    set((s) => {
      const factories = { ...s.factories };
      delete factories[id];
      const remaining = Object.keys(factories);
      const activeFactoryId = s.activeFactoryId === id ? (remaining[0] ?? '') : s.activeFactoryId;
      const next = {
        ...s,
        factories,
        activeFactoryId,
        activeProductId: factories[activeFactoryId]?.products[0]?.id ?? null,
      };
      save(next);
      return next;
    }),

  duplicateFactory: (id, name) => {
    const source = get().factories[id];
    if (!source) return id;
    const newId = uniqueId(Object.keys(get().factories), `${id}-copy`);
    const copy: Factory = { ...structuredClone(source), id: newId, name };
    get().addFactory(copy);
    return newId;
  },

  setPlan: (factoryId, plan) =>
    set((s) => {
      const next = { ...s, plans: { ...s.plans, [factoryId]: plan } };
      save(next);
      return next;
    }),

  setUnits: (productId, units) =>
    set((s) => {
      const factory = s.factories[s.activeFactoryId];
      if (!factory) return s;
      const plan = reconcilePlan(factory, s.plans[factory.id]).map((l) =>
        l.productId === productId ? { ...l, units: Math.max(0, units) } : l,
      );
      const next = { ...s, plans: { ...s.plans, [factory.id]: plan } };
      save(next);
      return next;
    }),

  setBasis: (basis) =>
    set((s) => {
      const next = { ...s, basis };
      save(next);
      return next;
    }),

  resetToSamples: () =>
    set(() => {
      const next = defaultWorkspace();
      save(next);
      return next;
    }),
}));

/* ---------------------------------------------------------------- selectors */

export const useActiveFactory = (): Factory | undefined =>
  useStore((s) => s.factories[s.activeFactoryId]);

/** A product nobody has planned yet is planned at one unit. */
export const DEFAULT_PLANNED_UNITS = 1;

/**
 * The plan as every screen sees it: exactly one line per product the factory
 * has now, in the factory's order.
 *
 * The stored plan is only a record of the volumes someone has typed. Read
 * raw, a product added after the plan was saved was missing from the plant
 * (and so from Cost flow, the mix break-even and Foreman) while the Cost
 * sheet showed it at one unit; and a deleted product lingered in the plant.
 * Reconciling on every read makes that impossible.
 */
export function reconcilePlan(factory: Factory, stored: readonly PlanLine[] | undefined): PlanLine[] {
  return factory.products.map((p) => ({
    productId: p.id,
    units: stored?.find((l) => l.productId === p.id)?.units ?? DEFAULT_PLANNED_UNITS,
  }));
}

export function usePlan(): PlanLine[] {
  const factory = useActiveFactory();
  const stored = useStore((s) => (factory ? s.plans[factory.id] : undefined));
  // Memoised, so screens that derive from the plan recompute only when the
  // factory or the plan actually changes.
  return useMemo(() => (factory ? reconcilePlan(factory, stored) : []), [factory, stored]);
}

/** One product's planned volume, from the same reconciled plan. */
export function usePlannedUnits(productId: string | null | undefined): number {
  const plan = usePlan();
  return plan.find((l) => l.productId === productId)?.units ?? DEFAULT_PLANNED_UNITS;
}

function isBasis(v: unknown): v is Basis {
  return v === 'unit' || v === 'planned' || v === 'breakeven' || v === 'safety' || v === 'actual';
}

export function useValidation(): ReturnType<typeof validateFactory> | undefined {
  const factory = useActiveFactory();
  return factory ? validateFactory(factory) : undefined;
}

/* ------------------------------------------------------------------- helpers */

export function uniqueId(existing: readonly string[], base: string): string {
  if (!existing.includes(base)) return base;
  let n = 2;
  while (existing.includes(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}
