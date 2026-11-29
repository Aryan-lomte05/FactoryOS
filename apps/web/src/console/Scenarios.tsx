/**
 * Scenarios: what if.
 *
 * The whole engine is a pure function of the factory, so a scenario is that
 * function applied to a modified copy. Nothing is mutated, nothing is saved,
 * and the comparison is exact rather than an estimate.
 *
 * This is the screen the demo turns on: move the teak price from 150 to 160
 * and watch the standard cost, the cost of sales, the break-even point and
 * the profit all move together, because they were never separate figures.
 */

import { useMemo, useState, type ReactElement } from 'react';
import { ArrowRight, RotateCcw } from 'lucide-react';
import clsx from 'clsx';
import {
  formatINR,
  runPlant,
  withLabourRateScaled,
  withMaterialRate,
  withOverheadAmount,
  type Factory,
  type PlantResult,
} from '@factoryos/engine';
import { Button, Empty, NumberInput, Panel, Pill, Section, Select } from '../components/ui';
import { plain } from '../components/text';
import { usePlan } from '../state/store';
import { useFactory, usePlant } from '../state/derive';

interface Knobs {
  readonly materialId: string;
  readonly materialRate: number | null;
  readonly labourScale: number;
  readonly overheadId: string;
  readonly overheadAmount: number | null;
  readonly volumeScale: number;
}

