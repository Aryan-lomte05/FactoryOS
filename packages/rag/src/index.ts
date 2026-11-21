/**
 * Retrieval over the syllabus.
 *
 * The corpus is the lecture decks and tutorial sheets, extracted at build time
 * by scripts/ingest_corpus.py and committed as JSON. It is loaded once and
 * indexed in memory; there is no server, no database and no network call, so
 * retrieval works exactly as well in a room with no Wi-Fi.
 *
 * The division of labour in this project, stated plainly:
 *
 *   the engine   computes figures          - arithmetic, never a model
 *   this package finds what was taught     - retrieval, never a model
 *   Foreman      puts them into sentences  - a model, never a figure
 */

import corpus from '../data/corpus.json' with { type: 'json' };
import { SyllabusIndex, type CorpusFile } from './search.js';

export * from './search.js';
export * from './tokenize.js';

let singleton: SyllabusIndex | undefined;

/** The index, built on first use and reused thereafter. */
export function syllabus(): SyllabusIndex {
  singleton ??= new SyllabusIndex(corpus as unknown as CorpusFile);
  return singleton;
}

export const CORPUS = corpus as unknown as CorpusFile;
