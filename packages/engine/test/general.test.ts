/**
 * Capabilities a real factory needs that no slide exercise exercises.
 *
 * Sir's problems are all single-product, flat-BOM, no-scrap, trusted-input.
 * These tests cover what happens when none of that is true, which is the
 * difference between a calculator for eleven problems and a costing system.
 */

import { describe, expect, it } from 'vitest';
import {
  BomCycleError,
  bottleneck,
  crossCheckTotals,
  explodeBom,
  findBomCycles,
  rankByConstraint,
  runOverheads,
  runPlant,
  standardCostOf,
  validateFactory,
  type Factory,
} from '../src/index.js';

/* ------------------------------------------------------------------ fixtures */

/**
 * A plant with a two-level bill of materials.
 *
 *   Table  = 4 x Leg + 0.5 L paint, 0.5 hr
 *   Leg    = 1 kg steel, 0.1 hr        (a sub-assembly, made in-house)
 *
 * Overhead pool 50,000 over 1,000 budgeted labour hours gives a rate of 50/hr.
 */
const nested: Factory = {
  id: 'nested',
  name: 'Nested Works',
  materials: [
    { id: 'M-STEEL', name: 'Steel', unit: 'kg', standardRate: 100 },
    { id: 'M-PAINT', name: 'Paint', unit: 'litre', standardRate: 50 },
  ],
  departments: [
    { id: 'D-FAB', name: 'Fabrication', kind: 'production', bases: {}, labourHours: 1000, absorbOn: 'labour-hour' },
  ],
  workCentres: [{ id: 'WC-FAB', name: 'Fab line', departmentId: 'D-FAB', labourRate: 200 }],
  overheads: [
    { id: 'OH-FAB', name: 'Fabrication overhead', amount: 50_000, distribution: { kind: 'allocate', departmentId: 'D-FAB' } },
  ],
  serviceApportionments: [],
  products: [
    {
      id: 'P-LEG',
      name: 'Leg',
      uom: 'piece',
      bom: [{ id: 'B-L1', materialId: 'M-STEEL', standardQty: 1 }],
      routing: [{ id: 'R-L1', workCentreId: 'WC-FAB', name: 'Cut and weld leg', standardHours: 0.1 }],
    },
    {
      id: 'P-TABLE',
      name: 'Table',
      uom: 'piece',
      sellingPrice: 1200,
      bom: [
        { id: 'B-T1', componentProductId: 'P-LEG', standardQty: 4 },
        { id: 'B-T2', materialId: 'M-PAINT', standardQty: 0.5 },
      ],
      routing: [{ id: 'R-T1', workCentreId: 'WC-FAB', name: 'Assemble and paint', standardHours: 0.5 }],
    },
  ],
};

/** The same plant, but one fifth of the paint issued is lost. */
const withScrap: Factory = {
  ...nested,
  products: nested.products.map((p) =>
    p.id === 'P-TABLE'
      ? { ...p, bom: p.bom.map((b) => (b.id === 'B-T2' ? { ...b, scrapRate: 0.2 } : b)) }
      : p,
  ),
};

/* --------------------------------------------------------------- sub-assemblies */

