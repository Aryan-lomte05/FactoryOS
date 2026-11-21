/**
 * The workspace bar: which factory is open, and how to get one in or out.
 *
 * Import and export exist because a tool that cannot hand its work to Excel
 * or to another machine is a demo, not a product -- and because the fastest
 * way to set a custom problem is to paste a file rather than type it.
 */

import { useRef, useState, type ReactElement } from 'react';
import { Copy, Download, Plus, Trash2, Upload, RotateCcw } from 'lucide-react';
import { Button, Pill, Select } from '../components/ui';
import { useStore, uniqueId } from '../state/store';
import { downloadText, emptyFactory, exportFactory, importFactory } from '../state/templates';
import { useDiagnostics } from '../state/derive';

export function Workspace(): ReactElement {
  const factories = useStore((s) => s.factories);
  const activeId = useStore((s) => s.activeFactoryId);
  const setActive = useStore((s) => s.setActiveFactory);
  const addFactory = useStore((s) => s.addFactory);
  const removeFactory = useStore((s) => s.removeFactory);
  const duplicateFactory = useStore((s) => s.duplicateFactory);
  const resetToSamples = useStore((s) => s.resetToSamples);
  const diagnostics = useDiagnostics();

  const fileInput = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const active = factories[activeId];
  const ids = Object.keys(factories);

  const errors = diagnostics?.errors.length ?? 0;
  const warnings = diagnostics?.warnings.length ?? 0;

  const onFile = async (file: File): Promise<void> => {
    const text = await file.text();
    const outcome = importFactory(text);
    if (!outcome.ok || !outcome.factory) {
      setProblem(outcome.problems.join(' '));
      return;
    }
    setProblem(null);
    // Never silently overwrite a factory already open under the same id.
    const id = uniqueId(ids, outcome.factory.id);
    addFactory({ ...outcome.factory, id });
  };

  return (
    <>
      <div className="ws">
        <span className="ws-label">Factory</span>
        <Select
          value={activeId}
          options={ids.map((id) => ({ value: id, label: factories[id]?.name ?? id }))}
          onChange={setActive}
          ariaLabel="Active factory"
          width={240}
        />

        {errors > 0 ? (
          <Pill tone="adv">
            {errors} error{errors === 1 ? '' : 's'}
          </Pill>
        ) : warnings > 0 ? (
          <Pill tone="info">
            {warnings} warning{warnings === 1 ? '' : 's'}
          </Pill>
        ) : (
          <Pill tone="fav">valid</Pill>
        )}

        <span className="ws-spacer" />

        <Button
          size="sm"
          onClick={() => {
            const id = uniqueId(ids, 'my-factory');
            addFactory(emptyFactory(id, 'My Factory'));
          }}
          title="Start an empty factory"
        >
          <Plus size={13} /> New
        </Button>

        <Button
          size="sm"
          onClick={() => duplicateFactory(activeId, `${active?.name ?? 'Factory'} (copy)`)}
          title="Duplicate this factory, for a scenario you want to keep"
        >
          <Copy size={13} /> Duplicate
        </Button>

        <Button size="sm" onClick={() => fileInput.current?.click()} title="Import a factory file">
          <Upload size={13} /> Import
        </Button>

        <Button
          size="sm"
          disabled={!active}
          onClick={() => active && downloadText(`${active.id}.factoryos.json`, exportFactory(active))}
          title="Export this factory as a file"
        >
          <Download size={13} /> Export
        </Button>

        <Button
          size="sm"
          variant="danger"
          disabled={ids.length <= 1}
          onClick={() => {
            if (confirm(`Delete "${active?.name}"? This cannot be undone.`)) removeFactory(activeId);
          }}
          title="Delete this factory"
        >
          <Trash2 size={13} />
        </Button>

        <Button
          size="sm"
          variant="quiet"
          onClick={() => {
            if (confirm('Discard every factory and restore the samples?')) resetToSamples();
          }}
          title="Restore the sample factories"
        >
          <RotateCcw size={13} />
        </Button>

        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void onFile(file);
            e.target.value = '';
          }}
        />
      </div>

      {problem ? (
        <div className="ws" style={{ borderTop: 0 }}>
          <span style={{ color: 'var(--adv)', fontSize: 12.5 }}>That file could not be imported: {problem}</span>
          <Button size="sm" variant="quiet" onClick={() => setProblem(null)}>
            Dismiss
          </Button>
        </div>
      ) : null}
    </>
  );
}
