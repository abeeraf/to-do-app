import type { Task } from './types';
import { addDays, weekday } from './dates';

export interface Reminder {
  mode: 'standard' | 'strict';
  lead: number;
  interval: number;
  snooze: number;
  limit: number;
}
export const defaults: Reminder = { mode: 'strict', lead: 30, interval: 5, snooze: 10, limit: 2 };
export function deadline(t: Task) {
  return t.due ? new Date(t.due + 'T' + (t.dueTime || '23:59:59')).getTime() : Infinity;
}
export function clock(date: number | string) {
  return new Date(date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
export function monday(day: string) {
  return addDays(day, -((weekday(day) + 6) % 7));
}
/** Time of day a task is planned for: its scheduled start if it has one, else its due time. */
export function plannedTime(t: Task): string | undefined {
  return t.start?.slice(11, 16) || t.dueTime || undefined;
}
export function group(t: Task, now: number) {
  if (t.done) return 'Completed';
  if (deadline(t) < now) return 'Overdue';
  const time = plannedTime(t);
  if (!time) return 'Anytime';
  return time < '12:00' ? 'Morning' : time < '17:00' ? 'Afternoon' : 'Evening';
}
/** "45 min", "3 h 20 min", "2 d 4 h". */
export function humanize(ms: number) {
  const mins = Math.max(0, Math.round(Math.abs(ms) / 60000));
  if (mins < 60) return mins + ' min';
  const h = Math.floor(mins / 60);
  if (h < 24) return h + ' h' + (mins % 60 ? ' ' + (mins % 60) + ' min' : '');
  const d = Math.floor(h / 24);
  return d + ' d' + (h % 24 ? ' ' + (h % 24) + ' h' : '');
}
/**
 * Side-by-side layout for overlapping calendar blocks. Blocks that overlap,
 * directly or through a chain, form a cluster and share its columns.
 */
export function layoutBlocks<T extends { id: string; start: number; end: number }>(items: T[]) {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const out = new Map<string, { column: number; columns: number }>();
  let cluster: { id: string; column: number }[] = [];
  let columnsEnd: number[] = [];
  let clusterEnd = -Infinity;
  const flush = () => {
    for (const c of cluster) out.set(c.id, { column: c.column, columns: columnsEnd.length });
    cluster = [];
    columnsEnd = [];
  };
  for (const item of sorted) {
    if (item.start >= clusterEnd) flush();
    let column = columnsEnd.findIndex((end) => end <= item.start);
    if (column === -1) column = columnsEnd.push(item.end) - 1;
    else columnsEnd[column] = item.end;
    cluster.push({ id: item.id, column });
    clusterEnd = Math.max(clusterEnd, item.end);
  }
  flush();
  return out;
}
// Return the latest actionable alert, skipping missed repeats after sleep.
export function alertAt(t: Task, now: number) {
  const r = t.reminder,
    d = deadline(t);
  if (!r || t.done || !t.dueTime || !Number.isFinite(d)) return null;
  const first = d - r.lead * 60000;
  if (now < first || now < (t.snoozedUntil ?? 0)) return null;
  const slot =
    now < d
      ? first
      : r.mode === 'standard'
        ? d
        : d + Math.floor((now - d) / (r.interval * 60000)) * r.interval * 60000;
  const at = Math.max(slot, t.snoozedUntil ?? 0);
  return at > (t.alertedAt ?? 0) ? at : null;
}
export function matches(t: Task, ids: string[]) {
  return !t.done && (!ids.length || ids.includes(t.listId));
}

/** What the desktop shell needs to fire a task's reminders on its own (see set_reminders in lib.rs). */
export interface AlertPlan {
  id: string;
  message: string;
  strict: boolean;
  times: number[];
  repeatFrom?: number;
  repeatEvery?: number;
}

/**
 * Upcoming alert times for a task, worked out with the same rules as `alertAt`,
 * so the background timer and the in-app alerts always agree.
 */
export function alertPlan(t: Task, now: number): AlertPlan | null {
  const r = t.reminder;
  const d = deadline(t);
  if (!r || t.done || !t.dueTime || !Number.isFinite(d)) return null;
  const first = d - r.lead * 60000;
  const every = r.interval * 60000;
  const candidates = [first, d, t.snoozedUntil ?? 0].filter((c) => c > now).sort((a, b) => a - b);
  const times: number[] = [];
  let sim: Task = t;
  for (const c of candidates) {
    const at = alertAt(sim, c);
    if (at !== null && at > now && !times.includes(at)) {
      times.push(at);
      sim = { ...sim, alertedAt: at };
    }
  }
  const plan: AlertPlan = {
    id: t.id,
    message: t.title + ' · due ' + clock(d),
    strict: r.mode === 'strict',
    times,
  };
  if (r.mode === 'strict' && every > 0) {
    // Keep nagging after the deadline, every `interval`, from the first slot not yet covered.
    const after = Math.max(now, t.snoozedUntil ?? 0, ...times, d);
    plan.repeatFrom = d + (Math.floor((after - d) / every) + 1) * every;
    plan.repeatEvery = every;
  }
  return plan.times.length || plan.repeatFrom ? plan : null;
}
