/**
 * The cost sheet -- Module 3, slides 36 to 39.
 *
 * Slide 36 is the plain sheet. Slide 38 names the adjustments and slide 39
 * works them through: raw material stock movements and inward freight before
 * prime cost, work-in-progress and scrap before works cost, finished goods
 * before cost of goods sold.
 *
 * We build the full slide-39 ladder. With every adjustment left out it
 * collapses exactly to slide 36, so one function serves both.
 */

import type { Traced } from '../traced.js';
import { calc, diff, leaf, quotient, sum } from '../traced.js';

export interface CostSheetInput {
  /** Units produced in the period. Used for the "Rs. / Unit" column. */
  readonly productionQty?: number;

  /** Direct material, either given outright or built from stock movements. */
  readonly directMaterials?: number;
  readonly openingRawMaterial?: number;
  readonly rawMaterialPurchases?: number;
  readonly closingRawMaterial?: number;
  readonly inwardFreight?: number;

  readonly directLabour: number;
  readonly directExpenses?: number;

  readonly factoryOverheads?: number;
  readonly openingWip?: number;
  readonly closingWip?: number;
  readonly saleOfScrap?: number;

  readonly adminOverheads?: number;

  readonly openingFinishedGoods?: number;
  readonly closingFinishedGoods?: number;

  readonly sellingAndDistributionOverheads?: number;

  /** Give either the profit or the sales figure; the other is derived. */
  readonly profit?: number;
  readonly sales?: number;
}

export interface CostSheetRow {
  readonly label: string;
  readonly figure: Traced;
  /** Sub-items are indented under their subtotal in the UI. */
  readonly level: 'adjustment' | 'element' | 'subtotal' | 'total';
  /** Slide 38 marks adjustments in blue; we mark them in the data. */
  readonly isAdjustment: boolean;
}

export interface CostSheet {
  readonly rows: readonly CostSheetRow[];
  readonly directMaterials: Traced;
  readonly primeCost: Traced;
  readonly worksCost: Traced;
  readonly costOfProduction: Traced;
  readonly costOfGoodsSold: Traced;
  readonly costOfSales: Traced;
  readonly profit: Traced;
  readonly sales: Traced;
  /** Per-unit column, present only when a production quantity is given. */
  readonly perUnit?: {
    readonly primeCost: Traced;
    readonly worksCost: Traced;
    readonly costOfProduction: Traced;
    readonly costOfSales: Traced;
    readonly sales: Traced;
  };
}

const money = (label: string, value: number, id: string, cite?: string): Traced =>
  leaf(label, value, 'INR', {
    source: { kind: 'stock', id, label },
    ...(cite === undefined ? {} : { cite }),
  });

