/**
 * The whole plant, not one product.
 *
 * Sir's exercises each concern a single product, because a single product is
 * what fits on a slide. A factory does not work that way: several products
 * compete for the same machine hours, share the same overhead pools, and are
 * sold in a mix. Three things only appear once there is more than one product,
 * and all three are here.
 *
 *   Capacity. Each department has budgeted hours. The product mix consumes
 *     them. Planning more than the plant can run is the first thing a costing
 *     system should catch, and no single-product model can see it.
 *
 *   Mix break-even. With one product, break-even is fixed cost over
 *     contribution. With several, contribution per unit differs by product, so
 *     break-even depends on the mix: it is fixed cost over the weighted
 *     average contribution of one "basket" of the planned mix.
 *
 *   Over- and under-absorption. Absorption rates are set on budgeted hours. If
 *     the mix actually run consumes different hours, the overhead absorbed is
 *     not the overhead incurred, and the difference has to go somewhere. This
 *     is the figure that embarrasses a factory at year end.
 */

import type { Factory } from './model.js';
import { plantPeriodCosts, productionDepartments } from './model.js';
import type { OverheadResult } from './overhead/index.js';
import { runOverheads } from './overhead/index.js';
import type { StandardCost } from './standard-cost/index.js';
import { hoursInDepartment, standardCostOf } from './standard-cost/index.js';
import type { Traced } from './traced.js';
import { calc, diff, leaf, quotient, sum } from './traced.js';
import { safeDiv } from './money/index.js';

/** Planned volume for one product in the period. */
export interface PlanLine {
  readonly productId: string;
  readonly units: number;
  /** Overrides the product's own selling price for this plan. */
  readonly sellingPrice?: number;
}

export interface DepartmentLoad {
  readonly departmentId: string;
  readonly departmentName: string;
  readonly basis: 'labour-hour' | 'machine-hour';
  readonly budgetedHours: Traced;
  readonly plannedHours: Traced;
  readonly utilisation: Traced;
  /** True when the plan asks for more hours than the department has. */
  readonly overloaded: boolean;
  readonly spareHours: Traced;
}

export interface ProductPlan {
  readonly productId: string;
  readonly productName: string;
  readonly units: number;
  readonly standard: StandardCost;
  readonly sellingPrice: Traced;
  readonly variableCostPerUnit: Traced;
  readonly contributionPerUnit: Traced;
  readonly totalContribution: Traced;
  readonly revenue: Traced;
  /** Share of the plan's total units. Drives the mix break-even. */
  readonly mixShare: number;
}

export interface PlantResult {
  readonly factory: Factory;
  readonly overheads: OverheadResult;
  readonly products: readonly ProductPlan[];
  readonly loads: readonly DepartmentLoad[];
  readonly revenue: Traced;
  readonly totalContribution: Traced;
  readonly fixedCosts: Traced;
  readonly profit: Traced;
  /** Contribution earned by one basket of the planned mix. */
  readonly contributionPerBasket: Traced;
  readonly breakEvenBaskets: Traced;
  /** Break-even volume of each product, at the planned mix. */
  readonly breakEvenByProduct: ReadonlyMap<string, Traced>;
  readonly breakEvenRevenue: Traced;
  readonly marginOfSafety: Traced;
  readonly absorption: AbsorptionOutcome;
  readonly warnings: readonly string[];
}

export interface AbsorptionOutcome {
  readonly incurred: Traced;
  readonly absorbed: Traced;
  /** Positive means over-absorbed: the plan recovers more than was spent. */
  readonly difference: Traced;
  readonly verdict: 'over-absorbed' | 'under-absorbed' | 'exact';
}

/**
 * Cost the whole plan. Pure, like everything else here, so a scenario is this
 * function applied to a modified factory.
 */
