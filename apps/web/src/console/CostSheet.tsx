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
  costSheetInputFor,
  formatINR,
  periodCostsOf,
  stocksOf,
  type ComparativeCostSheet,
  type StockAdjustments,
} from '@factoryos/engine';
import { Figure } from '../components/Figure';
import { BasisToggle } from '../components/BasisToggle';
import { Button, Empty, ErrorNote, NumberInput, Panel, Section, Stat, StatRow } from '../components/ui';
import { usePlannedUnits, useStore } from '../state/store';
import { downloadCsv } from '../state/templates';
import { useFactory, useStandardCost } from '../state/derive';
import { perUnitFigure, useBasis, type Basis } from '../state/basis';
import { ComparativeSheet } from './ComparativeSheet';

/**
 * The bases a cost sheet can be stated on. Break-even and margin of safety
 * are marginal-costing volumes: an absorption cost sheet drawn at break-even
 * would not close at nil profit, because it absorbs overhead at the standard
 * rate rather than charging the fixed costs as incurred -- and a "break-even"
 * sheet showing a profit would contradict the Break-even screen. So they are
 * left out here, and the statement at those volumes lives on Break-even.
 */
const SHEET_BASES: readonly Basis[] = ['unit', 'planned', 'actual'];

/**
 * What a headline tile says underneath its figure when there are actuals:
 * the standard it is being judged against, and by how much it missed.
 */
function headline(cs: ComparativeCostSheet, label: string, perUnit: boolean): string {
  const row = cs.rows.find((r) => r.label === label);
  if (!row?.actual || !row.variance) return '';
  const n = perUnit && cs.output.value > 0 ? cs.output.value : 1;
  const std = formatINR(row.standard.value / n);
  if (row.verdict === 'NIL') return `on standard at ${std}`;
  return `${std} standard · ${formatINR(row.variance.value / n)} ${row.verdict === 'A' ? 'adverse' : 'favourable'}`;
}

