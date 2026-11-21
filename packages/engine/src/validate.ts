/**
 * Input validation.
 *
 * The moment a user can type their own factory in, the engine stops being able
 * to assume its inputs are sane. This module checks a factory before anything
 * is computed and reports what is wrong in the words a cost accountant would
 * use, not as a stack trace.
 *
 * Three severities, and the distinction matters:
 *
 *   error    the engine cannot produce a correct answer. Blocks calculation.
 *   warning  the engine will answer, but the answer is probably not what was
 *            meant -- a department with no hours, a base that sums to zero.
 *   notice   the input is internally inconsistent in a way worth seeing. This
 *            is the one that catches a printed total that does not match its
 *            own parts.
 *
 * That last case is not hypothetical: Module 3 slide 47 prints the total value
 * of machinery as Rs 10,00,000 while the three departments sum to Rs 1,00,000.
 * `crossCheckTotal` exists for exactly that shape of mistake.
 */

import type { Factory } from './model.js';
import { productionDepartments, serviceDepartments } from './model.js';

export type Severity = 'error' | 'warning' | 'notice';

export interface Diagnostic {
  readonly severity: Severity;
  /** A stable code, so the UI can link to the right input field. */
  readonly code: string;
  readonly message: string;
  /** Where the problem is, for the "jump to it" affordance. */
  readonly where?: { readonly kind: string; readonly id: string };
  /** What to do about it, when there is an obvious answer. */
  readonly fix?: string;
}

export interface ValidationResult {
  readonly diagnostics: readonly Diagnostic[];
  readonly errors: readonly Diagnostic[];
  readonly warnings: readonly Diagnostic[];
  readonly notices: readonly Diagnostic[];
  /** True when nothing blocks calculation. Warnings and notices do not block. */
  readonly ok: boolean;
}

/* ------------------------------------------------------------------- checks */

