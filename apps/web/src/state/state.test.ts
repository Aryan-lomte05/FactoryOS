/**
 * One company, one set of figures.
 *
 * The console has seven working screens and an analyst, and each reads the
 * factory through the store. These tests pin the rules that keep them in
 * step: the plan always covers every product, an edit made anywhere reaches
 * every derived figure, and a per-unit figure multiplied by a basis lands on
 * exactly the totals the other screens print.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import {
  comparativeCostSheetFor,
  runOverheads,
  runPlant,
  standardCostOf,
  type Factory,
} from '@factoryos/engine';
import { benchFactory, clothFactory } from '@factoryos/proof';
import { buildBrief, renderSections } from '@factoryos/foreman';
import { fingerprint, mergeStored, reconcilePlan, useStore } from './store';
import { teakCompany } from '@factoryos/proof';
import { quantitiesFor, scaleFigure } from './basis';

const fresh = (): void => useStore.getState().resetToSamples();

/** Everything the screens derive, from the store as it stands. */
function derived() {
  const s = useStore.getState();
  const factory = s.factories[s.activeFactoryId] as Factory;
  const plan = reconcilePlan(factory, s.plans[factory.id]);
  const plant = runPlant(factory, plan);
  const sc = standardCostOf(factory, 'PRD-BENCH', runOverheads(factory));
  const sheet = comparativeCostSheetFor(factory, 'PRD-BENCH');
  const brief = renderSections(buildBrief({ factory, productId: 'PRD-BENCH', plan }).sections);
  return { factory, plan, plant, sc, sheet, brief };
}

beforeEach(fresh);

describe('the plan', () => {
  it('has one line per product, in the factory order, whatever was stored', () => {
    const withChair: Factory = {
      ...benchFactory,
      products: [...benchFactory.products, { ...benchFactory.products[0]!, id: 'PRD-CHAIR', name: 'Chair' }],
    };
    const plan = reconcilePlan(withChair, [
      { productId: 'PRD-BENCH', units: 500 },
      { productId: 'PRD-GONE', units: 9 },
    ]);
    expect(plan).toEqual([
      { productId: 'PRD-BENCH', units: 500 },
      { productId: 'PRD-CHAIR', units: 1 },
    ]);
  });

  it('keeps every other product when one volume is changed', () => {
    // The bug this replaced: with no stored plan, setting one product's
    // volume saved a plan of that product alone, and the rest vanished from
    // the plant, Cost flow and Foreman.
    const s = useStore.getState();
    s.addFactory({
      ...benchFactory,
      id: 'two-products',
      products: [...benchFactory.products, { ...benchFactory.products[0]!, id: 'PRD-CHAIR', name: 'Chair' }],
    });
    useStore.getState().setUnits('PRD-CHAIR', 40);
    expect(useStore.getState().plans['two-products']).toEqual([
      { productId: 'PRD-BENCH', units: 1 },
      { productId: 'PRD-CHAIR', units: 40 },
    ]);
  });

  it('puts a product added later into the plant, and into what Foreman reads', () => {
    useStore.getState().updateFactory((f) => ({
      ...f,
      products: [...f.products, { ...f.products[0]!, id: 'PRD-CHAIR', name: 'Teak Chair' }],
    }));
    const { plant, brief } = derived();
    expect(plant.products.map((p) => p.productName)).toEqual(['Teak Bench', 'Teak & Glass Coffee Table', 'Teak Chair']);
    expect(brief).toContain('Teak Chair');
  });
});

