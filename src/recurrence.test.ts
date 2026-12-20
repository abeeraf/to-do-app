import { describe, expect, it } from 'vitest';
import { parseQuickAdd } from './quickAdd';
import { bestStreak, describeRepeat, firstDue, nextDue, streak } from './recurrence';
import { initialState, reducer } from './store';
import type { Habit } from './types';

// Saturday 2026-12-19
const NOW = '2026-12-19';

describe('nextDue', () => {
  it('daily goes to tomorrow', () => {
    expect(nextDue({ freq: 'daily', interval: 1 }, NOW, NOW)).toBe('2026-12-20');
  });

  it('skips missed days so the next copy is never overdue', () => {
    expect(nextDue({ freq: 'daily', interval: 1 }, '2026-12-10', NOW)).toBe('2026-12-20');
  });

  it('weekly on specific days picks the next matching day', () => {
    const mwf = { freq: 'weekly' as const, interval: 1, weekdays: [1, 3, 5] };
    expect(nextDue(mwf, NOW, NOW)).toBe('2026-12-21'); // Mon
    expect(nextDue(mwf, '2026-12-21', '2026-12-21')).toBe('2026-12-23'); // Wed
  });

  it('monthly keeps the day, clamped to the month end', () => {
    expect(nextDue({ freq: 'monthly', interval: 1 }, '2027-01-31', '2027-01-31')).toBe('2027-02-28');
  });

  it('first due date is today unless today is not a scheduled day', () => {
    expect(firstDue({ freq: 'daily', interval: 1 }, NOW)).toBe(NOW);
    expect(firstDue({ freq: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5] }, NOW)).toBe('2026-12-21');
  });

  it('describes rules for humans', () => {
    expect(describeRepeat({ freq: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5] })).toBe('Weekdays');
    expect(describeRepeat({ freq: 'weekly', interval: 1, weekdays: [5, 1] })).toBe('Weekly on Mon, Fri');
    expect(describeRepeat({ freq: 'daily', interval: 2 })).toBe('Every 2 days');
  });
});

describe('quick add repeat', () => {
  it('parses daily and weekday rules', () => {
    expect(parseQuickAdd('Workout daily', NOW)).toMatchObject({ title: 'Workout', due: NOW, repeat: { freq: 'daily' } });
    expect(parseQuickAdd('LeetCode every weekday !high', NOW)).toMatchObject({
      title: 'LeetCode',
      priority: 'high',
      due: '2026-12-21',
      repeat: { freq: 'weekly', weekdays: [1, 2, 3, 4, 5] },
    });
  });

  it('parses "every mon wed fri"', () => {
    expect(parseQuickAdd('Gym every mon, wed and fri', NOW)).toMatchObject({
      title: 'Gym',
      repeat: { weekdays: [1, 3, 5] },
      due: '2026-12-21',
    });
  });
});

describe('repeating tasks in the reducer', () => {
  it('completing creates the next copy; un-completing removes it', () => {
    let s = reducer(initialState(), {
      type: 'addTask',
      task: { title: 'Workout', listId: 'personal', due: NOW, repeat: { freq: 'daily', interval: 1 } },
    });
    const id = s.tasks[0].id;
    s = reducer(s, { type: 'toggleTask', id, now: new Date(2026, 11, 19, 9).getTime() });
    expect(s.tasks).toHaveLength(2);
    const next = s.tasks.find((t) => t.id !== id)!;
    expect(next).toMatchObject({ title: 'Workout', done: false, due: '2026-12-20' });

    s = reducer(s, { type: 'toggleTask', id });
    expect(s.tasks).toHaveLength(1);
    expect(s.tasks[0]).toMatchObject({ done: false, repeat: { freq: 'daily' } });
  });
});

describe('habit streaks', () => {
  const habit = (days: number[], log: string[]): Habit => ({
    id: 'h',
    name: 'Read',
    emoji: '📖',
    color: '#000',
    days,
    log,
    createdAt: 0,
  });
  const everyDay = [0, 1, 2, 3, 4, 5, 6];

  it('counts consecutive days, and today in progress does not break it', () => {
    expect(streak(habit(everyDay, ['2026-12-16', '2026-12-17', '2026-12-18']), NOW)).toBe(3);
    expect(streak(habit(everyDay, ['2026-12-17', '2026-12-18', '2026-12-19']), NOW)).toBe(3);
    expect(streak(habit(everyDay, ['2026-12-16', '2026-12-17']), NOW)).toBe(0);
  });

  it('only scheduled days count', () => {
    // Mon/Wed/Fri habit: Fri 18, Wed 16, Mon 14 done -> 3, Saturday not scheduled.
    expect(streak(habit([1, 3, 5], ['2026-12-14', '2026-12-16', '2026-12-18']), NOW)).toBe(3);
  });

  it('tracks the best streak', () => {
    expect(bestStreak(habit(everyDay, ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-10']))).toBe(3);
  });
});