export function validateFactory(f: Factory): ValidationResult {
  const d: Diagnostic[] = [];
  const err = (code: string, message: string, where?: Diagnostic['where'], fix?: string): void => {
    d.push({ severity: 'error', code, message, ...(where ? { where } : {}), ...(fix ? { fix } : {}) });
  };
  const warn = (code: string, message: string, where?: Diagnostic['where'], fix?: string): void => {
    d.push({ severity: 'warning', code, message, ...(where ? { where } : {}), ...(fix ? { fix } : {}) });
  };
  /* ---- unique ids -------------------------------------------------------- */

  const collections: Array<[string, ReadonlyArray<{ id: string; name?: string }>]> = [
    ['material', f.materials],
    ['department', f.departments],
    ['work centre', f.workCentres],
    ['product', f.products],
    ['overhead item', f.overheads],
  ];
  for (const [kind, rows] of collections) {
    const seen = new Set<string>();
    for (const row of rows) {
      if (seen.has(row.id)) {
        err('duplicate-id', `Two ${kind}s share the id "${row.id}". Ids must be unique.`, { kind, id: row.id });
      }
      seen.add(row.id);
      if (row.id.trim() === '') err('empty-id', `A ${kind} has a blank id.`, { kind, id: row.id });
    }
  }

  /* ---- departments ------------------------------------------------------- */

  const production = productionDepartments(f);
  const services = serviceDepartments(f);
  const deptIds = new Set(f.departments.map((x) => x.id));

  if (production.length === 0) {
    err(
      'no-production-department',
      'This factory has no production department, so there is nothing for overheads to be absorbed into.',
      undefined,
      'Mark at least one department as a production department.',
    );
  }

  for (const dept of production) {
    const basis = dept.absorbOn ?? 'labour-hour';
    const hours = basis === 'machine-hour' ? dept.machineHours : dept.labourHours;
    if (hours === undefined) {
      err(
        'missing-activity',
        `${dept.name} absorbs overhead per ${basis === 'machine-hour' ? 'machine' : 'labour'} hour, but has no budgeted hours.`,
        { kind: 'department', id: dept.id },
        `Enter budgeted ${basis === 'machine-hour' ? 'machine' : 'labour'} hours for ${dept.name}.`,
      );
    } else if (hours <= 0) {
      err(
        'zero-activity',
        `${dept.name} has ${hours} budgeted hours, so its absorption rate cannot be computed.`,
        { kind: 'department', id: dept.id },
        'Budgeted hours must be greater than zero.',
      );
    }
  }

  for (const dept of services) {
    const spec = f.serviceApportionments.find((s) => s.serviceDepartmentId === dept.id);
    if (!spec) {
      err(
        'service-not-apportioned',
        `${dept.name} is a service department but nothing says how its cost is passed on, so its overhead would be stranded.`,
        { kind: 'department', id: dept.id },
        `Add a re-apportionment for ${dept.name}.`,
      );
      continue;
    }
    const entries = Object.entries(spec.shares);
    if (entries.length === 0) {
      err('empty-apportionment', `${dept.name}'s re-apportionment has no receiving departments.`, {
        kind: 'department',
        id: dept.id,
      });
    }
    const total = entries.reduce((a, [, v]) => a + v, 0);
    if (total <= 0) {
      err(
        'zero-apportionment',
        `${dept.name}'s re-apportionment shares add up to ${total}, which cannot be split.`,
        { kind: 'department', id: dept.id },
      );
    }
    for (const [to, share] of entries) {
      if (!deptIds.has(to)) {
        err('unknown-receiver', `${dept.name} is re-apportioned to "${to}", which is not a department.`, {
          kind: 'department',
          id: dept.id,
        });
      }
      if (share < 0) {
        err('negative-share', `${dept.name} has a negative share going to "${to}".`, {
          kind: 'department',
          id: dept.id,
        });
      }
      if (to === dept.id) {
        warn(
          'self-apportionment',
          `${dept.name} apportions part of its cost to itself. That share is ignored.`,
          { kind: 'department', id: dept.id },
        );
      }
    }
    if (entries.every(([to]) => services.some((s) => s.id === to))) {
      err(
        'service-loop',
        `${dept.name} passes its cost only to other service departments, so none of it ever reaches production.`,
        { kind: 'department', id: dept.id },
        'At least one service department must send cost to a production department.',
      );
    }
  }

  /* ---- overhead items ----------------------------------------------------- */

  if (f.overheads.length === 0) {
    warn('no-overheads', 'No overhead items are recorded, so every absorption rate will be zero.');
  }

  for (const item of f.overheads) {
    if (item.amount < 0) {
      warn('negative-overhead', `"${item.name}" is a negative amount (${item.amount}).`, {
        kind: 'overhead',
        id: item.id,
      });
    }
    if (item.distribution.kind === 'allocate' && !deptIds.has(item.distribution.departmentId)) {
      err(
        'unknown-allocation',
        `"${item.name}" is allocated to "${item.distribution.departmentId}", which is not a department.`,
        { kind: 'overhead', id: item.id },
      );
    }
    if (item.distribution.kind === 'apportion') {
      const basis = item.distribution.basis;
      const total = f.departments.reduce((a, dept) => a + (dept.bases[basis] ?? 0), 0);
      if (total <= 0) {
        err(
          'empty-basis',
          `"${item.name}" is apportioned on ${basis}, but no department has a ${basis} figure, so it cannot be split.`,
          { kind: 'overhead', id: item.id },
          `Enter ${basis} for the departments this cost should reach.`,
        );
      }
    }
  }

  /* ---- work centres and routings -------------------------------------------- */

  for (const wc of f.workCentres) {
    if (!deptIds.has(wc.departmentId)) {
      err('unknown-department', `Work centre "${wc.name}" names department "${wc.departmentId}", which does not exist.`, {
        kind: 'workCentre',
        id: wc.id,
      });
    } else if (services.some((s) => s.id === wc.departmentId)) {
      err(
        'work-in-service',
        `Work centre "${wc.name}" sits in ${wc.departmentId}, a service department. Service departments do not absorb overhead, so no rate exists for it.`,
        { kind: 'workCentre', id: wc.id },
        'Move the work centre to a production department.',
      );
    }
    if (wc.labourRate < 0) {
      warn('negative-rate', `Work centre "${wc.name}" has a negative labour rate.`, { kind: 'workCentre', id: wc.id });
    }
  }

  /* ---- products, bills of materials and cycles -------------------------------- */

  const materialIds = new Set(f.materials.map((m) => m.id));
  const productIds = new Set(f.products.map((p) => p.id));
  const wcIds = new Set(f.workCentres.map((w) => w.id));

  if (f.products.length === 0) {
    warn('no-products', 'This factory has no products, so there is nothing to cost.');
  }

  for (const p of f.products) {
    if (p.bom.length === 0 && p.routing.length === 0) {
      warn('empty-product', `"${p.name}" has neither a bill of materials nor a routing, so it costs nothing.`, {
        kind: 'product',
        id: p.id,
      });
    }

    for (const line of p.bom) {
      const named = [line.materialId, line.componentProductId].filter((x) => x !== undefined);
      if (named.length === 0) {
        err('bom-line-empty', `A BOM line on "${p.name}" names neither a material nor a sub-assembly.`, {
          kind: 'product',
          id: p.id,
        });
      } else if (named.length > 1) {
        err(
          'bom-line-ambiguous',
          `A BOM line on "${p.name}" names both a material and a sub-assembly. It must name one.`,
          { kind: 'product', id: p.id },
        );
      }
      if (line.materialId !== undefined && !materialIds.has(line.materialId)) {
        err('unknown-material', `"${p.name}" uses material "${line.materialId}", which does not exist.`, {
          kind: 'product',
          id: p.id,
        });
      }
      if (line.componentProductId !== undefined && !productIds.has(line.componentProductId)) {
        err('unknown-component', `"${p.name}" uses sub-assembly "${line.componentProductId}", which does not exist.`, {
          kind: 'product',
          id: p.id,
        });
      }
      if (line.standardQty <= 0) {
        warn(`non-positive-qty`, `A BOM line on "${p.name}" has a quantity of ${line.standardQty}.`, {
          kind: 'product',
          id: p.id,
        });
      }
      const scrap = line.scrapRate ?? 0;
      if (scrap < 0 || scrap >= 1) {
        err(
          'bad-scrap-rate',
          `A BOM line on "${p.name}" has a scrap rate of ${scrap}. It must be at least 0 and below 1.`,
          { kind: 'product', id: p.id },
        );
      } else if (scrap > 0.5) {
        warn(
          'high-scrap-rate',
          `A BOM line on "${p.name}" expects ${(scrap * 100).toFixed(0)}% scrap. Check that is intended.`,
          { kind: 'product', id: p.id },
        );
      }
    }

    for (const op of p.routing) {
      if (!wcIds.has(op.workCentreId)) {
        err('unknown-work-centre', `"${p.name}" is routed through "${op.workCentreId}", which does not exist.`, {
          kind: 'product',
          id: p.id,
        });
      }
      if (op.standardHours < 0) {
        err('negative-hours', `Operation "${op.name}" on "${p.name}" has negative standard hours.`, {
          kind: 'product',
          id: p.id,
        });
      }
    }

    if (p.sellingPrice !== undefined && p.sellingPrice < 0) {
      warn('negative-price', `"${p.name}" has a negative selling price.`, { kind: 'product', id: p.id });
    }
  }

  for (const cycle of findBomCycles(f)) {
    err(
      'bom-cycle',
      `This bill of materials contains itself: ${cycle.join(' → ')}.`,
      { kind: 'product', id: cycle[0] ?? '' },
      'Remove the sub-assembly line that closes the loop.',
    );
  }

  /* ---- actuals -------------------------------------------------------------- */

  for (const period of f.actuals ?? []) {
    if (!productIds.has(period.productId)) {
      err('unknown-actual-product', `Actuals are recorded for "${period.productId}", which is not a product.`);
      continue;
    }
    const prod = f.products.find((p) => p.id === period.productId);
    if (period.actualOutput <= 0) {
      err(
        'zero-output',
        `Actual output is ${period.actualOutput}, so there is no output to flex the standard against.`,
        { kind: 'product', id: period.productId },
      );
    }
    for (const am of period.materials) {
      if (!prod?.bom.some((b) => b.materialId === am.materialId)) {
        err(
          'actual-not-on-bom',
          `Actual usage is recorded for material "${am.materialId}", which is not on the bill of materials for ${prod?.name ?? period.productId}.`,
          { kind: 'product', id: period.productId },
        );
      }
    }
    for (const al of period.labour) {
      if (!wcIds.has(al.workCentreId)) {
        err('actual-unknown-wc', `Actual hours are recorded for work centre "${al.workCentreId}", which does not exist.`);
      }
    }
  }

  /* ---- internal consistency notices ------------------------------------------ */

  for (const n of crossCheckTotals(f)) d.push(n);

  /* ---- result ----------------------------------------------------------------- */

  const errors = d.filter((x) => x.severity === 'error');
  return {
    diagnostics: d,
    errors,
    warnings: d.filter((x) => x.severity === 'warning'),
    notices: d.filter((x) => x.severity === 'notice'),
    ok: errors.length === 0,
  };
}