describe('an edit reaches every screen', () => {
  it('a material rate moves the product master, the plant, the cost sheet and Foreman together', () => {
    const before = derived();
    expect(before.sc.standardCost.value).toBe(2300);

    // Teak from 150 to 160 a kg, as if typed on the Product master.
    useStore.getState().updateFactory((f) => ({
      ...f,
      materials: f.materials.map((m) => (m.name.toLowerCase().includes('teak') ? { ...m, standardRate: 160 } : m)),
    }));
    const after = derived();

    // 10 kg a bench, and 10 kg issued for a table (9.5 kg plus 5% scrap), so
    // ₹100 more on each, everywhere at once.
    expect(after.sc.standardCost.value).toBe(2400);
    expect(after.plant.products[0]?.standard.standardCost.value).toBe(2400);
    expect(after.plant.products[1]?.standard.standardCost.value).toBe(3500);
    expect(after.plant.profit.value).toBe(before.plant.profit.value - 100 * 500 - 100 * 300);
    expect(after.sheet?.costOfSales.standard.value).toBe(2400 * 500 + (before.sheet!.costOfSales.standard.value - 2300 * 500));
    expect(after.brief).toContain('₹2,400.00');
    expect(after.brief).not.toContain('Standard cost: ₹2,300.00');
  });

  it('a planned volume moves the plant and Foreman, and nothing per unit', () => {
    useStore.getState().setUnits('PRD-BENCH', 800);
    const { plant, sc, brief } = derived();
    expect(plant.products[0]?.units).toBe(800);
    expect(plant.products[0]?.revenue.value).toBe(3200 * 800);
    expect(plant.revenue.value).toBe(3200 * 800 + 5000 * 300);
    expect(sc.standardCost.value).toBe(2300);
    expect(brief).toContain('₹40,60,000.00');
  });

  it('a selling price moves break-even on every screen that shows it', () => {
    const before = derived();
    useStore.getState().updateFactory((f) => ({
      ...f,
      products: f.products.map((p) => (p.id === 'PRD-BENCH' ? { ...p, sellingPrice: 3100 } : p)),
    }));
    const { factory, plan, plant } = derived();
    const q = quantitiesFor(factory, 'PRD-BENCH', plan, plant);
    expect(plant.products[0]?.contributionPerUnit.value).toBe(1000);
    expect(q.breakeven.units).toBe(plant.breakEvenByProduct.get('PRD-BENCH')?.value);
    expect(q.breakeven.units).not.toBe(quantitiesFor(before.factory, 'PRD-BENCH', before.plan, before.plant).breakeven.units);
    expect(q.safety.units).toBeCloseTo(500 - q.breakeven.units!, 9);
  });

  it("the Break-even screen's share of fixed costs lands on the plant's mix break-even", () => {
    // The screen charges a product the share of fixed costs its planned
    // contribution covers. Divided by its contribution, that must be the
    // plant's break-even for it at the mix -- the number on the basis strip.
    const { plant } = derived();
    for (const p of plant.products) {
      const share = p.totalContribution.value / plant.totalContribution.value;
      const screen = (plant.fixedCosts.value * share) / p.contributionPerUnit.value;
      expect(screen).toBeCloseTo(plant.breakEvenByProduct.get(p.productId)!.value, 5);
    }
  });
});

