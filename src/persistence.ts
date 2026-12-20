import { invoke, isTauri } from '@tauri-apps/api/core';
import { initialState } from './store';
import type { AppState } from './types';

/**
 * Where tasks are saved.
 *
 * - In the desktop app, a JSON file on disk that the MCP connector
 *   (Claude / ChatGPT) reads and writes as well.
 * - In a plain browser (`npm run dev`), localStorage.
 */
export interface Storage {
  /** Load the saved state, or null if nothing has been saved yet. */
  load(): Promise<AppState | null>;
  save(state: AppState): Promise<void>;
  /** Returns a newer state if someone else changed the data, otherwise null. */
  pollExternalChange(): Promise<AppState | null>;
}

const LOCAL_KEY = 'to-do-app:v1';

export function parseState(raw: string): AppState | null {
  try {
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (Array.isArray(parsed.lists) && Array.isArray(parsed.tasks) && parsed.lists.length > 0) {
      return { ...initialState(), ...parsed } as AppState;
    }
  } catch {
    // fall through
  }
  return null;
}

export function readLocal(): AppState | null {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? parseState(raw) : null;
  } catch {
    return null;
  }
}

class LocalStorageBackend implements Storage {
  async load() {
    return readLocal();
  }
  async save(state: AppState) {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
    } catch {
      // Storage full or unavailable; keep working in memory.
    }
  }
  async pollExternalChange() {
    return null;
  }
}

interface Snapshot {
  contents: string | null;
  mtime: number;
  path: string;
}

class FileBackend implements Storage {
  /** mtime of the last version we read or wrote ourselves. */
  private knownMtime = 0;

  async load() {
    const snap = await invoke<Snapshot>('read_state');
    this.knownMtime = snap.mtime;
    return snap.contents ? parseState(snap.contents) : null;
  }

  async save(state: AppState) {
    this.knownMtime = await invoke<number>('write_state', { contents: JSON.stringify(state, null, 2) });
    // Keep a local copy too, as a backup.
    void new LocalStorageBackend().save(state);
  }

  async pollExternalChange() {
    const mtime = await invoke<number>('state_mtime');
    if (mtime === 0 || mtime === this.knownMtime) return null;
    const snap = await invoke<Snapshot>('read_state');
    this.knownMtime = snap.mtime;
    return snap.contents ? parseState(snap.contents) : null;
  }
}

export function createStorage(): Storage {
  return isTauri() ? new FileBackend() : new LocalStorageBackend();
}
