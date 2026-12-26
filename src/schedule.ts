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
export function group(t: Task, now: number) {
  if (t.done) return 'Completed';
  if (deadline(t) < now) return 'Overdue';
  if (!t.dueTime) return 'Anytime';
  return t.dueTime < '12:00' ? 'Morning' : t.dueTime < '17:00' ? 'Afternoon' : 'Evening';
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
