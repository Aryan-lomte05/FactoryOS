/**
 * Foreman, on screen.
 *
 * Every answer is written from two things only -- the company brief, which
 * the engine rebuilds from this factory on every question, and the lecture
 * slides that genuinely bear on it -- and every figure in it is checked
 * against those two before it is shown. The badge under each answer says how
 * many figures were checked, and when the AI could not support one, the
 * answer shown is the engine's own instead, and says so.
 *
 * Nobody is asked for a key. Every copy of FactoryOS calls the same relay,
 * which holds the project's key.
 */

import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Cloud, Cpu, RotateCcw, Send, ShieldCheck, Square, WifiOff } from 'lucide-react';
import {
  ask,
  DEFAULT_SETTINGS,
  probeOllama,
  suggestionsFor,
  type Answer,
  type AnswerCache,
  type LiveStep,
  type ProviderName,
  type ProviderSettings,
} from '@factoryos/foreman';
import { Button, Empty, Panel, Pill, Section, Select, TextInput } from '../components/ui';
import { usePlan, useStore } from '../state/store';
import { useFactory } from '../state/derive';
import { ForemanTrail, LiveTrail } from './ForemanTrail';

/* ------------------------------------------------------------- settings
 * v2: there is no key any more, so an old setting that carried one is
 * dropped rather than read. */

const SETTINGS_KEY = 'factoryos.foreman.v2';

function loadSettings(): ProviderSettings {
  try {
    localStorage.removeItem('factoryos.foreman.v1');
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<ProviderSettings>;
      return {
        ...DEFAULT_SETTINGS,
        ...(s.preferred ? { preferred: s.preferred } : {}),
        ...(s.groqModel ? { groqModel: s.groqModel } : {}),
        ...(s.ollamaUrl ? { ollamaUrl: s.ollamaUrl } : {}),
        ...(s.ollamaModel ? { ollamaModel: s.ollamaModel } : {}),
      };
    }
  } catch {
    /* Blocked storage: the defaults are fine. */
  }
  return DEFAULT_SETTINGS;
}

function saveSettings(s: ProviderSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* The session still works. */
  }
}

/* ---------------------------------------------------------------- cache
 * A question already answered for exactly these figures is answered again
 * instantly and costs nothing. The key carries the company's fingerprint, so
 * any edit anywhere in the factory makes every old answer unreachable. */

// v2: answers carry their trail. Older cached answers have none, so they are
// dropped rather than shown without one.
const CACHE_KEY = 'factoryos.foreman.cache.v2';
const CACHE_LIMIT = 60;

function browserCache(): AnswerCache {
  let store: Record<string, Answer> = {};
  try {
    localStorage.removeItem('factoryos.foreman.cache.v1');
    store = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Record<string, Answer>;
  } catch {
    store = {};
  }
  return {
    get: (k) => store[k],
    set: (k, v) => {
      store[k] = v;
      const keys = Object.keys(store);
      if (keys.length > CACHE_LIMIT) for (const old of keys.slice(0, keys.length - CACHE_LIMIT)) delete store[old];
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(store));
      } catch {
        /* Full or blocked: answers simply are not remembered. */
      }
    },
  };
}

const PROVIDER_ICON = { groq: Cloud, ollama: Cpu, offline: WifiOff } as const;

const PROVIDER_LABEL: Record<ProviderName, string> = {
  groq: 'FactoryOS AI (online)',
  ollama: 'Ollama on this laptop',
  offline: 'Engine only, no AI',
};

/* ------------------------------------------------------------ rendering */

