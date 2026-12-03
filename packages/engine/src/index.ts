/**
 * FactoryOS engine.
 *
 * Pure TypeScript, no dependencies, no I/O, no hidden state. Every exported
 * function is a function of its arguments alone, which is what lets the app
 * clone a factory into a scenario and re-derive the whole chain, and what lets
 * the proof suite reproduce a textbook answer exactly.
 *
 * The chain, in the order the product tells it:
 *
 *   overhead ledger ->  runOverheads        ->  absorption rate per department
 *   BOM + routing   ->  standardCostOf      ->  standard cost per unit
 *   period figures  ->  buildCostSheet      ->  cost of sales
 *   price + costs   ->  marginalCosting     ->  break-even, margin of safety
 *   actuals         ->  varianceReport      ->  why it cost what it cost
 */

export * from './money/index.js';
export * from './traced.js';
export * from './model.js';
export * from './overhead/index.js';
export * from './standard-cost/index.js';
export * from './cost-sheet/index.js';
export * from './cost-sheet/reconcile.js';
export * from './cost-sheet/comparative.js';
export * from './marginal/index.js';
export * from './variance/index.js';
export * from './validate.js';
export * from './plant.js';
export * from './chain.js';
