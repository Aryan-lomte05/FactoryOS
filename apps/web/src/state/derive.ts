/**
 * Derived state.
 *
 * Nothing here is stored. Every hook recomputes from the factory on each
 * render, because the engine is pure and fast enough that caching would only
 * create a way for a figure to disagree with its own inputs.
 *
 * Each hook returns a result *or* an error, never a half-built object. An
 * invalid factory is a normal state in an editor -- the user is mid-edit --
 * so a screen renders the error in place rather than crashing the console.
 */

import { useMemo } from 'react';
import {
  runOverheads,
  runPlant,
  standardCostOf,
  validateFactory,
  type Factory,
  type OverheadResult,
  type PlanLine,
  type PlantResult,
  type StandardCost,
  type ValidationResult,
} from '@factoryos/engine';
import { useActiveFactory, usePlan, useStore } from './store';

export interface Derived<T> {
  readonly value?: T;
  readonly error?: string;
}

function attempt<T>(fn: () => T): Derived<T> {
  try {
    return { value: fn() };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export function useFactory(): Factory | undefined {
  return useActiveFactory();
}

export function useDiagnostics(): ValidationResult | undefined {
  const factory = useActiveFactory();
  return useMemo(() => (factory ? validateFactory(factory) : undefined), [factory]);
}

export function useOverheads(): Derived<OverheadResult> {
  const factory = useActiveFactory();
  return useMemo(
    () => (factory ? attempt(() => runOverheads(factory)) : { error: 'No factory selected.' }),
    [factory],
  );
}

export function useStandardCost(productId?: string | null): Derived<StandardCost> {
  const factory = useActiveFactory();
  const fallback = useStore((s) => s.activeProductId);
  const id = productId ?? fallback;

  return useMemo(() => {
    if (!factory) return { error: 'No factory selected.' };
    if (!id) return { error: 'No product selected.' };
    return attempt(() => standardCostOf(factory, id, runOverheads(factory)));
  }, [factory, id]);
}

export function usePlant(): Derived<PlantResult> {
  const factory = useActiveFactory();
  const plan = usePlan();
  return useMemo(() => {
    if (!factory) return { error: 'No factory selected.' };
    return attempt(() => runPlant(factory, plan));
  }, [factory, plan]);
}

/** The same chain run against a modified factory, for scenario comparison. */
export function useScenario(mutate: (f: Factory) => Factory, plan?: readonly PlanLine[]): Derived<PlantResult> {
  const factory = useActiveFactory();
  const basePlan = usePlan();
  const usePlanLines = plan ?? basePlan;
  return useMemo(() => {
    if (!factory) return { error: 'No factory selected.' };
    return attempt(() => runPlant(mutate(factory), [...usePlanLines]));
    // `mutate` is expected to be a stable reference from the caller.
  }, [factory, usePlanLines, mutate]);
}
