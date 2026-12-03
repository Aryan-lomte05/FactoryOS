/**
 * Product master: the bill of materials and the routing.
 *
 * This is where a custom problem is typed in, so it is a real editor and not a
 * viewer with sample data. Every cell commits on blur, the standard cost at
 * the top recomputes on every commit, and the overhead column is read-only by
 * design -- that rate comes from the overhead engine and typing it here would
 * break the one claim the project rests on.
 */

import { useState, type ReactElement } from 'react';
import { Plus, Trash2, CornerDownRight } from 'lucide-react';
import type { BomLine, Factory, MeasureUnit, Product, RoutingOp } from '@factoryos/engine';
import { explodeBom, formatINR } from '@factoryos/engine';
import { Figure } from '../components/Figure';
import {
  Button,
  Diagnostics,
  Empty,
  ErrorNote,
  NumberInput,
  Panel,
  Pill,
  Section,
  Select,
  Stat,
  StatRow,
  TextInput,
} from '../components/ui';
import { useStore } from '../state/store';
import { newBomLine, newMaterial, newProduct, newRoutingOp } from '../state/templates';
import { useDiagnostics, useFactory, useStandardCost } from '../state/derive';
import { countOf, useBasis } from '../state/basis';
import { BasisToggle } from '../components/BasisToggle';

const UNITS: ReadonlyArray<{ value: MeasureUnit; label: string }> = [
  { value: 'kg', label: 'kg' },
  { value: 'litre', label: 'litre' },
  { value: 'metre', label: 'metre' },
  { value: 'pack', label: 'pack' },
  { value: 'piece', label: 'piece' },
  { value: 'unit', label: 'unit' },
];