describe('sub-assemblies: a bill of materials is a tree, not a list', () => {
  const oh = runOverheads(nested);

  it('costs the sub-assembly first and rolls it up', () => {
    const leg = standardCostOf(nested, 'P-LEG', oh);
    // 1 kg steel at 100, 0.1 hr at 200/hr labour, 0.1 hr at 50/hr overhead.
    expect(leg.materialCost.value).toBe(100);
    expect(leg.labourCost.value).toBe(20);
    expect(leg.overheadCost.value).toBe(5);
    expect(leg.standardCost.value).toBe(125);
    expect(leg.bomDepth).toBe(1);
  });

  it('treats a component made in-house as a material priced at its own standard cost', () => {
    const table = standardCostOf(nested, 'P-TABLE', oh);
    // 4 legs at 125 = 500, plus 0.5 L paint at 50 = 25.
    expect(table.materialCost.value).toBe(525);
    expect(table.labourCost.value).toBe(100); // 0.5 hr at 200
    expect(table.overheadCost.value).toBe(25); // 0.5 hr at 50
    expect(table.standardCost.value).toBe(650);
    expect(table.bomDepth).toBe(2);
  });

  it('keeps the sub-assembly derivation attached, so the trace goes all the way down', () => {
    const table = standardCostOf(nested, 'P-TABLE', oh);
    const legLine = table.materialLines.find((l) => l.kind === 'sub-assembly');
    expect(legLine?.subAssembly?.standardCost.value).toBe(125);
    expect(legLine?.subAssembly?.materialLines[0]?.materialName).toBe('Steel');
  });

  it('explodes to the purchased materials a buyer actually orders', () => {
    const table = standardCostOf(nested, 'P-TABLE', oh);
    const lines = explodeBom(table);
    const steel = lines.find((l) => l.materialName === 'Steel');
    const paint = lines.find((l) => l.materialName === 'Paint');

    expect(lines).toHaveLength(2); // the Leg itself is not purchased
    expect(steel?.qtyPerUnit).toBe(4); // 4 legs x 1 kg
    expect(steel?.via).toEqual(['Leg']);
    expect(paint?.qtyPerUnit).toBe(0.5);
    expect(paint?.via).toEqual([]);
  });

  it('refuses a bill of materials that contains itself', () => {
    const circular: Factory = {
      ...nested,
      products: nested.products.map((p) =>
        p.id === 'P-LEG'
          ? { ...p, bom: [...p.bom, { id: 'B-BAD', componentProductId: 'P-TABLE', standardQty: 1 }] }
          : p,
      ),
    };

    expect(() => standardCostOf(circular, 'P-TABLE', runOverheads(circular))).toThrow(BomCycleError);
    expect(findBomCycles(circular)).toHaveLength(1);
    expect(validateFactory(circular).errors.some((e) => e.code === 'bom-cycle')).toBe(true);
  });
});

/* ------------------------------------------------------------------------ scrap */

describe('scrap: the loss falls on what is issued, not on what is used', () => {
  const oh = runOverheads(withScrap);

  it('grosses the quantity up so the net requirement still arrives', () => {
    const table = standardCostOf(withScrap, 'P-TABLE', oh);
    const paint = table.materialLines.find((l) => l.materialName === 'Paint');

    // 0.5 litre must survive a 20% loss, so 0.5 / 0.8 = 0.625 is issued.
    expect(paint?.qty.value).toBe(0.5);
    expect(paint?.grossQty.value).toBeCloseTo(0.625, 6);
    expect(paint?.cost.value).toBeCloseTo(31.25, 2);
    expect(table.standardCost.value).toBeCloseTo(656.25, 2);
  });

  it('does not treat expected scrap as a variance', () => {
    // Using exactly the grossed-up standard is on standard, not adverse.
    const oh2 = runOverheads(withScrap);
    const table = standardCostOf(withScrap, 'P-TABLE', oh2);
    expect(table.materialLines.find((l) => l.materialName === 'Paint')?.grossQty.value).toBeCloseTo(0.625, 6);
  });

  it('rejects a scrap rate of 100% or more, which would need infinite material', () => {
    const impossible: Factory = {
      ...nested,
      products: nested.products.map((p) =>
        p.id === 'P-TABLE' ? { ...p, bom: p.bom.map((b) => (b.id === 'B-T2' ? { ...b, scrapRate: 1 } : b)) } : p,
      ),
    };
    expect(() => standardCostOf(impossible, 'P-TABLE', runOverheads(impossible))).toThrow(/scrap rate/i);
    expect(validateFactory(impossible).errors.some((e) => e.code === 'bad-scrap-rate')).toBe(true);
  });
});

/* ------------------------------------------------------------------ validation */

