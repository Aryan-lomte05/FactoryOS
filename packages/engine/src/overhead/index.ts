/**
 * The overhead engine -- Module 3, slides 40 to 48.
 *
 * Sir's five steps, in order:
 *
 *   1. Allocation      a cost that belongs to one department goes straight to it
 *   2. Apportionment   a shared cost is split on a base (floor area, HP, machine value,
 *                      electrical points)
 *   3. Re-apportionment the service departments' costs are passed on to production
 *   4. Absorption rate  departmental overhead / departmental activity hours
 *   5. Overhead/unit    rate x hours the product spends in that department
 *
 * Step 3 is where we go past the slides. Sir re-apportions with a fixed ratio
 * (6:4 on slide 47) because his service department serves only production. When
 * service departments serve each other -- a canteen that feeds maintenance staff
 * while maintenance services the canteen -- no fixed ratio exists, because each
 * department's total depends on the other's. That is a system of simultaneous
 * equations, and `solveReciprocal` solves it.
 */

import type { Department, Factory, OverheadItem, ServiceApportionment } from '../model.js';
import { departmentById, productionDepartments, serviceDepartments } from '../model.js';
import type { Traced } from '../traced.js';
import { calc, leaf, quotient, sum } from '../traced.js';
import { safeDiv } from '../money/index.js';

/* -------------------------------------------------------------- step 1 and 2 */

/** One overhead item, split across the departments it touches. */
export interface PrimaryLine {
  readonly item: OverheadItem;
  /** Department id -> that department's share of this item. */
  readonly byDepartment: ReadonlyMap<string, Traced>;
  /** "Direct Allocation", "Floor Area", "HP of Machines" -- the Remarks column. */
  readonly basisLabel: string;
}

export interface PrimaryDistribution {
  readonly lines: readonly PrimaryLine[];
  /** Department id -> total primary overhead (Sir's "1st Step" row). */
  readonly totals: ReadonlyMap<string, Traced>;
  readonly grandTotal: Traced;
}

function basisLabelOf(item: OverheadItem): string {
  switch (item.distribution.kind) {
    case 'allocate':
      return 'Direct Allocation';
    case 'equally':
      return 'Equally';
    case 'apportion':
      return humanBasis(item.distribution.basis);
  }
}

function humanBasis(key: string): string {
  const known: Record<string, string> = {
    floorArea: 'Floor Area',
    horsePower: 'HP of Machines',
    machineValue: 'Value of Machinery',
    electricalPoints: 'Electrical Points',
    employees: 'Number of Employees',
    labourHours: 'Labour Hours',
    machineHours: 'Machine Hours',
  };
  return known[key] ?? key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
}

/**
 * Steps 1 and 2: every overhead item lands on one or more departments.
 *
 * Apportionment on a base uses only the departments that actually have that
 * base recorded, so a canteen with no machinery takes no depreciation.
 */
export function primaryDistribution(factory: Factory): PrimaryDistribution {
  const lines: PrimaryLine[] = [];

  for (const item of factory.overheads) {
    const byDepartment = new Map<string, Traced>();
    const amount = leaf(item.name, item.amount, 'INR', {
      source: { kind: 'overhead', id: item.id, label: item.name },
      cite: 'M3 s44, s48',
    });

    switch (item.distribution.kind) {
      case 'allocate': {
        const dept = departmentById(factory, item.distribution.departmentId);
        byDepartment.set(
          dept.id,
          calc(`${item.name} → ${dept.name}`, item.amount, 'INR', 'allocated in full', [amount], {
            note: `Belongs wholly to ${dept.name}, so it is allocated, not apportioned.`,
          }),
        );
        break;
      }

      case 'equally': {
        const n = factory.departments.length;
        for (const dept of factory.departments) {
          byDepartment.set(
            dept.id,
            calc(`${item.name} → ${dept.name}`, safeDiv(item.amount, n), 'INR', `${item.name} ÷ ${n} departments`, [amount]),
          );
        }
        break;
      }

      case 'apportion': {
        const basis = item.distribution.basis;
        const eligible = factory.departments.filter((d) => (d.bases[basis] ?? 0) > 0);
        const totalBase = eligible.reduce((a, d) => a + (d.bases[basis] ?? 0), 0);

        for (const dept of eligible) {
          const share = dept.bases[basis] ?? 0;
          const baseLeaf = leaf(`${dept.name} ${humanBasis(basis)}`, share, 'count', {
            source: { kind: 'overhead', id: `${dept.id}.${basis}`, label: `${dept.name} ${humanBasis(basis)}` },
          });
          const totalLeaf = leaf(`Total ${humanBasis(basis)}`, totalBase, 'count');
          byDepartment.set(
            dept.id,
            calc(
              `${item.name} → ${dept.name}`,
              item.amount * safeDiv(share, totalBase),
              'INR',
              `${item.name} × (${share} ÷ ${totalBase})`,
              [amount, baseLeaf, totalLeaf],
              { note: `Apportioned on ${humanBasis(basis)}.` },
            ),
          );
        }
        break;
      }
    }

    lines.push({ item, byDepartment, basisLabel: basisLabelOf(item) });
  }

  const totals = new Map<string, Traced>();
  for (const dept of factory.departments) {
    const parts = lines.map((l) => l.byDepartment.get(dept.id)).filter((x): x is Traced => x !== undefined);
    totals.set(
      dept.id,
      sum(`${dept.name} primary overhead`, 'INR', parts, {
        cite: 'M3 s44/s48 — Total Primary Overheads (1st Step)',
      }),
    );
  }

  const grandTotal = sum('Total primary overhead', 'INR', [...totals.values()]);
  return { lines, totals, grandTotal };
}

