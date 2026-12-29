import { it, expect } from 'vitest';
import { reducer, initialState } from './store';
import { alertAt, deadline, defaults, group, humanize, layoutBlocks, matches, monday } from './schedule';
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
it('resets subtasks and moves the time block with the next occurrence', () => {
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
  expect(copy.due).toBe('2026-12-22');
  expect(copy.start).toBe('2026-12-22T09:00');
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

it('does not re-fire an alert when only reminder settings change', () => {
  const alerted = { ...t, alertedAt: d - 30 * minute };
  const s1 = { ...state, tasks: [alerted] };
  const tweaked = reducer(s1, {
    type: 'updateTask',
    id: t.id,
    patch: { reminder: { ...defaults, snooze: 15 } },
  }).tasks[0];
  expect(tweaked.alertedAt).toBe(d - 30 * minute);
  // Moving the deadline does start reminders afresh.
  expect(reducer(s1, { type: 'updateTask', id: t.id, patch: { due: '2026-12-22' } }).tasks[0].alertedAt).toBe(0);
});
it('groups by scheduled start time when there is one', () => {
  const early = d - 12 * 60 * minute; // well before the 10:00 deadline
  expect(group({ ...t, dueTime: '21:00', start: '2026-12-21T09:00' }, early)).toBe('Morning');
  expect(group({ ...t, dueTime: '21:00' }, early)).toBe('Evening');
});
it('formats countdowns for humans', () => {
  expect(humanize(45 * minute)).toBe('45 min');
  expect(humanize(200 * minute)).toBe('3 h 20 min');
  expect(humanize(-8206 * minute)).toBe('5 d 16 h');
});
it('lays out overlapping blocks in shared columns', () => {
  const h = 60 * minute;
  const layout = layoutBlocks([
    { id: 'a', start: 9 * h, end: 12 * h },
    { id: 'b', start: 9 * h, end: 10 * h },
    { id: 'c', start: 11 * h, end: 12 * h },
    { id: 'd', start: 13 * h, end: 14 * h },
  ]);
  expect(layout.get('a')).toEqual({ column: 0, columns: 2 });
  expect(layout.get('b')).toEqual({ column: 1, columns: 2 });
  expect(layout.get('c')).toEqual({ column: 1, columns: 2 }); // reuses b's column, no collision
  expect(layout.get('d')).toEqual({ column: 0, columns: 1 });
});
it('estimates location from the time zone instead of assuming the equator', async () => {
  const { approxLocation, usesFahrenheit } = await import('./sky');
  expect(approxLocation(0, 'America/New_York')).toEqual([40.7, -74]);
  expect(approxLocation(0, 'Asia/Qatar')).toEqual([25.3, 51.5]);
  expect(approxLocation(0, 'Etc/Unknown')[0]).toBe(40);
  // Late afternoon in late December: the sun has set in New York but not on the equator.
  const nyc = sky(Date.parse('2026-12-26T22:10Z'), 40.7, -74);
  expect(nyc.altitude).toBeLessThan(0);
  expect(usesFahrenheit('en-US')).toBe(true);
  expect(usesFahrenheit('en-GB')).toBe(false);
});
it('plans upcoming alerts for the background timer', async () => {
  const { alertPlan } = await import('./schedule');
  // t: due 2026-12-21 10:00, strict, 30 min lead, every 5 min (see top of file).
  const before = alertPlan(t, d - 60 * minute)!;
  expect(before.times).toEqual([d - 30 * minute, d]);
  expect(before.strict).toBe(true);
  expect(before.repeatFrom).toBe(d + 5 * minute);
  expect(before.repeatEvery).toBe(5 * minute);

  // Overdue: no one-off alerts left, keep repeating from the next slot.
  const late = alertPlan({ ...t, alertedAt: d + 10 * minute }, d + 12 * minute)!;
  expect(late.times).toEqual([]);
  expect(late.repeatFrom).toBe(d + 15 * minute);

  // Snoozed: alert again when the snooze ends.
  const snoozed = alertPlan({ ...t, alertedAt: d, snoozedUntil: d + 7 * minute }, d + minute)!;
  expect(snoozed.times).toEqual([d + 7 * minute]);
  expect(snoozed.repeatFrom).toBe(d + 10 * minute);

  // Standard mode: lead alert and deadline alert only.
  const standard = alertPlan({ ...t, reminder: { ...defaults, mode: 'standard' } }, d - 60 * minute)!;
  expect(standard.times).toEqual([d - 30 * minute, d]);
  expect(standard.repeatFrom).toBeUndefined();

  expect(alertPlan({ ...t, done: true }, d - 60 * minute)).toBeNull();
});
