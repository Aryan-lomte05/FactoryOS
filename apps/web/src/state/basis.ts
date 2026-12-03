/**
 * The basis: what a per-unit figure is stated for.
 *
 * A standard cost is a cost per unit, and so is a contribution, a selling
 * price and a variance divided by output. Each of them also has a total, and
 * which total depends on the question: the plan, the break-even volume, the
 * margin of safety, or what was actually produced. The basis is that choice,
 * made once for the whole console and resolved here, in one place, so the
 * Product master, the Cost sheet, Break-even, Variances and Cost flow cannot
 * each multiply by a slightly different number.
 *
 * Every quantity comes from figures the screens already show: the reconciled
 * plan, the plant's break-even at the planned mix, and the recorded actual
 * output. A scaled figure stays a `Traced`, so "× 500 units" opens its own
 * derivation like everything else.
 */

import { useMemo } from 'react';
import { leaf, product, quotient, type Factory, type PlanLine, type PlantResult, type Traced } from '@factoryos/engine';
import { useStore, type Basis } from './store';
import { usePlant } from './derive';
import { useActiveFactory, usePlan } from './store';

export type { Basis };

export const BASES: readonly Basis[] = ['unit', 'planned', 'breakeven', 'safety', 'actual'];

export const BASIS_NAME: Record<Basis, string> = {
  unit: 'Per unit',
  planned: 'Planned',
  breakeven: 'Break-even',
  safety: 'Margin of safety',
  actual: 'Actual',
};

export interface Quantity {
  readonly basis: Basis;
  /** Units, or undefined when this basis does not exist for the product. */
  readonly units?: number;
  /** Why it does not, in a sentence, for the disabled option's tooltip. */
  readonly unavailable?: string;
  /** False where one count would mislead: a plant of several products. */
  readonly showCount?: boolean;
}

/**
 * The quantity each basis stands for, for one product.
 *
 * Break-even is carried exactly as the engine computes it (90.91 benches, not
 * 91). Rounded, it would stop reconciling with the figures beside it: 91 x the
 * selling price is not the break-even revenue on the same screen, and the
 * contribution of the margin of safety would no longer equal the planned
 * profit. Exact, the totals prove the method: profit at break-even is nil.
 * The margin of safety is the planned volume beyond it.
 */
export function quantitiesFor(
  factory: Factory,
  productId: string,
  plan: readonly PlanLine[],
  plant: PlantResult | undefined,
): Record<Basis, Quantity> {
  const planned = plan.find((l) => l.productId === productId)?.units ?? 0;
  const prod = factory.products.find((p) => p.id === productId);
  const contribution = plant?.products.find((p) => p.productId === productId)?.contributionPerUnit.value;
  const rawBreakEven = plant?.breakEvenByProduct.get(productId)?.value;
  const actual = (factory.actuals ?? []).find((a) => a.productId === productId)?.actualOutput;

  const noPrice = !prod?.sellingPrice;
  const breakEvenWhy = noPrice
    ? 'This product has no selling price, so it has no break-even point.'
    : contribution === undefined || contribution <= 0
      ? 'Each unit sells for less than its variable cost, so no volume breaks even.'
      : undefined;
  const breakEven =
    breakEvenWhy === undefined && rawBreakEven !== undefined && Number.isFinite(rawBreakEven)
      ? rawBreakEven
      : undefined;

  const safety = breakEven !== undefined ? planned - breakEven : undefined;

  return {
    unit: { basis: 'unit', units: 1 },
    planned:
      planned > 0
        ? { basis: 'planned', units: planned }
        : {
            basis: 'planned',
            unavailable: 'Nothing is planned for this product yet.',
          },
    breakeven:
      breakEven !== undefined
        ? { basis: 'breakeven', units: breakEven }
        : {
            basis: 'breakeven',
            unavailable: breakEvenWhy ?? 'There is no break-even point yet.',
          },
    safety:
      safety !== undefined && safety > 0
        ? { basis: 'safety', units: safety }
        : {
            basis: 'safety',
            unavailable:
              breakEvenWhy ??
              (breakEven !== undefined
                ? 'The plan does not reach break-even, so there is no margin of safety.'
                : 'There is no break-even point yet.'),
          },
    actual:
      actual !== undefined && actual > 0
        ? { basis: 'actual', units: actual }
        : {
            basis: 'actual',
            unavailable: 'No actual output is recorded for this product.',
          },
  };
}

export interface ResolvedBasis {
  /** What the user chose, kept even where it does not apply. */
  readonly chosen: Basis;
  /** What this screen is showing: the choice, or the screen's fallback. */
  readonly basis: Basis;
  readonly units: number;
  readonly quantities: Record<Basis, Quantity>;
  /** Options this screen offers, with why any is unavailable. */
  readonly options: readonly Quantity[];
  readonly perUnit: boolean;
  /** "per unit", or "500 units". */
  readonly suffix: string;
  /** A per-unit figure, stated on this basis. Per unit, it is returned as is. */
  readonly scale: (t: Traced, label?: string) => Traced;
}

export function formatUnits(n: number): string {
  return `${countOf(n)} ${n === 1 ? 'unit' : 'units'}`;
}

