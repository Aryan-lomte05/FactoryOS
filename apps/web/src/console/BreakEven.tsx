/**
 * Break-even -- Module 4, slides 38 to 41.
 *
 * The chart is drawn as inline SVG from the same series the figures come from,
 * so a line and a number cannot disagree. Drawing it by hand rather than with
 * a chart library also keeps the offline bundle small and lets the break-even
 * crossing be marked exactly rather than approximately.
 *
 * When the plant makes more than one product, the single-product answer is the
 * wrong one: break-even then depends on the sales mix, and the mix panel shows
 * that instead.
 */

import { useMemo, type ReactElement } from 'react';
import { breakEvenSeries, diff, formatINR, marginalCosting, type MarginalResult, type Traced } from '@factoryos/engine';
import { Figure } from '../components/Figure';
import { BasisToggle } from '../components/BasisToggle';
import { Empty, NumberInput, Panel, Pill, Section, Stat, StatRow } from '../components/ui';
import { usePlannedUnits, useStore } from '../state/store';
import { useFactory, usePlant, useStandardCost } from '../state/derive';
import { BASIS_NAME, countOf, useBasis, type ResolvedBasis } from '../state/basis';

export function BreakEven(): ReactElement {
  const factory = useFactory();
  const update = useStore((s) => s.updateFactory);
  const activeProductId = useStore((s) => s.activeProductId);
  const setUnits = useStore((s) => s.setUnits);
  const sc = useStandardCost(activeProductId);
  const plant = usePlant();
  const basis = useBasis(activeProductId);

  const units = usePlannedUnits(activeProductId);
  const targetProfit = factory?.periodCosts?.targetProfit ?? 0;

  const marginal = useMemo((): MarginalResult | undefined => {
    if (!factory || !sc.value || !plant.value) return undefined;
    // Fixed costs are the plant's own figure -- the overhead pool as incurred
    // plus every period cost, the factory's and each product's -- so this
    // screen, Cost flow and Foreman print one number. The variable cost of one
    // more unit is its prime cost.
    //
    // With several products, one product's break-even depends on the mix. Its
    // share of the fixed costs is the share of the plan's contribution it
    // earns, which puts its break-even exactly where the plant's mix
    // break-even does (and where the basis strip's count says).
    const own = plant.value.products.find((p) => p.productId === sc.value?.product.id);
    const share =
      plant.value.products.length > 1 && own && plant.value.totalContribution.value > 0
        ? own.totalContribution.value / plant.value.totalContribution.value
        : 1;
    return marginalCosting({
      sellingPricePerUnit: sc.value.product.sellingPrice ?? 0,
      variableComponents: {
        'Direct material': sc.value.materialCost.value,
        'Direct labour': sc.value.labourCost.value,
      },
      fixedCosts: plant.value.fixedCosts.value * share,
      plannedUnits: units,
      ...(targetProfit > 0 ? { targetProfit } : {}),
    });
  }, [factory, sc.value, plant.value, units, targetProfit]);

  if (!factory) return <Empty>No factory selected.</Empty>;

  const multiProduct = (plant.value?.products.length ?? 0) > 1;

  return (
    <div className="screen">
      <Section
        title="Break-even"
        lede={
          <>
            How many must be sold before the plant stops losing money. Contribution is what each unit
            leaves behind after its own variable cost; fixed costs are recovered out of it.
          </>
        }
        basis={
          basis && sc.value ? (
            <BasisToggle
              options={basis.options}
              value={basis.basis}
              caption={
                basis.perUnit
                  ? `${sc.value.product.name}: contribution for one unit`
                  : `${sc.value.product.name}: the marginal statement for ${basis.suffix}`
              }
            />
          ) : undefined
        }
      />

      {!marginal || !sc.value ? (
        <Empty>Select a product with a selling price.</Empty>
      ) : (
        <>
          <StatRow>
            <Stat
              label={basis && !basis.perUnit ? `Contribution, ${basis.suffix}` : 'Contribution per unit'}
              tone="cost"
              hint={basis && !basis.perUnit ? `${formatINR(marginal.contributionPerUnit.value)} a unit` : undefined}
            >
              <Figure
                of={basis ? basis.scale(marginal.contributionPerUnit) : marginal.contributionPerUnit}
                size="lg"
                tone="cost"
              />
            </Stat>
            <Stat label="P/V ratio" hint="Unaffected by volume">
              <Figure of={marginal.pvRatio} size="lg" />
            </Stat>
            <Stat
              label="Break-even (units)"
              tone="ingot"
              hint={
                multiProduct && plant.value
                  ? `At the planned mix: ${formatINR(marginal.fixedCosts.value)} of the plant's ${formatINR(plant.value.fixedCosts.value)} fixed costs, the share this product's contribution covers`
                  : undefined
              }
            >
              <Figure of={marginal.breakEvenUnits} size="lg" tone="ingot" />
            </Stat>
            <Stat label="Break-even (&#8377;)">
              <Figure of={marginal.breakEvenRupees} size="lg" />
            </Stat>
            <Stat
              label="Margin of safety"
              tone={(marginal.marginOfSafetyUnits?.value ?? 0) >= 0 ? 'fav' : 'adv'}
              hint={
                marginal.marginOfSafetyRatio
                  ? `${(marginal.marginOfSafetyRatio.value * 100).toFixed(1)}% of planned sales`
                  : undefined
              }
            >
              {marginal.marginOfSafetyUnits ? (
                <Figure of={marginal.marginOfSafetyUnits} size="lg" />
              ) : (
                'nil'
              )}
            </Stat>
          </StatRow>

          <div className="grid-2 mt">
            <Panel
              title="Break-even chart"
              subtitle="Drawn from the same figures as the table, not from a separate calculation."
              flush
            >
              <BreakEvenChart result={marginal} plannedUnits={units} />
              <div className="be-legend">
                <span className="be-key">
                  <i className="be-k-sales" /> Sales
                </span>
                <span className="be-key">
                  <i className="be-k-cost" /> Total cost
                </span>
                <span className="be-key">
                  <i className="be-k-fixed" /> Fixed cost
                </span>
                <span className="be-key">
                  <i className="be-k-even" /> Break-even
                </span>
              </div>
            </Panel>

            <div>
              <Panel title="Inputs">
                <div className="grid-3">
                  <label className="pm-field">
                    <span className="label">Selling price</span>
                    <NumberInput
                      value={sc.value.product.sellingPrice ?? 0}
                      min={0}
                      suffix="&#8377;"
                      ariaLabel="Selling price"
                      onCommit={(sellingPrice) =>
                        update((f) => ({
                          ...f,
                          products: f.products.map((p) =>
                            p.id === sc.value?.product.id ? { ...p, sellingPrice } : p,
                          ),
                        }))
                      }
                    />
                  </label>
                  <label className="pm-field">
                    <span className="label">Planned volume</span>
                    <NumberInput
                      value={units}
                      min={0}
                      ariaLabel="Planned volume"
                      onCommit={(u) => {
                        if (activeProductId) setUnits(activeProductId, u);
                      }}
                    />
                  </label>
                  <label className="pm-field">
                    <span className="label">Target profit</span>
                    <NumberInput
                      value={targetProfit}
                      min={0}
                      suffix="&#8377;"
                      ariaLabel="Target profit"
                      onCommit={(v) =>
                        update((f) => ({
                          ...f,
                          periodCosts: {
                            ...(f.periodCosts ?? {}),
                            targetProfit: v,
                          },
                        }))
                      }
                    />
                  </label>
                </div>
              </Panel>

              {basis ? <MarginalStatement marginal={marginal} basis={basis} shared={multiProduct} /> : null}

              <Panel
                title="Working"
                flush
                className="mt"
                collapsible
                persistKey="be-working"
                summary={`break-even ${formatINR(marginal.breakEvenRupees.value)}`}
              >
                <table className="dtable">
                  <tbody>
                    <Row label="Selling price per unit" t={marginal.sellingPrice} />
                    <Row label="Marginal (variable) cost per unit" t={marginal.variableCost} />
                    <Row label="Contribution per unit" t={marginal.contributionPerUnit} bold />
                    <Row label={multiProduct ? 'Fixed costs, this product’s share' : 'Fixed costs'} t={marginal.fixedCosts} />
                    <Row label="Break-even point (units)" t={marginal.breakEvenUnits} bold />
                    <Row label="Break-even point (&#8377;)" t={marginal.breakEvenRupees} />
                    {marginal.plannedContribution ? (
                      <Row
                        label={multiProduct ? 'Planned contribution, this product' : 'Planned contribution'}
                        t={marginal.plannedContribution}
                      />
                    ) : null}
                    {marginal.plannedProfit ? (
                      <Row
                        label={multiProduct ? 'Planned profit, after its share of fixed costs' : 'Planned profit'}
                        t={marginal.plannedProfit}
                        bold
                      />
                    ) : null}
                    {marginal.targetProfitUnits ? (
                      <Row label="Units for target profit" t={marginal.targetProfitUnits} bold />
                    ) : null}
                    {marginal.targetProfitRupees ? (
                      <Row label="Revenue for target profit" t={marginal.targetProfitRupees} />
                    ) : null}
                  </tbody>
                </table>
              </Panel>
            </div>
          </div>

          {/* ---- the mix, when there is more than one product ---------------- */}

          {multiProduct && plant.value ? (
            <Panel
              title="Break-even on the product mix"
              subtitle="With more than one product the single-product answer is wrong: each product contributes differently, so break-even depends on the mix being sold."
              flush
              className="mt"
              collapsible
              persistKey="be-mix"
              summary={`${plant.value.products.length} products`}
              actions={<Pill tone="cost">multi-product</Pill>}
            >
              <table className="dtable">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="num">Mix share</th>
                    <th className="num">Contribution/unit</th>
                    <th className="num">Planned units</th>
                    <th className="num">At break-even</th>
                  </tr>
                </thead>
                <tbody>
                  {plant.value.products.map((p) => (
                    <tr key={p.productId}>
                      <td>{p.productName}</td>
                      <td className="num">{(p.mixShare * 100).toFixed(1)}%</td>
                      <td className="num">
                        <Figure of={p.contributionPerUnit} size="sm" />
                      </td>
                      <td className="num">{p.units.toLocaleString('en-IN')}</td>
                      <td className="num be-at">
                        {countOf(plant.value?.breakEvenByProduct.get(p.productId)?.value ?? 0)}
                      </td>
                    </tr>
                  ))}
                  <tr className="subtotal">
                    <td>Contribution per basket of the mix</td>
                    <td className="num">100%</td>
                    <td className="num">
                      <Figure of={plant.value.contributionPerBasket} />
                    </td>
                    <td className="num">
                      {plant.value.products.reduce((a, p) => a + p.units, 0).toLocaleString('en-IN')}
                    </td>
                    <td className="num">
                      {countOf(plant.value.breakEvenBaskets.value)}
                    </td>
                  </tr>
                  <tr className="grand">
                    <td colSpan={4}>Break-even revenue</td>
                    <td className="num">{formatINR(plant.value.breakEvenRevenue.value)}</td>
                  </tr>
                </tbody>
              </table>
            </Panel>
          ) : null}
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------- the statement at a volume
 * The marginal cost statement, stated for whatever the basis says. At
 * break-even it closes at nil profit, and for the margin of safety its
 * contribution is the profit -- which is the method, shown rather than told. */

function MarginalStatement({
  marginal,
  basis,
  shared,
}: {
  marginal: MarginalResult;
  basis: ResolvedBasis;
  /** Several products: the fixed costs here are this product's share, not the plant's. */
  shared: boolean;
}): ReactElement {
  if (basis.perUnit) {
    return (
      <Panel title="Marginal statement, per unit" flush className="mt">
        <table className="dtable">
          <tbody>
            <Row label="Selling price" t={marginal.sellingPrice} />
            <Row label="Less: Marginal (variable) cost" t={marginal.variableCost} />
            <Row label="Contribution" t={marginal.contributionPerUnit} bold />
            <Row label="P/V ratio" t={marginal.pvRatio} />
          </tbody>
        </table>
        <p className="be-statement-note">
          Fixed costs are a total for the period and have no per-unit figure until a volume is chosen. Choose one above.
        </p>
      </Panel>
    );
  }

  const sales = basis.scale(marginal.sellingPrice, `Sales, ${basis.suffix}`);
  const variable = basis.scale(marginal.variableCost, `Marginal cost, ${basis.suffix}`);
  const contribution = basis.scale(marginal.contributionPerUnit, `Contribution, ${basis.suffix}`);
  const safety = basis.basis === 'safety';
  const profit: Traced = safety
    ? contribution
    : diff(`Profit, ${basis.suffix}`, 'INR', contribution, marginal.fixedCosts);

  return (
    <Panel title={`Marginal statement, ${BASIS_NAME[basis.basis].toLowerCase()}: ${basis.suffix}`} flush className="mt">
      <table className="dtable">
        <tbody>
          <Row label="Sales" t={sales} />
          <Row label="Less: Marginal (variable) cost" t={variable} />
          <Row label="Contribution" t={contribution} bold />
          {safety ? null : (
            <Row label={shared ? 'Less: Its share of fixed costs' : 'Less: Fixed costs'} t={marginal.fixedCosts} />
          )}
          <tr className="grand">
            <td>
              {safety ? 'Profit (the contribution of the margin of safety)' : profit.value < 0 ? 'Loss' : 'Profit'}
            </td>
            <td className="num">
              <Figure of={profit} size="sm" />
            </td>
          </tr>
        </tbody>
      </table>
      <p className="be-statement-note">
        {basis.basis === 'breakeven'
          ? `At ${countOf(basis.units)} units contribution exactly covers the fixed costs, so profit is nil. In whole units, it takes ${Math.ceil(basis.units - 1e-9).toLocaleString('en-IN')} to show a profit.`
          : safety
            ? 'The fixed costs are recovered by the break-even sales, so every unit beyond them adds its whole contribution to profit.'
            : `${countOf(basis.units)} units at ${formatINR(marginal.sellingPrice.value)}, against fixed costs for the period.`}
      </p>
    </Panel>
  );
}

function Row({
  label,
  t,
  bold,
}: {
  label: string;
  t: Parameters<typeof Figure>[0]['of'];
  bold?: boolean;
}): ReactElement {
  return (
    <tr className={bold ? 'subtotal' : undefined}>
      <td dangerouslySetInnerHTML={{ __html: label }} />
      <td className="num">
        <Figure of={t} size="sm" />
      </td>
    </tr>
  );
}

/* ----------------------------------------------------------------- the chart */

function BreakEvenChart({
  result,
  plannedUnits,
}: {
  result: MarginalResult;
  plannedUnits: number;
}): ReactElement {
  const W = 620;
  const H = 320;
  const PAD = { top: 18, right: 18, bottom: 34, left: 62 };

  const maxUnits = Math.max(result.breakEvenUnits.value * 1.8, plannedUnits * 1.15, 1);
  const series = breakEvenSeries(result, maxUnits, 48);
  const maxY = Math.max(...series.map((p) => Math.max(p.sales, p.totalCost)), 1);

  const x = (u: number): number => PAD.left + (u / maxUnits) * (W - PAD.left - PAD.right);
  const y = (v: number): number => H - PAD.bottom - (v / maxY) * (H - PAD.top - PAD.bottom);

  const path = (pick: (p: (typeof series)[number]) => number): string =>
    series.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(p.units).toFixed(2)} ${y(pick(p)).toFixed(2)}`).join(' ');

  const bx = x(result.breakEvenUnits.value);
  const by = y(result.breakEvenUnits.value * result.sellingPrice.value);

  // The profit wedge: between total cost and sales, past the crossing.
  const past = series.filter((p) => p.units >= result.breakEvenUnits.value);
  const wedge =
    past.length > 1
      ? `${past.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(p.units)} ${y(p.sales)}`).join(' ')} ` +
        `${[...past].reverse().map((p) => `L ${x(p.units)} ${y(p.totalCost)}`).join(' ')} Z`
      : '';

  const ticks = 4;

  return (
    <svg className="be-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Break-even chart">
      {/* horizontal grid */}
      {Array.from({ length: ticks + 1 }, (_, i) => {
        const v = (maxY * i) / ticks;
        return (
          <g key={i}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,.06)" />
            <text
              x={PAD.left - 8}
              y={y(v) + 3.5}
              textAnchor="end"
              fontSize="9.5"
              fill="var(--ghost)"
              fontFamily="var(--font-mono)"
            >
              {compact(v)}
            </text>
          </g>
        );
      })}

      {/* the profit wedge */}
      {wedge ? <path d={wedge} fill="var(--fav)" opacity="0.1" /> : null}

      {/* fixed cost */}
      <line
        x1={PAD.left}
        x2={W - PAD.right}
        y1={y(result.fixedCosts.value)}
        y2={y(result.fixedCosts.value)}
        stroke="var(--el-overhead)"
        strokeDasharray="4 4"
        strokeWidth="1.5"
      />

      {/* total cost and sales */}
      <path className="be-line" pathLength={1} d={path((p) => p.totalCost)} fill="none" stroke="var(--accent)" strokeWidth="2" />
      <path className="be-line" pathLength={1} d={path((p) => p.sales)} fill="none" stroke="var(--ingot)" strokeWidth="2" />

      {/* the crossing */}
      <line x1={bx} x2={bx} y1={by} y2={H - PAD.bottom} stroke="var(--fav)" strokeDasharray="3 3" opacity="0.6" />
      <circle className="be-crossing" cx={bx} cy={by} r="5" fill="var(--bg)" stroke="var(--fav)" strokeWidth="2" />
      <text
        x={Math.min(bx + 9, W - PAD.right - 100)}
        y={by - 9}
        fontSize="10"
        fill="var(--fav)"
        fontFamily="var(--font-mono)"
      >
        BEP {countOf(result.breakEvenUnits.value)} units
      </text>

      {/* planned volume */}
      {plannedUnits > 0 && plannedUnits <= maxUnits ? (
        <>
          <line
            x1={x(plannedUnits)}
            x2={x(plannedUnits)}
            y1={PAD.top}
            y2={H - PAD.bottom}
            stroke="var(--line-strong)"
            strokeDasharray="2 4"
          />
          <text
            x={x(plannedUnits)}
            y={PAD.top - 5}
            fontSize="9.5"
            fill="var(--faint)"
            textAnchor="middle"
            fontFamily="var(--font-mono)"
          >
            plan
          </text>
        </>
      ) : null}

      {/* axes */}
      <line
        x1={PAD.left}
        x2={W - PAD.right}
        y1={H - PAD.bottom}
        y2={H - PAD.bottom}
        stroke="var(--line-strong)"
      />
      <text
        x={(W + PAD.left) / 2}
        y={H - 8}
        textAnchor="middle"
        fontSize="10"
        fill="var(--faint)"
        fontFamily="var(--font-mono)"
      >
        UNITS
      </text>
    </svg>
  );
}

function compact(v: number): string {
  if (v >= 1e7) return `${(v / 1e7).toFixed(1)}Cr`;
  if (v >= 1e5) return `${(v / 1e5).toFixed(1)}L`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(0)}K`;
  return v.toFixed(0);
}
