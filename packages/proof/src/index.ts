/**
 * The proof suite.
 *
 * Every problem Ranjan Sir worked through in class, run against the engine and
 * checked against the answer on his slide. The same array drives the Vitest
 * run and the Proof screen in the app, so what the viva sees on screen is the
 * test suite executing live, not a screenshot of one.
 *
 * When he asks "how do I know your tool is right?", this is the answer.
 */

import {
  buildCostSheet,
  comparativeCostSheetFor,
  elementVariancesReachTheBottomLine,
  profitReconciles,
  labourVariances,
  marginalCosting,
  materialVariances,
  runOverheads,
  salesVariances,
  standardCostOf,
  productionDepartments,
} from '@factoryos/engine';
import type { ComparativeRow, Verdict } from '@factoryos/engine';
import { abxFactory, benchFactory, clothFactory, reciprocalFactory, teakCompany } from './fixtures.js';

export interface ProofCheck {
  readonly label: string;
  readonly expected: number;
  readonly actual: number;
  /** "holds" is an invariant: 1 if it holds, 0 if it does not. */
  readonly unit: 'INR' | 'INR/unit' | 'INR/hour' | 'units' | 'hours' | 'holds';
  readonly expectedVerdict?: Verdict;
  readonly actualVerdict?: Verdict;
  /** Allowed absolute difference. Rates on the slides are printed to 2 dp. */
  readonly tolerance: number;
}

export interface ProofCase {
  readonly id: string;
  readonly title: string;
  readonly module: 'Module 3' | 'Module 4' | 'Module 5';
  readonly slide: string;
  readonly question: string;
  readonly checks: readonly ProofCheck[];
}

const chk = (
  label: string,
  expected: number,
  actual: number,
  unit: ProofCheck['unit'],
  extra: { expectedVerdict?: Verdict; actualVerdict?: Verdict; tolerance?: number } = {},
): ProofCheck => ({
  label,
  expected,
  actual,
  unit,
  tolerance: extra.tolerance ?? 0.01,
  ...(extra.expectedVerdict === undefined ? {} : { expectedVerdict: extra.expectedVerdict }),
  ...(extra.actualVerdict === undefined ? {} : { actualVerdict: extra.actualVerdict }),
});

/* ------------------------------------------------------------------ the cases */

function benchStandardCost(): ProofCase {
  const oh = runOverheads(benchFactory);
  const sc = standardCostOf(benchFactory, 'PRD-BENCH', oh);
  const rate = oh.rates.get('DEP-BENCH')?.rate.value ?? 0;

  return {
    id: 'm3-bench-standard-cost',
    title: 'Teak bench — standard cost per unit',
    module: 'Module 3',
    slide: 'Slides 19–21',
    question:
      'From the bill of materials and the routing, what should one teak bench cost to make?',
    checks: [
      chk('Overhead absorption rate (derived, not typed in)', 50, rate, 'INR/hour'),
      chk('Direct material', 1700, sc.materialCost.value, 'INR'),
      chk('Direct labour', 400, sc.labourCost.value, 'INR'),
      chk('Manufacturing overhead', 200, sc.overheadCost.value, 'INR'),
      chk('Prime cost', 2100, sc.primeCost.value, 'INR'),
      chk('Total standard cost', 2300, sc.standardCost.value, 'INR/unit'),
      chk('Total standard hours', 4, sc.totalHours.value, 'hours'),
    ],
  };
}

