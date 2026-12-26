import { it, expect } from 'vitest';
import { reducer, initialState } from './store';
import { alertAt, deadline, defaults, matches, monday, group } from './schedule';
import { sky, condition } from './sky';
const state = reducer(initialState(), {
  type: 'addTask',
  task: { title: 'Test', listId: 'work', due: '2026-12-21', dueTime: '10:00', reminder: defaults },
});
const t = state.tasks[0],
  d = deadline(t),
  minute = 60000;
it('alerts at lead time, due and latest strict interval', () => {
  expect(alertAt(t, d - 31 * minute)).toBeNull();
  expect(alertAt(t, d - 30 * minute)).toBe(d - 30 * minute);
  expect(alertAt(t, d)).toBe(d);
  expect(alertAt({ ...t, alertedAt: d }, d + 4 * minute)).toBeNull();
  expect(alertAt(t, d + 16 * minute)).toBe(d + 15 * minute);
  expect(alertAt({ ...t, done: true }, d)).toBeNull();
});
it('respects snoozes and stops standard repeats', () => {
  expect(alertAt({ ...t, snoozedUntil: d + 10 * minute }, d + 6 * minute)).toBeNull();
  expect(
    alertAt({ ...t, alertedAt: d, reminder: { ...defaults, mode: 'standard' } }, d + 9 * minute),
  ).toBeNull();
});
it('resets snooze state and keeps the deadline when time blocking', () => {
  const moved = reducer(state, {
    type: 'updateTask',
    id: t.id,
    patch: { start: '2026-12-20T09:00', snoozes: 2 },
  });
  expect(deadline(moved.tasks[0])).toBe(d);
  expect(reducer(moved, { type: 'updateTask', id: t.id, patch: { dueTime: '11:00' } }).tasks[0].snoozes).toBe(
    0,
  );
});
it('resets subtasks and old start on the next occurrence', () => {
  const copy = reducer(
    {
      ...state,
      tasks: [
        {
          ...t,
          steps: [{ title: 'a', done: true }],
          start: '2026-12-21T09:00',
          repeat: { freq: 'daily', interval: 1 },
        },
      ],
    },
    { type: 'toggleTask', id: t.id, now: d },
  ).tasks[1];
  expect(copy.steps?.[0].done).toBe(false);
  expect(copy.start).toBeUndefined();
  expect(copy.dueTime).toBe('10:00');
});
it('filters lists and orders local dates across year boundaries', () => {
  expect(matches(t, [])).toBe(true);
  expect(matches(t, ['personal'])).toBe(false);
  expect(matches(t, ['personal', 'work'])).toBe(true);
  expect(monday('2027-01-01')).toBe('2026-12-28');
  expect(group(t, d + 1)).toBe('Overdue');
});
it('tracks lunar illumination, sunrise and precipitation', () => {
  expect(sky(Date.parse('2024-04-08T18:00Z'), 0, 0).lit).toBeLessThan(0.01);
  expect(sky(Date.parse('2024-03-25T07:00Z'), 0, 0).lit).toBeGreaterThan(0.99);
  expect(sky(Date.parse('2026-03-20T12:00Z'), 0, 0).altitude).toBeGreaterThan(85);
  expect([61, 71, 95].map(condition)).toEqual(['rain', 'snow', 'storm']);
});
