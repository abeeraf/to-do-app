import { useEffect, useReducer } from 'react';
import { daysUntil, today } from './dates';
import type { AppState, List, Selection, Task } from './types';

const STORAGE_KEY = 'to-do-app:v1';

export const LIST_COLORS = ['#6366f1', '#ec4899', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#0ea5e9', '#a855f7'];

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
        tasks: state.tasks.map((t) => (t.id === action.id ? { ...t, ...action.patch } : t)),
      };
    case 'toggleTask':
      return {
        ...state,
        tasks: state.tasks.map((t) =>
          t.id === action.id
            ? { ...t, done: !t.done, completedAt: t.done ? null : (action.now ?? Date.now()) }
            : t,
        ),
      };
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
    case 'setTheme':
      return { ...state, theme: action.theme };
    case 'replace':
      return action.state;
  }
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppState;
      if (Array.isArray(parsed.lists) && Array.isArray(parsed.tasks) && parsed.lists.length > 0) {
        return { ...initialState(), ...parsed };
      }
    }
  } catch {
    // Corrupt or unavailable storage: fall back to a fresh state.
  }
  return initialState();
}

/** App state with automatic persistence to localStorage. */
export function useTodoStore() {
  const [state, dispatch] = useReducer(reducer, undefined, load);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage full or unavailable; keep working in memory.
    }
  }, [state]);
  return [state, dispatch] as const;
}

/** Tasks to show for a selection, in display order. */
export function selectTasks(tasks: Task[], sel: Selection, now: string = today()): Task[] {
  let result: Task[];
  if (sel.kind === 'list') {
    result = tasks.filter((t) => t.listId === sel.listId);
  } else {
    switch (sel.view) {
      case 'today':
        result = tasks.filter((t) => t.due != null && daysUntil(t.due, now) <= 0 && (!t.done || isToday(t, now)));
        break;
      case 'upcoming':
        result = tasks.filter((t) => !t.done && t.due != null && daysUntil(t.due, now) > 0);
        return result.sort((a, b) => a.due!.localeCompare(b.due!) || a.order - b.order);
      case 'all':
        result = tasks.filter((t) => !t.done);
        break;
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

export function countOpen(tasks: Task[], sel: Selection, now: string = today()): number {
  return selectTasks(tasks, sel, now).filter((t) => !t.done).length;
}