function clothOverheads(): ProofCase {
  const oh = runOverheads(clothFactory);
  const sc = standardCostOf(clothFactory, 'PRD-DENIM', oh);

  const stitchPrimary = oh.primary.totals.get('DEP-STITCH')?.value ?? 0;
  const finishPrimary = oh.primary.totals.get('DEP-FINISH')?.value ?? 0;
  const canteenPrimary = oh.primary.totals.get('DEP-CANTEEN')?.value ?? 0;
  const stitchFinal = oh.reapportionment.totals.get('DEP-STITCH')?.value ?? 0;
  const finishFinal = oh.reapportionment.totals.get('DEP-FINISH')?.value ?? 0;
  const stitchRate = oh.rates.get('DEP-STITCH')?.rate.value ?? 0;
  const finishRate = oh.rates.get('DEP-FINISH')?.rate.value ?? 0;

  const stitchPerUnit = sc.operations.find((o) => o.departmentId === 'DEP-STITCH')?.overheadCost.value ?? 0;
  const finishPerUnit = sc.operations.find((o) => o.departmentId === 'DEP-FINISH')?.overheadCost.value ?? 0;

  return {
    id: 'm3-cloth-overheads',
    title: 'Cloth company — allocation, apportionment, absorption',
    module: 'Module 3',
    slide: 'Slides 44–46',
    question:
      'Stitching, Finishing and a Canteen. Work the overheads through all five steps and find the total cost of one denim.',
    checks: [
      chk('Stitching — primary overhead (1st step)', 30_000, stitchPrimary, 'INR'),
      chk('Finishing — primary overhead (1st step)', 10_000, finishPrimary, 'INR'),
      chk('Canteen — primary overhead (1st step)', 20_000, canteenPrimary, 'INR'),
      chk('Stitching — after re-apportionment (3rd step)', 45_000, stitchFinal, 'INR'),
      chk('Finishing — after re-apportionment (3rd step)', 15_000, finishFinal, 'INR'),
      chk('Stitching — absorption rate (4th step)', 150, stitchRate, 'INR/hour'),
      chk('Finishing — absorption rate (4th step)', 100, finishRate, 'INR/hour'),
      chk('Stitching overhead per denim (5th step)', 75, stitchPerUnit, 'INR/unit'),
      chk('Finishing overhead per denim (5th step)', 25, finishPerUnit, 'INR/unit'),
      chk('Direct material per denim', 400, sc.materialCost.value, 'INR/unit'),
      chk('Direct labour per denim', 200, sc.labourCost.value, 'INR/unit'),
      chk('Total product cost per denim', 700, sc.standardCost.value, 'INR/unit'),
    ],
  };
}

function abxAbsorptionRates(): ProofCase {
  const oh = runOverheads(abxFactory);
  const a = oh.rates.get('DEP-A');
  const b = oh.rates.get('DEP-B');

  return {
    id: 'm3-abx-absorption',
    title: 'Depts A, B and X — overhead absorption rates',
    module: 'Module 3',
    slide: 'Slides 47–48',
    question:
      'Two production departments and one service department. Apportion rent on floor area, power on horsepower and depreciation on machine value, re-apportion X in 6:4, and find each rate per machine hour.',
    checks: [
      chk('Dept A — primary overhead', 9_000, oh.primary.totals.get('DEP-A')?.value ?? 0, 'INR'),
      chk('Dept B — primary overhead', 6_200, oh.primary.totals.get('DEP-B')?.value ?? 0, 'INR'),
      chk('Dept X — primary overhead', 7_800, oh.primary.totals.get('DEP-X')?.value ?? 0, 'INR'),
      chk('Dept A — after X re-apportioned 6:4', 13_680, oh.reapportionment.totals.get('DEP-A')?.value ?? 0, 'INR'),
      chk('Dept B — after X re-apportioned 6:4', 9_320, oh.reapportionment.totals.get('DEP-B')?.value ?? 0, 'INR'),
      chk('Dept A — absorption rate per machine hour', 13.68, a?.rate.value ?? 0, 'INR/hour'),
      chk('Dept B — absorption rate per machine hour', 18.64, b?.rate.value ?? 0, 'INR/hour'),
    ],
  };
}

function costSheetWithAdjustments(): ProofCase {
  const cs = buildCostSheet({
    openingRawMaterial: 50_000,
    rawMaterialPurchases: 5_00_000,
    closingRawMaterial: 75_000,
    inwardFreight: 10_000,
    directLabour: 2_00_000,
    directExpenses: 1_00_000,
    factoryOverheads: 1_50_000,
    openingWip: 1_00_000,
    closingWip: 1_25_000,
    saleOfScrap: 50_000,
    adminOverheads: 1_00_000,
    openingFinishedGoods: 1_50_000,
    closingFinishedGoods: 1_00_000,
    sellingAndDistributionOverheads: 75_000,
    profit: 1_50_000,
  });

  return {
    id: 'm3-cost-sheet-adjustments',
    title: 'Standard cost sheet with adjustments',
    module: 'Module 3',
    slide: 'Slide 39',
    question:
      'Build the full cost sheet, adjusting for raw material stock and freight, work-in-progress and scrap, and finished goods stock.',
    checks: [
      chk('Direct materials (after stock and freight)', 4_85_000, cs.directMaterials.value, 'INR'),
      chk('Prime cost', 7_85_000, cs.primeCost.value, 'INR'),
      chk('Works cost (after WIP and scrap)', 8_60_000, cs.worksCost.value, 'INR'),
      chk('Cost of production', 9_60_000, cs.costOfProduction.value, 'INR'),
      chk('Cost of goods sold (after FG stock)', 10_10_000, cs.costOfGoodsSold.value, 'INR'),
      chk('Cost of sales', 10_85_000, cs.costOfSales.value, 'INR'),
      chk('Sales', 12_35_000, cs.sales.value, 'INR'),
    ],
  };
}