export function runPlant(factory: Factory, plan: readonly PlanLine[]): PlantResult {
  const overheads = runOverheads(factory);
  const warnings: string[] = [];

  /* ---- each product, costed and contributing --------------------------- */

  const totalUnits = plan.reduce((a, l) => a + l.units, 0);

  const products: ProductPlan[] = plan.map((line) => {
    const standard = standardCostOf(factory, line.productId, overheads);
    const price = line.sellingPrice ?? standard.product.sellingPrice ?? 0;
    if (price <= 0) {
      warnings.push(
        `${standard.product.name} has no selling price, so it contributes nothing to break-even.`,
      );
    }

    const sellingPrice = leaf(`${standard.product.name} selling price`, price, 'INR/unit', {
      source: { kind: 'assumption', id: `price:${line.productId}`, label: 'Selling price' },
    });
    const units = leaf(`${standard.product.name} planned units`, line.units, 'units', {
      source: { kind: 'assumption', id: `plan:${line.productId}`, label: 'Planned volume' },
    });

    // Variable cost is prime cost: absorbed factory overhead is a fixed pool
    // recovered through the rate, not a cost that varies with this unit.
    const variableCostPerUnit = calc(
      `${standard.product.name} variable cost`,
      standard.primeCost.value,
      'INR/unit',
      'Direct material + Direct labour',
      [standard.materialCost, standard.labourCost],
      { note: 'Absorbed overhead is excluded: it is a fixed pool, recovered through the rate.' },
    );

    const contributionPerUnit = diff(
      `${standard.product.name} contribution`,
      'INR/unit',
      sellingPrice,
      variableCostPerUnit,
      { cite: 'M4 s38' },
    );

    return {
      productId: line.productId,
      productName: standard.product.name,
      units: line.units,
      standard,
      sellingPrice,
      variableCostPerUnit,
      contributionPerUnit,
      totalContribution: calc(
        `${standard.product.name} total contribution`,
        contributionPerUnit.value * line.units,
        'INR',
        'Contribution per unit × Planned units',
        [contributionPerUnit, units],
      ),
      revenue: calc(
        `${standard.product.name} revenue`,
        price * line.units,
        'INR',
        'Selling price × Planned units',
        [sellingPrice, units],
      ),
      mixShare: safeDiv(line.units, totalUnits),
    };
  });

  /* ---- capacity: does the plan fit in the plant? ------------------------ */

  const loads: DepartmentLoad[] = productionDepartments(factory).map((dept) => {
    const basis = dept.absorbOn ?? 'labour-hour';
    const budget = basis === 'machine-hour' ? (dept.machineHours ?? 0) : (dept.labourHours ?? 0);
    const planned = products.reduce((a, p) => a + hoursInDepartment(p.standard, dept.id) * p.units, 0);

    const budgetedHours = leaf(`${dept.name} budgeted hours`, budget, 'hours', {
      source: { kind: 'overhead', id: `${dept.id}.hours`, label: `${dept.name} budgeted hours` },
    });
    const plannedHours = leaf(`${dept.name} hours required by the plan`, planned, 'hours');
    const utilisation = quotient(`${dept.name} utilisation`, 'percent', plannedHours, budgetedHours);
    const overloaded = planned > budget + 1e-9;

    if (overloaded) {
      warnings.push(
        `${dept.name} is over capacity: the plan needs ${planned.toFixed(1)} hours against ${budget.toFixed(1)} budgeted.`,
      );
    }

    return {
      departmentId: dept.id,
      departmentName: dept.name,
      basis,
      budgetedHours,
      plannedHours,
      utilisation,
      overloaded,
      spareHours: diff(`${dept.name} spare hours`, 'hours', budgetedHours, plannedHours),
    };
  });

  /* ---- the plan's economics --------------------------------------------- */

  const revenue = sum('Planned revenue', 'INR', products.map((p) => p.revenue));
  const totalContribution = sum('Total contribution', 'INR', products.map((p) => p.totalContribution));

  const period = plantPeriodCosts(factory);
  const absorbedOverhead = products.reduce((a, p) => a + p.standard.overheadCost.value * p.units, 0);

  const fixedParts: Traced[] = [
    leaf('Factory overhead pool', overheads.primary.grandTotal.value, 'INR'),
    leaf('Administration overhead', period.officeOverhead, 'INR'),
    leaf('Selling overhead', period.sellingOverhead, 'INR'),
    leaf('Distribution overhead', period.distributionOverhead, 'INR'),
  ];
  const fixedCosts = sum('Fixed costs', 'INR', fixedParts, {
    note: 'The overhead pool as incurred, plus the period costs. Not the amount absorbed.',
  });

  const profit = diff('Planned profit', 'INR', totalContribution, fixedCosts);

  /* ---- mix break-even -----------------------------------------------------
   * One "basket" is the planned mix in miniature: if the plan is 3 benches to
   * 1 table, a basket is 0.75 of a bench and 0.25 of a table. Break-even is
   * the number of baskets whose contribution covers the fixed costs, and the
   * per-product figures follow from the mix. */

  const contributionPerBasket = calc(
    'Contribution per basket of the planned mix',
    products.reduce((a, p) => a + p.contributionPerUnit.value * p.mixShare, 0),
    'INR',
    products.map((p) => `${(p.mixShare * 100).toFixed(1)}% × ${p.productName}`).join(' + '),
    products.map((p) => p.contributionPerUnit),
    {
      note: 'With more than one product, break-even depends on the mix, because each product contributes differently.',
    },
  );

  /* A break-even volume is a quantity other figures are multiplied by, not a
   * figure anyone pays. Rounding it to two decimals here and then multiplying
   * by a selling price would put rupees of error into the revenue, so these
   * are carried at full working precision and rounded only for display. */
  const breakEvenBaskets = quotient('Break-even (baskets of the mix)', 'units', fixedCosts, contributionPerBasket, {
    dp: 6,
  });

  const breakEvenByProduct = new Map<string, Traced>();
  for (const p of products) {
    breakEvenByProduct.set(
      p.productId,
      calc(
        `${p.productName} at break-even`,
        breakEvenBaskets.value * p.mixShare,
        'units',
        `Break-even baskets × ${(p.mixShare * 100).toFixed(1)}% mix share`,
        [breakEvenBaskets],
        { dp: 6 },
      ),
    );
  }

  const breakEvenRevenue = calc(
    'Break-even revenue',
    products.reduce((a, p) => a + (breakEvenByProduct.get(p.productId)?.value ?? 0) * p.sellingPrice.value, 0),
    'INR',
    'Each product at its break-even volume, at its selling price',
    [...breakEvenByProduct.values()],
  );

  const marginOfSafety = diff('Margin of safety', 'INR', revenue, breakEvenRevenue, {
    cite: 'M4 s39',
  });

  /* ---- over- and under-absorption ------------------------------------------ */

  const incurred = leaf('Overhead incurred', overheads.primary.grandTotal.value, 'INR', {
    note: 'What the factory actually spent on overhead in the period.',
  });
  const absorbed = leaf('Overhead absorbed by the plan', absorbedOverhead, 'INR', {
    note: 'What the products recovered through their absorption rates.',
  });
  const difference = diff('Over / (under) absorption', 'INR', absorbed, incurred, {
    note: 'Positive means the plan recovers more overhead than was spent; negative means some was never recovered.',
  });
  const verdict: AbsorptionOutcome['verdict'] =
    Math.abs(difference.value) < 0.5 ? 'exact' : difference.value > 0 ? 'over-absorbed' : 'under-absorbed';

  if (verdict === 'under-absorbed') {
    warnings.push(
      `The plan under-absorbs overhead by ₹${Math.abs(difference.value).toLocaleString('en-IN')}: the rates were set on budgeted hours the plan does not use.`,
    );
  }

  return {
    factory,
    overheads,
    products,
    loads,
    revenue,
    totalContribution,
    fixedCosts,
    profit,
    contributionPerBasket,
    breakEvenBaskets,
    breakEvenByProduct,
    breakEvenRevenue,
    marginOfSafety,
    absorption: { incurred, absorbed, difference, verdict },
    warnings,
  };
}

