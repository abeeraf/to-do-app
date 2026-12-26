import { describe, expect, it } from 'vitest';
import { initialState, reducer, selectTasks } from './store';
import type { AppState } from './types';

const NOW = '2026-12-19';

function withTasks(): AppState {
  let s = initialState();
  s = reducer(s, { type: 'addTask', task: { title: 'A', listId: 'personal', due: NOW } });
  s = reducer(s, { type: 'addTask', task: { title: 'B', listId: 'personal', due: '2026-12-25' } });
  s = reducer(s, { type: 'addTask', task: { title: 'C', listId: 'work', due: '2026-12-10' } });
  return s;
}

describe('reducer', () => {
  it('adds new tasks to the top', () => {
    const s = withTasks();
    const titles = selectTasks(s.tasks, { kind: 'list', listId: 'personal' }, NOW).map((t) => t.title);
    expect(titles).toEqual(['B', 'A']);
  });

  it('toggles completion and records the time', () => {
    let s = withTasks();
    const id = s.tasks.find((t) => t.title === 'A')!.id;
    s = reducer(s, { type: 'toggleTask', id, now: 123 });
    expect(s.tasks.find((t) => t.id === id)).toMatchObject({ done: true, completedAt: 123 });
    s = reducer(s, { type: 'toggleTask', id });
    expect(s.tasks.find((t) => t.id === id)).toMatchObject({ done: false, completedAt: null });
  });

  it('reorders tasks', () => {
    let s = withTasks();
    const personal = selectTasks(s.tasks, { kind: 'list', listId: 'personal' }, NOW);
    s = reducer(s, { type: 'reorderTasks', orderedIds: personal.map((t) => t.id).reverse() });
    expect(selectTasks(s.tasks, { kind: 'list', listId: 'personal' }, NOW).map((t) => t.title)).toEqual(['A', 'B']);
  });

  it('deleting a list removes its tasks but never the last list', () => {
    let s = withTasks();
    s = reducer(s, { type: 'deleteList', id: 'work' });
    expect(s.lists.map((l) => l.id)).toEqual(['personal']);
    expect(s.tasks.some((t) => t.listId === 'work')).toBe(false);
    expect(reducer(s, { type: 'deleteList', id: 'personal' }).lists).toHaveLength(1);
  });
});

describe('selectTasks', () => {
  it('Today shows tasks due today; earlier ones are in Overdue', () => {
    const tasks = withTasks().tasks;
    expect(selectTasks(tasks, { kind: 'smart', view: 'today' }, NOW).map((t) => t.title)).toEqual(['A']);
    const overdue = selectTasks(tasks, { kind: 'smart', view: 'overdue' }, NOW, new Date(2026, 11, 19, 12).getTime());
    expect(overdue.map((t) => t.title)).toEqual(['C']);
  });

  it('Today keeps an overdue task you finished today', () => {
    let s = withTasks();
    const c = s.tasks.find((t) => t.title === 'C')!;
    s = reducer(s, { type: 'toggleTask', id: c.id, now: new Date(2026, 11, 19, 9).getTime() });
    expect(selectTasks(s.tasks, { kind: 'smart', view: 'today' }, NOW).map((t) => t.title).sort()).toEqual(['A', 'C']);
  });

  it('Upcoming is sorted by due date', () => {
    const titles = selectTasks(withTasks().tasks, { kind: 'smart', view: 'upcoming' }, NOW).map((t) => t.title);
    expect(titles).toEqual(['B']);
  });
});
