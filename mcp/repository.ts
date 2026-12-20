/**
 * Reads and writes the same tasks.json file the desktop app uses.
 * Every operation re-reads the file first, so edits made in the app are
 * never overwritten with stale data.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { dirname, join } from 'node:path';
import { initialState, reducer, type Action } from '../src/store';
import type { AppState } from '../src/types';

export const APP_ID = 'com.abeeraf.todo';

/** Same location Tauri uses for the app's data directory. */
export function defaultDataDir(): string {
  const home = homedir();
  switch (platform()) {
    case 'darwin':
      return join(home, 'Library', 'Application Support', APP_ID);
    case 'win32':
      return join(process.env.APPDATA ?? join(home, 'AppData', 'Roaming'), APP_ID);
    default:
      return join(process.env.XDG_DATA_HOME ?? join(home, '.local', 'share'), APP_ID);
  }
}

export function defaultDataFile(): string {
  return process.env.TODO_DATA_FILE ?? join(defaultDataDir(), 'tasks.json');
}

export class TaskRepository {
  constructor(readonly file: string = defaultDataFile()) {}

  read(): AppState {
    if (!existsSync(this.file)) return initialState();
    const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<AppState>;
    if (!Array.isArray(parsed.lists) || !Array.isArray(parsed.tasks) || parsed.lists.length === 0) {
      throw new Error(`${this.file} is not a valid tasks file`);
    }
    return { ...initialState(), ...parsed } as AppState;
  }

  write(state: AppState): void {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(state, null, 2));
    renameSync(tmp, this.file); // atomic: the app never sees a half-written file
  }

  /** Apply actions with the app's own reducer and save the result. */
  apply(...actions: Action[]): AppState {
    const next = actions.reduce(reducer, this.read());
    this.write(next);
    return next;
  }
}

// ---------- Description conversion ----------
// The app stores descriptions as HTML (from its rich-text editor). The AI
// assistants work with plain text, using "- " for bullet points.

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function textToHtml(text: string): string {
  const blocks: string[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (bullets.length) blocks.push(`<ul>${bullets.map((b) => `<li><p>${b}</p></li>`).join('')}</ul>`);
    bullets = [];
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    if (bullet) {
      bullets.push(escapeHtml(bullet[1]));
      continue;
    }
    flush();
    if (line) blocks.push(`<p>${escapeHtml(line)}</p>`);
  }
  flush();
  return blocks.join('');
}

export function htmlToText(html: string): string {
  return html
    .replace(/<\/p>\s*<\/li>/gi, '</li>') // the editor wraps list items in <p>
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<\/(p|h[1-6]|li)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{2,}/g, '\n')
    .trim();
}