/** Paragraphs, and short "- " lists the model writes for steps and actions. */
function Prose({ text }: { text: string }): ReactElement {
  const blocks = text.split(/\n{2,}/);
  return (
    <>
      {blocks.map((block, i) => {
        const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
        const isList = lines.length > 1 && lines.every((l) => /^([-*•]|\d+[.)])\s/.test(l));
        if (isList) {
          return (
            <ul key={i} className="fm-list">
              {lines.map((l, j) => (
                <li key={j}>{l.replace(/^([-*•]|\d+[.)])\s+/, '')}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={i} className="fm-para">
            {lines.join(' ')}
          </p>
        );
      })}
    </>
  );
}

/* ---------------------------------------------------------------- screen */

export function Foreman(): ReactElement {
  const factory = useFactory();
  const productId = useStore((s) => s.activeProductId);
  const plan = usePlan();

  const [settings, setSettings] = useState<ProviderSettings>(loadSettings);
  const [thread, setThread] = useState<Array<{ you: string; answer?: Answer }>>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState<LiveStep[]>([]);
  const [localModels, setLocalModels] = useState<string[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const cache = useMemo(() => browserCache(), []);

  useEffect(() => {
    if (settings.preferred === 'ollama') void probeOllama(settings).then(setLocalModels);
  }, [settings]);

  useEffect(() => {
    // Only once there is a conversation; on an empty thread this would drag
    // the page down and push the heading off screen.
    if (thread.length === 0) return;
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [thread, busy]);

  const update = (next: Partial<ProviderSettings>): void => {
    const merged = { ...settings, ...next };
    setSettings(merged);
    saveSettings(merged);
  };

  const send = async (question: string): Promise<void> => {
    if (!factory || !question.trim() || busy) return;
    setDraft('');

    const history = thread
      .filter((t) => t.answer)
      .map((t) => ({ question: t.you, answer: t.answer?.text ?? '' }));

    setThread((t) => [...t, { you: question }]);
    setBusy(true);
    setLive([]);
    abort.current = new AbortController();

    try {
      const answer = await ask(
        question,
        { factory, productId, plan },
        {
          settings,
          signal: abort.current.signal,
          history,
          cache,
          onStep: (s) => setLive((l) => [...l, s]),
        },
      );
      setThread((t) => t.map((m, i) => (i === t.length - 1 ? { ...m, answer } : m)));
    } catch {
      // Only an abort reaches here; ask() answers every other failure itself.
      setThread((t) => t.slice(0, -1));
    } finally {
      setBusy(false);
      abort.current = null;
    }
  };

  if (!factory) return <Empty>No factory selected.</Empty>;

  const Icon = PROVIDER_ICON[settings.preferred];
  const suggestions = suggestionsFor({ factory, productId, plan });

  return (
    <div className="screen">
      <Section
        title="Foreman"
        lede={
          <>
            Ask anything about {factory.name}. Foreman answers from the company&rsquo;s own figures, rebuilt
            by the engine for every question, and from the lecture slides where they apply. Every figure
            in an answer is checked against the engine before you see it.
          </>
        }
        actions={
          <>
            <Pill tone={settings.preferred === 'offline' ? 'neutral' : 'cost'}>
              <Icon size={11} /> {PROVIDER_LABEL[settings.preferred]}
            </Pill>
            {thread.length > 0 ? (
              <Button onClick={() => setThread([])} title="Start a new conversation">
                <RotateCcw size={14} /> New
              </Button>
            ) : null}
            <Button onClick={() => setShowSettings((v) => !v)}>{showSettings ? 'Hide' : 'Settings'}</Button>
          </>
        }
      />

      {showSettings ? (
        <Panel
          title="How Foreman answers"
          subtitle="Online, answers come from an open model through FactoryOS's own service. With no network, a model on this laptop can be used, and with neither, Foreman answers in the engine's own words."
          className="mt"
          actions={
            <Button size="sm" variant="quiet" onClick={() => setShowSettings(false)}>
              Done
            </Button>
          }
        >
          <div className="sc-controls">
            <label className="pm-field">
              <span className="label">Answer with</span>
              <Select
                value={settings.preferred}
                options={(['groq', 'ollama', 'offline'] as const).map((p) => ({ value: p, label: PROVIDER_LABEL[p] }))}
                ariaLabel="Answer with"
                onChange={(preferred) => update({ preferred })}
              />
            </label>

            {settings.preferred === 'groq' ? (
              <label className="pm-field">
                <span className="label">Model</span>
                <Select
                  value={settings.groqModel ?? 'openai/gpt-oss-120b'}
                  options={[
                    { value: 'openai/gpt-oss-120b', label: 'gpt-oss-120b (best)' },
                    { value: 'openai/gpt-oss-20b', label: 'gpt-oss-20b (fastest)' },
                    { value: 'qwen/qwen3.8-27b', label: 'qwen3.8-27b' },
                  ]}
                  ariaLabel="Model"
                  onChange={(groqModel) => update({ groqModel })}
                />
              </label>
            ) : null}

            {settings.preferred === 'ollama' ? (
              <>
                <label className="pm-field">
                  <span className="label">Ollama address</span>
                  <TextInput
                    value={settings.ollamaUrl ?? ''}
                    onCommit={(ollamaUrl) => update({ ollamaUrl })}
                    ariaLabel="Ollama address"
                  />
                </label>
                <label className="pm-field">
                  <span className="label">
                    Model{' '}
                    <span className="sc-now">
                      {localModels.length > 0 ? `(${localModels.length} installed)` : '(not reachable)'}
                    </span>
                  </span>
                  {localModels.length > 0 ? (
                    <Select
                      value={settings.ollamaModel ?? localModels[0] ?? ''}
                      options={localModels.map((m) => ({ value: m, label: m }))}
                      ariaLabel="Ollama model"
                      onChange={(ollamaModel) => update({ ollamaModel })}
                    />
                  ) : (
                    <TextInput
                      value={settings.ollamaModel ?? ''}
                      onCommit={(ollamaModel) => update({ ollamaModel })}
                      ariaLabel="Ollama model"
                    />
                  )}
                </label>
              </>
            ) : null}
          </div>
        </Panel>
      ) : null}

      <div className="fm mt">
        <div className="fm-thread">
          {thread.length === 0 ? (
            <div className="fm-welcome">
              <p className="fm-welcome-title">Ask about {factory.name}.</p>
              <p className="fm-welcome-text">
                Why a cost moved, where a rate comes from, which product to make more of, what a term
                means. Follow-up questions keep the thread.
              </p>
              <div className="fm-suggestions">
                {suggestions.map((s) => (
                  <Button key={s} size="sm" onClick={() => void send(s)}>
                    {s}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}

          {thread.map((m, i) => (
            <div key={i} className="fm-turn">
              <div className="fm-msg fm-msg-you">{m.you}</div>

              {m.answer ? (
                <div className="fm-msg fm-msg-foreman">
                  <p className="fm-who">
                    Foreman
                    <Pill tone={m.answer.provider === 'offline' ? 'neutral' : 'cost'}>
                      {m.answer.provider === 'offline' ? 'engine' : (m.answer.model ?? m.answer.provider)}
                    </Pill>
                    <span className="cell-dim">
                      {m.answer.cached ? 'answered before' : `${(m.answer.ms / 1000).toFixed(1)} s`}
                    </span>
                  </p>

                  {m.answer.fellBack ? (
                    <p className="fm-fallback">
                      {/the engine did not produce/.test(m.answer.fellBack.reason)
                        ? 'The AI quoted a figure the engine could not confirm, so this answer is the engine’s own.'
                        : `The AI could not be reached (${m.answer.fellBack.reason}), so this answer is the engine’s own.`}
                    </p>
                  ) : null}

                  <Prose text={m.answer.text} />

                  <p className="fm-verified">
                    <ShieldCheck size={13} aria-hidden="true" />
                    {m.answer.checkedFigures > 0
                      ? `${m.answer.checkedFigures} figure${m.answer.checkedFigures === 1 ? '' : 's'} checked against the engine`
                      : 'No figures to check'}
                    <span className="fm-built">
                      from {m.answer.sections.slice(0, 3).join(' · ')}
                    </span>
                  </p>

                  {m.answer.trail ? <ForemanTrail trail={m.answer.trail} /> : null}

                  {m.answer.sources.length > 0 ? (
                    <div className="fm-sources">
                      <p className="fm-sources-head">Course material used</p>
                      {m.answer.sources.map((h) => (
                        <details key={h.chunk.id} className="fm-source">
                          <summary>
                            <span className="fm-source-cite">{h.chunk.cite}</span>
                            <span className="fm-source-head">{h.chunk.heading}</span>
                          </summary>
                          <pre className="fm-source-text">{h.chunk.text}</pre>
                        </details>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="fm-msg fm-msg-foreman fm-msg-working">
                  <p className="fm-who">Foreman, working</p>
                  {live.length > 0 ? (
                    <LiveTrail steps={live} />
                  ) : (
                    <span className="fm-thinking" aria-label="thinking">
                      <i />
                      <i />
                      <i />
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
          <div ref={bottom} />
        </div>

        <form
          className="fm-compose"
          onSubmit={(e) => {
            e.preventDefault();
            void send(draft);
          }}
        >
          <textarea
            className="fm-input"
            value={draft}
            placeholder={`Ask about ${factory.name}…`}
            aria-label="Ask Foreman"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send(draft);
              }
            }}
          />
          {busy ? (
            <Button variant="danger" onClick={() => abort.current?.abort()}>
              <Square size={14} /> Stop
            </Button>
          ) : (
            <Button variant="primary" type="submit" disabled={!draft.trim()}>
              <Send size={14} /> Ask
            </Button>
          )}
        </form>
      </div>
    </div>
  );
}
