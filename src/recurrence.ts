import { addDays, daysUntil, today, weekday } from './dates';
import type { Habit, Repeat } from './types';

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAYS_MON_FIRST = [1, 2, 3, 4, 5, 6, 0];

/** The next date after `iso` that matches the rule. */
function step(rule: Repeat, iso: string): string {
  const n = Math.max(1, rule.interval || 1);
  switch (rule.freq) {
    case 'daily':
      return addDays(iso, n);
    case 'weekly': {
      const days = rule.weekdays?.length ? rule.weekdays : [weekday(iso)];
      if (n === 1 || days.length > 1) {
        for (let i = 1; i <= 7; i++) {
          const d = addDays(iso, i);
          if (days.includes(weekday(d))) return d;
        }
      }
      return addDays(iso, 7 * n);
    }
    case 'monthly': {
      const [y, m, d] = iso.split('-').map(Number);
      const target = new Date(y, m - 1 + n, 1);
      const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
      target.setDate(Math.min(d, lastDay));
      const mm = String(target.getMonth() + 1).padStart(2, '0');
      const dd = String(target.getDate()).padStart(2, '0');
      return `${target.getFullYear()}-${mm}-${dd}`;
    }
  }
}

/**
 * Due date for the next copy of a repeating task. Missed occurrences are
 * skipped, so the result is always after today.
 */
export function nextDue(rule: Repeat, due: string | null, now: string = today()): string {
  let d = due ?? now;
  for (let guard = 0; guard < 1000; guard++) {
    d = step(rule, d);
    if (daysUntil(d, now) > 0) return d;
  }
  return addDays(now, 1);
}

/** First due date for a new repeating task: today if it matches, else the next match. */
export function firstDue(rule: Repeat, now: string = today()): string {
  if (rule.freq === 'weekly' && rule.weekdays?.length && !rule.weekdays.includes(weekday(now))) {
    return step(rule, now);
  }
  return now;
}

export function describeRepeat(rule: Repeat): string {
  const n = Math.max(1, rule.interval || 1);
  switch (rule.freq) {
    case 'daily':
      return n === 1 ? 'Every day' : `Every ${n} days`;
    case 'weekly': {
      const days = rule.weekdays ?? [];
      if (days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))) return 'Weekdays';
      if (days.length === 7) return 'Every day';
      const names = WEEKDAYS_MON_FIRST.filter((d) => days.includes(d)).map((d) => WEEKDAY_SHORT[d]);
      const base = n === 1 ? 'Weekly' : `Every ${n} weeks`;
      return names.length ? `${base} on ${names.join(', ')}` : base;
    }
    case 'monthly':
      return n === 1 ? 'Monthly' : `Every ${n} months`;
  }
}

export const weekdayShort = (d: number) => WEEKDAY_SHORT[d];

// ---------- Habits ----------

export function isScheduled(habit: Habit, iso: string): boolean {
  return habit.days.includes(weekday(iso));
}

export function isDone(habit: Habit, iso: string): boolean {
  return habit.log.includes(iso);
}

/**
 * Current streak: consecutive scheduled days that were done, counting back
 * from today. Today doesn't break the streak until it's over.
 */
export function streak(habit: Habit, now: string = today()): number {
  if (habit.days.length === 0) return 0;
  const done = new Set(habit.log);
  let count = 0;
  let d = now;
  if (!done.has(d)) d = addDays(d, -1); // today still in progress
  for (let guard = 0; guard < 3660; guard++) {
    if (isScheduled(habit, d)) {
      if (!done.has(d)) break;
      count++;
    }
    d = addDays(d, -1);
  }
  return count;
}

export function bestStreak(habit: Habit): number {
  if (habit.days.length === 0 || habit.log.length === 0) return 0;
  const done = new Set(habit.log);
  const sorted = [...habit.log].sort();
  let best = 0;
  let run = 0;
  for (let d = sorted[0]; d <= sorted[sorted.length - 1]; d = addDays(d, 1)) {
    if (!isScheduled(habit, d)) continue;
    run = done.has(d) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}
