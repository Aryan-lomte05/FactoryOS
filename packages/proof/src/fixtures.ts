/**
 * Sir's classroom problems, as factory models.
 *
 * Every number in this file is copied from Ranjan Gunjal's Module 3, 4 and 5
 * slides. Nothing is invented and nothing is tuned to make a test pass: where
 * a figure is not on a slide it is derived from one that is, and the comment
 * says which.
 *
 * These fixtures are what the Proof screen runs live in the viva.
 */

import type { Factory } from '@factoryos/engine';

/* ============================================================== the teak bench
 * Module 3, slides 19 to 21.
 *
 * The slides give the overhead rate as Rs 50 per hour without saying where it
 * came from. We do not accept a typed-in rate, so the bench shop is modelled
 * with a real overhead pool: Rs 1,00,000 of factory overhead against 2,000
 * budgeted labour hours (500 benches at 4 hours each) gives exactly Rs 50/hr.
 * The slide's own figure, now derived rather than asserted.
 */
export const benchFactory: Factory = {
  id: 'bench-co',
  name: 'Teak & Co. Furniture Works',

  materials: [
    { id: 'MAT-001', name: 'Premium Teak Wood', unit: 'kg', standardRate: 150 },
    { id: 'MAT-002', name: 'Wood Glue & Screws', unit: 'pack', standardRate: 50 },
    { id: 'MAT-003', name: 'Wood Polish', unit: 'litre', standardRate: 300 },
  ],

  departments: [
    {
      id: 'DEP-BENCH',
      name: 'Bench Works',
      kind: 'production',
      bases: { floorArea: 1200, employees: 20 },
      labourHours: 2000, // 500 benches x 4.0 standard hours
      absorbOn: 'labour-hour',
    },
  ],

  workCentres: [
    { id: 'WC-CUT', name: 'Cutting Shop', departmentId: 'DEP-BENCH', labourRate: 100 },
    { id: 'WC-ASM', name: 'Assembly Bench', departmentId: 'DEP-BENCH', labourRate: 100 },
    { id: 'WC-SND', name: 'Sanding & Polishing', departmentId: 'DEP-BENCH', labourRate: 100 },
  ],

  overheads: [
    {
      id: 'OH-BENCH',
      name: 'Factory overheads — Bench Works',
      amount: 100_000,
      distribution: { kind: 'allocate', departmentId: 'DEP-BENCH' },
    },
  ],

  serviceApportionments: [],

  products: [
    {
      id: 'PRD-BENCH',
      name: 'Teak Bench',
      uom: 'piece',
      sellingPrice: 3200,
      bom: [
        { id: 'BOM-1', materialId: 'MAT-001', standardQty: 10 },
        { id: 'BOM-2', materialId: 'MAT-002', standardQty: 1 },
        { id: 'BOM-3', materialId: 'MAT-003', standardQty: 0.5 },
      ],
      routing: [
        { id: 'OP-1', workCentreId: 'WC-CUT', name: 'Cutting raw teak logs', standardHours: 1 },
        { id: 'OP-2', workCentreId: 'WC-ASM', name: 'Gluing, joining and screwing', standardHours: 1.5 },
        { id: 'OP-3', workCentreId: 'WC-SND', name: 'Sanding and applying varnish', standardHours: 1.5 },
      ],
    },
  ],

  /**
   * Slide 21's actual column: material 1,800 against 1,700 and labour 350
   * against 400, for one bench. Expressed as quantities and rates so the
   * variance engine can split each gap into its price and usage halves.
   */
  actuals: [
    {
      productId: 'PRD-BENCH',
      /**
       * A month's run of 500 benches, which is the volume the plant is
       * budgeted for. Slide 21 states its figures per bench, and every one of
       * them divides out of this period exactly: material 1,800, labour 350,
       * overhead 200, total 2,350 against a standard of 2,300.
       *
       * Stated as a period rather than as a single bench because a cost sheet
       * is a statement for a period, and a comparative one has to put its
       * standard and actual columns at the same output.
       */
      actualOutput: 500,
      materials: [
        // Teak bought at 160 against a standard of 150: 1,800 a bench, not 1,700.
        { materialId: 'MAT-001', actualQty: 5_000, actualRate: 160 },
        { materialId: 'MAT-002', actualQty: 500, actualRate: 50 },
        { materialId: 'MAT-003', actualQty: 250, actualRate: 300 },
      ],
      labour: [
        { workCentreId: 'WC-CUT', actualHours: 500, actualRate: 100 },
        // Assembly ran half an hour a bench under its 1.5 standard, which is
        // what takes labour to 3.5 hours and 350 a bench: Sir's actual column.
        { workCentreId: 'WC-ASM', actualHours: 500, actualRate: 100 },
        { workCentreId: 'WC-SND', actualHours: 750, actualRate: 100 },
      ],
      // Overhead came in exactly at the pool, which is why slide 21 shows a
      // dash in the variance column against manufacturing overhead.
      actualFactoryOverhead: 1_00_000,
    },
  ],
};

