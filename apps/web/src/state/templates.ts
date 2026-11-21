/**
 * Starting points for a factory of your own, and the import/export format.
 *
 * A blank factory is not an empty object: a usable starting point already has
 * one production department with budgeted hours and one work centre, because
 * without those nothing can be costed and the first thing a new user would
 * meet is a wall of validation errors.
 */

import type { Factory, BomLine, Material, Product, RoutingOp } from '@factoryos/engine';
import { validateFactory } from '@factoryos/engine';

export function emptyFactory(id = 'my-factory', name = 'My Factory'): Factory {
  return {
    id,
    name,
    materials: [{ id: 'MAT-1', name: 'Material 1', unit: 'kg', standardRate: 100 }],
    departments: [
      {
        id: 'DEP-1',
        name: 'Production',
        kind: 'production',
        bases: { floorArea: 1000 },
        labourHours: 1000,
        absorbOn: 'labour-hour',
      },
    ],
    workCentres: [{ id: 'WC-1', name: 'Main line', departmentId: 'DEP-1', labourRate: 100 }],
    overheads: [
      {
        id: 'OH-1',
        name: 'Factory overhead',
        amount: 50_000,
        distribution: { kind: 'allocate', departmentId: 'DEP-1' },
      },
    ],
    serviceApportionments: [],
    products: [
      {
        id: 'PRD-1',
        name: 'Product 1',
        uom: 'piece',
        sellingPrice: 500,
        bom: [{ id: 'BOM-1', materialId: 'MAT-1', standardQty: 1 }],
        routing: [{ id: 'OP-1', workCentreId: 'WC-1', name: 'Operation 1', standardHours: 1 }],
      },
    ],
  };
}

/* ------------------------------------------------------------- row builders */

export function newMaterial(existing: readonly Material[]): Material {
  return {
    id: nextId(existing.map((m) => m.id), 'MAT'),
    name: 'New material',
    unit: 'kg',
    standardRate: 0,
  };
}

export function newBomLine(existing: readonly BomLine[], materialId: string): BomLine {
  return { id: nextId(existing.map((b) => b.id), 'BOM'), materialId, standardQty: 1 };
}

export function newRoutingOp(existing: readonly RoutingOp[], workCentreId: string): RoutingOp {
  return {
    id: nextId(existing.map((r) => r.id), 'OP'),
    workCentreId,
    name: 'New operation',
    standardHours: 1,
  };
}

export function newProduct(existing: readonly Product[]): Product {
  return {
    id: nextId(existing.map((p) => p.id), 'PRD'),
    name: 'New product',
    uom: 'piece',
    sellingPrice: 0,
    bom: [],
    routing: [],
  };
}

function nextId(existing: readonly string[], prefix: string): string {
  let n = existing.length + 1;
  while (existing.includes(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

/* ------------------------------------------------------------ import/export */

export interface FactoryFile {
  readonly format: 'factoryos.factory';
  readonly version: 1;
  readonly exportedAt: string;
  readonly factory: Factory;
}

export function exportFactory(f: Factory): string {
  const file: FactoryFile = {
    format: 'factoryos.factory',
    version: 1,
    exportedAt: new Date().toISOString(),
    factory: f,
  };
  return JSON.stringify(file, null, 2);
}

export interface ImportOutcome {
  readonly ok: boolean;
  readonly factory?: Factory;
  readonly problems: readonly string[];
}

/**
 * Read a factory back in.
 *
 * An imported file is untrusted input: it may be hand-edited, from an older
 * version, or not a factory at all. It is parsed defensively and then run
 * through the same validator the editor uses, so a bad file is reported in
 * the same words as a bad edit rather than crashing a screen later.
 */
export function importFactory(text: string): ImportOutcome {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return { ok: false, problems: [`That is not valid JSON: ${(e as Error).message}`] };
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return { ok: false, problems: ['The file does not contain an object.'] };
  }

  const maybe = parsed as Partial<FactoryFile> & Partial<Factory>;
  // Accept both a wrapped export and a bare factory object.
  const candidate = (maybe.factory ?? parsed) as Partial<Factory>;

  const required: Array<keyof Factory> = [
    'id',
    'name',
    'materials',
    'departments',
    'workCentres',
    'products',
    'overheads',
    'serviceApportionments',
  ];
  const missing = required.filter((k) => candidate[k] === undefined);
  if (missing.length > 0) {
    return {
      ok: false,
      problems: [`The file is missing: ${missing.join(', ')}. It may not be a FactoryOS factory.`],
    };
  }

  const factory = candidate as Factory;
  const result = validateFactory(factory);

  return {
    // Warnings and notices do not block an import; errors do, because an
    // invalid factory would break the screen the user is importing it into.
    ok: result.ok,
    ...(result.ok ? { factory } : {}),
    problems: result.errors.map((e) => e.message),
  };
}

/** Trigger a download without a server. Works in the browser and in Electron. */
export function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* --------------------------------------------------------------- CSV export
 * A cost sheet that cannot leave the tool is of limited use to an accountant,
 * and Excel is where this work usually ends up. */

export function toCsv(rows: ReadonlyArray<ReadonlyArray<string | number>>): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const s = String(cell);
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(','),
    )
    .join('\n');
}

export function downloadCsv(filename: string, rows: ReadonlyArray<ReadonlyArray<string | number>>): void {
  // The BOM makes Excel open UTF-8 correctly, which matters for the rupee sign.
  const blob = new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
