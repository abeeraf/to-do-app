export type Priority = 'none' | 'low' | 'medium' | 'high';

/**
 * How a task repeats. When a repeating task is completed, a new copy is
 * created with the next due date (the completed one stays in history).
 */
export interface Repeat {
  freq: 'daily' | 'weekly' | 'monthly';
  /** Every N days/weeks/months. */
  interval: number;
  /** For weekly: which weekdays (0 = Sunday … 6 = Saturday). Empty = same weekday as the due date. */
  weekdays?: number[];
}

export interface Task {
  id: string;
  listId: string;
  title: string;
  /** Rich-text notes, stored as HTML produced by the editor. */
  notes: string;
  done: boolean;
  priority: Priority;
  /** Due date as YYYY-MM-DD (local), or null. */
  due: string | null;
  /** Accent colour for the task row, or null for none. */
  color: string | null;
  createdAt: number;
  completedAt: number | null;
  /** Manual sort position within its list (lower comes first). */
  order: number;
  start?: string; // local YYYY-MM-DDTHH:mm
  duration?: number;
  dueTime?: string;
  steps?: { title: string; done: boolean }[];
  reminder?: import('./schedule').Reminder;
  snoozedUntil?: number;
  snoozes?: number;
  alertedAt?: number;
  repeat?: Repeat | null;
  /** For a completed repeating task: the id of the next copy it created. */
  nextId?: string | null;
}

/** Something to do on a regular schedule, tracked with a streak. */
export interface Habit {
  id: string;
  name: string;
  emoji: string;
  color: string;
  /** Weekdays it's scheduled on (0 = Sunday … 6 = Saturday). */
  days: number[];
  /** Dates (YYYY-MM-DD) it was done, sorted. */
  log: string[];
  createdAt: number;
}

export interface List {
  id: string;
  name: string;
  emoji: string;
  color: string;
}

export type SmartView =
  'overdue' | 'planner' | 'dashboard' | 'today' | 'upcoming' | 'all' | 'completed' | 'habits';

/** What the main pane is showing: a smart view or a specific list. */
export type Selection = { kind: 'smart'; view: SmartView } | { kind: 'list'; listId: string };

export interface AppState {
  lists: List[];
  tasks: Task[];
  habits: Habit[];
  theme: 'light' | 'dark' | 'system';
}