function basicCostSheet(): ProofCase {
  const cs = buildCostSheet({
    productionQty: 1000,
    directMaterials: 4_50_000,
    directLabour: 2_00_000,
    directExpenses: 1_00_000,
    factoryOverheads: 1_50_000,
    adminOverheads: 1_00_000,
    sellingAndDistributionOverheads: 75_000,
    profit: 1_25_000,
  });

  return {
    id: 'm3-cost-sheet-basic',
    title: 'Basic cost sheet — 1,000 units',
    module: 'Module 3',
    slide: 'Slides 36–38',
    question: 'The plain cost sheet, with the per-unit column alongside the totals.',
    checks: [
      chk('Prime cost', 7_50_000, cs.primeCost.value, 'INR'),
      chk('Works cost', 9_00_000, cs.worksCost.value, 'INR'),
      chk('Cost of production', 10_00_000, cs.costOfProduction.value, 'INR'),
      chk('Cost of sales', 10_75_000, cs.costOfSales.value, 'INR'),
      chk('Sales', 12_00_000, cs.sales.value, 'INR'),
      chk('Cost of production per unit', 1000, cs.perUnit?.costOfProduction.value ?? 0, 'INR/unit'),
      chk('Cost of sales per unit', 1075, cs.perUnit?.costOfSales.value ?? 0, 'INR/unit'),
      chk('Sales per unit', 1200, cs.perUnit?.sales.value ?? 0, 'INR/unit'),
    ],
  };
}

function simpleBreakEven(): ProofCase {
  const m = marginalCosting({
    sellingPricePerUnit: 9_000,
    variableComponents: { 'Material cost': 4_000, 'Labour cost': 2_000 },
    fixedCosts: 30_000, // rent 20,000 + electricity 5,000 + insurance 5,000
  });

  return {
    id: 'm4-break-even-basic',
    title: 'Break-even point — classroom exercise',
    module: 'Module 4',
    slide: 'Slide 40',
    question:
      'Material 4,000 and labour 2,000 per unit; rent 20,000, electricity 5,000 and insurance 5,000 fixed; selling price 9,000. Find the break-even point.',
    checks: [
      chk('Variable cost per unit', 6_000, m.variableCost.value, 'INR/unit'),
      chk('Contribution per unit', 3_000, m.contributionPerUnit.value, 'INR/unit'),
      chk('Break-even point', 10, m.breakEvenUnits.value, 'units'),
    ],
  };
}

function steelBottle(): ProofCase {
  const m = marginalCosting({
    sellingPricePerUnit: 500,
    variableComponents: {
      'Direct material': 150,
      'Direct labour': 100,
      'Variable overhead': 50,
    },
    fixedCosts: 3_00_000,
    plannedUnits: 1_600,
    capacityUnits: 2_000,
    targetProfit: 60_000,
  });

  return {
    id: 'm4-steel-bottle',
    title: 'Steel water bottle — full marginal costing',
    module: 'Module 4',
    slide: 'Slide 41',
    question:
      'Marginal cost and contribution per unit, break-even in units and rupees, margin of safety, and the volume needed for a target profit of 60,000.',
    checks: [
      chk('Marginal cost per unit', 300, m.variableCost.value, 'INR/unit'),
      chk('Contribution per unit', 200, m.contributionPerUnit.value, 'INR/unit'),
      chk('Break-even point (units)', 1_500, m.breakEvenUnits.value, 'units'),
      chk('Break-even point (₹)', 7_50_000, m.breakEvenRupees.value, 'INR'),
      chk('Margin of safety (units)', 100, m.marginOfSafetyUnits?.value ?? 0, 'units'),
      chk('Units for ₹60,000 target profit', 1_800, m.targetProfitUnits?.value ?? 0, 'units'),
      chk('Revenue for ₹60,000 target profit', 9_00_000, m.targetProfitRupees?.value ?? 0, 'INR'),
    ],
  };
}

