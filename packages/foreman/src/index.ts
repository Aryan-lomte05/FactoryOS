/**
 * Foreman: the analyst inside FactoryOS.
 *
 * The division of labour is the point. The engine computes; Foreman chooses
 * which computation answers the question and puts the result into sentences.
 * No figure in any answer is ever produced by a language model.
 *
 *   routeTopic()    which question is this, by keywords, instantly and offline
 *   collectFacts()  run the engine for that topic; these are the only numbers
 *   generate()      Groq, then Ollama, then no model at all
 *
 * Because the last step cannot fail, Foreman always answers -- less fluently
 * without a model, but never wrongly.
 */

export * from './facts.js';
export * from './providers.js';
export * from './ask.js';
