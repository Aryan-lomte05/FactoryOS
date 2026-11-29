/**
 * Foreman, on screen.
 *
 * Every answer shows which provider wrote it and lists the figures it was
 * allowed to quote. That is not decoration: the claim this feature rests on
 * is that the model never does arithmetic, and the only way to make that
 * claim checkable is to show the engine's numbers beside the prose.
 */

import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Send, Square, Cpu, Cloud, WifiOff } from 'lucide-react';
import {
  ask,
  DEFAULT_SETTINGS,
  probeOllama,
  SUGGESTIONS,
  type Answer,
  type ProviderName,
  type ProviderSettings,
} from '@factoryos/foreman';
import { Button, Empty, Panel, Pill, Section, Select, TextInput } from '../components/ui';
import { usePlan, useStore } from '../state/store';
import { useFactory } from '../state/derive';

const SETTINGS_KEY = 'factoryos.foreman.v1';

function loadSettings(): ProviderSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as ProviderSettings) };
  } catch {
    /* Blocked storage: the defaults are fine. */
  }
  return DEFAULT_SETTINGS;
}

function saveSettings(s: ProviderSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* Nothing to do; the session still works. */
  }
}

const PROVIDER_ICON = { groq: Cloud, ollama: Cpu, offline: WifiOff } as const;

