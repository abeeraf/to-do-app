/** Date helpers. All dates are local-time YYYY-MM-DD strings. */

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function today(now: Date = new Date()): string {
  return toISODate(now);
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return toISODate(new Date(y, m - 1, d + days));
}

/** Days from `from` to `iso` (negative means overdue). */
export function daysUntil(iso: string, from: string = today()): number {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = iso.split('-').map(Number);
  const ms = new Date(y2, m2 - 1, d2).getTime() - new Date(y1, m1 - 1, d1).getTime();
  return Math.round(ms / 86_400_000);
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** Human label for a due date, e.g. "Today", "Tomorrow", "Fri", "Jan 3". */
export function formatDue(iso: string, from: string = today()): string {
  const diff = daysUntil(iso, from);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (diff > 1 && diff < 7) {
    return date.toLocaleDateString(undefined, { weekday: 'short' });
  }
  const sameYear = from.slice(0, 4) === iso.slice(0, 4);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

/** Resolve a weekday name ("fri", "friday") to the next such date (never today). */
export function nextWeekday(name: string, from: string = today()): string | null {
  const idx = WEEKDAYS.findIndex((w) => w.startsWith(name.toLowerCase()) && name.length >= 3);
  if (idx === -1) return null;
  const [y, m, d] = from.split('-').map(Number);
  const current = new Date(y, m - 1, d).getDay();
  let delta = (idx - current + 7) % 7;
  if (delta === 0) delta = 7;
  return addDays(from, delta);
}

/** Day of the week for a date: 0 = Sunday … 6 = Saturday. */
export function weekday(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}