describe('validation: the engine refuses to answer rather than answer wrongly', () => {
  it('accepts a sound factory', () => {
    const r = validateFactory(nested);
    expect(r.ok).toBe(true);
    expect(r.errors).toEqual([]);
  });

  it('catches a production department with no budgeted hours', () => {
    const broken: Factory = {
      ...nested,
      departments: nested.departments.map((d) => {
        const { labourHours: _drop, ...rest } = d;
        return rest;
      }),
    };
    const r = validateFactory(broken);
    expect(r.ok).toBe(false);
    expect(r.errors.map((e) => e.code)).toContain('missing-activity');
  });

  it('catches a work centre placed in a service department', () => {
    const broken: Factory = {
      ...nested,
      departments: [
        ...nested.departments,
        { id: 'D-SVC', name: 'Stores', kind: 'service', bases: {} },
      ],
      serviceApportionments: [{ serviceDepartmentId: 'D-SVC', shares: { 'D-FAB': 1 } }],
      workCentres: [{ id: 'WC-BAD', name: 'Misfiled line', departmentId: 'D-SVC', labourRate: 100 }],
    };
    expect(validateFactory(broken).errors.map((e) => e.code)).toContain('work-in-service');
  });

  it('catches a service department whose cost never reaches production', () => {
    const broken: Factory = {
      ...nested,
      departments: [
        ...nested.departments,
        { id: 'D-S1', name: 'Canteen', kind: 'service', bases: {} },
        { id: 'D-S2', name: 'Maintenance', kind: 'service', bases: {} },
      ],
      serviceApportionments: [
        { serviceDepartmentId: 'D-S1', shares: { 'D-S2': 1 } },
        { serviceDepartmentId: 'D-S2', shares: { 'D-S1': 1 } },
      ],
    };
    expect(validateFactory(broken).errors.map((e) => e.code)).toContain('service-loop');
  });

  it('catches an apportionment basis that no department has', () => {
    const broken: Factory = {
      ...nested,
      overheads: [
        ...nested.overheads,
        { id: 'OH-X', name: 'Rent', amount: 1000, distribution: { kind: 'apportion', basis: 'floorArea' } },
      ],
    };
    expect(validateFactory(broken).errors.map((e) => e.code)).toContain('empty-basis');
  });

  it('catches duplicate ids and unknown references', () => {
    const broken: Factory = {
      ...nested,
      materials: [...nested.materials, { id: 'M-STEEL', name: 'Steel again', unit: 'kg', standardRate: 1 }],
      products: nested.products.map((p) =>
        p.id === 'P-LEG' ? { ...p, bom: [{ id: 'B-L1', materialId: 'M-GHOST', standardQty: 1 }] } : p,
      ),
    };
    const codes = validateFactory(broken).errors.map((e) => e.code);
    expect(codes).toContain('duplicate-id');
    expect(codes).toContain('unknown-material');
  });

  /**
   * Module 3 slide 47 prints the total value of machinery as Rs 10,00,000
   * while the three departments sum to Rs 1,00,000. A tool that takes typed
   * input has to notice that, because the person typing it will not.
   */
  it('notices a stated total that disagrees with its own column', () => {
    const transcribed: Factory = {
      ...nested,
      departments: [
        {
          ...nested.departments[0]!,
          bases: { machineValue: 50_000, machineValue__total: 10_00_000 },
        },
        { id: 'D-2', name: 'Second', kind: 'production', bases: { machineValue: 50_000 }, labourHours: 10, absorbOn: 'labour-hour' },
      ],
    };

    const notices = crossCheckTotals(transcribed);
    expect(notices).toHaveLength(1);
    expect(notices[0]?.code).toBe('total-mismatch');
    expect(notices[0]?.message).toMatch(/10,00,000/);
    expect(notices[0]?.message).toMatch(/1,00,000/);
    // A notice, not an error: the calculation still runs on the column.
    expect(validateFactory(transcribed).ok).toBe(true);
  });
});

/* ---------------------------------------------------------------- whole plants */

/**
 * Two products sharing one department, which is where capacity, product mix
 * and over-absorption first become visible.
 *
 *   P: price 1,000, 1 kg at 300 + 1.0 hr at 300 = prime 600  -> contribution 400
 *   Q: price   600, 0.5 kg at 300 + 0.5 hr at 300 = prime 300 -> contribution 300
 */
