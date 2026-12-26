import { deadline } from './schedule';
import { addDays, daysUntil, today, toISODate } from './dates';
import { nextDue } from './recurrence';
import type { AppState, Habit, List, Selection, Task } from './types';

export const LIST_COLORS = [
  '#6366f1',
  '#ec4899',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#14b8a6',
  '#0ea5e9',
  '#a855f7',
];

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export function initialState(): AppState {
  return {
    theme: 'system',
    lists: [
      { id: 'personal', name: 'Personal', emoji: '🌿', color: '#22c55e' },
      { id: 'work', name: 'Work', emoji: '💼', color: '#6366f1' },
    ],
    tasks: [],
    habits: [],
  };
}

export type Action =
  | { type: 'addTask'; task: Partial<Task> & { title: string; listId: string } }
  | { type: 'updateTask'; id: string; patch: Partial<Task> }
  | { type: 'toggleTask'; id: string; now?: number }
  | { type: 'deleteTask'; id: string }
  | { type: 'reorderTasks'; orderedIds: string[] }
  | { type: 'clearCompleted'; listId?: string }
  | { type: 'addList'; list: List }
  | { type: 'updateList'; id: string; patch: Partial<List> }
  | { type: 'deleteList'; id: string }
  | { type: 'addHabit'; habit: Pick<Habit, 'name'> & Partial<Habit> }
  | { type: 'updateHabit'; id: string; patch: Partial<Habit> }
  | { type: 'deleteHabit'; id: string }
  | { type: 'toggleHabit'; id: string; date: string }
  | { type: 'setTheme'; theme: AppState['theme'] }
  | { type: 'replace'; state: AppState };

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'addTask': {
      const minOrder = state.tasks.reduce((m, t) => Math.min(m, t.order), 0);
      const task: Task = {
        id: uid(),
        notes: '',
        done: false,
        priority: 'none',
        due: null,
        color: null,
        createdAt: Date.now(),
        completedAt: null,
        order: minOrder - 1, // new tasks go to the top
        ...action.task,
      };
      return { ...state, tasks: [task, ...state.tasks] };
    }
    case 'updateTask':
      return {
        ...state,
        tasks: state.tasks.map((t) => {
          if (t.id !== action.id) return t;
          const p = action.patch;
          // Start reminders afresh only when the deadline moves or reminders are switched on,
          // not when reminder settings are tweaked (that would re-fire an alert already seen).
          const timingChanged =
            ('due' in p && p.due !== t.due) ||
            ('dueTime' in p && p.dueTime !== t.dueTime) ||
            ('reminder' in p && !t.reminder && !!p.reminder);
          return {
            ...t,
            ...p,
            ...(timingChanged ? { snoozes: 0, alertedAt: 0, snoozedUntil: 0 } : {}),
            ...(p.due === null ? { dueTime: undefined, reminder: undefined } : {}),
          };
        }),
      };
    case 'toggleTask': {
      const task = state.tasks.find((t) => t.id === action.id);
      if (!task) return state;
      const now = action.now ?? Date.now();

      if (!task.done) {
        // Completing a repeating task creates the next copy.
        let next: Task | null = null;
        if (task.repeat) {
          const due = nextDue(task.repeat, task.due, toISODate(new Date(now)));
          next = {
            ...task,
            // Keep the time block, moved by as many days as the deadline moved.
            start:
              task.start && task.due
                ? addDays(task.start.slice(0, 10), daysUntil(due, task.due)) + task.start.slice(10)
                : undefined,
            snoozes: 0,
            alertedAt: 0,
            snoozedUntil: 0,
            steps: task.steps?.map((step) => ({ ...step, done: false })),
            id: uid(),
            done: false,
            completedAt: null,
            createdAt: now,
            due,
            nextId: null,
          };
        }
        const tasks = state.tasks.map((t) =>
          t.id === task.id ? { ...t, done: true, completedAt: now, nextId: next?.id ?? null } : t,
        );
        return { ...state, tasks: next ? [...tasks, next] : tasks };
      }

      // Un-completing: remove the copy it created, if that's still untouched.
      const spawned = task.nextId ? state.tasks.find((t) => t.id === task.nextId) : undefined;
      const removeSpawned = spawned && !spawned.done;
      return {
        ...state,
        tasks: state.tasks
          .filter((t) => !(removeSpawned && t.id === spawned!.id))
          .map((t) =>
            t.id === task.id
              ? {
                  ...t,
                  done: false,
                  completedAt: null,
                  nextId: null,
                  repeat: removeSpawned ? spawned!.repeat : t.repeat,
                }
              : t,
          ),
      };
    }
    case 'deleteTask':
      return { ...state, tasks: state.tasks.filter((t) => t.id !== action.id) };
    case 'reorderTasks': {
      const pos = new Map(action.orderedIds.map((id, i) => [id, i]));
      return {
        ...state,
        tasks: state.tasks.map((t) => (pos.has(t.id) ? { ...t, order: pos.get(t.id)! } : t)),
      };
    }
    case 'clearCompleted':
      return {
        ...state,
        tasks: state.tasks.filter((t) => !t.done || (action.listId != null && t.listId !== action.listId)),
      };
    case 'addList':
      return { ...state, lists: [...state.lists, action.list] };
    case 'updateList':
      return {
        ...state,
        lists: state.lists.map((l) => (l.id === action.id ? { ...l, ...action.patch } : l)),
      };
    case 'deleteList':
      if (state.lists.length <= 1) return state; // always keep at least one list
      return {
        ...state,
        lists: state.lists.filter((l) => l.id !== action.id),
        tasks: state.tasks.filter((t) => t.listId !== action.id),
      };
    case 'addHabit': {
      const habit: Habit = {
        id: uid(),
        emoji: '✨',
        color: LIST_COLORS[state.habits.length % LIST_COLORS.length],
        days: [0, 1, 2, 3, 4, 5, 6],
        log: [],
        createdAt: Date.now(),
        ...action.habit,
      };
      return { ...state, habits: [...state.habits, habit] };
    }
    case 'updateHabit':
      return {
        ...state,
        habits: state.habits.map((h) => (h.id === action.id ? { ...h, ...action.patch } : h)),
      };
    case 'deleteHabit':
      return { ...state, habits: state.habits.filter((h) => h.id !== action.id) };
    case 'toggleHabit':
      return {
        ...state,
        habits: state.habits.map((h) =>
          h.id !== action.id
            ? h
            : {
                ...h,
                log: h.log.includes(action.date)
                  ? h.log.filter((d) => d !== action.date)
                  : [...h.log, action.date].sort(),
              },
        ),
      };
    case 'setTheme':
      return { ...state, theme: action.theme };
    case 'replace':
      return action.state;
  }
}

