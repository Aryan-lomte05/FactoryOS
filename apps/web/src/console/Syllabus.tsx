/**
 * The syllabus: search what was actually taught.
 *
 * Foreman answers questions *about this factory* from the engine. This screen
 * answers questions *about the subject* from the course's own slides — and
 * shows the retrieval working rather than hiding it behind a chat box, so the
 * citations under a Foreman answer can be checked against their source.
 *
 * Everything here runs in the browser against a corpus committed to the repo.
 * No server, no database, no network, no API key.
 */

import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { ChevronRight, Search, X } from 'lucide-react';
import clsx from 'clsx';
import { syllabus, CORPUS, type Hit } from '@factoryos/rag';
import { Button, Empty, Panel, Pill, Section, Segmented } from '../components/ui';
import './syllabus.css';
import { plain } from '../components/text';

const MODULE_OPTIONS: ReadonlyArray<{ value: number | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  ...[1, 2, 3, 4, 5].map((m) => ({ value: m, label: `Module ${m}` })),
];

/**
 * Mark the query terms the index matched inside a snippet. The terms are
 * escaped before they reach the pattern, so a query like "c++" or "(a)" is a
 * literal search and never a broken regular expression.
 */
function highlight(text: string, terms: readonly string[]): ReactNode {
  const usable = terms.filter((t) => t.length > 1);
  if (usable.length === 0) return text;
  const escaped = usable.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp(`\\b(${escaped.join('|')})\\w*`, 'gi');
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    const at = m.index ?? 0;
    if (at > last) parts.push(text.slice(last, at));
    parts.push(<mark key={at}>{m[0]}</mark>);
    last = at + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

const SAMPLE_QUERIES = [
  'allocation vs apportionment',
  'break even point formula',
  'margin of safety',
  'material price variance',
  'overhead absorption rate',
  'going concern concept',
  'contract account WIP',
  'economic batch quantity',
];

export function Syllabus(): ReactElement {
  const index = useMemo(() => syllabus(), []);
  const [query, setQuery] = useState('');
  const [moduleFilter, setModuleFilter] = useState<number | 'all'>('all');
  const [open, setOpen] = useState<string | null>(null);

  const hits = useMemo(() => {
    if (query.trim().length < 2) return [];
    return index.search(query, {
      limit: 12,
      ...(moduleFilter === 'all' ? {} : { module: moduleFilter }),
    });
  }, [index, query, moduleFilter]);

  const words = useMemo(
    () => CORPUS.chunks.reduce((a, c) => a + c.text.split(/\s+/).length, 0),
    [],
  );

  return (
    <div className="screen">
      <Section
        title="Syllabus"
        lede={
          <>
            Every lecture deck and tutorial sheet, indexed and searchable. This is the same retrieval
            Foreman uses to ground its answers, shown working, so a citation under an answer can
            be checked against the slide it came from.
          </>
        }
      />

      <div className="syl-search">
        <Search size={16} className="syl-search-icon" aria-hidden="true" />
        <input
          className="syl-input"
          value={query}
          placeholder="Ask the syllabus: how is a service department re-apportioned?"
          aria-label="Search the syllabus"
          autoFocus
          onChange={(e) => setQuery(e.target.value)}
        />
        {query ? (
          <button type="button" className="syl-clear" onClick={() => setQuery('')} aria-label="Clear">
            <X size={14} />
          </button>
        ) : null}
      </div>

      <div className="syl-filters">
        <Segmented value={moduleFilter} options={MODULE_OPTIONS} onChange={setModuleFilter} ariaLabel="Module" />
        <dl className="syl-meta" title={`index digest ${index.digest}`}>
          <div>
            <dt>documents</dt>
            <dd className="num">{CORPUS.documents.length}</dd>
          </div>
          <div>
            <dt>passages</dt>
            <dd className="num">{index.size}</dd>
          </div>
          <div>
            <dt>words</dt>
            <dd className="num">{words.toLocaleString('en-IN')}</dd>
          </div>
          <div>
            <dt>vocabulary</dt>
            <dd className="num">{index.vocabularySize.toLocaleString('en-IN')}</dd>
          </div>
          <div>
            <dt>built</dt>
            <dd className="num">{index.builtAt}</dd>
          </div>
        </dl>
      </div>

      {query.trim().length < 2 ? (
        <Panel title="Try one of these" className="mt">
          <div className="syl-samples">
            {SAMPLE_QUERIES.map((q) => (
              <Button key={q} size="sm" onClick={() => setQuery(q)}>
                {q}
              </Button>
            ))}
          </div>
          <p className="syl-note">
            Retrieval is BM25 over the extracted slides, with abbreviations expanded before matching,
            so <code>BEP</code> finds a slide that only ever writes &ldquo;break even
            point&rdquo;, and <code>&#8377;10,85,000</code> finds one that prints{' '}
            <code>10,85,000</code>. It runs in about a millisecond and needs no model.
          </p>
        </Panel>
      ) : hits.length === 0 ? (
        <Empty>
          Nothing in the course material matches that. The index covers Modules 1 to 5 and the
          tutorials; it will not answer from anywhere else.
        </Empty>
      ) : (
        <ol className="syl-results mt">
          {hits.map((hit, i) => (
            <Result
              key={hit.chunk.id}
              hit={hit}
              rank={i + 1}
              best={hits[0]?.score ?? 1}
              open={open === hit.chunk.id}
              onToggle={() => setOpen(open === hit.chunk.id ? null : hit.chunk.id)}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

function Result({
  hit,
  rank,
  best,
  open,
  onToggle,
}: {
  hit: Hit;
  rank: number;
  best: number;
  open: boolean;
  onToggle: () => void;
}): ReactElement {
  const relevance = Math.round((hit.score / best) * 100);

  return (
    <li className={clsx('syl-hit panel', open && 'syl-hit-open')}>
      <button type="button" className="syl-hit-head" onClick={onToggle} aria-expanded={open}>
        <ChevronRight size={15} strokeWidth={2} className="syl-chev" aria-hidden="true" />
        <span className="syl-rank mono">{String(rank).padStart(2, '0')}</span>
        <span className="syl-hit-main">
          <span className="syl-hit-title">{plain(hit.chunk.heading || hit.chunk.doc_title)}</span>
          <span className="syl-hit-snippet">{highlight(plain(hit.snippet), hit.matched)}</span>
        </span>
        <span className="syl-hit-meta">
          <Pill tone={hit.chunk.kind === 'module' ? 'cost' : 'neutral'}>{plain(hit.chunk.cite)}</Pill>
          <span className="syl-score mono" title={`relevance ${relevance}% of best hit`}>
            {relevance}%
          </span>
        </span>
      </button>

      {open ? (
        <div className="syl-hit-body">
          <pre className="syl-full">{plain(hit.chunk.text)}</pre>
          <p className="syl-matched">
            matched&nbsp;
            {hit.matched.map((t) => (
              <code key={t}>{t}</code>
            ))}
          </p>
        </div>
      ) : null}
    </li>
  );
}
