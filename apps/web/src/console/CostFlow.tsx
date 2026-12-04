/**
 * Cost flow: the whole chain on one screen.
 *
 * Cost enters as materials and hours, pools in departments, is absorbed into
 * products, and leaves as cost of sales. This screen shows that as four
 * stages left to right, each sized by rupees, so the shape of a factory's
 * cost is visible before any number is read.
 *
 * It is also the plant view: capacity, the bottleneck, over- and
 * under-absorption, and which product earns most per hour of the constraint.
 */

import { type ReactElement } from 'react';
import { TriangleAlert } from 'lucide-react';
import { formatINR, rankByConstraint, bottleneck } from '@factoryos/engine';
import { Figure } from '../components/Figure';
import { Bar, Empty, ErrorNote, Panel, Pill, Section, Stat, StatRow } from '../components/ui';
import { CostRiver } from './CostRiver';
import { useFactory, useOverheads, usePlant } from '../state/derive';
import { BASIS_NAME, countOf, usePlantBasis } from '../state/basis';
import { BasisToggle } from '../components/BasisToggle';

const ELEMENT_COLOURS = {
  material: 'var(--el-material)',
  labour: 'var(--el-labour)',
  overhead: 'var(--el-overhead)',
} as const;

export function CostFlow(): ReactElement {
  const factory = useFactory();
  const plant = usePlant();
  const oh = useOverheads();
  const basis = usePlantBasis();

  if (!factory) return <Empty>No factory selected.</Empty>;
  if (plant.error) {
    return (
      <div className="screen">
        <Panel title="Cost flow">
          <ErrorNote>{plant.error}</ErrorNote>
        </Panel>
      </div>
    );
  }
  if (!plant.value || !oh.value) return <Empty>Nothing to show yet.</Empty>;

  const p = plant.value;
  const constraint = bottleneck(p);
  // Only the products that actually pass through the constraint compete for
  // it. One that never visits it earns nothing per hour of it, and listing it
  // at ₹0.00 an hour reads as a recommendation against it.
  const competing = constraint
    ? rankByConstraint(p, constraint.departmentId).filter((r) => r.hoursOnConstraint > 0)
    : [];

  const totals = p.products.reduce(
    (a, x) => ({
      material: a.material + x.standard.materialCost.value * x.units,
      labour: a.labour + x.standard.labourCost.value * x.units,
      overhead: a.overhead + x.standard.overheadCost.value * x.units,
    }),
    { material: 0, labour: 0, overhead: 0 },
  );
  const grand = totals.material + totals.labour + totals.overhead || 1;

  return (
    <div className="screen">
      <Section
        title="Cost flow"
        lede={
          <>
            Where the money goes, in the order it moves. Cost enters as materials and hours, pools in
            departments, is absorbed into products through the rates, and leaves as cost of sales.
          </>
        }
        basis={
          basis ? (
            <BasisToggle
              options={basis.options}
              value={basis.basis}
              caption={
                basis.perUnit
                  ? 'Products at their standard cost for one unit; the plant totals are for the plan'
                  : `Products at their standard cost × their ${BASIS_NAME[basis.basis].toLowerCase()} volume; the plant totals are for the plan`
              }
            />
          ) : undefined
        }
      />

      <StatRow>
        <Stat label="Planned revenue" tone="ingot">
          <Figure of={p.revenue} size="lg" tone="ingot" />
        </Stat>
        <Stat label="Total contribution">
          <Figure of={p.totalContribution} size="lg" />
        </Stat>
        <Stat label="Fixed costs">
          <Figure of={p.fixedCosts} size="lg" />
        </Stat>
        <Stat label="Planned profit" tone={p.profit.value >= 0 ? 'fav' : 'adv'}>
          <Figure of={p.profit} size="lg" />
        </Stat>
        <Stat
          label="Margin of safety"
          tone={p.marginOfSafety.value >= 0 ? 'fav' : 'adv'}
          hint="revenue above break-even"
        >
          <Figure of={p.marginOfSafety} size="lg" />
        </Stat>
      </StatRow>

      {p.warnings.length > 0 ? (
        <div className="diags mt">
          {p.warnings.map((w) => (
            <div key={w} className="diag diag-warning">
              <TriangleAlert size={15} strokeWidth={1.9} className="diag-icon" aria-hidden="true" />
              <div className="diag-body">
                <p className="diag-msg">{w}</p>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* ---- the river: the same plan, as one picture ----------------------- */}

      <Panel
        title="Where the rupees go"
        subtitle="Ribbon width is money. Elements of cost flow into the products that absorb them, and out as standard cost and the revenue earned above it. Hover a ribbon for its amount."
        className="mt"
        collapsible
        persistKey="flow-river"
        summary={formatINR(grand)}
      >
        <CostRiver plant={p} />
      </Panel>

      {/* ---- the four stages ------------------------------------------------ */}

      <div className="flow-grid mt">
        <div className="flow-stage">
          <div className="flow-stage-head">
            <p className="flow-stage-title">01 &middot; Elements</p>
            <Pill tone="cost">{formatINR(grand)}</Pill>
          </div>
          {(['material', 'labour', 'overhead'] as const).map((k) => (
            <div key={k}>
              <div className="flow-line">
                <span className="flow-line-name flow-cap">
                  {k}
                </span>
                <span className="num">{formatINR(totals[k])}</span>
              </div>
              <Bar share={totals[k] / grand} color={ELEMENT_COLOURS[k]} label={k} />
            </div>
          ))}
        </div>

        <div className="flow-stage">
          <div className="flow-stage-head">
            <p className="flow-stage-title">02 &middot; Departments</p>
            <Pill>{oh.value.rates.size} absorbing</Pill>
          </div>
          {[...oh.value.rates.values()].map((r) => (
            <div key={r.department.id}>
              <div className="flow-line">
                <span className="flow-line-name">{r.department.name}</span>
                <span className="num">
                  <Figure of={r.rate} size="sm" tone="cost" />
                </span>
              </div>
              <Bar
                share={r.overhead.value / (oh.value?.primary.grandTotal.value || 1)}
                color="var(--el-overhead)"
                label={r.department.name}
              />
            </div>
          ))}
        </div>

        <div className="flow-stage">
          <div className="flow-stage-head">
            <p className="flow-stage-title">03 &middot; Products</p>
            <Pill>{p.products.length}</Pill>
          </div>
          {p.products.map((x) => {
            const n = basis?.unitsFor(x.productId);
            return (
              <div key={x.productId}>
                <div className="flow-line">
                  <span className="flow-line-name">
                    {x.productName}
                    <span className="flow-qty num">
                      {basis?.perUnit || n === undefined ? 'per unit' : `× ${countOf(n)}`}
                    </span>
                  </span>
                  <span className="num">
                    <Figure
                      of={basis ? basis.scaleFor(x.productId, x.standard.standardCost) : x.standard.standardCost}
                      size="sm"
                    />
                  </span>
                </div>
                <Bar share={x.revenue.value / (p.revenue.value || 1)} color="var(--el-material)" />
              </div>
            );
          })}
        </div>

        <div className="flow-stage">
          <div className="flow-stage-head">
            <p className="flow-stage-title">04 &middot; Outcome</p>
            <Pill tone={p.profit.value >= 0 ? 'fav' : 'adv'}>
              {p.profit.value >= 0 ? 'profit' : 'loss'}
            </Pill>
          </div>
          <div className="flow-line">
            <span className="flow-line-name">Revenue</span>
            <span className="num">
              <Figure of={p.revenue} size="sm" tone="ingot" />
            </span>
          </div>
          <div className="flow-line">
            <span className="flow-line-name">Contribution</span>
            <span className="num">
              <Figure of={p.totalContribution} size="sm" />
            </span>
          </div>
          <div className="flow-line">
            <span className="flow-line-name">Fixed costs</span>
            <span className="num">
              <Figure of={p.fixedCosts} size="sm" />
            </span>
          </div>
          <div className="flow-line flow-total">
            <span className="flow-line-name">Profit</span>
            <span className="num">
              <Figure of={p.profit} size="sm" tone={p.profit.value >= 0 ? 'ingot' : 'verdict'} />
            </span>
          </div>
        </div>
      </div>

      {/* ---- capacity ------------------------------------------------------- */}

      <div className="grid-2 mt">
        <Panel
          title="Capacity"
          subtitle="What the plan asks of each department, against what it has. A costing system that cannot see this will happily cost a plan the plant cannot run."
          flush
        >
          <table className="dtable">
            <thead>
              <tr>
                <th>Department</th>
                <th className="num">Needed</th>
                <th className="num">Budgeted</th>
                <th className="util-col">Utilisation</th>
                <th className="num">Spare</th>
              </tr>
            </thead>
            <tbody>
              {p.loads.map((l) => (
                <tr key={l.departmentId}>
                  <td>
                    {l.departmentName}
                    {l.departmentId === constraint?.departmentId ? (
                      <Pill tone="cost">constraint</Pill>
                    ) : null}
                  </td>
                  <td className="num">
                    <Figure of={l.plannedHours} size="sm" />
                  </td>
                  <td className="num">
                    <Figure of={l.budgetedHours} size="sm" />
                  </td>
                  <td>
                    <div className="util">
                      <Bar
                        share={l.utilisation.value}
                        color={l.overloaded ? 'var(--adv)' : 'var(--fav)'}
                      />
                      <span className="num util-pct">
                        {(l.utilisation.value * 100).toFixed(0)}%
                      </span>
                    </div>
                  </td>
                  <td className={l.overloaded ? 'num flow-over' : 'num cell-dim'}>
                    <Figure of={l.spareHours} size="sm" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <div>
          <Panel
            title="Overhead recovery"
            subtitle="Rates are set on budgeted hours. If the plan does not use them, the overhead spent is not the overhead recovered."
          >
            <StatRow>
              <Stat label="Incurred">
                <Figure of={p.absorption.incurred} />
              </Stat>
              <Stat label="Absorbed">
                <Figure of={p.absorption.absorbed} />
              </Stat>
              <Stat
                label={p.absorption.verdict === 'over-absorbed' ? 'Over-absorbed' : 'Under-absorbed'}
                tone={p.absorption.verdict === 'under-absorbed' ? 'adv' : 'fav'}
              >
                <Figure of={p.absorption.difference} />
              </Stat>
            </StatRow>
          </Panel>

          {constraint ? (
            <Panel
              title={`Best use of ${constraint.departmentName}`}
              subtitle={
                competing.length > 1
                  ? 'When a department is the constraint, the product to make more of is the one earning most per hour of it, not per unit.'
                  : `Only ${competing[0]?.productName ?? 'one product'} passes through ${constraint.departmentName}, so there is no choice of product to make here: making more needs more of its hours.`
              }
              flush
              className="mt"
            >
              <table className="dtable">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="num">Contribution/unit</th>
                    <th className="num">Hours on constraint</th>
                    <th className="num">Contribution/hour</th>
                  </tr>
                </thead>
                <tbody>
                  {competing.map((r, i) => (
                    <tr key={r.productId} className={i === 0 && competing.length > 1 ? 'subtotal' : undefined}>
                      <td>
                        {r.productName}
                        {i === 0 && competing.length > 1 ? <Pill tone="fav">make more</Pill> : null}
                      </td>
                      <td className="num">{formatINR(r.contributionPerUnit)}</td>
                      <td className="num">{r.hoursOnConstraint}</td>
                      <td className={i === 0 && competing.length > 1 ? 'num flow-best' : 'num'}>
                        {formatINR(r.contributionPerConstraintHour)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          ) : null}
        </div>
      </div>
    </div>
  );
}