function schoolBagMaterial(): ProofCase {
  const v = materialVariances({
    subject: 'Canvas cloth',
    standardQty: 2 * 1000, // 2 metres per bag, 1,000 bags actually made
    standardRate: 100,
    actualQty: 2_100,
    actualRate: 110,
  });

  return {
    id: 'm5-school-bag-material',
    title: 'School bags — material usage and price variances',
    module: 'Module 5',
    slide: 'Slide 31',
    question:
      '2 metres of canvas at 100 per metre is standard. 1,000 bags were made using 2,100 metres bought at 110.',
    checks: [
      chk('Total standard cost', 2_00_000, v.standardCost.value, 'INR'),
      chk('Total actual cost', 2_31_000, v.actualCost.value, 'INR'),
      chk('Material usage variance', 10_000, v.usage.figure.value, 'INR', {
        expectedVerdict: 'A',
        actualVerdict: v.usage.verdict,
      }),
      chk('Material price variance', 21_000, v.price.figure.value, 'INR', {
        expectedVerdict: 'A',
        actualVerdict: v.price.verdict,
      }),
      chk('Total material cost variance', 31_000, v.total.figure.value, 'INR', {
        expectedVerdict: 'A',
        actualVerdict: v.total.verdict,
      }),
    ],
  };
}

function studyTableLabour(): ProofCase {
  const v = labourVariances({
    subject: 'Carpentry',
    standardHours: 5 * 200, // 5 hours per table, 200 tables actually made
    standardRate: 80,
    actualHours: 1_050,
    actualRate: 85,
  });

  return {
    id: 'm5-study-table-labour',
    title: 'Study tables — labour efficiency and rate variances',
    module: 'Module 5',
    slide: 'Slide 33',
    question:
      '5 hours at 80 per hour is standard. 200 tables were made in 1,050 hours at 85 per hour.',
    checks: [
      chk('Total standard amount', 80_000, v.standardCost.value, 'INR'),
      chk('Total actual amount', 89_250, v.actualCost.value, 'INR'),
      chk('Labour efficiency variance', 4_000, v.efficiency.figure.value, 'INR', {
        expectedVerdict: 'A',
        actualVerdict: v.efficiency.verdict,
      }),
      chk('Labour rate variance', 5_250, v.rate.figure.value, 'INR', {
        expectedVerdict: 'A',
        actualVerdict: v.rate.verdict,
      }),
      chk('Total labour cost variance', 9_250, v.total.figure.value, 'INR', {
        expectedVerdict: 'A',
        actualVerdict: v.total.verdict,
      }),
    ],
  };
}

function notebookSales(): ProofCase {
  const v = salesVariances({
    subject: 'Notebooks',
    budgetedQty: 1_000,
    budgetedPrice: 50,
    actualQty: 1_200,
    actualPrice: 55,
  });

  return {
    id: 'm5-notebook-sales',
    title: 'School notebooks — sales quantity and price variances',
    module: 'Module 5',
    slide: 'Slide 35',
    question: '1,000 notebooks budgeted at 50; 1,200 actually sold at 55.',
    checks: [
      chk('Sales quantity variance', 10_000, v.quantity.figure.value, 'INR', {
        expectedVerdict: 'F',
        actualVerdict: v.quantity.verdict,
      }),
      chk('Sales price variance', 6_000, v.price.figure.value, 'INR', {
        expectedVerdict: 'F',
        actualVerdict: v.price.verdict,
      }),
    ],
  };
}