/* ------------------------------------------------------------- cycle finding */

/** Every cycle in the sub-assembly graph, each as a readable path. */
export function findBomCycles(f: Factory): string[][] {
  const edges = new Map<string, string[]>();
  for (const p of f.products) {
    edges.set(
      p.id,
      p.bom.map((b) => b.componentProductId).filter((x): x is string => x !== undefined),
    );
  }

  const found: string[][] = [];
  const state = new Map<string, 'open' | 'done'>();
  const path: string[] = [];

  const visit = (id: string): void => {
    const s = state.get(id);
    if (s === 'done') return;
    if (s === 'open') {
      const start = path.indexOf(id);
      found.push([...path.slice(start), id]);
      return;
    }
    state.set(id, 'open');
    path.push(id);
    for (const next of edges.get(id) ?? []) visit(next);
    path.pop();
    state.set(id, 'done');
  };

  for (const p of f.products) visit(p.id);
  return found;
}

/* ---------------------------------------------------------- total cross-checks */

/**
 * Compare a stated total against the sum of its parts.
 *
 * `bases` are the figures a user copies off a problem sheet -- floor area,
 * horsepower, machine value -- and a sheet often prints a total alongside them.
 * When a `__total` key is present for a base, we check it, because a total that
 * disagrees with its own column is the single most common transcription error.
 */