/* ====================================================== the cloth manufacturer
 * Module 3, slides 44 to 46.
 *
 * Three departments: Stitching and Finishing produce, the Canteen serves.
 * Labour rates are not given as rates on the slide -- only the total direct
 * labour of Rs 200 per denim. Split across the given 0.5 and 0.25 labour hours
 * per denim, Rs 300/hr in Stitching and Rs 200/hr in Finishing reproduce it
 * exactly: 0.5 x 300 + 0.25 x 200 = 200.
 */
export const clothFactory: Factory = {
  id: 'cloth-co',
  name: 'Cloth Manufacturing Company',

  materials: [{ id: 'MAT-DENIM', name: 'Denim Material', unit: 'unit', standardRate: 400 }],

  departments: [
    {
      id: 'DEP-STITCH',
      name: 'Stitching Dept.',
      kind: 'production',
      bases: { electricalPoints: 15, employees: 30 },
      labourHours: 300,
      absorbOn: 'labour-hour',
    },
    {
      id: 'DEP-FINISH',
      name: 'Finishing Dept.',
      kind: 'production',
      bases: { electricalPoints: 10, employees: 10 },
      labourHours: 150,
      absorbOn: 'labour-hour',
    },
    {
      id: 'DEP-CANTEEN',
      name: 'Canteen Dept.',
      kind: 'service',
      bases: { electricalPoints: 5 },
    },
  ],

  workCentres: [
    { id: 'WC-STITCH', name: 'Stitching', departmentId: 'DEP-STITCH', labourRate: 300 },
    { id: 'WC-FINISH', name: 'Finishing', departmentId: 'DEP-FINISH', labourRate: 200 },
  ],

  overheads: [
    {
      id: 'OH-MAINT',
      name: 'Maintenance contract for sewing machines',
      amount: 15_000,
      distribution: { kind: 'allocate', departmentId: 'DEP-STITCH' },
    },
    {
      id: 'OH-ELEC',
      name: 'Electricity',
      amount: 30_000,
      distribution: { kind: 'apportion', basis: 'electricalPoints' },
    },
    {
      id: 'OH-CANTEEN',
      name: 'Canteen cost',
      amount: 15_000,
      distribution: { kind: 'allocate', departmentId: 'DEP-CANTEEN' },
    },
  ],

  /** The canteen is re-apportioned on employees: 30 in Stitching, 10 in Finishing. */
  serviceApportionments: [
    { serviceDepartmentId: 'DEP-CANTEEN', shares: { 'DEP-STITCH': 30, 'DEP-FINISH': 10 } },
  ],

  products: [
    {
      id: 'PRD-DENIM',
      name: 'Denim',
      uom: 'piece',
      bom: [{ id: 'BOM-D1', materialId: 'MAT-DENIM', standardQty: 1 }],
      routing: [
        { id: 'OP-D1', workCentreId: 'WC-STITCH', name: 'Stitching', standardHours: 0.5 },
        { id: 'OP-D2', workCentreId: 'WC-FINISH', name: 'Finishing', standardHours: 0.25 },
      ],
    },
  ],
};

