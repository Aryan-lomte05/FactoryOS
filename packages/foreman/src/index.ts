/**
 * Foreman: the analyst inside FactoryOS.
 *
 *   buildBrief()      everything the engine knows about this company, as plain
 *                     sentences, rebuilt on every question so it is never stale
 *   relevantSlides()  lecture slides that genuinely bear on the question
 *   ask()             a model writes from those two and nothing else, and every
 *                     figure in its answer is checked against them before it is
 *                     shown
 *
 * The model never computes a figure, and since the check, it cannot get one
 * past either: an answer carrying a number the engine did not produce is
 * retried once and otherwise replaced by the engine's own sentences.
 */

export * from './brief.js';
export * from './verify.js';
export * from './providers.js';
export * from './ask.js';
export * from './trail.js';
export * from './whatif.js';
