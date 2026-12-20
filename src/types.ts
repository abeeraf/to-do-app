export type Priority = 'none' | 'low' | 'medium' | 'high';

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
}

export interface List {
  id: string;
  name: string;
  emoji: string;
  color: string;
}

export type SmartView = 'today' | 'upcoming' | 'all' | 'completed';

/** What the main pane is showing: a smart view or a specific list. */
export type Selection =
  | { kind: 'smart'; view: SmartView }
  | { kind: 'list'; listId: string };

export interface AppState {
  lists: List[];
  tasks: Task[];
  theme: 'light' | 'dark' | 'system';
}