/* ================================================= departments A, B and X
 * Module 3, slides 47 and 48.
 *
 * Note slide 47 prints the total value of machinery as Rs 10,00,000 while the
 * three departments sum to Rs 1,00,000. Apportionment uses the departmental
 * figures, which is what slide 48's answer does too.
 */
export const abxFactory: Factory = {
  id: 'abx-co',
  name: 'Classroom Exercise Co. (Depts A, B, X)',

  materials: [{ id: 'MAT-ABX', name: 'Raw input', unit: 'unit', standardRate: 100 }],

  departments: [
    {
      id: 'DEP-A',
      name: 'Dept A',
      kind: 'production',
      bases: { floorArea: 400, horsePower: 30, machineValue: 50_000 },
      machineHours: 1000,
      absorbOn: 'machine-hour',
    },
    {
      id: 'DEP-B',
      name: 'Dept B',
      kind: 'production',
      bases: { floorArea: 300, horsePower: 20, machineValue: 30_000 },
      machineHours: 500,
      absorbOn: 'machine-hour',
    },
    {
      id: 'DEP-X',
      name: 'Dept X',
      kind: 'service',
      bases: { floorArea: 300, horsePower: 10, machineValue: 20_000 },
    },
  ],

  workCentres: [
    { id: 'WC-A', name: 'Line A', departmentId: 'DEP-A', labourRate: 90 },
    { id: 'WC-B', name: 'Line B', departmentId: 'DEP-B', labourRate: 90 },
  ],

  overheads: [
    {
      id: 'OH-WAGES',
      name: 'Indirect wages',
      amount: 3_000,
      distribution: { kind: 'allocate', departmentId: 'DEP-X' },
    },
    { id: 'OH-RENT', name: 'Factory rent', amount: 10_000, distribution: { kind: 'apportion', basis: 'floorArea' } },
    { id: 'OH-POWER', name: 'Electric power', amount: 6_000, distribution: { kind: 'apportion', basis: 'horsePower' } },
    {
      id: 'OH-DEPR',
      name: 'Depreciation on machinery',
      amount: 4_000,
      distribution: { kind: 'apportion', basis: 'machineValue' },
    },
  ],

  /** "The expenses of Service Dept. X are re-apportioned to A and B in the ratio of 6:4." */
  serviceApportionments: [{ serviceDepartmentId: 'DEP-X', shares: { 'DEP-A': 6, 'DEP-B': 4 } }],

  products: [
    {
      id: 'PRD-ABX',
      name: 'Component',
      uom: 'piece',
      bom: [{ id: 'BOM-X1', materialId: 'MAT-ABX', standardQty: 1 }],
      routing: [
        { id: 'OP-X1', workCentreId: 'WC-A', name: 'Machining A', standardHours: 1 },
        { id: 'OP-X2', workCentreId: 'WC-B', name: 'Machining B', standardHours: 0.5 },
      ],
    },
  ],
};

/* ========================================= reciprocal services: our extension
 * Not on any slide. Two service departments that serve each other, which no
 * fixed ratio can resolve -- the canteen feeds the maintenance crew while
 * maintenance services the canteen. Solved as simultaneous equations.
 *
 *     C = 10,000 + 0.10 M
 *     M =  6,000 + 0.20 C
 *
 * The test checks the one thing that must hold however it is solved: the
 * production departments between them absorb every rupee of overhead, with
 * nothing left stranded in a service department.
 */