/* ------------------------------------------------------------ bottleneck work
 * When a department is the constraint, the product to make more of is not the
 * one with the highest contribution per unit, but the highest contribution per
 * hour of that constraint. This is the one piece of decision-making a costing
 * system is uniquely able to give, and it falls straight out of the model. */

export interface RankedByConstraint {
  readonly productId: string;
  readonly productName: string;
  readonly hoursOnConstraint: number;
  readonly contributionPerUnit: number;
  readonly contributionPerConstraintHour: number;
}

export function rankByConstraint(plant: PlantResult, departmentId: string): RankedByConstraint[] {
  return plant.products
    .map((p) => {
      const hours = hoursInDepartment(p.standard, departmentId);
      return {
        productId: p.productId,
        productName: p.productName,
        hoursOnConstraint: hours,
        contributionPerUnit: p.contributionPerUnit.value,
        contributionPerConstraintHour: safeDiv(p.contributionPerUnit.value, hours),
      };
    })
    .sort((a, b) => b.contributionPerConstraintHour - a.contributionPerConstraintHour);
}

/** The department the plan loads hardest. The plant's constraint. */
export function bottleneck(plant: PlantResult): DepartmentLoad | undefined {
  return [...plant.loads].sort((a, b) => b.utilisation.value - a.utilisation.value)[0];
}
