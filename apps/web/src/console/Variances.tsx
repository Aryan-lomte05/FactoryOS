/**
 * Variance forensics -- Module 5, slides 29 to 34.
 *
 * Sir computes four variances. This screen does the same arithmetic but
 * arranges it as an investigation: the net gap first, then the causes ranked
 * worst-adverse-first, each one opening into the figures behind it and the
 * corrective actions from slides 32 and 34.
 *
 * The standard being compared against is the one the product master produced,
 * flexed to the output actually achieved -- so a factory that simply made
 * fewer units does not appear efficient.
 */

import { useState, type ReactElement } from 'react';
import { ChevronRight, Plus, Trash2 } from 'lucide-react';
import {
  formatINR,
  varianceReport,
  type ActualPeriod,
  type Traced,
  type Variance,
  type VarianceReport,
} from '@factoryos/engine';
import { Figure } from '../components/Figure';
import { Button, Empty, ErrorNote, NumberInput, Panel, Pill, Section, Select, Stat, StatRow } from '../components/ui';
import { plain } from '../components/text';
import { useStore } from '../state/store';
import { useFactory } from '../state/derive';
import { perUnitFigure, useBasis, type Basis } from '../state/basis';
import { BasisToggle } from '../components/BasisToggle';

/** A variance exists only at the output actually produced: read it per unit, or in total. */
const VARIANCE_BASES: readonly Basis[] = ['unit', 'actual'];