export const reciprocalFactory: Factory = {
  id: 'recip-co',
  name: 'Reciprocal Services Plant',

  materials: [{ id: 'MAT-R', name: 'Raw input', unit: 'unit', standardRate: 100 }],

  departments: [
    { id: 'DEP-P1', name: 'Machining', kind: 'production', bases: {}, machineHours: 2000, absorbOn: 'machine-hour' },
    { id: 'DEP-P2', name: 'Assembly', kind: 'production', bases: {}, machineHours: 1000, absorbOn: 'machine-hour' },
    { id: 'DEP-CAN', name: 'Canteen', kind: 'service', bases: {} },
    { id: 'DEP-MNT', name: 'Maintenance', kind: 'service', bases: {} },
  ],

  workCentres: [
    { id: 'WC-P1', name: 'Machining line', departmentId: 'DEP-P1', labourRate: 120 },
    { id: 'WC-P2', name: 'Assembly line', departmentId: 'DEP-P2', labourRate: 110 },
  ],

  overheads: [
    { id: 'OH-P1', name: 'Machining overhead', amount: 20_000, distribution: { kind: 'allocate', departmentId: 'DEP-P1' } },
    { id: 'OH-P2', name: 'Assembly overhead', amount: 14_000, distribution: { kind: 'allocate', departmentId: 'DEP-P2' } },
    { id: 'OH-CAN', name: 'Canteen cost', amount: 10_000, distribution: { kind: 'allocate', departmentId: 'DEP-CAN' } },
    { id: 'OH-MNT', name: 'Maintenance cost', amount: 6_000, distribution: { kind: 'allocate', departmentId: 'DEP-MNT' } },
  ],

  serviceApportionments: [
    { serviceDepartmentId: 'DEP-CAN', shares: { 'DEP-P1': 50, 'DEP-P2': 30, 'DEP-MNT': 20 } },
    { serviceDepartmentId: 'DEP-MNT', shares: { 'DEP-P1': 45, 'DEP-P2': 45, 'DEP-CAN': 10 } },
  ],

  products: [
    {
      id: 'PRD-R',
      name: 'Widget',
      uom: 'piece',
      bom: [{ id: 'BOM-R1', materialId: 'MAT-R', standardQty: 1 }],
      routing: [
        { id: 'OP-R1', workCentreId: 'WC-P1', name: 'Machining', standardHours: 1 },
        { id: 'OP-R2', workCentreId: 'WC-P2', name: 'Assembly', standardHours: 1 },
      ],
    },
  ],
};

/* ======================================================= Teak & Co., in full
 * The company the console opens on.
 *
 * The bench of slides 19 to 21 is one product of a real plant here: two
 * production departments and a maintenance department, overheads that have
 * to be apportioned before they can be absorbed, a second product with a
 * scrap allowance, and a month with stocks on both sides of it.
 *
 * Unlike the fixtures above, the plant around the bench is ours, not Sir's.
 * It is built so that the bench survives the journey exactly: after primary
 * distribution and the maintenance department's re-apportionment, Bench
 * Works holds Rs 1,00,000 against 2,000 hours, which is slide 21's Rs 50 an
 * hour, now arrived at the long way. The Proof screen checks that it does.
 *
 *   Primary distribution          Bench     Table    Maint.
 *     Rent 40,000 on floor area   24,000    12,000    4,000   (1200 : 600 : 200)
 *     Supervision 40,000 on staff 20,000    15,000    5,000   (20 : 15 : 5)
 *     Power 30,000 on points      15,000    10,000    5,000   (30 : 20 : 10)
 *     Depreciation, allocated     25,000    19,000        -
 *     Maintenance stores                -         -    6,000
 *                                 84,000    56,000   20,000   = 1,60,000
 *   Maintenance, 80 : 20          16,000     4,000  (20,000)
 *                               1,00,000    60,000
 *   Budgeted labour hours          2,000     1,500
 *   Absorption rate               Rs 50     Rs 40 an hour
 */
