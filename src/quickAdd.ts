import { addDays, nextWeekday, today } from './dates';
import { firstDue } from './recurrence';
import type { Priority, Repeat } from './types';

export interface ParsedTask {
  title: string;
  due: string | null;
  priority: Priority;
  repeat: Repeat | null;
}

const DAY_INDEX: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const DAY_WORD = '(?:sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|sday|urday)?';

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
 *   - repeat: daily, every day, weekdays, weekly, monthly, every mon, every mon wed fri
 */
export function parseQuickAdd(input: string, now: string = today()): ParsedTask {
  let text = ` ${input.trim()} `;
  let due: string | null = null;
  let priority: Priority = 'none';
  let repeat: Repeat | null = null;

  const take = (re: RegExp, fn: (m: RegExpMatchArray) => boolean) => {
    const m = text.match(re);
    if (m && fn(m)) text = text.replace(m[0], ' ');
  };

  take(/\s(!high|!medium|!med|!low|!!!|!!|![hml]|!)(?=\s)/i, (m) => {
    priority = PRIORITY_TOKENS[m[1].toLowerCase()];
    return true;
  });

  take(/\s(every day|daily|every weekday|weekdays|every week|weekly|every month|monthly)(?=\s)/i, (m) => {
    const w = m[1].toLowerCase();
    if (w === 'every day' || w === 'daily') repeat = { freq: 'daily', interval: 1 };
    else if (w.includes('weekday')) repeat = { freq: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5] };
    else if (w.includes('week')) repeat = { freq: 'weekly', interval: 1 };
    else repeat = { freq: 'monthly', interval: 1 };
    return true;
  });
  if (!repeat) {
    take(new RegExp(`\\severy ((?:${DAY_WORD})(?:(?:\\s*,\\s*|\\s+and\\s+|\\s+)${DAY_WORD})*)(?=\\s)`, 'i'), (m) => {
      const days = [...m[1].toLowerCase().matchAll(/(sun|mon|tue|wed|thu|fri|sat)/g)].map((d) => DAY_INDEX[d[1]]);
      repeat = { freq: 'weekly', interval: 1, weekdays: [...new Set(days)].sort() };
      return true;
    });
  }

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

  if (repeat && !due) due = firstDue(repeat, now);
  return { title: text.replace(/\s+/g, ' ').trim(), due, priority, repeat };
}
