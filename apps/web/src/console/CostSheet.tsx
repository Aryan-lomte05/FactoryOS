/**
 * The cost sheet -- Module 3, slides 36 to 39.
 *
 * Laid out as Sir writes it: the ladder from direct materials down to sales,
 * with the adjustment lines indented and italic because slide 38 prints them
 * in a different colour. The figures are not entered here; they come from the
 * standard cost multiplied by the period's volume, so this sheet cannot
 * contradict the product master.
 */

import { useMemo, type ReactElement } from 'react';
import { Download } from 'lucide-react';
import {
  buildCostSheet,
  comparativeCostSheetFor,
  formatINR,
  type ComparativeCostSheet,
  type CostSheetInput,
  type StockAdjustments,
} from '@factoryos/engine';
import { Figure } from '../components/Figure';
import { Button, Empty, ErrorNote, NumberInput, Panel, Section, Stat, StatRow } from '../components/ui';
import { useStore } from '../state/store';
import { downloadCsv } from '../state/templates';
import { useFactory, useStandardCost } from '../state/derive';
import { ComparativeSheet } from './ComparativeSheet';

/**
 * What a headline tile says underneath its figure when there are actuals:
 * the standard it is being judged against, and by how much it missed.
 */
function headline(cs: ComparativeCostSheet, label: string): string {
  const row = cs.rows.find((r) => r.label === label);
  if (!row?.actual || !row.variance) return '';
  const std = formatINR(row.standard.value);
  if (row.verdict === 'NIL') return `on standard at ${std}`;
  return `${std} standard · ${formatINR(row.variance.value)} ${row.verdict === 'A' ? 'adverse' : 'favourable'}`;
}