function reciprocalServices(): ProofCase {
  const oh = runOverheads(reciprocalFactory, 'reciprocal');
  const p1 = oh.reapportionment.totals.get('DEP-P1')?.value ?? 0;
  const p2 = oh.reapportionment.totals.get('DEP-P2')?.value ?? 0;

  return {
    id: 'ext-reciprocal-services',
    title: 'Reciprocal service departments — beyond the slides',
    module: 'Module 3',
    slide: 'Extension',
    question:
      'The canteen feeds the maintenance crew and maintenance services the canteen, so no fixed ratio exists. Solved as simultaneous equations: C = 10,000 + 0.10M and M = 6,000 + 0.20C.',
    checks: [
      // Hand-solved: C = 10,600/0.98 = 10,816.33 and M = 6,000 + 0.2C = 8,163.27
      chk('Canteen total to distribute', 10_816.33, oh.reapportionment.servicePassedOn.get('DEP-CAN')?.value ?? 0, 'INR'),
      chk('Maintenance total to distribute', 8_163.27, oh.reapportionment.servicePassedOn.get('DEP-MNT')?.value ?? 0, 'INR'),
      chk('Machining — final overhead', 29_081.63, p1, 'INR'),
      chk('Assembly — final overhead', 20_918.37, p2, 'INR'),
      // The invariant that must hold however the system is solved.
      chk('Every rupee absorbed by production (nothing stranded)', 50_000, p1 + p2, 'INR'),
    ],
  };
}

function droneFrameCostSheet(): ProofCase {
  // Module 3, slide 37. Classify each cost, then build the sheet.
  const cs = buildCostSheet({
    directMaterials: 10_00_000 + 5_00_000 + 1_00_000, // carbon fibre, titanium bolts, single-unit packaging
    directLabour: 5_00_000, // CNC operators and assembly technicians
    directExpenses: 1_00_000, // CAD licensing, traceable to the product
    factoryOverheads: 1_00_000 + 1_00_000 + 50_000, // power, supervisor, machine depreciation
    adminOverheads: 2_50_000, // management salaries
    sellingAndDistributionOverheads: 50_000 + 1_00_000, // bulk packaging, shipping
    profit: 0,
  });

  return {
    id: 'm3-drone-frame',
    title: 'Carbon fibre drone frame — classify and build the sheet',
    module: 'Module 3',
    slide: 'Slide 37',
    question:
      'Eleven costs given in a list. Decide which are direct, which are factory overhead, which are administration and which are selling and distribution, then find prime cost, factory cost, cost of production and cost of sales.',
    checks: [
      chk('Prime cost', 22_00_000, cs.primeCost.value, 'INR'),
      chk('Factory cost', 24_50_000, cs.worksCost.value, 'INR'),
      chk('Cost of production', 27_00_000, cs.costOfProduction.value, 'INR'),
      chk('Cost of sales', 28_50_000, cs.costOfSales.value, 'INR'),
    ],
  };
}

function benchStandardToActual(): ProofCase {
  // Slide 21 prints three columns: standard, actual, and the variance between
  // them. The suite checked the first and never the other two, which left the
  // tool's whole claim about standard costing -- that it tells you where the
  // money went -- unverified against the one worked example of it.
  //
  // The sheet is a period of 500 benches, so every figure is checked per
  // bench, which is how Sir states them.
  const cs = comparativeCostSheetFor(benchFactory, 'PRD-BENCH');
  if (!cs) throw new Error('The bench fixture has lost its actuals.');

  const units = cs.output.value;
  const per = (t: { value: number } | undefined): number => (t ? t.value / units : 0);
  const row = (label: string): ComparativeRow | undefined => cs.rows.find((r) => r.label === label);

  const material = row('Direct materials');
  const labour = row('Direct labour');
  const overhead = row('Add: Factory overheads');
  const profit = row('Add: Profit');

  return {
    id: 'm3-bench-standard-to-actual',
    title: 'Teak bench — the cost sheet in three columns',
    module: 'Module 3',
    slide: 'Slide 21',
    question:
      'A month of 500 benches, costed at 2,300 each and closed at 2,350. Reproduce Sir’s standard, actual and variance columns line by line, and show that the line variances add up to the bottom line.',
    checks: [
      chk('Material — standard', 1_700, per(material?.standard), 'INR/unit'),
      chk('Material — actual', 1_800, per(material?.actual), 'INR/unit'),
      chk('Material — variance', 100, per(material?.variance), 'INR/unit', {
        expectedVerdict: 'A',
        actualVerdict: material?.verdict ?? 'NIL',
      }),

      chk('Labour — standard', 400, per(labour?.standard), 'INR/unit'),
      chk('Labour — actual', 350, per(labour?.actual), 'INR/unit'),
      chk('Labour — variance', 50, per(labour?.variance), 'INR/unit', {
        expectedVerdict: 'F',
        actualVerdict: labour?.verdict ?? 'NIL',
      }),

      chk('Manufacturing overhead — standard', 200, per(overhead?.standard), 'INR/unit'),
      chk('Manufacturing overhead — actual', 200, per(overhead?.actual), 'INR/unit'),

      chk('Cost of sales — standard', 2_300, per(cs.costOfSales.standard), 'INR/unit'),
      chk('Cost of sales — actual', 2_350, per(cs.costOfSales.actual), 'INR/unit'),
      chk('Net variance', 50, per(cs.netVariance), 'INR/unit', {
        expectedVerdict: 'A',
        actualVerdict: cs.netVerdict,
      }),

      chk('Profit — standard', 900, per(profit?.standard), 'INR/unit'),
      chk('Profit — actual (what the bank sees)', 850, per(profit?.actual), 'INR/unit'),

      // The two invariants. Each is a 1 for holds, so a failure shows as 0.
      chk(
        'Line variances add up to the variance on cost of sales',
        1,
        elementVariancesReachTheBottomLine(cs) ? 1 : 0,
        'holds',
      ),
      chk('Profit moves by exactly what sales and cost moved', 1, profitReconciles(cs) ? 1 : 0, 'holds'),
    ],
  };
}