/** Tasks to show for a selection, in display order. */
export function selectTasks(
  tasks: Task[],
  sel: Selection,
  now: string = today(),
  nowMs: number = Date.now(),
): Task[] {
  let result: Task[];
  if (sel.kind === 'list') {
    result = tasks.filter((t) => t.listId === sel.listId);
  } else {
    switch (sel.view) {
      case 'today':
        // Due today, plus anything finished today. Tasks from earlier days live in Overdue.
        result = tasks.filter((t) =>
          t.done ? t.due != null && daysUntil(t.due, now) <= 0 && isToday(t, now) : t.due === now,
        );
        break;
      case 'dashboard':
      case 'planner':
        return [];
      case 'overdue':
        return tasks
          .filter((t) => !t.done && deadline(t) < nowMs)
          .sort((a, b) => deadline(a) - deadline(b));
      case 'upcoming':
        result = tasks.filter((t) => !t.done && t.due != null && daysUntil(t.due, now) > 0);
        return result.sort((a, b) => a.due!.localeCompare(b.due!) || a.order - b.order);
      case 'all':
        result = tasks.filter((t) => !t.done);
        break;
      case 'habits':
        return [];
      case 'completed':
        return tasks.filter((t) => t.done).sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
    }
  }
  // Open tasks first (by manual order), completed ones sink to the bottom.
  return result.sort((a, b) => Number(a.done) - Number(b.done) || a.order - b.order);
}

/** A task completed today still shows in Today, so you can see your progress. */
function isToday(t: Task, now: string): boolean {
  if (!t.completedAt) return false;
  const d = new Date(t.completedAt);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return iso === now;
}

export function countOpen(tasks: Task[], sel: Selection, now: string = today(), nowMs = Date.now()): number {
  return selectTasks(tasks, sel, now, nowMs).filter((t) => !t.done).length;
}