export function Scenarios(): ReactElement {
  const factory = useFactory();
  const base = usePlant();
  const plan = usePlan();

  const firstMaterial = factory?.materials[0];
  const firstOverhead = factory?.overheads[0];

  const [knobs, setKnobs] = useState<Knobs>({
    materialId: firstMaterial?.id ?? '',
    materialRate: null,
    labourScale: 1,
    overheadId: firstOverhead?.id ?? '',
    overheadAmount: null,
    volumeScale: 1,
  });

  const materialId = knobs.materialId || (firstMaterial?.id ?? '');
  const overheadId = knobs.overheadId || (firstOverhead?.id ?? '');

  const currentMaterialRate =
    factory?.materials.find((m) => m.id === materialId)?.standardRate ?? 0;
  const currentOverheadAmount = factory?.overheads.find((o) => o.id === overheadId)?.amount ?? 0;

  const scenario = useMemo((): PlantResult | undefined => {
    if (!factory) return undefined;
    let f: Factory = factory;
    if (knobs.materialRate !== null && materialId) f = withMaterialRate(f, materialId, knobs.materialRate);
    if (knobs.labourScale !== 1) f = withLabourRateScaled(f, knobs.labourScale);
    if (knobs.overheadAmount !== null && overheadId) f = withOverheadAmount(f, overheadId, knobs.overheadAmount);

    const scaled = plan.map((l) => ({ ...l, units: Math.round(l.units * knobs.volumeScale) }));
    try {
      return runPlant(f, scaled);
    } catch {
      return undefined;
    }
  }, [factory, knobs, materialId, overheadId, plan]);

  if (!factory) return <Empty>No factory selected.</Empty>;

  const touched =
    knobs.materialRate !== null ||
    knobs.labourScale !== 1 ||
    knobs.overheadAmount !== null ||
    knobs.volumeScale !== 1;

  const rows = base.value && scenario ? compareRows(base.value, scenario) : [];

  return (
    <div className="screen">
      <Section
        title="Scenarios"
        lede={
          <>
            Change one input and see everything it touches. Nothing is saved and nothing is mutated:
            a scenario is the same calculation run on a copy of the factory, so the comparison is
            exact rather than an estimate.
          </>
        }
        actions={
          <Button
            disabled={!touched}
            onClick={() =>
              setKnobs({
                materialId,
                materialRate: null,
                labourScale: 1,
                overheadId,
                overheadAmount: null,
                volumeScale: 1,
              })
            }
          >
            <RotateCcw size={14} /> Reset
          </Button>
        }
      />

      <Panel title="The levers" subtitle="A lever you have moved is lit, so you can see at a glance what this scenario changes.">
        <div className="sc-controls">
          <div className={clsx('sc-lever', knobs.materialRate !== null && 'sc-lever-on')}>
            <label className="pm-field">
              <span className="label">Material</span>
              <Select
                value={materialId}
                options={factory.materials.map((m) => ({ value: m.id, label: m.name }))}
                ariaLabel="Material"
                onChange={(v) => setKnobs((k) => ({ ...k, materialId: v, materialRate: null }))}
              />
            </label>
            <label className="pm-field mt-sm">
              <span className="label">
                Its rate <span className="sc-now">now {formatINR(currentMaterialRate)}</span>
              </span>
              <NumberInput
                value={knobs.materialRate ?? currentMaterialRate}
                min={0}
                suffix="&#8377;"
                ariaLabel="New material rate"
                onCommit={(v) => setKnobs((k) => ({ ...k, materialRate: v }))}
              />
            </label>
          </div>
          <div className={clsx('sc-lever', knobs.labourScale !== 1 && 'sc-lever-on')}>
            <label className="pm-field">
              <span className="label">Labour rates, across the plant</span>
              <NumberInput
                value={Math.round((knobs.labourScale - 1) * 1000) / 10}
                suffix="%"
                ariaLabel="Labour rate change"
                onCommit={(pct) => setKnobs((k) => ({ ...k, labourScale: 1 + pct / 100 }))}
              />
            </label>
          </div>
          <div className={clsx('sc-lever', knobs.overheadAmount !== null && 'sc-lever-on')}>
            <label className="pm-field">
              <span className="label">Overhead pool</span>
              <Select
                value={overheadId}
                options={factory.overheads.map((o) => ({ value: o.id, label: o.name }))}
                ariaLabel="Overhead item"
                onChange={(v) => setKnobs((k) => ({ ...k, overheadId: v, overheadAmount: null }))}
              />
            </label>
            <label className="pm-field mt-sm">
              <span className="label">
                Its amount <span className="sc-now">now {formatINR(currentOverheadAmount)}</span>
              </span>
              <NumberInput
                value={knobs.overheadAmount ?? currentOverheadAmount}
                min={0}
                suffix="&#8377;"
                ariaLabel="New overhead amount"
                onCommit={(v) => setKnobs((k) => ({ ...k, overheadAmount: v }))}
              />
            </label>
          </div>
          <div className={clsx('sc-lever', knobs.volumeScale !== 1 && 'sc-lever-on')}>
            <label className="pm-field">
              <span className="label">Volume</span>
              <NumberInput
                value={Math.round((knobs.volumeScale - 1) * 1000) / 10}
                suffix="%"
                ariaLabel="Volume change"
                onCommit={(pct) => setKnobs((k) => ({ ...k, volumeScale: Math.max(0, 1 + pct / 100) }))}
              />
            </label>
          </div>
        </div>
      </Panel>

      <Panel
        title="What moved"
        subtitle={
          touched
            ? 'Every figure below is recomputed from scratch on the modified factory.'
            : 'Change a lever above to see the chain move.'
        }
        flush
        className="mt"
        actions={touched ? <Pill tone="cost">scenario active</Pill> : null}
      >
        {rows.length === 0 ? (
          <Empty>Nothing to compare yet.</Empty>
        ) : (
          <table className="dtable">
            <thead>
              <tr>
                <th>Figure</th>
                <th className="num">Base</th>
                <th style={{ width: 30 }} />
                <th className="num">Scenario</th>
                <th className="num">Change</th>
                <th className="num">%</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const dir = Math.abs(r.delta) < 0.005 ? 'flat' : r.delta > 0 ? 'up' : 'down';
                // For a cost, up is bad; for revenue and profit, up is good.
                const good = r.higherIsBetter ? r.delta > 0 : r.delta < 0;
                return (
                  <tr key={r.label} className={dir === 'flat' ? undefined : 'sc-row-moved'}>
                    <td>{plain(r.label)}</td>
                    <td className="num cell-dim">
                      {r.format(r.before)}
                    </td>
                    <td className="cell-dim" aria-hidden="true">
                      <ArrowRight size={12} />
                    </td>
                    <td className="num sc-after">
                      {r.format(r.after)}
                    </td>
                    <td
                      className={clsx('num', dir === 'flat' ? 'sc-delta-flat' : good ? 'sc-delta-down' : 'sc-delta-up')}
                    >
                      {dir === 'flat' ? 'nil' : `${r.delta > 0 ? '+' : '−'}${r.format(Math.abs(r.delta))}`}
                    </td>
                    <td
                      className={clsx('num', dir === 'flat' ? 'sc-delta-flat' : good ? 'sc-delta-down' : 'sc-delta-up')}
                    >
                      {dir === 'flat' || r.before === 0
                        ? 'nil'
                        : `${r.delta > 0 ? '+' : '−'}${Math.abs((r.delta / r.before) * 100).toFixed(1)}%`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}

/* ---------------------------------------------------------------- comparison */

interface Row {
  readonly label: string;
  readonly before: number;
  readonly after: number;
  readonly delta: number;
  readonly higherIsBetter: boolean;
  readonly format: (v: number) => string;
}

const units = (v: number): string => `${Math.round(v).toLocaleString('en-IN')} units`;

function compareRows(a: PlantResult, b: PlantResult): Row[] {
  const rows: Row[] = [];

  const push = (
    label: string,
    before: number,
    after: number,
    higherIsBetter: boolean,
    format: (v: number) => string = formatINR,
  ): void => {
    rows.push({ label, before, after, delta: after - before, higherIsBetter, format });
  };

  for (const p of a.products) {
    const other = b.products.find((x) => x.productId === p.productId);
    if (!other) continue;
    push(`${p.productName}: standard cost`, p.standard.standardCost.value, other.standard.standardCost.value, false);
    push(
      `${p.productName}: contribution per unit`,
      p.contributionPerUnit.value,
      other.contributionPerUnit.value,
      true,
    );
  }

  push('Planned revenue', a.revenue.value, b.revenue.value, true);
  push('Total contribution', a.totalContribution.value, b.totalContribution.value, true);
  push('Fixed costs', a.fixedCosts.value, b.fixedCosts.value, false);
  push('Planned profit', a.profit.value, b.profit.value, true);
  push('Break-even revenue', a.breakEvenRevenue.value, b.breakEvenRevenue.value, false);
  push('Break-even (baskets of the mix)', a.breakEvenBaskets.value, b.breakEvenBaskets.value, false, units);
  push('Margin of safety', a.marginOfSafety.value, b.marginOfSafety.value, true);
  push('Over / (under) absorption', a.absorption.difference.value, b.absorption.difference.value, true);

  return rows;
}