/** A count as printed: whole numbers plainly, a break-even to two places. */
export function countOf(n: number): string {
  return n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

/** Multiply a per-unit figure by a quantity, keeping its trace. */
export function scaleFigure(t: Traced, units: number, basis: Basis, label?: string): Traced {
  if (basis === 'unit') return t;
  const qty = leaf(`${BASIS_NAME[basis]} volume`, units, 'units', {
    source: {
      kind: 'assumption',
      id: `basis-${basis}`,
      label: `${BASIS_NAME[basis]}: ${formatUnits(units)}`,
    },
    // Full precision: this is multiplied, and rounding it first would put
    // rupees of error into the total.
    dp: 6,
  });
  const unit = t.unit === 'INR/unit' ? 'INR' : t.unit;
  return product(label ?? `${t.label}, ${formatUnits(units)}`, unit, t, qty, t.verdict ? { verdict: t.verdict } : {});
}

/**
 * A period total, divided down to one unit: the other direction. Used where a
 * statement is built for a volume (a cost sheet) and read per unit.
 */
export function perUnitFigure(t: Traced, units: number, label?: string): Traced {
  const qty = leaf('Units', units, 'units', { dp: 6 });
  const unit = t.unit === 'INR' ? 'INR/unit' : t.unit;
  return quotient(label ?? `${t.label} per unit`, unit, t, qty, t.verdict ? { verdict: t.verdict } : {});
}

/**
 * The basis for one product on one screen.
 *
 * `allow` is what the screen can show. Variances exist only at the output
 * actually produced, for instance, so that screen offers Per unit and Actual.
 * When the chosen basis is not available here -- not offered, or not defined
 * for this product -- the screen shows `fallback` and highlights it, so what
 * is lit is always what is shown, while the choice itself is kept for the
 * next screen.
 */
export function useBasis(
  productId: string | null | undefined,
  { allow = BASES, fallback = 'unit' }: { allow?: readonly Basis[]; fallback?: Basis } = {},
): ResolvedBasis | undefined {
  const factory = useActiveFactory();
  const plan = usePlan();
  const plant = usePlant();
  const chosen = useStore((s) => s.basis ?? 'unit');

  return useMemo(() => {
    if (!factory || !productId) return undefined;
    const quantities = quantitiesFor(factory, productId, plan, plant.value);
    const usable = (b: Basis): boolean => allow.includes(b) && quantities[b].units !== undefined;
    const basis = usable(chosen) ? chosen : usable(fallback) ? fallback : 'unit';
    const units = quantities[basis].units ?? 1;
    return {
      chosen,
      basis,
      units,
      quantities,
      options: allow.map((b) => quantities[b]),
      perUnit: basis === 'unit',
      suffix: basis === 'unit' ? 'per unit' : formatUnits(units),
      scale: (t: Traced, label?: string) => scaleFigure(t, units, basis, label),
    };
    // `allow` is a module constant at every call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [factory, productId, plan, plant.value, chosen, fallback]);
}

export interface PlantBasis {
  readonly chosen: Basis;
  readonly basis: Basis;
  readonly options: readonly Quantity[];
  readonly perUnit: boolean;
  /** One product's quantity on this basis, or undefined where it has none. */
  readonly unitsFor: (productId: string) => number | undefined;
  /** One product's per-unit figure on this basis; per unit where it has none. */
  readonly scaleFor: (productId: string, t: Traced) => Traced;
}

/**
 * The basis across every product of the plant, for Cost flow. Each product
 * is multiplied by its own quantity: its own plan, its own break-even at the
 * mix. An option is offered if any product has it; with more than one
 * product the options carry no single count, because there is none.
 */
export function usePlantBasis(): PlantBasis | undefined {
  const factory = useActiveFactory();
  const plan = usePlan();
  const plant = usePlant();
  const chosen = useStore((s) => s.basis ?? 'unit');

  return useMemo(() => {
    if (!factory || factory.products.length === 0) return undefined;
    const each = new Map(factory.products.map((p) => [p.id, quantitiesFor(factory, p.id, plan, plant.value)]));
    const single = factory.products.length === 1 ? each.get(factory.products[0]?.id ?? '') : undefined;

    const options: Quantity[] = BASES.map((b) => {
      if (single) return single[b];
      const having = [...each.values()].filter((q) => q[b].units !== undefined);
      return having.length > 0
        ? { basis: b, units: 1, showCount: false }
        : {
            basis: b,
            unavailable: [...each.values()][0]?.[b].unavailable ?? 'Not available.',
          };
    });
    const basis = options.find((o) => o.basis === chosen)?.units !== undefined ? chosen : 'unit';
    const unitsFor = (id: string): number | undefined => (basis === 'unit' ? 1 : each.get(id)?.[basis].units);

    return {
      chosen,
      basis,
      options,
      perUnit: basis === 'unit',
      unitsFor,
      scaleFor: (id: string, t: Traced) => {
        const n = unitsFor(id);
        return n === undefined ? t : scaleFigure(t, n, basis);
      },
    };
  }, [factory, plan, plant.value, chosen]);
}