function overheadsAreNotTypedIn(): ProofCase {
  // The integration claim, as a check: raise factory rent and the bench's
  // standard cost must move, because the routing's overhead rate is derived.
  const base = runOverheads(benchFactory);
  const baseCost = standardCostOf(benchFactory, 'PRD-BENCH', base).standardCost.value;

  const dearer = {
    ...benchFactory,
    overheads: benchFactory.overheads.map((o) => (o.id === 'OH-BENCH' ? { ...o, amount: 120_000 } : o)),
  };
  const raised = runOverheads(dearer);
  const raisedCost = standardCostOf(dearer, 'PRD-BENCH', raised).standardCost.value;

  return {
    id: 'ext-chain-integration',
    title: 'The chain holds — overheads really do reach the product',
    module: 'Module 3',
    slide: 'Integration',
    question:
      'Raise the Bench Works overhead pool from 1,00,000 to 1,20,000 and nothing else. The absorption rate, the overhead per bench and the standard cost must all move together.',
    checks: [
      chk('Absorption rate before', 50, base.rates.get('DEP-BENCH')?.rate.value ?? 0, 'INR/hour'),
      chk('Absorption rate after', 60, raised.rates.get('DEP-BENCH')?.rate.value ?? 0, 'INR/hour'),
      chk('Standard cost before', 2_300, baseCost, 'INR/unit'),
      chk('Standard cost after (4 hrs x ₹10 more)', 2_340, raisedCost, 'INR/unit'),
    ],
  };
}

function productionDepartmentsAbsorbEverything(): ProofCase {
  // A structural check across all three of Sir's overhead fixtures.
  const totals = [clothFactory, abxFactory, reciprocalFactory].map((f) => {
    const oh = runOverheads(f);
    const absorbed = productionDepartments(f).reduce(
      (a, d) => a + (oh.reapportionment.totals.get(d.id)?.value ?? 0),
      0,
    );
    return { name: f.name, pool: oh.primary.grandTotal.value, absorbed };
  });

  return {
    id: 'ext-conservation',
    title: 'Conservation — no overhead is created or lost',
    module: 'Module 3',
    slide: 'Invariant',
    question:
      'Whatever the apportionment bases and however the service departments are resolved, the production departments between them must absorb exactly the overhead the factory incurred.',
    checks: totals.map((t) =>
      chk(`${t.name} — absorbed equals incurred`, t.pool, t.absorbed, 'INR', { tolerance: 0.02 }),
    ),
  };
}