export function Variances(): ReactElement {
  const factory = useFactory();
  const update = useStore((s) => s.updateFactory);
  const activeProductId = useStore((s) => s.activeProductId);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const basis = useBasis(activeProductId, {
    allow: VARIANCE_BASES,
    fallback: 'actual',
  });

  if (!factory) return <Empty>No factory selected.</Empty>;

  const period = (factory.actuals ?? []).find((a) => a.productId === activeProductId);
  const product = factory.products.find((p) => p.id === activeProductId);

  let report: VarianceReport | undefined;
  let error: string | undefined;
  if (period) {
    try {
      report = varianceReport(factory, period);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  const editPeriod = (fn: (a: ActualPeriod) => ActualPeriod): void =>
    update((f) => ({
      ...f,
      actuals: (f.actuals ?? []).map((a) => (a.productId === activeProductId ? fn(a) : a)),
    }));

  const createPeriod = (): void => {
    if (!product) return;
    update((f) => ({
      ...f,
      actuals: [
        ...(f.actuals ?? []),
        {
          productId: product.id,
          actualOutput: 1,
          materials: product.bom
            .filter((b) => b.materialId !== undefined)
            .map((b) => {
              const m = f.materials.find((x) => x.id === b.materialId);
              return {
                materialId: b.materialId as string,
                actualQty: b.standardQty,
                actualRate: m?.standardRate ?? 0,
              };
            }),
          labour: [...new Set(product.routing.map((o) => o.workCentreId))].map((wcId) => {
            const wc = f.workCentres.find((w) => w.id === wcId);
            return {
              workCentreId: wcId,
              actualHours: product.routing
                .filter((o) => o.workCentreId === wcId)
                .reduce((a, o) => a + o.standardHours, 0),
              actualRate: wc?.labourRate ?? 0,
            };
          }),
        },
      ],
    }));
  };

  const worst = report?.ranked.find((v) => v.verdict === 'A');
  const perUnit = basis?.perUnit ?? false;
  const output = report?.actualOutput ?? 0;
  const show = (t: Traced): Traced => (perUnit && output > 0 ? perUnitFigure(t, output) : t);
  const each = perUnit ? ' per unit' : '';
  const maxMagnitude = Math.max(...(report?.ranked.map((v) => v.figure.value) ?? [1]), 1);

  return (
    <div className="screen">
      <Section
        title="Variances"
        lede={
          <>
            Standard cost is only useful once something is compared against it. Each variance names one
            cause: a rate paid, or a quantity used. Adverse means it cost more than standard.
          </>
        }
        actions={
          !period && product ? <Button variant="primary" onClick={createPeriod}>Record actuals</Button> : null
        }
        basis={
          basis && product ? (
            <BasisToggle
              options={basis.options}
              value={basis.basis}
              caption={
                report
                  ? perUnit
                    ? `${product.name}: each variance divided by the ${output.toLocaleString('en-IN')} units produced`
                    : `${product.name}: variances on the ${output.toLocaleString('en-IN')} units produced`
                  : `${product.name}: no actuals recorded yet`
              }
            />
          ) : undefined
        }
      />

      {!product ? (
        <Empty>Select a product first.</Empty>
      ) : !period ? (
        <Empty>
          No actual results recorded for {product.name}. Record them to see where the money went.
        </Empty>
      ) : error ? (
        <Panel title="Variance report">
          <ErrorNote>{error}</ErrorNote>
        </Panel>
      ) : report ? (
        <>
          <StatRow>
            <Stat label={`Total adverse${each}`} tone="adv">
              <Figure of={show(report.totalAdverse)} size="lg" />
            </Stat>
            <Stat label={`Total favourable${each}`} tone="fav">
              <Figure of={show(report.totalFavourable)} size="lg" />
            </Stat>
            <Stat
              label={`Net variance${each}`}
              tone={report.netVariance.verdict === 'A' ? 'adv' : 'fav'}
              hint={
                perUnit
                  ? `${formatINR(report.netVariance.value)} on ${report.actualOutput.toLocaleString('en-IN')} units of ${report.productName}`
                  : `on ${report.actualOutput.toLocaleString('en-IN')} units of ${report.productName}`
              }
            >
              <Figure of={show(report.netVariance)} size="lg" />
            </Stat>
            <Stat label="Largest single cause" hint={worst?.subject}>
              <span className="var-worst">
                {worst ? `${worst.label.split('—')[0]?.trim()}: ${formatINR(show(worst.figure).value)}${each}` : 'none'}
              </span>
            </Stat>
          </StatRow>

          {/* ---- the ranked causes --------------------------------------- */}

          <Panel
            title="Causes, worst first"
            subtitle="The order a plant manager wants to read: the biggest adverse gap at the top. Click one to see the figures and what to do about it."
            flush
            className="mt"
          >
            {report.ranked.map((v) => (
              <VarianceRow
                key={v.label}
                v={v}
                show={show}
                max={maxMagnitude}
                open={openKey === v.label}
                onToggle={() => setOpenKey(openKey === v.label ? null : v.label)}
              />
            ))}
          </Panel>

          {/* ---- the actuals ---------------------------------------------- */}

          <div className="grid-2 mt">
            <Panel
              title="Actual materials"
              subtitle="What was really bought and used. The standard is flexed to the output below."
              flush
              collapsible
              persistKey="var-materials"
              summary={`${period.materials.length} materials`}
            >
              <table className="dtable">
                <thead>
                  <tr>
                    <th>Material</th>
                    <th className="num">Actual qty</th>
                    <th className="num">Actual rate</th>
                    <th style={{ width: 44 }} />
                  </tr>
                </thead>
                <tbody>
                  {period.materials.map((m) => {
                    const material = factory.materials.find((x) => x.id === m.materialId);
                    return (
                      <tr key={m.materialId}>
                        <td>{material?.name ?? m.materialId}</td>
                        <td className="num">
                          <NumberInput
                            value={m.actualQty}
                            min={0}
                            ariaLabel="Actual quantity"
                            onCommit={(actualQty) =>
                              editPeriod((a) => ({
                                ...a,
                                materials: a.materials.map((x) =>
                                  x.materialId === m.materialId ? { ...x, actualQty } : x,
                                ),
                              }))
                            }
                          />
                        </td>
                        <td className="num">
                          <NumberInput
                            value={m.actualRate}
                            min={0}
                            suffix="&#8377;"
                            ariaLabel="Actual rate"
                            onCommit={(actualRate) =>
                              editPeriod((a) => ({
                                ...a,
                                materials: a.materials.map((x) =>
                                  x.materialId === m.materialId ? { ...x, actualRate } : x,
                                ),
                              }))
                            }
                          />
                        </td>
                        <td>
                          <Button
                            size="sm"
                            variant="quiet"
                            title="Remove"
                            onClick={() =>
                              editPeriod((a) => ({
                                ...a,
                                materials: a.materials.filter((x) => x.materialId !== m.materialId),
                              }))
                            }
                          >
                            <Trash2 size={13} />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <AddMaterialRow
                available={product.bom
                  .map((b) => b.materialId)
                  .filter((id): id is string => id !== undefined && !period.materials.some((m) => m.materialId === id))}
                names={Object.fromEntries(factory.materials.map((m) => [m.id, m.name]))}
                onAdd={(materialId) =>
                  editPeriod((a) => ({
                    ...a,
                    materials: [...a.materials, { materialId, actualQty: 0, actualRate: 0 }],
                  }))
                }
              />
            </Panel>

            <Panel
              title="Actual labour"
              subtitle="Hours worked and the rate they were paid at."
              flush
              collapsible
              persistKey="var-labour"
              summary={`${period.actualOutput.toLocaleString('en-IN')} units`}
            >
              <table className="dtable">
                <thead>
                  <tr>
                    <th>Work centre</th>
                    <th className="num">Actual hours</th>
                    <th className="num">Actual rate</th>
                  </tr>
                </thead>
                <tbody>
                  {period.labour.map((l) => {
                    const wc = factory.workCentres.find((x) => x.id === l.workCentreId);
                    return (
                      <tr key={l.workCentreId}>
                        <td>{wc?.name ?? l.workCentreId}</td>
                        <td className="num">
                          <NumberInput
                            value={l.actualHours}
                            min={0}
                            suffix="h"
                            ariaLabel="Actual hours"
                            onCommit={(actualHours) =>
                              editPeriod((a) => ({
                                ...a,
                                labour: a.labour.map((x) =>
                                  x.workCentreId === l.workCentreId ? { ...x, actualHours } : x,
                                ),
                              }))
                            }
                          />
                        </td>
                        <td className="num">
                          <NumberInput
                            value={l.actualRate}
                            min={0}
                            suffix="&#8377;"
                            ariaLabel="Actual rate"
                            onCommit={(actualRate) =>
                              editPeriod((a) => ({
                                ...a,
                                labour: a.labour.map((x) =>
                                  x.workCentreId === l.workCentreId ? { ...x, actualRate } : x,
                                ),
                              }))
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="var-output">
                <label className="pm-field">
                  <span className="label">Actual output (units)</span>
                  <NumberInput
                    value={period.actualOutput}
                    min={0}
                    ariaLabel="Actual output"
                    onCommit={(actualOutput) => editPeriod((a) => ({ ...a, actualOutput }))}
                  />
                </label>
              </div>
            </Panel>
          </div>
        </>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------- one cause */

function VarianceRow({
  v,
  show,
  max,
  open,
  onToggle,
}: {
  v: Variance;
  show: (t: Traced) => Traced;
  max: number;
  open: boolean;
  onToggle: () => void;
}): ReactElement {
  const share = Math.min(1, v.figure.value / max) * 0.5;

  return (
    <>
      <div
        className={open ? 'var-row var-row-open' : 'var-row'}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggle();
          }
        }}
      >
        <ChevronRight size={15} strokeWidth={2} className="var-chev" aria-hidden="true" />
        <div className="var-main">
          <p className="var-label">{plain(v.label)}</p>
          <p className="var-why">{v.explanation}</p>
        </div>
        <div className="var-amount">
          <span className="var-bar">
            <span className="var-centre" />
            <i
              className={v.verdict === 'A' ? 'adv' : 'fav'}
              style={{ width: `${share * 100}%` }}
            />
          </span>
          <Figure of={show(v.figure)} tone="verdict" />
          <span className={`verdict verdict-${v.verdict}`}>{v.verdict}</span>
        </div>
      </div>

      {open ? (
        <ul className="var-actions">
          <li className="var-formula">
            <strong>{v.figure.formula}</strong>
            <Pill tone="info">{v.figure.cite}</Pill>
          </li>
          {v.actions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function AddMaterialRow({
  available,
  names,
  onAdd,
}: {
  available: readonly string[];
  names: Record<string, string>;
  onAdd: (id: string) => void;
}): ReactElement | null {
  const [pick, setPick] = useState(available[0] ?? '');
  if (available.length === 0) return null;
  return (
    <div className="var-add">
      <Select
        value={available.includes(pick) ? pick : (available[0] ?? '')}
        options={available.map((id) => ({ value: id, label: names[id] ?? id }))}
        onChange={setPick}
        ariaLabel="Material to add"
      />
      <Button size="sm" onClick={() => onAdd(available.includes(pick) ? pick : (available[0] as string))}>
        <Plus size={13} /> Add
      </Button>
    </div>
  );
}