export const teakCompany: Factory = {
  id: 'bench-co',
  name: 'Teak & Co. Furniture Works',

  materials: [
    { id: 'MAT-001', name: 'Premium Teak Wood', unit: 'kg', standardRate: 150 },
    { id: 'MAT-002', name: 'Wood Glue & Screws', unit: 'pack', standardRate: 50 },
    { id: 'MAT-003', name: 'Wood Polish', unit: 'litre', standardRate: 300 },
    { id: 'MAT-004', name: 'Toughened Glass Top', unit: 'piece', standardRate: 900 },
  ],

  departments: [
    {
      id: 'DEP-BENCH',
      name: 'Bench Works',
      kind: 'production',
      bases: { floorArea: 1200, employees: 20, electricalPoints: 30 },
      labourHours: 2000, // 500 benches x 4 standard hours
      absorbOn: 'labour-hour',
    },
    {
      id: 'DEP-TABLE',
      name: 'Table Works',
      kind: 'production',
      bases: { floorArea: 600, employees: 15, electricalPoints: 20 },
      labourHours: 1500, // 300 tables x 5 standard hours
      absorbOn: 'labour-hour',
    },
    {
      id: 'DEP-MAINT',
      name: 'Maintenance',
      kind: 'service',
      bases: { floorArea: 200, employees: 5, electricalPoints: 10 },
    },
  ],

  workCentres: [
    { id: 'WC-CUT', name: 'Cutting Shop', departmentId: 'DEP-BENCH', labourRate: 100 },
    { id: 'WC-ASM', name: 'Assembly Bench', departmentId: 'DEP-BENCH', labourRate: 100 },
    { id: 'WC-SND', name: 'Sanding & Polishing', departmentId: 'DEP-BENCH', labourRate: 100 },
    { id: 'WC-TCUT', name: 'Table Cutting', departmentId: 'DEP-TABLE', labourRate: 120 },
    { id: 'WC-TJOIN', name: 'Joinery', departmentId: 'DEP-TABLE', labourRate: 120 },
    { id: 'WC-TFIN', name: 'Glass Fitting & Finish', departmentId: 'DEP-TABLE', labourRate: 120 },
  ],

  overheads: [
    { id: 'OH-RENT', name: 'Factory rent', amount: 40_000, distribution: { kind: 'apportion', basis: 'floorArea' } },
    { id: 'OH-SUP', name: 'Supervision', amount: 40_000, distribution: { kind: 'apportion', basis: 'employees' } },
    { id: 'OH-POW', name: 'Power and lighting', amount: 30_000, distribution: { kind: 'apportion', basis: 'electricalPoints' } },
    { id: 'OH-DEPB', name: 'Depreciation — bench machinery', amount: 25_000, distribution: { kind: 'allocate', departmentId: 'DEP-BENCH' } },
    { id: 'OH-DEPT', name: 'Depreciation — table machinery', amount: 19_000, distribution: { kind: 'allocate', departmentId: 'DEP-TABLE' } },
    { id: 'OH-MNT', name: 'Maintenance stores', amount: 6_000, distribution: { kind: 'allocate', departmentId: 'DEP-MAINT' } },
  ],

  serviceApportionments: [{ serviceDepartmentId: 'DEP-MAINT', shares: { 'DEP-BENCH': 80, 'DEP-TABLE': 20 } }],

  products: [
    {
      id: 'PRD-BENCH',
      name: 'Teak Bench',
      uom: 'piece',
      sellingPrice: 3200,
      bom: [
        { id: 'BOM-1', materialId: 'MAT-001', standardQty: 10 },
        { id: 'BOM-2', materialId: 'MAT-002', standardQty: 1 },
        { id: 'BOM-3', materialId: 'MAT-003', standardQty: 0.5 },
      ],
      routing: [
        { id: 'OP-1', workCentreId: 'WC-CUT', name: 'Cutting raw teak logs', standardHours: 1 },
        { id: 'OP-2', workCentreId: 'WC-ASM', name: 'Gluing, joining and screwing', standardHours: 1.5 },
        { id: 'OP-3', workCentreId: 'WC-SND', name: 'Sanding and applying varnish', standardHours: 1.5 },
      ],
      // The month either side of the 500 benches. Raw-material purchases are
      // not entered: they are whatever brings consumption to the standard.
      stocks: {
        openingRawMaterial: 40_000,
        closingRawMaterial: 55_000,
        openingWip: 30_000,
        closingWip: 45_000,
        saleOfScrap: 4_000, // teak offcuts and sawdust
        openingFinishedGoods: 67_500, // 30 benches at last month's 2,250
        closingFinishedGoods: 69_000, // 30 benches at this month's 2,300
      },
      periodCosts: { officeOverhead: 25_000, sellingOverhead: 20_000, distributionOverhead: 10_000 },
    },
    {
      id: 'PRD-TABLE',
      name: 'Teak & Glass Coffee Table',
      uom: 'piece',
      sellingPrice: 5000,
      bom: [
        // 9.5 kg goes into the table; 5% of what is issued is lost in cutting,
        // so 10 kg is issued.
        { id: 'BOM-T1', materialId: 'MAT-001', standardQty: 9.5, scrapRate: 0.05 },
        { id: 'BOM-T2', materialId: 'MAT-004', standardQty: 1 },
        { id: 'BOM-T3', materialId: 'MAT-002', standardQty: 1 },
        { id: 'BOM-T4', materialId: 'MAT-003', standardQty: 0.5 },
      ],
      routing: [
        { id: 'OP-T1', workCentreId: 'WC-TCUT', name: 'Cutting the frame and legs', standardHours: 1.5 },
        { id: 'OP-T2', workCentreId: 'WC-TJOIN', name: 'Mortise and tenon joinery', standardHours: 2 },
        { id: 'OP-T3', workCentreId: 'WC-TFIN', name: 'Fitting the glass and finishing', standardHours: 1.5 },
      ],
      stocks: {
        openingRawMaterial: 60_000,
        closingRawMaterial: 45_000,
        openingWip: 20_000,
        closingWip: 12_000,
        saleOfScrap: 3_000, // the 5% loss: 150 kg of teak offcuts at Rs 20
        openingFinishedGoods: 33_000, // 10 tables at last month's 3,300
        closingFinishedGoods: 34_000, // 10 tables at this month's 3,400
      },
      periodCosts: { officeOverhead: 15_000, sellingOverhead: 25_000, distributionOverhead: 15_000 },
    },
  ],

  actuals: [
    {
      // Slide 21's month, unchanged: 1,800 of material and 350 of labour a
      // bench against 1,700 and 400.
      productId: 'PRD-BENCH',
      actualOutput: 500,
      materials: [
        { materialId: 'MAT-001', actualQty: 5_000, actualRate: 160 },
        { materialId: 'MAT-002', actualQty: 500, actualRate: 50 },
        { materialId: 'MAT-003', actualQty: 250, actualRate: 300 },
      ],
      labour: [
        { workCentreId: 'WC-CUT', actualHours: 500, actualRate: 100 },
        { workCentreId: 'WC-ASM', actualHours: 500, actualRate: 100 },
        { workCentreId: 'WC-SND', actualHours: 750, actualRate: 100 },
      ],
      actualFactoryOverhead: 1_00_000,
      actualAdminOverhead: 27_000,
      actualSellingOverhead: 18_000,
      actualDistributionOverhead: 10_000,
    },
    {
      // A harder month for the table: teak dearer and more of it wasted, a
      // cheaper glass supplier who broke a few, joinery paid a premium but
      // finished early, and a small discount to move stock.
      productId: 'PRD-TABLE',
      actualOutput: 300,
      materials: [
        { materialId: 'MAT-001', actualQty: 3_100, actualRate: 155 },
        { materialId: 'MAT-004', actualQty: 305, actualRate: 880 },
        { materialId: 'MAT-002', actualQty: 300, actualRate: 50 },
        { materialId: 'MAT-003', actualQty: 150, actualRate: 300 },
      ],
      labour: [
        { workCentreId: 'WC-TCUT', actualHours: 480, actualRate: 120 },
        { workCentreId: 'WC-TJOIN', actualHours: 580, actualRate: 125 },
        { workCentreId: 'WC-TFIN', actualHours: 450, actualRate: 120 },
      ],
      actualFactoryOverhead: 62_000,
      actualAdminOverhead: 15_000,
      actualSellingOverhead: 26_500,
      actualDistributionOverhead: 14_000,
      actualSales: 14_85_000, // 300 at 4,950
    },
  ],
};
