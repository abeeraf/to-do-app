import { addDays, nextWeekday, today } from './dates';
import type { Priority } from './types';

export interface ParsedTask {
  title: string;
  due: string | null;
  priority: Priority;
}

const PRIORITY_TOKENS: Record<string, Priority> = {
  '!high': 'high',
  '!h': 'high',
  '!!!': 'high',
  '!medium': 'medium',
  '!med': 'medium',
  '!m': 'medium',
  '!!': 'medium',
  '!low': 'low',
  '!l': 'low',
  '!': 'low',
};

/**
 * Parse quick-add text like "Call library about jobs tomorrow !high".
 *
 * Recognised tokens (anywhere in the text, case-insensitive):
 *   - dates: today, tod, tomorrow, tmr, next week, mon..sun, YYYY-MM-DD
 *   - priority: !high / !medium / !low (or !!!, !!, !)
 */
export function parseQuickAdd(input: string, now: string = today()): ParsedTask {
  let text = ` ${input.trim()} `;
  let due: string | null = null;
  let priority: Priority = 'none';

  const take = (re: RegExp, fn: (m: RegExpMatchArray) => boolean) => {
    const m = text.match(re);
    if (m && fn(m)) text = text.replace(m[0], ' ');
  };

  take(/\s(!high|!medium|!med|!low|!!!|!!|![hml]|!)(?=\s)/i, (m) => {
    priority = PRIORITY_TOKENS[m[1].toLowerCase()];
    return true;
  });

  take(/\s(\d{4}-\d{2}-\d{2})(?=\s)/, (m) => {
    due = m[1];
    return true;
  });
  if (!due) {
    take(/\snext week(?=\s)/i, () => {
      due = addDays(now, 7);
      return true;
    });
  }
  if (!due) {
    take(/\s(today|tod)(?=\s)/i, () => {
      due = now;
      return true;
    });
  }
  if (!due) {
    take(/\s(tomorrow|tmr|tmrw)(?=\s)/i, () => {
      due = addDays(now, 1);
      return true;
    });
  }
  if (!due) {
    take(/\s(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day|nesday|sday|urday)?(?=\s)/i, (m) => {
      const d = nextWeekday(m[1], now);
      if (d) due = d;
      return Boolean(d);
    });
  }

  return { title: text.replace(/\s+/g, ' ').trim(), due, priority };
}