export function Foreman(): ReactElement {
  const factory = useFactory();
  const productId = useStore((s) => s.activeProductId);
  const plan = usePlan();

  const [settings, setSettings] = useState<ProviderSettings>(loadSettings);
  const [thread, setThread] = useState<Array<{ you: string; answer?: Answer }>>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [localModels, setLocalModels] = useState<string[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void probeOllama(settings).then(setLocalModels);
  }, [settings]);

  useEffect(() => {
    // Only once there is a conversation to follow. Scrolling to the anchor on
    // an empty thread drags the whole page down and pushes the heading off
    // screen, which is what someone opening this screen sees first.
    if (thread.length === 0) return;
    // `nearest` keeps the scroll inside the thread instead of moving the window.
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
    setThread((t) => [...t, { you: question }]);
    setBusy(true);
    abort.current = new AbortController();

    try {
      const answer = await ask(
        question,
        { factory, productId, plan },
        { settings, signal: abort.current.signal },
      );
      setThread((t) => t.map((m, i) => (i === t.length - 1 ? { ...m, answer } : m)));
    } catch {
      setThread((t) => t.slice(0, -1));
    } finally {
      setBusy(false);
      abort.current = null;
    }
  };

  if (!factory) return <Empty>No factory selected.</Empty>;

  const Icon = PROVIDER_ICON[settings.preferred];

  return (
    <div className="screen">
      <Section
        title="Foreman"
        lede={
          <>
            Foreman reads this factory and explains it. It chooses which calculation answers your
            question and puts the result into sentences &mdash; but it never does the arithmetic. Every
            figure it quotes is listed beneath the answer, computed by the engine.
          </>
        }
        actions={
          <>
            <Pill tone={settings.preferred === 'offline' ? 'neutral' : 'cost'}>
              <Icon size={11} />{' '}
              {settings.preferred === 'offline'
                ? 'no model'
                : settings.preferred === 'ollama'
                  ? `local · ${settings.ollamaModel}`
                  : `groq · ${settings.groqModel}`}
            </Pill>
            <Button onClick={() => setShowSettings((v) => !v)}>{showSettings ? 'Hide' : 'Settings'}</Button>
          </>
        }
      />

      {showSettings ? (
        <Panel
          title="Where the words come from"
          subtitle="Groq is fastest and needs a network. Ollama runs on this laptop with no network at all. With neither, Foreman still answers from the engine's own observations -- less fluently, never wrongly."
          className="mt"
          actions={
            <Button size="sm" variant="quiet" onClick={() => setShowSettings(false)}>
              Done
            </Button>
          }
        >
          <div className="sc-controls">
            <label className="pm-field">
              <span className="label">Provider</span>
              <Select
                value={settings.preferred}
                options={[
                  { value: 'groq' as ProviderName, label: 'Groq (cloud)' },
                  { value: 'ollama' as ProviderName, label: 'Ollama (this laptop)' },
                  { value: 'offline' as ProviderName, label: 'No model (engine only)' },
                ]}
                ariaLabel="Provider"
                onChange={(preferred) => update({ preferred })}
              />
            </label>

            {settings.preferred === 'groq' ? (
              <>
                <label className="pm-field">
                  <span className="label">Groq API key</span>
                  <input
                    className="tin"
                    type="password"
                    value={settings.groqApiKey ?? ''}
                    placeholder="gsk_..."
                    aria-label="Groq API key"
                    onChange={(e) => update({ groqApiKey: e.target.value })}
                  />
                </label>
                <label className="pm-field">
                  <span className="label">Model</span>
                  <Select
                    value={settings.groqModel ?? 'openai/gpt-oss-120b'}
                    options={[
                      { value: 'openai/gpt-oss-120b', label: 'gpt-oss-120b (best)' },
                      { value: 'openai/gpt-oss-20b', label: 'gpt-oss-20b (faster)' },
                      { value: 'qwen/qwen3.8-27b', label: 'qwen3.8-27b' },
                      { value: 'allam-2-7b', label: 'allam-2-7b' },
                    ]}
                    ariaLabel="Groq model"
                    onChange={(groqModel) => update({ groqModel })}
                  />
                </label>
              </>
            ) : null}

            {settings.preferred === 'ollama' ? (
              <>
                <label className="pm-field">
                  <span className="label">Ollama address</span>
                  <TextInput
                    value={settings.ollamaUrl ?? ''}
                    onCommit={(ollamaUrl) => update({ ollamaUrl })}
                    ariaLabel="Ollama URL"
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

          <p className="fm-key-note">
            The key is kept in this browser only and is sent straight to Groq. It is never stored in the
            factory file, so exporting a factory never exports a key.
          </p>
        </Panel>
      ) : null}

      <div className="fm mt">
        <div className="fm-thread">
          {thread.length === 0 ? (
            <div className="fm-welcome">
              <p className="fm-welcome-title">Ask about {factory.name}.</p>
              <p className="fm-welcome-text">
                Why a cost moved, which product to make more of, what a variance means. The answer
                quotes only figures the engine has computed, listed underneath it.
              </p>
              <div className="fm-suggestions">
                {SUGGESTIONS.map((s) => (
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
                      {m.answer.provider === 'offline'
                        ? 'engine only'
                        : `${m.answer.provider} · ${m.answer.model ?? ''}`}
                    </Pill>
                    <span className="cell-dim">{m.answer.ms} ms</span>
                    <Pill tone="info">{m.answer.topic}</Pill>
                  </p>

                  {m.answer.fellBackFrom ? (
                    <p className="fm-fallback">
                      {m.answer.fellBackFrom.provider} was unavailable ({m.answer.fellBackFrom.reason}), so
                      this answer came from {m.answer.provider}.
                    </p>
                  ) : null}

                  {m.answer.text.split('\n\n').map((para, j) => (
                    <p key={j} className="fm-para">
                      {para}
                    </p>
                  ))}

                  {m.answer.sources.length > 0 ? (
                    <div className="fm-sources">
                      <p className="fm-sources-head">
                        Grounded in the course material
                      </p>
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

                  {m.answer.facts.length > 0 ? (
                    <div className="fm-cites">
                      <p className="fm-cites-head">Figures from the engine</p>
                      {m.answer.facts.map((f) => (
                        <div key={f.label} className="fm-cite">
                          <span className="fm-cite-label">{f.label}</span>
                          <span className="num">{f.value}</span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="fm-who" aria-live="polite">
                  Foreman
                  <span className="fm-thinking" aria-label="thinking">
                    <i />
                    <i />
                    <i />
                  </span>
                </p>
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
            placeholder="Why did the bench cost more than standard?"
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
