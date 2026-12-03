/**
 * The factory model.
 *
 * One plant, many products. Everything the engine computes is a pure function
 * of this structure, so a scenario is just a modified copy of it and the whole
 * downstream chain re-derives. There is no hidden state anywhere in the engine.
 */

/* ------------------------------------------------------------------ materials */

export type MeasureUnit = 'kg' | 'litre' | 'metre' | 'pack' | 'piece' | 'unit';

export interface Material {
  readonly id: string;
  readonly name: string;
  readonly unit: MeasureUnit;
  /** Standard purchase rate per unit of measure, in rupees. */
  readonly standardRate: number;
}

/**
 * One line of a product's bill of materials.
 *
 * A line is either a purchased material or a sub-assembly this plant makes
 * itself. Sub-assemblies are what make a real bill of materials a tree rather
 * than a list: a bench has a frame, the frame has legs, the legs have teak.
 * The standard cost engine explodes the whole tree and rolls the cost back up.
 */
export interface BomLine {
  readonly id: string;
  /** A bought-in material. Exactly one of this or `componentProductId` is set. */
  readonly materialId?: string;
  /** A sub-assembly produced in-house, named by its own product id. */
  readonly componentProductId?: string;
  /** Net standard quantity required per finished unit, before scrap. */
  readonly standardQty: number;
  /**
   * Expected process loss on this line, as a fraction: 0.05 means 5% of what
   * is issued is scrapped. The gross requirement is qty / (1 - scrapRate),
   * because the loss falls on the quantity issued, not on the quantity used.
   */
  readonly scrapRate?: number;
}

/* ------------------------------------------------------------- shop structure */

export type DepartmentKind = 'production' | 'service';

export interface Department {
  readonly id: string;
  readonly name: string;
  readonly kind: DepartmentKind;
  /** Apportionment bases: floor area in sq ft, horsepower, machine value, etc. */
  readonly bases: Readonly<Record<string, number>>;
  /** Budgeted activity for absorption: labour hours and machine hours. */
  readonly labourHours?: number;
  readonly machineHours?: number;
  /**
   * Which activity this department absorbs its overhead on. Production
   * departments must set it; service departments never absorb.
   * Sir's cloth company absorbs on labour hours, his A/B/X company on machine hours.
   */
  readonly absorbOn?: 'labour-hour' | 'machine-hour';
}

/**
 * A work centre is where an operation happens. It sits inside a production
 * department, which is what gives it an overhead absorption rate -- the rate
 * is never typed in on the routing.
 */
export interface WorkCentre {
  readonly id: string;
  readonly name: string;
  readonly departmentId: string;
  /** Standard labour rate per hour, in rupees. */
  readonly labourRate: number;
}

/** One operation in a product's routing. */
export interface RoutingOp {
  readonly id: string;
  readonly workCentreId: string;
  readonly name: string;
  /** Standard hours per finished unit. */
  readonly standardHours: number;
}

/* ------------------------------------------------------------------- products */

export interface Product {
  readonly id: string;
  readonly name: string;
  readonly uom: MeasureUnit;
  readonly bom: readonly BomLine[];
  readonly routing: readonly RoutingOp[];
  /** Standard selling price per unit, for marginal costing. */
  readonly sellingPrice?: number;
}

/* ------------------------------------------------------------------ overheads */

/** One overhead cost pool to be allocated or apportioned across departments. */
export interface OverheadItem {
  readonly id: string;
  readonly name: string;
  readonly amount: number;
  /**
   * How it reaches the departments.
   *  - `{ allocate: deptId }`  the whole cost belongs to one department
   *  - `{ basis: 'floorArea' }` split across departments on that base
   *  - `{ equally: true }`      split evenly
   */
  readonly distribution:
    | { readonly kind: 'allocate'; readonly departmentId: string }
    | { readonly kind: 'apportion'; readonly basis: string }
    | { readonly kind: 'equally' };
}

