/**
 * What can be done to the workspace: start, copy, import, export, delete,
 * restore. Held in one hook so the top bar's menu and the command palette
 * run exactly the same code and cannot drift into two behaviours.
 *
 * Import and export exist because a tool that cannot hand its work to Excel
 * or to another machine is a demo, not a product -- and because the fastest
 * way to set a custom problem is to paste a file rather than type it.
 */

import { useCallback, useRef, useState, type RefObject } from 'react';
import { useStore, uniqueId } from '../state/store';
import { downloadText, emptyFactory, exportFactory, importFactory } from '../state/templates';

export interface FactoryActions {
  readonly create: () => void;
  readonly duplicate: () => void;
  readonly startImport: () => void;
  readonly exportActive: () => void;
  readonly removeActive: () => void;
  readonly restoreSamples: () => void;
  readonly canExport: boolean;
  readonly canRemove: boolean;
  /** Why the last import failed, if it did. */
  readonly problem: string | null;
  readonly dismissProblem: () => void;
  /** The hidden file input the import action clicks. Render it once. */
  readonly fileInput: RefObject<HTMLInputElement | null>;
  readonly onFile: (file: File) => Promise<void>;
}

export function useFactoryActions(): FactoryActions {
  const factories = useStore((s) => s.factories);
  const activeId = useStore((s) => s.activeFactoryId);
  const addFactory = useStore((s) => s.addFactory);
  const removeFactory = useStore((s) => s.removeFactory);
  const duplicateFactory = useStore((s) => s.duplicateFactory);
  const resetToSamples = useStore((s) => s.resetToSamples);

  const fileInput = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const active = factories[activeId];
  const ids = Object.keys(factories);

  const onFile = useCallback(
    async (file: File): Promise<void> => {
      let text: string;
      try {
        text = await file.text();
      } catch {
        setProblem('The file could not be read.');
        return;
      }
      const outcome = importFactory(text);
      if (!outcome.ok || !outcome.factory) {
        setProblem(outcome.problems.join(' '));
        return;
      }
      setProblem(null);
      // Never silently overwrite a factory already open under the same id.
      const id = uniqueId(Object.keys(useStore.getState().factories), outcome.factory.id);
      addFactory({ ...outcome.factory, id });
    },
    [addFactory],
  );

  return {
    create: () => addFactory(emptyFactory(uniqueId(ids, 'my-factory'), 'My Factory')),
    duplicate: () => {
      duplicateFactory(activeId, `${active?.name ?? 'Factory'} (copy)`);
    },
    startImport: () => fileInput.current?.click(),
    exportActive: () => {
      if (active) downloadText(`${active.id}.factoryos.json`, exportFactory(active));
    },
    removeActive: () => {
      if (ids.length <= 1) return;
      if (confirm(`Delete "${active?.name}"? This cannot be undone.`)) removeFactory(activeId);
    },
    restoreSamples: () => {
      if (confirm('Discard every factory and restore the samples?')) resetToSamples();
    },
    canExport: active !== undefined,
    canRemove: ids.length > 1,
    problem,
    dismissProblem: () => setProblem(null),
    fileInput,
    onFile,
  };
}
