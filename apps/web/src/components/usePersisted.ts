/**
 * A piece of UI state that survives a refresh: which panels are folded, whether
 * the rail is narrow. Layout preference only -- never a figure, because the
 * product's rule is that nothing derived is ever stored.
 *
 * Storage can be unavailable (private window, blocked site data), so every
 * read and write is guarded and the state still works for the session.
 */

import { useCallback, useState } from 'react';

const PREFIX = 'factoryos.ui.';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write<T>(key: string, value: T): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* Storage blocked: the preference lasts for this session only. */
  }
}

export function usePersisted<T>(key: string | undefined, fallback: T): [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => (key ? read(key, fallback) : fallback));

  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const resolved = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
        if (key) write(key, resolved);
        return resolved;
      });
    },
    [key],
  );

  return [value, set];
}