export function buildCostSheet(input: CostSheetInput): CostSheet {
  const rows: CostSheetRow[] = [];
  const push = (label: string, figure: Traced, level: CostSheetRow['level'], isAdjustment = false): void => {
    rows.push({ label, figure, level, isAdjustment });
  };

  /* ---- direct materials, with stock movements (slide 39) ---------------- */

  let directMaterials: Traced;
  const usesStockMovement =
    input.openingRawMaterial !== undefined ||
    input.rawMaterialPurchases !== undefined ||
    input.closingRawMaterial !== undefined ||
    input.inwardFreight !== undefined;

  if (usesStockMovement) {
    const opening = money('Opening stock of raw materials', input.openingRawMaterial ?? 0, 'rm.opening', 'M3 s39');
    const purchases = money('Purchases of raw materials', input.rawMaterialPurchases ?? 0, 'rm.purchases', 'M3 s39');
    const closing = money('Closing stock of raw materials', input.closingRawMaterial ?? 0, 'rm.closing', 'M3 s39');
    const freight = money('Inward freight', input.inwardFreight ?? 0, 'rm.freight', 'M3 s39');

    push('Opening stock of raw materials', opening, 'adjustment', true);
    push('Add: Purchases of raw materials', purchases, 'adjustment', true);
    push('Less: Closing stock of raw materials', closing, 'adjustment', true);
    push('Add: Inward freight', freight, 'adjustment', true);

    directMaterials = calc(
      'Direct materials',
      opening.value + purchases.value - closing.value + freight.value,
      'INR',
      'Opening RM + Purchases − Closing RM + Inward freight',
      [opening, purchases, closing, freight],
      { cite: 'M3 s38 — material adjustments' },
    );
  } else {
    directMaterials = money('Direct materials', input.directMaterials ?? 0, 'dm', 'M3 s36');
  }
  push('Direct materials', directMaterials, 'element');

  /* ---- prime cost -------------------------------------------------------- */

  const directLabour = money('Direct labour', input.directLabour, 'dl', 'M3 s36');
  const directExpenses = money('Direct expenses', input.directExpenses ?? 0, 'de', 'M3 s36');
  push('Direct labour', directLabour, 'element');
  if (input.directExpenses !== undefined) push('Direct expenses', directExpenses, 'element');

  const primeCost = sum('Prime cost', 'INR', [directMaterials, directLabour, directExpenses], {
    cite: 'M3 s36 — Prime Cost',
  });
  push('Prime cost', primeCost, 'subtotal');

  /* ---- works / factory cost --------------------------------------------- */

  const factoryOverheads = money('Factory overheads', input.factoryOverheads ?? 0, 'foh', 'M3 s36');
  const openingWip = money('Opening WIP', input.openingWip ?? 0, 'wip.opening', 'M3 s39');
  const closingWip = money('Closing WIP', input.closingWip ?? 0, 'wip.closing', 'M3 s39');
  const saleOfScrap = money('Sale of scrap', input.saleOfScrap ?? 0, 'scrap', 'M3 s39');

  push('Add: Factory overheads', factoryOverheads, 'element');
  if (input.openingWip !== undefined) push('Add: Opening WIP', openingWip, 'adjustment', true);
  if (input.closingWip !== undefined) push('Less: Closing WIP', closingWip, 'adjustment', true);
  if (input.saleOfScrap !== undefined) push('Less: Sale of scrap', saleOfScrap, 'adjustment', true);

  const worksCost = calc(
    'Works cost',
    primeCost.value + factoryOverheads.value + openingWip.value - closingWip.value - saleOfScrap.value,
    'INR',
    'Prime cost + Factory overheads + Opening WIP − Closing WIP − Sale of scrap',
    [primeCost, factoryOverheads, openingWip, closingWip, saleOfScrap],
    { cite: 'M3 s38 — Factory Cost' },
  );
  push('Works cost / Factory cost', worksCost, 'subtotal');

  /* ---- cost of production ------------------------------------------------ */

  const adminOverheads = money('Administration overheads', input.adminOverheads ?? 0, 'aoh', 'M3 s36');
  push('Add: Administration overheads', adminOverheads, 'element');

  const costOfProduction = sum('Cost of production', 'INR', [worksCost, adminOverheads], {
    cite: 'M3 s36 — Cost of Production',
  });
  push('Cost of production', costOfProduction, 'subtotal');

  /* ---- cost of goods sold ------------------------------------------------ */

  const openingFg = money('Opening finished goods', input.openingFinishedGoods ?? 0, 'fg.opening', 'M3 s39');
  const closingFg = money('Closing finished goods', input.closingFinishedGoods ?? 0, 'fg.closing', 'M3 s39');
  if (input.openingFinishedGoods !== undefined) push('Add: Opening finished goods', openingFg, 'adjustment', true);
  if (input.closingFinishedGoods !== undefined) push('Less: Closing finished goods', closingFg, 'adjustment', true);

  const costOfGoodsSold = calc(
    'Cost of goods sold',
    costOfProduction.value + openingFg.value - closingFg.value,
    'INR',
    'Cost of production + Opening FG − Closing FG',
    [costOfProduction, openingFg, closingFg],
    { cite: 'M3 s38 — COGS' },
  );
  if (input.openingFinishedGoods !== undefined || input.closingFinishedGoods !== undefined) {
    push('Cost of goods sold', costOfGoodsSold, 'subtotal');
  }

  /* ---- cost of sales, profit, sales -------------------------------------- */

  const sdOverheads = money(
    'Selling & distribution overheads',
    input.sellingAndDistributionOverheads ?? 0,
    'sdoh',
    'M3 s36',
  );
  push('Add: Selling & distribution overheads', sdOverheads, 'element');

  const costOfSales = sum('Cost of sales', 'INR', [costOfGoodsSold, sdOverheads], {
    cite: 'M3 s36/s39 — Cost of Sales',
  });
  push('Cost of sales', costOfSales, 'subtotal');

  let profit: Traced;
  let sales: Traced;
  if (input.sales !== undefined) {
    sales = money('Sales', input.sales, 'sales', 'M3 s36');
    profit = diff('Profit', 'INR', sales, costOfSales, { cite: 'M3 s36 — Profit' });
  } else {
    profit = money('Profit', input.profit ?? 0, 'profit', 'M3 s36');
    sales = sum('Sales', 'INR', [costOfSales, profit], { cite: 'M3 s36 — Sales' });
  }
  push('Add: Profit', profit, 'element');
  push('Sales', sales, 'total');

  /* ---- the per-unit column ----------------------------------------------- */

  const result: CostSheet = {
    rows,
    directMaterials,
    primeCost,
    worksCost,
    costOfProduction,
    costOfGoodsSold,
    costOfSales,
    profit,
    sales,
  };

  if (input.productionQty !== undefined && input.productionQty > 0) {
    const qty = leaf('Production quantity', input.productionQty, 'units', {
      source: { kind: 'assumption', id: 'productionQty', label: 'Production quantity' },
    });
    return {
      ...result,
      perUnit: {
        primeCost: quotient('Prime cost per unit', 'INR/unit', primeCost, qty),
        worksCost: quotient('Works cost per unit', 'INR/unit', worksCost, qty),
        costOfProduction: quotient('Cost of production per unit', 'INR/unit', costOfProduction, qty),
        costOfSales: quotient('Cost of sales per unit', 'INR/unit', costOfSales, qty),
        sales: quotient('Sales per unit', 'INR/unit', sales, qty),
      },
    };
  }

  return result;
}
