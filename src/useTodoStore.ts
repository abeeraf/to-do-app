import { useEffect, useReducer, useRef, useState } from 'react';
import { createStorage, readLocal } from './persistence';
import { initialState, reducer } from './store';

const SAVE_DELAY_MS = 250;
const POLL_INTERVAL_MS = 1000;

/**
 * App state with automatic persistence.
 *
 * In the desktop app, state is saved to a JSON file and the file is polled
 * so that changes made by Claude or ChatGPT (through the MCP connector)
 * show up within about a second.
 */
export function useTodoStore() {
  const [state, dispatch] = useReducer(reducer, undefined, () => readLocal() ?? initialState());
  const [storage] = useState(createStorage);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Set when the state came from disk, so we don't write it straight back.
  const fromDisk = useRef(false);
  const pendingSave = useRef<number | null>(null);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // Initial load. If no data file exists yet, the current (local) state is
  // written out, which migrates tasks created before file storage existed.
  useEffect(() => {
    let cancelled = false;
    storage
      .load()
      .then(async (saved) => {
        if (cancelled) return;
        if (saved) {
          fromDisk.current = true;
          dispatch({ type: 'replace', state: saved });
        } else {
          await storage.save(stateRef.current);
        }
        setReady(true);
      })
      .catch((e) => setError(String(e)));
    return () => {
      cancelled = true;
    };
  }, [storage]);

  // Save after local changes (debounced).
  useEffect(() => {
    if (!ready) return;
    if (fromDisk.current) {
      fromDisk.current = false;
      return;
    }
    if (pendingSave.current) window.clearTimeout(pendingSave.current);
    pendingSave.current = window.setTimeout(() => {
      pendingSave.current = null;
      storage.save(state).catch((e) => setError(String(e)));
    }, SAVE_DELAY_MS);
  }, [state, ready, storage]);

  // Pick up changes made outside the app.
  useEffect(() => {
    if (!ready) return;
    const id = window.setInterval(async () => {
      if (pendingSave.current) return; // our own save is about to happen
      try {
        const external = await storage.pollExternalChange();
        if (external) {
          fromDisk.current = true;
          dispatch({ type: 'replace', state: external });
        }
      } catch (e) {
        setError(String(e));
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [ready, storage]);

  return [state, dispatch, error, ready] as const;
}
