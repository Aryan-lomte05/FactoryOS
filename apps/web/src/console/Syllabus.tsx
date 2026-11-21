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

import { useMemo, useState, type ReactElement } from 'react';
import { Search, X } from 'lucide-react';
import clsx from 'clsx';
import { syllabus, CORPUS, type Hit } from '@factoryos/rag';
import { Button, Empty, Panel, Pill, Section, Stat, StatRow } from '../components/ui';
import './syllabus.css';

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
        ordinal="09"
        kicker="RETRIEVAL OVER THE COURSE MATERIAL"
        title="Syllabus"
        lede={
          <>
            Every lecture deck and tutorial sheet, indexed and searchable. This is the same retrieval
            Foreman uses to ground its answers &mdash; shown working, so a citation under an answer can
            be checked against the slide it came from.
          </>
        }
      />

      <StatRow>
        <Stat label="Documents" hint="5 modules · 9 tutorials · 1 reference">
          {CORPUS.documents.length}
        </Stat>
        <Stat label="Passages indexed">{index.size}</Stat>
        <Stat label="Words">{words.toLocaleString('en-IN')}</Stat>
        <Stat label="Vocabulary">{index.vocabularySize.toLocaleString('en-IN')}</Stat>
        <Stat label="Built" hint={`digest ${index.digest}`} tone="ingot">
          <span style={{ fontSize: 15 }}>{index.builtAt}</span>
        </Stat>
      </StatRow>

      <div className="syl-search mt">
        <Search size={16} className="syl-search-icon" aria-hidden="true" />
        <input
          className="syl-input"
          value={query}
          placeholder="Ask the syllabus — &ldquo;how is a service department re-apportioned?&rdquo;"
          aria-label="Search the syllabus"
          autoFocus
          onChange={(e) => setQuery(e.target.value)}
        />
        {query ? (
          <button className="syl-clear" onClick={() => setQuery('')} aria-label="Clear">
            <X size={14} />
          </button>
        ) : null}
      </div>

      <div className="syl-filters">
        <button
          className={clsx('chip', moduleFilter === 'all' && 'chip-on')}
          onClick={() => setModuleFilter('all')}
        >
          All
        </button>
        {[1, 2, 3, 4, 5].map((m) => (
          <button
            key={m}
            className={clsx('chip', moduleFilter === m && 'chip-on')}
            onClick={() => setModuleFilter(m)}
          >
            Module {m}
          </button>
        ))}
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
            Retrieval is BM25 over the extracted slides, with abbreviations expanded before matching
            &mdash; so <code>BEP</code> finds a slide that only ever writes &ldquo;break even
            point&rdquo;, and <code>&#8377;10,85,000</code> finds one that prints{' '}
            <code>10,85,000</code>. It runs in about a millisecond and needs no model.
          </p>
        </Panel>
      ) : hits.length === 0 ? (
        <Empty>
          Nothing in the course material matches that. The index covers Modules 1&ndash;5 and the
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
      <button className="syl-hit-head" onClick={onToggle} aria-expanded={open}>
        <span className="syl-rank mono">{String(rank).padStart(2, '0')}</span>
        <span className="syl-hit-main">
          <span className="syl-hit-title">{hit.chunk.heading || hit.chunk.doc_title}</span>
          <span className="syl-hit-snippet">{hit.snippet}</span>
        </span>
        <span className="syl-hit-meta">
          <Pill tone={hit.chunk.kind === 'module' ? 'cost' : 'neutral'}>{hit.chunk.cite}</Pill>
          <span className="syl-score mono" title={`relevance ${relevance}% of best hit`}>
            {relevance}%
          </span>
        </span>
      </button>

      {open ? (
        <div className="syl-hit-body">
          <pre className="syl-full">{hit.chunk.text}</pre>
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