export function CostSheet(): ReactElement {
  const factory = useFactory();
  const update = useStore((s) => s.updateFactory);
  const activeProductId = useStore((s) => s.activeProductId);
  const setUnits = useStore((s) => s.setUnits);
  const sc = useStandardCost(activeProductId);

  /* The standard sheet is drawn for the planned volume -- the same number
   * Break-even, Cost flow and Foreman use -- and read per unit or in total. */
  const units = usePlannedUnits(activeProductId);

  /* Built by the engine's own builder -- the same one the comparative sheet
   * and Foreman use -- from the standard cost, this product's stocks and its
   * share of period costs. */
  const sheet = useMemo(() => {
    if (!factory || !sc.value || !activeProductId) return undefined;
    return buildCostSheet(costSheetInputFor(factory, activeProductId, units, sc.value));
  }, [factory, sc.value, units, activeProductId]);

  /* When the product has recorded actuals the sheet becomes comparative, and
   * its volume follows the actual output: a cost sheet is a statement for a
   * period, and both of its columns have to be at the same one. */
  const comparative = useMemo(
    () => (factory && activeProductId ? comparativeCostSheetFor(factory, activeProductId) : undefined),
    [factory, activeProductId],
  );

  const basis = useBasis(activeProductId, {
    allow: SHEET_BASES,
    fallback: comparative ? 'actual' : 'planned',
  });
  const perUnit = basis?.perUnit ?? false;
  /* With actuals recorded, Per unit and Actual read the three-column sheet at
   * the output achieved. Planned reads the standard sheet for the plan: a
   * forecast, which has no actuals to set beside it. */
  const compare = comparative && basis?.basis !== 'planned' ? comparative : undefined;

  if (!factory) return <Empty>No factory selected.</Empty>;

  const statement = (t: Parameters<typeof Figure>[0]['of']) => (perUnit && units > 0 ? perUnitFigure(t, units) : t);
  const compared = (t: Parameters<typeof Figure>[0]['of']) =>
    perUnit && compare && compare.output.value > 0 ? perUnitFigure(t, compare.output.value) : t;
  const each = perUnit ? ' per unit' : '';

  /* Stocks and period costs belong to the product whose sheet this is. A
   * single-product factory that still holds them on the factory (the older
   * shape) is edited where the figure lives, so what is typed is what shows. */
  const stocks = activeProductId ? stocksOf(factory, activeProductId) : {};
  const period = activeProductId
    ? periodCostsOf(factory, activeProductId)
    : { officeOverhead: 0, sellingOverhead: 0, distributionOverhead: 0 };
  const derivedPurchases =
    sheet?.rows.find((r) => r.label === 'Add: Purchases of raw materials')?.figure.value ?? undefined;

  const setStock = (key: keyof StockAdjustments, value: number): void =>
    update((f) => {
      if (f.products.length === 1 && f.stocks?.[key] !== undefined) {
        return { ...f, stocks: { ...f.stocks, [key]: value } };
      }
      return {
        ...f,
        products: f.products.map((p) =>
          p.id === activeProductId ? { ...p, stocks: { ...(p.stocks ?? {}), [key]: value } } : p,
        ),
      };
    });

  const setPeriod = (key: 'officeOverhead' | 'sellingOverhead' | 'distributionOverhead', value: number): void =>
    update((f) => {
      if (f.products.length === 1 && f.periodCosts?.[key] !== undefined) {
        return { ...f, periodCosts: { ...f.periodCosts, [key]: value } };
      }
      return {
        ...f,
        products: f.products.map((p) =>
          p.id === activeProductId ? { ...p, periodCosts: { ...(p.periodCosts ?? {}), [key]: value } } : p,
        ),
      };
    });

  const productName = sc.value?.product.name ?? 'this product';

  return (
    <div className="screen">
      <Section
        title="Cost sheet"
        lede={
          <>
            The period&rsquo;s cost, in the order it accumulates. The manufacturing lines come from the standard cost
            multiplied by the volume, so this sheet cannot disagree with the product master. Adjustments are indented.
          </>
        }
        basis={
          basis && sc.value ? (
            <BasisToggle
              options={basis.options}
              value={basis.basis}
              caption={
                compare
                  ? `${sc.value.product.name}: standard against actual, ${perUnit ? 'for one unit' : `for ${compare.output.value.toLocaleString('en-IN')} units`}`
                  : `${sc.value.product.name}: the standard sheet for ${units.toLocaleString('en-IN')} planned units${perUnit ? ', read per unit' : ''}`
              }
            />
          ) : undefined
        }
        actions={
          sheet ? (
            <Button
              onClick={() =>
                downloadCsv(`${factory.id}-cost-sheet.csv`, [
                  compare
                    ? ['Particulars', 'Standard (INR)', 'Actual (INR)', 'Variance (INR)']
                    : ['Particulars', 'Amount (INR)', 'Per unit (INR)'],
                  ...(compare
                    ? compare.rows.map((r) => [
                        r.label,
                        r.standard.value,
                        r.actual?.value ?? '',
                        r.variance && r.verdict !== 'NIL' ? `${r.variance.value} ${r.verdict}` : '',
                      ])
                    : sheet.rows.map((r) => [
                        r.label,
                        r.figure.value,
                        units > 0 ? Math.round((r.figure.value / units) * 100) / 100 : '',
                      ])),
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
            <Stat label={`Prime cost${each}`} hint={compare ? headline(compare, 'Prime cost', perUnit) : undefined}>
              <Figure
                of={
                  compare?.rows.find((r) => r.label === 'Prime cost')?.actual
                    ? compared(compare.rows.find((r) => r.label === 'Prime cost')?.actual ?? sheet.primeCost)
                    : statement(sheet.primeCost)
                }
                size="lg"
              />
            </Stat>
            <Stat
              label={`Works cost${each}`}
              hint={compare ? headline(compare, 'Works cost / Factory cost', perUnit) : undefined}
            >
              <Figure
                of={
                  compare?.rows.find((r) => r.label === 'Works cost / Factory cost')?.actual
                    ? compared(
                        compare.rows.find((r) => r.label === 'Works cost / Factory cost')?.actual ?? sheet.worksCost,
                      )
                    : statement(sheet.worksCost)
                }
                size="lg"
              />
            </Stat>
            <Stat
              label={`Cost of sales${each}`}
              tone="cost"
              hint={compare ? headline(compare, 'Cost of sales', perUnit) : undefined}
            >
              <Figure
                of={compare?.costOfSales.actual ? compared(compare.costOfSales.actual) : statement(sheet.costOfSales)}
                size="lg"
                tone="cost"
              />
            </Stat>
            <Stat
              label={`Profit${each}`}
              tone={(compare?.profit.actual ?? sheet.profit).value >= 0 ? 'fav' : 'adv'}
              hint={
                compare
                  ? headline(compare, 'Add: Profit', perUnit)
                  : perUnit
                    ? `${formatINR(sheet.profit.value)} on ${units.toLocaleString('en-IN')} units`
                    : `on ${units.toLocaleString('en-IN')} units`
              }
            >
              <Figure
                of={compare?.profit.actual ? compared(compare.profit.actual) : statement(sheet.profit)}
                size="lg"
              />
            </Stat>
          </StatRow>

          <div className="grid-2 mt">
            <div className="cs-wrap">
              {compare ? (
                <ComparativeSheet sheet={compare} productName={sc.value.product.name} perUnit={perUnit} />
              ) : (
                <Panel title={`Cost sheet: ${sc.value.product.name}`} flush>
                  <table className="dtable cs-table">
                    <thead>
                      <tr>
                        <th>Particulars</th>
                        {perUnit ? (
                          <>
                            <th className="num">Per unit</th>
                            <th className="num">Total, {units.toLocaleString('en-IN')} units</th>
                          </>
                        ) : (
                          <>
                            <th className="num">Total, {units.toLocaleString('en-IN')} units</th>
                            <th className="num">Per unit</th>
                          </>
                        )}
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
                            <Figure of={statement(row.figure)} size={row.level === 'total' ? 'md' : 'sm'} />
                          </td>
                          <td className="num cell-dim">
                            {perUnit
                              ? formatINR(row.figure.value)
                              : units > 0
                                ? formatINR(row.figure.value / units)
                                : 'nil'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Panel>
              )}

              <p className="cs-note">
                <span className="cs-swatch" />
                {compare
                  ? 'Both columns are at the output actually achieved, so nothing on this sheet is a volume difference.'
                  : comparative
                    ? `This is the plan, a forecast, so it has no actuals beside it. Choose Actual or Per unit above to see the sheet against what happened on ${comparative.output.value.toLocaleString('en-IN')} units.`
                    : 'Indented italic lines are the adjustments Sir marks in blue on slide 38.'}
              </p>
            </div>

            <div>
              <Panel title="Volume">
                <label className="pm-field">
                  <span className="label">Planned units, produced and sold</span>
                  <NumberInput
                    value={units}
                    min={0}
                    ariaLabel="Planned units"
                    onCommit={(u) => {
                      if (activeProductId) setUnits(activeProductId, u);
                    }}
                  />
                </label>
                <p className="cs-volume-note">
                  The same planned volume as Break-even, Cost flow and Foreman: change it here and it changes there.
                  {comparative
                    ? ` The actual output, ${comparative.output.value.toLocaleString('en-IN')} units, is a recorded fact and is changed on the Variances screen, where the actuals are entered.`
                    : ''}
                </p>
              </Panel>

              <Panel
                title={`Stock adjustments: ${productName}`}
                subtitle="This product's own stocks for the period. Leave them empty and the sheet collapses to the plain slide-36 form."
                className="mt"
                collapsible
                persistKey="cs-stocks"
                summary={`${Object.values(stocks).filter((v) => v !== 0).length} set`}
              >
                <div className="grid-3">
                  {(
                    [
                      ['openingRawMaterial', 'Opening raw material'],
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
                        value={stocks[key] ?? 0}
                        suffix="&#8377;"
                        ariaLabel={label}
                        onCommit={(v) => setStock(key, v)}
                      />
                    </label>
                  ))}
                </div>
                {derivedPurchases !== undefined ? (
                  <p className="cs-volume-note">
                    Purchases of raw material, {formatINR(derivedPurchases)}, are not typed in: they are what
                    brings consumption to the standard cost, opening + purchases &minus; closing + freight =
                    material at standard. So the sheet&rsquo;s direct materials always agree with the
                    product master.
                  </p>
                ) : null}
              </Panel>

              <Panel
                title={`Period overheads: ${productName}`}
                subtitle="The administration, selling and distribution overheads this product bears. The plant's fixed costs on Break-even and Cost flow are the sum across products."
                className="mt"
                collapsible
                persistKey="cs-period"
                summary={formatINR(period.officeOverhead + period.sellingOverhead + period.distributionOverhead)}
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
                        value={period[key]}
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