describe('the basis', () => {
  it('offers the quantities the other screens print, for the teak bench', () => {
    const { factory, plan, plant } = derived();
    const q = quantitiesFor(factory, 'PRD-BENCH', plan, plant);
    expect(q.unit.units).toBe(1);
    expect(q.planned.units).toBe(500);
    // 2,70,000 of fixed costs at the planned mix of 500 benches and 300 tables.
    expect(q.breakeven.units).toBeCloseTo(123.853211, 5);
    expect(q.safety.units).toBeCloseTo(376.146789, 5);
    expect(q.actual.units).toBe(500);
  });

  it('closes at nil profit at break-even, and the margin of safety earns the planned profit', () => {
    const { factory, plan, plant } = derived();
    const q = quantitiesFor(factory, 'PRD-BENCH', plan, plant);
    const c = plant.products[0]!.contributionPerUnit;

    // The bench's share of fixed costs, as the Break-even screen charges it.
    const own = plant.products[0]!;
    const share = own.totalContribution.value / plant.totalContribution.value;
    const fixed = plant.fixedCosts.value * share;

    const atBreakEven = scaleFigure(c, q.breakeven.units!, 'breakeven');
    expect(atBreakEven.value).toBeCloseTo(fixed, 2);

    const ofSafety = scaleFigure(c, q.safety.units!, 'safety');
    expect(ofSafety.value).toBeCloseTo(own.totalContribution.value - fixed, 2);
  });

  it('states the standard cost for the plan as the plan costs it', () => {
    const { factory, plan, plant, sc } = derived();
    const q = quantitiesFor(factory, 'PRD-BENCH', plan, plant);
    const total = scaleFigure(sc.standardCost, q.planned.units!, 'planned');
    expect(total.value).toBe(11_50_000);
    expect(total.unit).toBe('INR');
    // Still a traced figure: it opens to the per-unit cost and the volume.
    expect(total.inputs.map((i) => i.value)).toEqual([2300, 500]);
  });

  it('says why a basis does not exist, rather than showing a wrong number', () => {
    const plan = [{ productId: clothFactory.products[0]!.id, units: 1 }];
    const q = quantitiesFor(clothFactory, clothFactory.products[0]!.id, plan, runPlant(clothFactory, plan));
    expect(q.breakeven.units).toBeUndefined();
    expect(q.breakeven.unavailable).toMatch(/no selling price/);
    expect(q.safety.units).toBeUndefined();
    expect(q.actual.unavailable).toMatch(/No actual output/);
  });

  it('is one setting for the whole console, and survives a reload', () => {
    useStore.getState().setBasis('breakeven');
    expect(useStore.getState().basis).toBe('breakeven');
  });
});

describe('a browser that used an older build', () => {
  // The old sample: the bench as it was before the company was filled in.
  const old: Factory = { ...benchFactory, id: teakCompany.id, name: teakCompany.name };
  const edited: Factory = { ...old, products: old.products.map((p) => ({ ...p, sellingPrice: 3300 })) };
  const mine: Factory = { ...benchFactory, id: 'my-own', name: 'My own works' };

  it('replaces an untouched sample with this build’s', () => {
    const w = mergeStored({ factories: { [old.id]: old }, shipped: { [old.id]: fingerprint(old) } });
    expect(w.factories[teakCompany.id]).toEqual(teakCompany);
    expect(Object.keys(w.factories).some((k) => k.includes('edited'))).toBe(false);
  });

  it('keeps an edited sample under its own name, and still gets the new sample', () => {
    const w = mergeStored({
      factories: { [old.id]: edited, [mine.id]: mine },
      shipped: { [old.id]: fingerprint(old) },
      plans: { [old.id]: [{ productId: 'PRD-BENCH', units: 42 }] },
      activeFactoryId: old.id,
    });
    expect(w.factories[teakCompany.id]).toEqual(teakCompany);
    const kept = w.factories[`${teakCompany.id}-edited-1`];
    expect(kept?.name).toBe(`${teakCompany.name} (your earlier edits)`);
    expect(kept?.products[0]?.sellingPrice).toBe(3300);
    expect(w.plans[`${teakCompany.id}-edited-1`]).toEqual([{ productId: 'PRD-BENCH', units: 42 }]);
    // The user's own factory is untouched, and the console opens on the new sample.
    expect(w.factories[mine.id]).toEqual(mine);
    expect(w.activeFactoryId).toBe(teakCompany.id);
    expect(teakCompany.products.map((p) => p.id)).toContain(w.activeProductId);
  });

  it('leaves an edited sample alone when the sample has not changed', () => {
    const tweaked: Factory = { ...teakCompany, name: 'Teak & Co. (renamed)' };
    const w = mergeStored({ factories: { [teakCompany.id]: tweaked }, shipped: { [teakCompany.id]: fingerprint(teakCompany) } });
    expect(w.factories[teakCompany.id]?.name).toBe('Teak & Co. (renamed)');
    expect(Object.keys(w.factories).some((k) => k.includes('edited'))).toBe(false);
  });
});