export function crossCheckTotals(f: Factory): Diagnostic[] {
  const out: Diagnostic[] = [];
  const bases = new Set<string>();
  for (const dept of f.departments) for (const k of Object.keys(dept.bases)) bases.add(k);

  for (const base of bases) {
    if (base.endsWith('__total')) continue;
    const key = `${base}__total`;
    const stated = f.departments.map((dpt) => dpt.bases[key]).find((v) => v !== undefined);
    if (stated === undefined) continue;

    const summed = f.departments.reduce((a, dpt) => a + (dpt.bases[base] ?? 0), 0);
    if (Math.abs(stated - summed) > 0.005) {
      out.push({
        severity: 'notice',
        code: 'total-mismatch',
        message:
          `The stated total for ${base} is ${stated.toLocaleString('en-IN')}, but the departments add up to ` +
          `${summed.toLocaleString('en-IN')}. Apportionment uses the departmental figures.`,
        fix: 'Check the stated total against the column; one of the two is mistyped.',
      });
    }
  }

  return out;
}

/** Throws on the first error. Used where a caller cannot handle a bad factory. */
export function assertValid(f: Factory): void {
  const r = validateFactory(f);
  if (!r.ok) {
    throw new Error(
      `This factory cannot be costed:\n` + r.errors.map((e) => `  • ${e.message}`).join('\n'),
    );
  }
}