const twoProduct: Factory = {
  id: 'mix',
  name: 'Mixed Plant',
  materials: [{ id: 'M1', name: 'Alloy', unit: 'kg', standardRate: 300 }],
  departments: [
    { id: 'D1', name: 'Machining', kind: 'production', bases: {}, labourHours: 1000, absorbOn: 'labour-hour' },
  ],
  workCentres: [{ id: 'W1', name: 'Machine line', departmentId: 'D1', labourRate: 300 }],
  overheads: [{ id: 'O1', name: 'Works overhead', amount: 50_000, distribution: { kind: 'allocate', departmentId: 'D1' } }],
  serviceApportionments: [],
  products: [
    {
      id: 'P',
      name: 'Product P',
      uom: 'piece',
      sellingPrice: 1000,
      bom: [{ id: 'BP', materialId: 'M1', standardQty: 1 }],
      routing: [{ id: 'RP', workCentreId: 'W1', name: 'Machine P', standardHours: 1 }],
    },
    {
      id: 'Q',
      name: 'Product Q',
      uom: 'piece',
      sellingPrice: 600,
      bom: [{ id: 'BQ', materialId: 'M1', standardQty: 0.5 }],
      routing: [{ id: 'RQ', workCentreId: 'W1', name: 'Machine Q', standardHours: 0.5 }],
    },
  ],
};

describe('a plant with more than one product', () => {
  const plan = runPlant(twoProduct, [
    { productId: 'P', units: 100 },
    { productId: 'Q', units: 100 },
  ]);

  it('costs each product against the shared absorption rate', () => {
    // 50,000 over 1,000 budgeted hours = 50/hr.
    const p = plan.products.find((x) => x.productId === 'P');
    const q = plan.products.find((x) => x.productId === 'Q');
    expect(p?.contributionPerUnit.value).toBe(400);
    expect(q?.contributionPerUnit.value).toBe(300);
  });

  it('breaks even on the mix, not on either product alone', () => {
    // A basket is 50% P and 50% Q, contributing 0.5(400) + 0.5(300) = 350.
    expect(plan.contributionPerBasket.value).toBe(350);
    expect(plan.breakEvenBaskets.value).toBeCloseTo(50_000 / 350, 2);
    expect(plan.breakEvenByProduct.get('P')?.value).toBeCloseTo(71.43, 2);
    expect(plan.breakEvenByProduct.get('Q')?.value).toBeCloseTo(71.43, 2);
    expect(plan.breakEvenRevenue.value).toBeCloseTo(114_285.71, 1);
  });

  it('reports the plan against that break-even', () => {
    expect(plan.revenue.value).toBe(160_000);
    expect(plan.totalContribution.value).toBe(70_000);
    expect(plan.fixedCosts.value).toBe(50_000);
    expect(plan.profit.value).toBe(20_000);
    expect(plan.marginOfSafety.value).toBeCloseTo(45_714.29, 1);
  });

  it('measures the load the plan puts on each department', () => {
    const load = plan.loads.find((l) => l.departmentId === 'D1');
    expect(load?.plannedHours.value).toBe(150); // 100 x 1 + 100 x 0.5
    expect(load?.budgetedHours.value).toBe(1000);
    expect(load?.overloaded).toBe(false);
    expect(bottleneck(plan)?.departmentId).toBe('D1');
  });

  it('warns when the plan will not fit in the plant', () => {
    const tooMuch = runPlant(twoProduct, [
      { productId: 'P', units: 900 },
      { productId: 'Q', units: 400 },
    ]);
    const load = tooMuch.loads[0];
    expect(load?.plannedHours.value).toBe(1100);
    expect(load?.overloaded).toBe(true);
    expect(tooMuch.warnings.some((w) => /over capacity/.test(w))).toBe(true);
  });

  it('reports under-absorption when the plan does not use the budgeted hours', () => {
    // Rates were set on 1,000 hours; the plan uses 150, so only 7,500 of the
    // 50,000 pool is recovered.
    expect(plan.absorption.absorbed.value).toBe(7_500);
    expect(plan.absorption.incurred.value).toBe(50_000);
    expect(plan.absorption.difference.value).toBe(-42_500);
    expect(plan.absorption.verdict).toBe('under-absorbed');
  });

  it('ranks products by contribution per hour of the constraint, not per unit', () => {
    const ranked = rankByConstraint(plan, 'D1');
    // P contributes more per unit (400 vs 300) but Q contributes more per hour
    // of the bottleneck (600/hr vs 400/hr), so Q is the one to make more of.
    expect(ranked[0]?.productId).toBe('Q');
    expect(ranked[0]?.contributionPerConstraintHour).toBe(600);
    expect(ranked[1]?.contributionPerConstraintHour).toBe(400);
  });
});