/* ------------------------------------------------------------------- step 3 */

export type ReapportionMethod = 'direct' | 'reciprocal';

export interface Reapportionment {
  readonly method: ReapportionMethod;
  /** Production department id -> overhead after service costs are absorbed. */
  readonly totals: ReadonlyMap<string, Traced>;
  /**
   * Service department id -> the total it passed on. Under `reciprocal` this
   * exceeds its primary cost, because it also receives from its peers.
   */
  readonly servicePassedOn: ReadonlyMap<string, Traced>;
  /** True when at least one service department serves another. */
  readonly isReciprocal: boolean;
  /** Human-readable working, shown in the UI's solver panel. */
  readonly workings: readonly string[];
}

function normalise(shares: Readonly<Record<string, number>>): Map<string, number> {
  const total = Object.values(shares).reduce((a, b) => a + b, 0);
  const out = new Map<string, number>();
  for (const [k, v] of Object.entries(shares)) out.set(k, safeDiv(v, total));
  return out;
}

/**
 * Gaussian elimination with partial pivoting. Small, dense, and exact enough:
 * a factory has a handful of service departments, never hundreds.
 */
export function solveLinearSystem(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i] ?? 0]);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(m[r]?.[col] ?? 0) > Math.abs(m[pivot]?.[col] ?? 0)) pivot = r;
    }
    const pr = m[pivot];
    const cr = m[col];
    if (!pr || !cr) throw new Error('Malformed system');
    if (pivot !== col) {
      m[pivot] = cr;
      m[col] = pr;
    }
    const row = m[col];
    if (!row) throw new Error('Malformed system');
    const head = row[col] ?? 0;
    if (Math.abs(head) < 1e-12) {
      throw new Error('Service department apportionment is singular: these shares cannot be solved.');
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const target = m[r];
      if (!target) continue;
      const factor = (target[col] ?? 0) / head;
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) target[c] = (target[c] ?? 0) - factor * (row[c] ?? 0);
    }
  }

  return Array.from({ length: n }, (_, i) => {
    const row = m[i];
    if (!row) return 0;
    return (row[n] ?? 0) / (row[i] ?? 1);
  });
}

/**
 * Step 3. Pass the service departments' costs on to production.
 *
 * Under `reciprocal`, if service department j sends share s(j->i) to service
 * department i, then each service department's distributable total T satisfies
 *
 *     T_i = P_i + sum over j of  s(j->i) * T_j
 *
 * which rearranges to the linear system  (I - S^T) T = P  and is solved exactly.
 * When no service department serves another, S^T is zero and T = P, which is
 * precisely Sir's ratio method -- so one algorithm covers both, and the simple
 * case is not approximated.
 */