function teakCompanyInFull(): ProofCase {
  // The company the console opens on is not the bench fixture above: it is
  // that bench inside a two-product plant with a service department and a
  // month of stocks. This case is what entitles the console to call its
  // bench slide 21's. The overheads have to travel through apportionment and
  // re-apportionment to reach ₹50 an hour, and the bench's figures have to
  // come out the other side unchanged.
  const oh = runOverheads(teakCompany);
  const rate = (id: string): number => oh.rates.get(id)?.rate.value ?? NaN;
  const bench = standardCostOf(teakCompany, 'PRD-BENCH', oh);
  const table = standardCostOf(teakCompany, 'PRD-TABLE', oh);

  const sheet = (id: string) => {
    const cs = comparativeCostSheetFor(teakCompany, id);
    if (!cs) throw new Error(`Teak & Co. has lost the actuals for ${id}.`);
    return cs;
  };
  const b = sheet('PRD-BENCH');
  const t = sheet('PRD-TABLE');
  const per = (v: number | undefined, n: number): number => (v ?? 0) / n;
  const row = (cs: typeof b, label: string) => cs.rows.find((r) => r.label === label);

  return {
    id: 'm3-teak-company-in-full',
    title: 'Teak & Co. in full — slide 21 survives a real plant',
    module: 'Module 3',
    slide: 'Slides 19–21, 38–39, 44',
    question:
      'Put the bench in a plant with a second product, a maintenance department and stocks on both sides of the month. Overheads must still reach ₹50 an hour, the bench must still cost ₹2,300 against ₹2,350, and both full cost sheets must reconcile.',
    checks: [
      chk('Bench Works absorption rate, after re-apportionment', 50, rate('DEP-BENCH'), 'INR/hour'),
      chk('Table Works absorption rate', 40, rate('DEP-TABLE'), 'INR/hour'),
      chk('Bench — standard cost (slide 21)', 2_300, bench.standardCost.value, 'INR/unit'),
      chk('Table — standard cost, with 5% scrap on teak', 3_400, table.standardCost.value, 'INR/unit'),

      chk('Bench — material, standard (slide 21)', 1_700, per(row(b, 'Direct materials')?.standard.value, 500), 'INR/unit'),
      chk('Bench — material, actual (slide 21)', 1_800, per(row(b, 'Direct materials')?.actual?.value, 500), 'INR/unit'),
      chk('Bench — labour, actual (slide 21)', 350, per(row(b, 'Direct labour')?.actual?.value, 500), 'INR/unit'),
      chk('Bench — works cost, after WIP and scrap', 11_31_000, row(b, 'Works cost / Factory cost')?.standard.value ?? 0, 'INR'),
      chk('Bench — cost of sales, actual', 12_09_500, b.costOfSales.actual?.value ?? 0, 'INR'),
      chk('Table — net variance', 35_500, t.netVariance.value, 'INR', {
        expectedVerdict: 'A',
        actualVerdict: t.netVerdict,
      }),

      chk('Bench sheet — line variances reach the bottom line', 1, elementVariancesReachTheBottomLine(b) ? 1 : 0, 'holds'),
      chk('Bench sheet — profit reconciles', 1, profitReconciles(b) ? 1 : 0, 'holds'),
      chk('Table sheet — line variances reach the bottom line', 1, elementVariancesReachTheBottomLine(t) ? 1 : 0, 'holds'),
      chk('Table sheet — profit reconciles', 1, profitReconciles(t) ? 1 : 0, 'holds'),
    ],
  };
}

/* ------------------------------------------------------------------- the suite */

export function runProofs(): ProofCase[] {
  return [
    benchStandardCost(),
    benchStandardToActual(),
    teakCompanyInFull(),
    clothOverheads(),
    abxAbsorptionRates(),
    basicCostSheet(),
    costSheetWithAdjustments(),
    droneFrameCostSheet(),
    simpleBreakEven(),
    steelBottle(),
    schoolBagMaterial(),
    studyTableLabour(),
    notebookSales(),
    reciprocalServices(),
    overheadsAreNotTypedIn(),
    productionDepartmentsAbsorbEverything(),
  ];
}

export function checkPasses(c: ProofCheck): boolean {
  const numeric = Math.abs(c.expected - c.actual) <= c.tolerance;
  const verdictOk = c.expectedVerdict === undefined || c.expectedVerdict === c.actualVerdict;
  return numeric && verdictOk;
}

export interface ProofSummary {
  readonly cases: number;
  readonly checks: number;
  readonly passed: number;
  readonly failed: number;
}

export function summarise(cases: readonly ProofCase[]): ProofSummary {
  const all = cases.flatMap((c) => c.checks);
  const passed = all.filter(checkPasses).length;
  return { cases: cases.length, checks: all.length, passed, failed: all.length - passed };
}

export { abxFactory, benchFactory, clothFactory, reciprocalFactory, teakCompany } from './fixtures.js';