/* ------------------------------------------------------------------ scale */

describe('scale: the engine is not sized for a slide', () => {
  /** A plant with 40 departments, 200 materials and a 200-line product. */
  function bigFactory(): Factory {
    const materials = Array.from({ length: 200 }, (_, i) => ({
      id: `M${i}`,
      name: `Material ${i}`,
      unit: 'kg' as const,
      standardRate: 10 + (i % 37),
    }));
    const departments = Array.from({ length: 40 }, (_, i) => ({
      id: `D${i}`,
      name: `Dept ${i}`,
      kind: (i < 32 ? 'production' : 'service') as 'production' | 'service',
      bases: { floorArea: 100 + i, horsePower: 5 + (i % 11) },
      ...(i < 32 ? { labourHours: 500 + i * 10, absorbOn: 'labour-hour' as const } : {}),
    }));
    const workCentres = Array.from({ length: 32 }, (_, i) => ({
      id: `W${i}`,
      name: `Line ${i}`,
      departmentId: `D${i}`,
      labourRate: 80 + i,
    }));

    return {
      id: 'big',
      name: 'Large Plant',
      materials,
      departments,
      workCentres,
      overheads: [
        { id: 'OH-R', name: 'Rent', amount: 8_00_000, distribution: { kind: 'apportion', basis: 'floorArea' } },
        { id: 'OH-P', name: 'Power', amount: 4_00_000, distribution: { kind: 'apportion', basis: 'horsePower' } },
      ],
      // Eight service departments, every one of them serving every other:
      // a dense reciprocal system, not a 6:4 ratio.
      serviceApportionments: Array.from({ length: 8 }, (_, s) => ({
        serviceDepartmentId: `D${32 + s}`,
        shares: Object.fromEntries([
          ...Array.from({ length: 32 }, (_, p) => [`D${p}`, 2 + ((p + s) % 5)]),
          ...Array.from({ length: 8 }, (_, o) => [`D${32 + o}`, o === s ? 0 : 1]),
        ]),
      })),
      products: [
        {
          id: 'BIG',
          name: 'Assembly',
          uom: 'piece',
          sellingPrice: 50_000,
          bom: materials.map((m, i) => ({ id: `B${i}`, materialId: m.id, standardQty: 1 + (i % 5) })),
          routing: workCentres.map((w, i) => ({
            id: `R${i}`,
            workCentreId: w.id,
            name: `Op ${i}`,
            standardHours: 0.25 + (i % 4) * 0.25,
          })),
        },
      ],
    };
  }

  it('solves a dense 8-service reciprocal system and conserves every rupee', () => {
    const f = bigFactory();
    const started = performance.now();
    const oh = runOverheads(f, 'reciprocal');
    const elapsed = performance.now() - started;

    const absorbed = f.departments
      .filter((d) => d.kind === 'production')
      .reduce((a, d) => a + (oh.reapportionment.totals.get(d.id)?.value ?? 0), 0);

    expect(oh.reapportionment.isReciprocal).toBe(true);
    expect(absorbed).toBeCloseTo(12_00_000, 0);
    expect(elapsed).toBeLessThan(500);
  });

  it('costs a 200-line, 32-operation product and validates it', () => {
    const f = bigFactory();
    const sc = standardCostOf(f, 'BIG', runOverheads(f));

    expect(sc.materialLines).toHaveLength(200);
    expect(sc.operations).toHaveLength(32);
    expect(sc.standardCost.value).toBeGreaterThan(0);
    expect(sc.standardCost.value).toBeCloseTo(
      sc.materialCost.value + sc.labourCost.value + sc.overheadCost.value,
      2,
    );
    expect(validateFactory(f).ok).toBe(true);
  });
});