/**
 * How a service department's cost is passed on.
 *  - `ratio`: fixed proportions, Sir's 6:4 method (Module 3, slide 44)
 *  - `reciprocal`: service departments also serve each other, solved as
 *    simultaneous equations (our extension beyond the slides)
 */
export interface ServiceApportionment {
  readonly serviceDepartmentId: string;
  /** Receiving department id -> share (any positive numbers; normalised). */
  readonly shares: Readonly<Record<string, number>>;
}

/* --------------------------------------------------------------------- stocks */

export interface StockAdjustments {
  readonly openingRawMaterial?: number;
  readonly closingRawMaterial?: number;
  readonly rawMaterialPurchases?: number;
  readonly carriageInward?: number;
  readonly openingWip?: number;
  readonly closingWip?: number;
  readonly saleOfScrap?: number;
  readonly openingFinishedGoods?: number;
  readonly closingFinishedGoods?: number;
}

/* --------------------------------------------------------------------- actuals */

/** What really happened in the period, for variance analysis. */
export interface ActualMaterial {
  readonly materialId: string;
  readonly actualQty: number;
  readonly actualRate: number;
}

export interface ActualLabour {
  readonly workCentreId: string;
  readonly actualHours: number;
  readonly actualRate: number;
}

export interface ActualPeriod {
  readonly productId: string;
  readonly actualOutput: number;
  readonly materials: readonly ActualMaterial[];
  readonly labour: readonly ActualLabour[];

  /**
   * What the period's other costs actually came to.
   *
   * Material and labour actuals are recorded as quantities and rates, because
   * those split into usage and price variances. These do not: an overhead is
   * a sum of money that was either more or less than the standard allowed, so
   * it is recorded as a sum.
   *
   * Each is optional, and left out means *not recorded* rather than zero. A
   * comparative cost sheet shows no variance on a line it was given no actual
   * for, which is honest; filling it with zero would report a favourable
   * variance equal to the whole standard.
   */
  readonly actualFactoryOverhead?: number;
  readonly actualAdminOverhead?: number;
  readonly actualSellingOverhead?: number;
  readonly actualDistributionOverhead?: number;
  readonly actualDirectExpenses?: number;
  /** Revenue actually earned, which may differ in price or in volume. */
  readonly actualSales?: number;
}

/* ----------------------------------------------------------------- the factory */

export interface Factory {
  readonly id: string;
  readonly name: string;
  readonly materials: readonly Material[];
  readonly departments: readonly Department[];
  readonly workCentres: readonly WorkCentre[];
  readonly products: readonly Product[];
  readonly overheads: readonly OverheadItem[];
  readonly serviceApportionments: readonly ServiceApportionment[];
  /** Administration, selling and distribution overheads for the cost sheet. */
  readonly periodCosts?: {
    readonly officeOverhead?: number;
    readonly sellingOverhead?: number;
    readonly distributionOverhead?: number;
    /** The profit the period is aiming at, for the target-volume calculation. */
    readonly targetProfit?: number;
  };
  readonly stocks?: StockAdjustments;
  readonly actuals?: readonly ActualPeriod[];
}

/* ------------------------------------------------------------------- lookups */

export function materialById(f: Factory, id: string): Material {
  const m = f.materials.find((x) => x.id === id);
  if (!m) throw new Error(`Unknown material: ${id}`);
  return m;
}

export function workCentreById(f: Factory, id: string): WorkCentre {
  const w = f.workCentres.find((x) => x.id === id);
  if (!w) throw new Error(`Unknown work centre: ${id}`);
  return w;
}

export function departmentById(f: Factory, id: string): Department {
  const d = f.departments.find((x) => x.id === id);
  if (!d) throw new Error(`Unknown department: ${id}`);
  return d;
}

export function productById(f: Factory, id: string): Product {
  const p = f.products.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown product: ${id}`);
  return p;
}

export const productionDepartments = (f: Factory): Department[] =>
  f.departments.filter((d) => d.kind === 'production');

export const serviceDepartments = (f: Factory): Department[] =>
  f.departments.filter((d) => d.kind === 'service');