export function reapportion(
  factory: Factory,
  primary: PrimaryDistribution,
  method: ReapportionMethod = 'reciprocal',
): Reapportionment {
  const services = serviceDepartments(factory);
  const production = productionDepartments(factory);
  const workings: string[] = [];

  const apportionmentOf = (deptId: string): ServiceApportionment | undefined =>
    factory.serviceApportionments.find((s) => s.serviceDepartmentId === deptId);

  const serviceIds = services.map((s) => s.id);
  const serviceIndex = new Map(serviceIds.map((id, i) => [id, i]));

  // Normalised share matrix, optionally with service-to-service links removed.
  const shareOf = new Map<string, Map<string, number>>();
  let isReciprocal = false;
  for (const svc of services) {
    const spec = apportionmentOf(svc.id);
    if (!spec) {
      shareOf.set(svc.id, new Map());
      continue;
    }
    const touchesService = Object.keys(spec.shares).some((k) => serviceIndex.has(k) && k !== svc.id);
    if (touchesService) isReciprocal = true;

    const raw =
      method === 'direct'
        ? Object.fromEntries(Object.entries(spec.shares).filter(([k]) => !serviceIndex.has(k)))
        : spec.shares;
    shareOf.set(svc.id, normalise(raw));
  }

  // Solve for each service department's distributable total.
  const n = services.length;
  const primaryVec = services.map((s) => primary.totals.get(s.id)?.value ?? 0);
  let distributable: number[];

  if (n === 0) {
    distributable = [];
  } else if (!isReciprocal || method === 'direct') {
    distributable = primaryVec;
    if (n > 0) {
      workings.push(
        `No service department serves another, so each one distributes exactly its primary cost (Sir's ratio method, M3 s45/s48).`,
      );
    }
  } else {
    // (I - S^T) T = P
    const a: number[][] = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) => {
        const from = services[j];
        const to = services[i];
        if (!from || !to) return 0;
        const self = i === j ? 1 : 0;
        const s = i === j ? 0 : (shareOf.get(from.id)?.get(to.id) ?? 0);
        return self - s;
      }),
    );
    distributable = solveLinearSystem(a, primaryVec);
    workings.push('Service departments serve each other, so their totals are interdependent.');
    services.forEach((svc, i) => {
      const terms = services
        .filter((_, j) => j !== i)
        .map((other) => {
          const s = shareOf.get(other.id)?.get(svc.id) ?? 0;
          return s > 0 ? `${(s * 100).toFixed(1)}% of ${other.name}` : null;
        })
        .filter((x): x is string => x !== null);
      workings.push(
        `${svc.name} = ${primaryVec[i]?.toFixed(2) ?? 0}${terms.length ? ' + ' + terms.join(' + ') : ''}`,
      );
    });
    workings.push('Solved as simultaneous equations:');
    services.forEach((svc, i) => {
      workings.push(`  ${svc.name} total to distribute = ${(distributable[i] ?? 0).toFixed(2)}`);
    });
  }

  const servicePassedOn = new Map<string, Traced>();
  services.forEach((svc, i) => {
    const p = primary.totals.get(svc.id);
    const value = distributable[i] ?? 0;
    servicePassedOn.set(
      svc.id,
      calc(
        `${svc.name} cost distributed`,
        value,
        'INR',
        isReciprocal && method === 'reciprocal'
          ? 'primary cost + share received from other service departments'
          : 'its own primary cost',
        p ? [p] : [],
        { cite: 'M3 s45/s48 — re-apportionment (2nd Step)' },
      ),
    );
  });

  // Each production department: its primary cost plus every service share.
  const totals = new Map<string, Traced>();
  for (const dept of production) {
    const parts: Traced[] = [];
    const own = primary.totals.get(dept.id);
    if (own) parts.push(own);

    services.forEach((svc, i) => {
      const share = shareOf.get(svc.id)?.get(dept.id) ?? 0;
      if (share <= 0) return;
      const pool = distributable[i] ?? 0;
      const passed = servicePassedOn.get(svc.id);
      parts.push(
        calc(
          `from ${svc.name}`,
          pool * share,
          'INR',
          `${svc.name} total × ${(share * 100).toFixed(2)}%`,
          passed ? [passed] : [],
        ),
      );
    });

    totals.set(
      dept.id,
      sum(`${dept.name} overhead`, 'INR', parts, {
        cite: 'M3 s45/s48 — Final Allocated & Apportioned Overheads (3rd Step)',
      }),
    );
  }

  return { method, totals, servicePassedOn, isReciprocal, workings };
}

/* ------------------------------------------------------------------- step 4 */

export interface AbsorptionRate {
  readonly department: Department;
  readonly overhead: Traced;
  readonly activity: Traced;
  /** Overhead absorption rate, per labour hour or per machine hour. */
  readonly rate: Traced;
  readonly basis: 'labour-hour' | 'machine-hour';
}

export function absorptionRates(factory: Factory, re: Reapportionment): Map<string, AbsorptionRate> {
  const out = new Map<string, AbsorptionRate>();

  for (const dept of productionDepartments(factory)) {
    const basis = dept.absorbOn ?? 'labour-hour';
    const hours = basis === 'machine-hour' ? (dept.machineHours ?? 0) : (dept.labourHours ?? 0);
    const overhead = re.totals.get(dept.id) ?? leaf(`${dept.name} overhead`, 0, 'INR');
    const activity = leaf(
      basis === 'machine-hour' ? `${dept.name} machine hours` : `${dept.name} labour hours`,
      hours,
      'hours',
      { source: { kind: 'overhead', id: `${dept.id}.hours`, label: `${dept.name} budgeted hours` } },
    );
    const rate = quotient(`${dept.name} absorption rate`, 'INR/hour', overhead, activity, {
      cite: 'M3 s45/s48 — Overhead Absorption Rate (4th Step)',
      note: `Overhead absorbed per ${basis === 'machine-hour' ? 'machine' : 'labour'} hour in ${dept.name}.`,
    });
    out.set(dept.id, { department: dept, overhead, activity, rate, basis });
  }

  return out;
}

/* --------------------------------------------------------------- all together */

export interface OverheadResult {
  readonly primary: PrimaryDistribution;
  readonly reapportionment: Reapportionment;
  readonly rates: ReadonlyMap<string, AbsorptionRate>;
}

/** Steps 1 to 4. Step 5 happens in the standard cost engine, per product. */
export function runOverheads(factory: Factory, method: ReapportionMethod = 'reciprocal'): OverheadResult {
  const primary = primaryDistribution(factory);
  const reapportionment = reapportion(factory, primary, method);
  const rates = absorptionRates(factory, reapportionment);
  return { primary, reapportionment, rates };
}

/** The absorption rate a work centre inherits from its department. */
export function rateForDepartment(result: OverheadResult, departmentId: string): Traced {
  const r = result.rates.get(departmentId);
  if (!r) throw new Error(`No absorption rate for department ${departmentId}: is it a production department?`);
  return r.rate;
}