export function ProductMaster(): ReactElement {
  const factory = useFactory();
  const update = useStore((s) => s.updateFactory);
  const activeProductId = useStore((s) => s.activeProductId);
  const setActiveProduct = useStore((s) => s.setActiveProduct);
  const diagnostics = useDiagnostics();
  const sc = useStandardCost(activeProductId);
  const [showMaterials, setShowMaterials] = useState(false);
  const basis = useBasis(activeProductId);

  if (!factory) return <Empty>No factory selected.</Empty>;

  const product = factory.products.find((p) => p.id === activeProductId) ?? factory.products[0];

  /* Costs follow the basis; the recipe itself (quantities, hours, rates) is
   * always per unit, because that is what is typed in. */
  const at = <T extends Parameters<typeof Figure>[0]['of']>(t: T): T => (basis ? (basis.scale(t) as T) : t);
  const per = basis?.perUnit ?? true;
  const costHead = (name: string): string => (per ? `${name} / unit` : `${name} × ${countOf(basis?.units ?? 1)}`);

  /* ---- editing helpers: every one returns a new factory ----------------- */

  const editProduct = (fn: (p: Product) => Product): void => {
    if (!product) return;
    update((f) => ({
      ...f,
      products: f.products.map((p) => (p.id === product.id ? fn(p) : p)),
    }));
  };

  const editBomLine = (lineId: string, fn: (l: BomLine) => BomLine): void =>
    editProduct((p) => ({
      ...p,
      bom: p.bom.map((l) => (l.id === lineId ? fn(l) : l)),
    }));

  const editRoutingOp = (opId: string, fn: (o: RoutingOp) => RoutingOp): void =>
    editProduct((p) => ({
      ...p,
      routing: p.routing.map((o) => (o.id === opId ? fn(o) : o)),
    }));

  const materialOptions = factory.materials.map((m) => ({
    value: m.id,
    label: m.name,
  }));
  const subAssemblyOptions = factory.products
    .filter((p) => p.id !== product?.id)
    .map((p) => ({ value: p.id, label: `${p.name} (sub-assembly)` }));
  const componentOptions = [...materialOptions, ...subAssemblyOptions];
  const workCentreOptions = factory.workCentres.map((w) => ({
    value: w.id,
    label: w.name,
  }));

  return (
    <div className="screen">
      <Section
        title="Product master"
        lede={
          <>
            What the product is made of, and what is done to it. Everything downstream (the cost
            sheet, the break-even point, every variance) is derived from these two tables.
          </>
        }
        basis={
          basis ? (
            <BasisToggle
              options={basis.options}
              value={basis.basis}
              caption={
                per
                  ? `${product?.name ?? ''}: costs for one ${product?.uom ?? 'unit'}`
                  : `${product?.name ?? ''}: costs for ${basis.suffix}`
              }
            />
          ) : undefined
        }
        actions={
          <>
            <Select
              value={product?.id ?? ''}
              options={factory.products.map((p) => ({
                value: p.id,
                label: p.name,
              }))}
              onChange={setActiveProduct}
              ariaLabel="Product"
              width={190}
            />
            <Button
              onClick={() => {
                const p = newProduct(factory.products);
                update((f: Factory) => ({
                  ...f,
                  products: [...f.products, p],
                }));
                setActiveProduct(p.id);
              }}
            >
              <Plus size={14} /> Product
            </Button>
            <Button onClick={() => setShowMaterials((v) => !v)}>
              {showMaterials ? 'Hide' : 'Edit'} materials
            </Button>
          </>
        }
      />

      <Diagnostics result={diagnostics} />

      {/* ---- the answer, first --------------------------------------------- */}

      {sc.error ? (
        <Panel title="Standard cost">
          <ErrorNote>{sc.error}</ErrorNote>
        </Panel>
      ) : sc.value ? (
        <StatRow>
          <Stat label="Direct material" hint={per ? undefined : `${formatINR(sc.value.materialCost.value)} a unit`}>
            <Figure of={at(sc.value.materialCost)} size="lg" />
          </Stat>
          <Stat label="Direct labour" hint={per ? undefined : `${formatINR(sc.value.labourCost.value)} a unit`}>
            <Figure of={at(sc.value.labourCost)} size="lg" />
          </Stat>
          <Stat
            label="Manufacturing overhead"
            hint={per ? 'Absorbed, not entered' : `${formatINR(sc.value.overheadCost.value)} a unit, absorbed`}
          >
            <Figure of={at(sc.value.overheadCost)} size="lg" />
          </Stat>
          <Stat
            label={per ? 'Standard cost per unit' : `Standard cost, ${basis?.suffix}`}
            tone="ingot"
            hint={
              per
                ? `${sc.value.totalHours.value} standard hours`
                : `${formatINR(sc.value.standardCost.value)} a unit · ${countOf(sc.value.totalHours.value * (basis?.units ?? 1))} standard hours`
            }
          >
            <Figure of={at(sc.value.standardCost)} size="lg" tone="ingot" />
          </Stat>
        </StatRow>
      ) : null}

      {/* ---- materials library ---------------------------------------------- */}

      {showMaterials ? (
        <Panel
          title="Materials"
          subtitle="The rates every bill of materials draws on. Change one here and every product using it moves."
          flush
          className="mt"
          actions={
            <Button
              size="sm"
              onClick={() =>
                update((f) => ({
                  ...f,
                  materials: [...f.materials, newMaterial(f.materials)],
                }))
              }
            >
              <Plus size={13} /> Material
            </Button>
          }
        >
          <div className="scroll-x">
            <table className="dtable">
              <thead>
                <tr>
                  <th style={{ width: 110 }}>Code</th>
                  <th>Description</th>
                  <th style={{ width: 100 }}>UOM</th>
                  <th className="num" style={{ width: 140 }}>
                    Standard rate
                  </th>
                  <th style={{ width: 44 }} />
                </tr>
              </thead>
              <tbody>
                {factory.materials.map((m) => (
                  <tr key={m.id}>
                    <td className="cell-code">
                      {m.id}
                    </td>
                    <td>
                      <TextInput
                        value={m.name}
                        ariaLabel="Material name"
                        onCommit={(name) =>
                          update((f) => ({
                            ...f,
                            materials: f.materials.map((x) => (x.id === m.id ? { ...x, name } : x)),
                          }))
                        }
                      />
                    </td>
                    <td>
                      <Select
                        value={m.unit}
                        options={UNITS}
                        ariaLabel="Unit of measure"
                        onChange={(unit) =>
                          update((f) => ({
                            ...f,
                            materials: f.materials.map((x) => (x.id === m.id ? { ...x, unit } : x)),
                          }))
                        }
                      />
                    </td>
                    <td className="num">
                      <NumberInput
                        value={m.standardRate}
                        min={0}
                        suffix="&#8377;"
                        ariaLabel="Standard rate"
                        onCommit={(standardRate) =>
                          update((f) => ({
                            ...f,
                            materials: f.materials.map((x) => (x.id === m.id ? { ...x, standardRate } : x)),
                          }))
                        }
                      />
                    </td>
                    <td>
                      <Button
                        size="sm"
                        variant="quiet"
                        title="Remove material"
                        onClick={() =>
                          update((f) => ({
                            ...f,
                            materials: f.materials.filter((x) => x.id !== m.id),
                          }))
                        }
                      >
                        <Trash2 size={13} />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : null}

      {!product ? (
        <Empty>This factory has no products yet. Add one to begin.</Empty>
      ) : (
        <>
          {/* ---- product identity -------------------------------------------- */}

          <Panel title="Product" className="mt">
            <div className="pm-identity">
              <label className="pm-field">
                <span className="label">Name</span>
                <TextInput value={product.name} onCommit={(name) => editProduct((p) => ({ ...p, name }))} />
              </label>
              <label className="pm-field">
                <span className="label">Unit of measure</span>
                <Select
                  value={product.uom}
                  options={UNITS}
                  onChange={(uom) => editProduct((p) => ({ ...p, uom }))}
                />
              </label>
              <label className="pm-field">
                <span className="label">Selling price</span>
                <NumberInput
                  value={product.sellingPrice ?? 0}
                  min={0}
                  suffix="&#8377;"
                  onCommit={(sellingPrice) => editProduct((p) => ({ ...p, sellingPrice }))}
                />
              </label>
            </div>
          </Panel>

          {/* ---- bill of materials -------------------------------------------- */}

          <Panel
            title="Bill of materials"
            subtitle="A line may name a bought-in material or a sub-assembly this plant makes itself. Scrap grosses the quantity up, because the loss falls on what is issued."
            flush
            className="mt"
            collapsible
            persistKey="pm-bom"
            summary={`${product.bom.length} lines${sc.value ? ` · ${formatINR(sc.value.materialCost.value)}` : ''}`}
            actions={
              <Button
                size="sm"
                disabled={componentOptions.length === 0}
                onClick={() =>
                  editProduct((p) => ({
                    ...p,
                    bom: [...p.bom, newBomLine(p.bom, factory.materials[0]?.id ?? '')],
                  }))
                }
              >
                <Plus size={13} /> Line
              </Button>
            }
          >
            {product.bom.length === 0 ? (
              <Empty>No materials yet.</Empty>
            ) : (
              <div className="scroll-x">
                <table className="dtable">
                  <thead>
                    <tr>
                      <th>Component</th>
                      <th className="num" style={{ width: 110 }}>
                        Qty / unit
                      </th>
                      <th className="num" style={{ width: 100 }}>
                        Scrap
                      </th>
                      <th className="num" style={{ width: 110 }}>
                        Issued
                      </th>
                      <th className="num" style={{ width: 120 }}>
                        Rate
                      </th>
                      <th className="num" style={{ width: 130 }}>
                        {costHead('Cost')}
                      </th>
                      <th style={{ width: 44 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {product.bom.map((line) => {
                      const costed = sc.value?.materialLines.find((l) => l.bomLineId === line.id);
                      const selected = line.componentProductId ?? line.materialId ?? '';
                      return (
                        <tr key={line.id}>
                          <td>
                            <div className="pm-comp">
                              {line.componentProductId ? (
                                <CornerDownRight size={13} className="pm-sub-icon" aria-hidden="true" />
                              ) : null}
                              <Select
                                value={selected}
                                options={componentOptions}
                                ariaLabel="Component"
                                onChange={(value) =>
                                  editBomLine(line.id, (l) => {
                                    const isProduct = factory.products.some((p) => p.id === value);
                                    const base = {
                                      id: l.id,
                                      standardQty: l.standardQty,
                                    };
                                    return isProduct
                                      ? { ...base, componentProductId: value, ...(l.scrapRate !== undefined ? { scrapRate: l.scrapRate } : {}) }
                                      : { ...base, materialId: value, ...(l.scrapRate !== undefined ? { scrapRate: l.scrapRate } : {}) };
                                  })
                                }
                              />
                              {line.componentProductId ? <Pill tone="cost">made here</Pill> : null}
                            </div>
                          </td>
                          <td className="num">
                            <NumberInput
                              value={line.standardQty}
                              min={0}
                              ariaLabel="Standard quantity"
                              onCommit={(standardQty) =>
                                editBomLine(line.id, (l) => ({
                                  ...l,
                                  standardQty,
                                }))
                              }
                            />
                          </td>
                          <td className="num">
                            <NumberInput
                              value={(line.scrapRate ?? 0) * 100}
                              min={0}
                              suffix="%"
                              ariaLabel="Scrap rate"
                              onCommit={(pct) =>
                                editBomLine(line.id, (l) => ({
                                  ...l,
                                  scrapRate: Math.min(99.9, pct) / 100,
                                }))
                              }
                            />
                          </td>
                          <td className="num cell-dim">
                            {costed ? costed.grossQty.value.toFixed(4).replace(/\.?0+$/, '') : 'nil'}
                          </td>
                          <td className="num">{costed ? <Figure of={costed.rate} size="sm" /> : 'nil'}</td>
                          <td className="num">
                            {costed ? <Figure of={at(costed.cost)} size="sm" tone="cost" /> : 'nil'}
                          </td>
                          <td>
                            <Button
                              size="sm"
                              variant="quiet"
                              title="Remove line"
                              onClick={() =>
                                editProduct((p) => ({
                                  ...p,
                                  bom: p.bom.filter((l) => l.id !== line.id),
                                }))
                              }
                            >
                              <Trash2 size={13} />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                    {sc.value ? (
                      <tr className="subtotal">
                        <td colSpan={5}>Direct material</td>
                        <td className="num">
                          <Figure of={at(sc.value.materialCost)} tone="cost" />
                        </td>
                        <td />
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          {/* ---- routing ------------------------------------------------------- */}

          <Panel
            title="Routing"
            subtitle="Each operation picks up its department's overhead absorption rate. That column is deliberately not editable: it is computed by the overhead engine."
            flush
            className="mt"
            collapsible
            persistKey="pm-routing"
            summary={`${product.routing.length} operations${sc.value ? ` · ${formatINR(sc.value.standardCost.value)} per ${product.uom}` : ''}`}
            actions={
              <Button
                size="sm"
                disabled={workCentreOptions.length === 0}
                onClick={() =>
                  editProduct((p) => ({
                    ...p,
                    routing: [...p.routing, newRoutingOp(p.routing, factory.workCentres[0]?.id ?? '')],
                  }))
                }
              >
                <Plus size={13} /> Operation
              </Button>
            }
          >
            {product.routing.length === 0 ? (
              <Empty>No operations yet.</Empty>
            ) : (
              <div className="scroll-x">
                <table className="dtable">
                  <thead>
                    <tr>
                      <th style={{ width: 60 }}>Step</th>
                      <th>Operation</th>
                      <th style={{ width: 160 }}>Work centre</th>
                      <th className="num" style={{ width: 100 }}>
                        Hours / unit
                      </th>
                      <th className="num" style={{ width: 120 }}>
                        Labour rate
                      </th>
                      <th className="num" style={{ width: 120 }}>
                        {costHead('Labour')}
                      </th>
                      <th className="num" style={{ width: 120 }}>
                        OH rate
                      </th>
                      <th className="num" style={{ width: 120 }}>
                        {costHead('Overhead')}
                      </th>
                      <th style={{ width: 44 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {product.routing.map((op, i) => {
                      const costed = sc.value?.operations.find((o) => o.routingOpId === op.id);
                      return (
                        <tr key={op.id}>
                          <td className="cell-code">
                            {String(i + 1).padStart(2, '0')}
                          </td>
                          <td>
                            <TextInput
                              value={op.name}
                              ariaLabel="Operation name"
                              onCommit={(name) => editRoutingOp(op.id, (o) => ({ ...o, name }))}
                            />
                          </td>
                          <td>
                            <Select
                              value={op.workCentreId}
                              options={workCentreOptions}
                              ariaLabel="Work centre"
                              onChange={(workCentreId) =>
                                editRoutingOp(op.id, (o) => ({
                                  ...o,
                                  workCentreId,
                                }))
                              }
                            />
                          </td>
                          <td className="num">
                            <NumberInput
                              value={op.standardHours}
                              min={0}
                              suffix="h"
                              ariaLabel="Standard hours"
                              onCommit={(standardHours) =>
                                editRoutingOp(op.id, (o) => ({
                                  ...o,
                                  standardHours,
                                }))
                              }
                            />
                          </td>
                          <td className="num">{costed ? <Figure of={costed.labourRate} size="sm" /> : 'nil'}</td>
                          <td className="num">{costed ? <Figure of={at(costed.labourCost)} size="sm" /> : 'nil'}</td>
                          <td className="num" title="Computed by the overhead engine">
                            {costed ? <Figure of={costed.overheadRate} size="sm" tone="cost" /> : 'nil'}
                          </td>
                          <td className="num">{costed ? <Figure of={at(costed.overheadCost)} size="sm" /> : 'nil'}</td>
                          <td>
                            <Button
                              size="sm"
                              variant="quiet"
                              title="Remove operation"
                              onClick={() =>
                                editProduct((p) => ({
                                  ...p,
                                  routing: p.routing.filter((o) => o.id !== op.id),
                                }))
                              }
                            >
                              <Trash2 size={13} />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                    {sc.value ? (
                      <>
                        <tr className="subtotal">
                          <td colSpan={5}>Totals</td>
                          <td className="num">
                            <Figure of={at(sc.value.labourCost)} />
                          </td>
                          <td />
                          <td className="num">
                            <Figure of={at(sc.value.overheadCost)} />
                          </td>
                          <td />
                        </tr>
                        <tr className="grand">
                          <td colSpan={7}>
                            {per ? `Standard cost per ${product.uom}` : `Standard cost, ${basis?.suffix}`}
                            {sc.value.bomDepth > 1 ? <Pill tone="info">{sc.value.bomDepth}-level BOM</Pill> : null}
                          </td>
                          <td className="num" colSpan={2}>
                            <Figure of={at(sc.value.standardCost)} size="lg" tone="ingot" />
                          </td>
                        </tr>
                      </>
                    ) : null}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          {sc.value && sc.value.bomDepth > 1 ? (
            <Panel
              title="Exploded bill of materials"
              subtitle="Every purchased material beneath this product, however deep, with the quantity per finished unit. This is the buyer's list."
              flush
              className="mt"
              collapsible
              defaultOpen={false}
              persistKey="pm-exploded"
              summary={`${sc.value.bomDepth}-level BOM`}
            >
              <table className="dtable">
                <thead>
                  <tr>
                    <th>Material</th>
                    <th>Reached through</th>
                    <th className="num">Qty per unit</th>
                    <th className="num">{costHead('Cost')}</th>
                  </tr>
                </thead>
                <tbody>
                  {explodeBom(sc.value).map((l) => (
                    <tr key={l.materialName}>
                      <td>{l.materialName}</td>
                      <td className="cell-dim">
                        {l.via.length > 0 ? l.via.join(' → ') : 'direct'}
                      </td>
                      <td className="num">{l.qtyPerUnit}</td>
                      <td className="num">{formatINR(l.costPerUnit * (basis?.units ?? 1))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          ) : null}
        </>
      )}
    </div>
  );
}