export function CostSheet(): ReactElement {
  const factory = useFactory();
  const update = useStore((s) => s.updateFactory);
  const activeProductId = useStore((s) => s.activeProductId);
  const plans = useStore((s) => s.plans);
  const setPlan = useStore((s) => s.setPlan);
  const sc = useStandardCost(activeProductId);

  const units = factory ? (plans[factory.id]?.find((p) => p.productId === activeProductId)?.units ?? 1) : 1;

  const sheet = useMemo(() => {
    if (!factory || !sc.value) return undefined;
    const stocks: StockAdjustments = factory.stocks ?? {};
    const period = factory.periodCosts ?? {};
    const price = sc.value.product.sellingPrice ?? 0;

    const input: CostSheetInput = {
      productionQty: units,
      ...(hasStockMovement(stocks)
        ? {
            openingRawMaterial: stocks.openingRawMaterial ?? 0,
            rawMaterialPurchases: stocks.rawMaterialPurchases ?? sc.value.materialCost.value * units,
            closingRawMaterial: stocks.closingRawMaterial ?? 0,
            inwardFreight: stocks.carriageInward ?? 0,
          }
        : { directMaterials: sc.value.materialCost.value * units }),
      directLabour: sc.value.labourCost.value * units,
      factoryOverheads: sc.value.overheadCost.value * units,
      openingWip: stocks.openingWip ?? 0,
      closingWip: stocks.closingWip ?? 0,
      saleOfScrap: stocks.saleOfScrap ?? 0,
      adminOverheads: period.officeOverhead ?? 0,
      openingFinishedGoods: stocks.openingFinishedGoods ?? 0,
      closingFinishedGoods: stocks.closingFinishedGoods ?? 0,
      sellingAndDistributionOverheads: (period.sellingOverhead ?? 0) + (period.distributionOverhead ?? 0),
      ...(price > 0 ? { sales: price * units } : { profit: 0 }),
    };
    return buildCostSheet(input);
  }, [factory, sc.value, units]);

  /* When the product has recorded actuals the sheet becomes comparative, and
   * its volume follows the actual output: a cost sheet is a statement for a
   * period, and both of its columns have to be at the same one. */
  const comparative = useMemo(
    () => (factory && activeProductId ? comparativeCostSheetFor(factory, activeProductId) : undefined),
    [factory, activeProductId],
  );

  if (!factory) return <Empty>No factory selected.</Empty>;

  const setStock = (key: keyof StockAdjustments, value: number): void =>
    update((f) => ({ ...f, stocks: { ...(f.stocks ?? {}), [key]: value } }));

  const setPeriod = (key: 'officeOverhead' | 'sellingOverhead' | 'distributionOverhead', value: number): void =>
    update((f) => ({ ...f, periodCosts: { ...(f.periodCosts ?? {}), [key]: value } }));

  return (
    <div className="screen">
      <Section
        title="Cost sheet"
        lede={
          <>
            The period&rsquo;s cost, in the order it accumulates. The manufacturing lines come from the
            standard cost multiplied by the volume below, so this sheet cannot disagree with the
            product master. Adjustments are indented.
          </>
        }
        actions={
          sheet ? (
            <Button
              onClick={() =>
                downloadCsv(`${factory.id}-cost-sheet.csv`, [
                  comparative
                    ? ['Particulars', 'Standard (INR)', 'Actual (INR)', 'Variance (INR)']
                    : ['Particulars', 'Amount (INR)'],
                  ...(comparative
                    ? comparative.rows.map((r) => [
                        r.label,
                        r.standard.value,
                        r.actual?.value ?? '',
                        r.variance && r.verdict !== 'NIL' ? `${r.variance.value} ${r.verdict}` : '',
                      ])
                    : sheet.rows.map((r) => [r.label, r.figure.value])),
                ])
              }
            >
              <Download size={14} /> CSV
            </Button>
          ) : null
        }
      />

      {sc.error ? (
        <Panel title="Cost sheet">
          <ErrorNote>{sc.error}</ErrorNote>
        </Panel>
      ) : !sheet || !sc.value ? (
        <Empty>Select a product to build its cost sheet.</Empty>
      ) : (
        <>
          {/* With actuals recorded these tiles report what happened, not what
              was planned, with the standard underneath. A headline figure at
              standard beside a sheet showing an adverse variance is the
              contradiction this screen exists to remove. */}
          <StatRow>
            <Stat label="Prime cost" hint={comparative ? headline(comparative, 'Prime cost') : undefined}>
              <Figure of={comparative?.rows.find((r) => r.label === 'Prime cost')?.actual ?? sheet.primeCost} size="lg" />
            </Stat>
            <Stat
              label="Works cost"
              hint={comparative ? headline(comparative, 'Works cost / Factory cost') : undefined}
            >
              <Figure
                of={comparative?.rows.find((r) => r.label === 'Works cost / Factory cost')?.actual ?? sheet.worksCost}
                size="lg"
              />
            </Stat>
            <Stat label="Cost of sales" tone="cost" hint={comparative ? headline(comparative, 'Cost of sales') : undefined}>
              <Figure of={comparative?.costOfSales.actual ?? sheet.costOfSales} size="lg" tone="cost" />
            </Stat>
            <Stat
              label="Profit"
              tone={(comparative?.profit.actual ?? sheet.profit).value >= 0 ? 'fav' : 'adv'}
              hint={
                comparative
                  ? headline(comparative, 'Add: Profit')
                  : `on ${units.toLocaleString('en-IN')} units`
              }
            >
              <Figure of={comparative?.profit.actual ?? sheet.profit} size="lg" />
            </Stat>
          </StatRow>

          <div className="grid-2 mt">
            <div className="cs-wrap">
              {comparative ? (
                <ComparativeSheet sheet={comparative} productName={sc.value.product.name} />
              ) : (
                <Panel title={`Cost sheet: ${sc.value.product.name}`} flush>
                  <table className="dtable cs-table">
                    <thead>
                      <tr>
                        <th>Particulars</th>
                        <th className="num">Total</th>
                        <th className="num">Per unit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sheet.rows.map((row, i) => (
                        <tr
                          key={`${row.label}-${i}`}
                          className={
                            row.level === 'total'
                              ? 'grand'
                              : row.level === 'subtotal'
                                ? 'subtotal'
                                : row.isAdjustment
                                  ? 'adjustment'
                                  : undefined
                          }
                        >
                          <td>{row.label}</td>
                          <td className="num">
                            <Figure of={row.figure} size={row.level === 'total' ? 'md' : 'sm'} />
                          </td>
                          <td className="num cell-dim">
                            {units > 0 ? formatINR(row.figure.value / units) : 'nil'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Panel>
              )}

              <p className="cs-note">
                <span className="cs-swatch" />
                {comparative
                  ? 'Both columns are at the output actually achieved, so nothing on this sheet is a volume difference.'
                  : 'Indented italic lines are the adjustments Sir marks in blue on slide 38.'}
              </p>
            </div>

            <div>
              <Panel title="Period volume">
                {comparative ? (
                  /* Once actuals are recorded the output is a fact, not a
                     choice: both columns of the sheet have to stand at the
                     volume that was actually produced. Change it on the
                     Variances screen, where the actuals are entered. */
                  <>
                    <p className="cs-volume-fixed num">
                      {comparative.output.value.toLocaleString('en-IN')} units
                    </p>
                    <p className="cs-volume-note">
                      Taken from the actual output recorded for this product. A comparative sheet has
                      to state both columns at the same volume, so this is not a setting here &mdash;
                      change it on the Variances screen.
                    </p>
                  </>
                ) : (
                  <label className="pm-field">
                    <span className="label">Units produced and sold</span>
                    <NumberInput
                      value={units}
                      min={0}
                      ariaLabel="Units"
                      onCommit={(u) => {
                        if (!activeProductId) return;
                        const rest = (plans[factory.id] ?? []).filter((p) => p.productId !== activeProductId);
                        setPlan(factory.id, [...rest, { productId: activeProductId, units: u }]);
                      }}
                    />
                  </label>
                )}
              </Panel>

              <Panel
                title="Stock adjustments"
                subtitle="Leave these at zero and the sheet collapses to the plain slide-36 form."
                className="mt"
                collapsible
                defaultOpen={false}
                persistKey="cs-stocks"
                summary={`${Object.values(factory.stocks ?? {}).filter((v) => v !== 0).length} set`}
              >
                <div className="grid-3">
                  {(
                    [
                      ['openingRawMaterial', 'Opening raw material'],
                      ['rawMaterialPurchases', 'Purchases of raw material'],
                      ['closingRawMaterial', 'Closing raw material'],
                      ['carriageInward', 'Inward freight'],
                      ['openingWip', 'Opening WIP'],
                      ['closingWip', 'Closing WIP'],
                      ['saleOfScrap', 'Sale of scrap'],
                      ['openingFinishedGoods', 'Opening finished goods'],
                      ['closingFinishedGoods', 'Closing finished goods'],
                    ] as ReadonlyArray<[keyof StockAdjustments, string]>
                  ).map(([key, label]) => (
                    <label key={key} className="pm-field">
                      <span className="label">{label}</span>
                      <NumberInput
                        value={factory.stocks?.[key] ?? 0}
                        suffix="&#8377;"
                        ariaLabel={label}
                        onCommit={(v) => setStock(key, v)}
                      />
                    </label>
                  ))}
                </div>
              </Panel>

              <Panel
                title="Period overheads"
                className="mt"
                collapsible
                persistKey="cs-period"
                summary={formatINR(
                  (factory.periodCosts?.officeOverhead ?? 0) +
                    (factory.periodCosts?.sellingOverhead ?? 0) +
                    (factory.periodCosts?.distributionOverhead ?? 0),
                )}
              >
                <div className="grid-3">
                  {(
                    [
                      ['officeOverhead', 'Administration'],
                      ['sellingOverhead', 'Selling'],
                      ['distributionOverhead', 'Distribution'],
                    ] as ReadonlyArray<['officeOverhead' | 'sellingOverhead' | 'distributionOverhead', string]>
                  ).map(([key, label]) => (
                    <label key={key} className="pm-field">
                      <span className="label">{label}</span>
                      <NumberInput
                        value={factory.periodCosts?.[key] ?? 0}
                        suffix="&#8377;"
                        ariaLabel={label}
                        onCommit={(v) => setPeriod(key, v)}
                      />
                    </label>
                  ))}
                </div>
              </Panel>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function hasStockMovement(s: StockAdjustments): boolean {
  return (
    (s.openingRawMaterial ?? 0) > 0 ||
    (s.rawMaterialPurchases ?? 0) > 0 ||
    (s.closingRawMaterial ?? 0) > 0 ||
    (s.carriageInward ?? 0) > 0
  );
}
