import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HabitsPage, HabitStrip } from './components/Habits';
import { Sidebar } from './components/Sidebar';
import { TaskDetail } from './components/TaskDetail';
import { TaskRow } from './components/TaskRow';
import { formatDue, today } from './dates';
import { parseQuickAdd } from './quickAdd';
import { describeRepeat } from './recurrence';
import { selectTasks } from './store';
import { useTodoStore } from './useTodoStore';
import type { Selection, SmartView } from './types';

const VIEW_TITLES: Record<SmartView, { title: string; icon: string; empty: string }> = {
  today: { title: 'Today', icon: '☀️', empty: 'Nothing due today. Enjoy it, or plan ahead.' },
  upcoming: { title: 'Upcoming', icon: '📅', empty: 'No upcoming tasks with a due date.' },
  all: { title: 'All tasks', icon: '📋', empty: 'No open tasks. Add one above.' },
  completed: { title: 'Completed', icon: '✅', empty: 'Completed tasks will show up here.' },
  habits: { title: 'Habits', icon: '🔥', empty: '' },
};

export default function App() {
  const [state, dispatch, storageError] = useTodoStore();
  const [selection, setSelection] = useState<Selection>({ kind: 'smart', view: 'today' });
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const quickAddRef = useRef<HTMLInputElement>(null);

  // Theme: apply to <html> so CSS variables switch.
  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', state.theme);
  }, [state.theme]);

  // Global shortcuts: ⌘N new task, Esc close details.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        quickAddRef.current?.focus();
      } else if (e.key === 'Escape' && openTaskId) {
        const target = e.target as HTMLElement;
        if (!target.closest('.ProseMirror')) setOpenTaskId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openTaskId]);

  const visible = useMemo(() => selectTasks(state.tasks, selection), [state.tasks, selection]);
  const openTask = state.tasks.find((t) => t.id === openTaskId) ?? null;
  const currentList = selection.kind === 'list' ? state.lists.find((l) => l.id === selection.listId) : undefined;
  const listsById = useMemo(() => new Map(state.lists.map((l) => [l.id, l])), [state.lists]);

  // Manual reordering only makes sense where the order is manual.
  const canReorder = selection.kind === 'list' || selection.view === 'all' || selection.view === 'today';
  const isHabits = selection.kind === 'smart' && selection.view === 'habits';
  const canAdd = !isHabits && !(selection.kind === 'smart' && selection.view === 'completed');

  const header =
    selection.kind === 'list'
      ? { title: currentList?.name ?? 'List', icon: currentList?.emoji ?? '📌', empty: 'No tasks yet. Add one above.' }
      : VIEW_TITLES[selection.view];

  const preview = draft.trim() ? parseQuickAdd(draft) : null;

  const addTask = () => {
    if (!preview || !preview.title) return;
    const listId = selection.kind === 'list' ? selection.listId : state.lists[0].id;
    const due = preview.due ?? (selection.kind === 'smart' && selection.view === 'today' ? today() : null);
    dispatch({
      type: 'addTask',
      task: { title: preview.title, listId, due, priority: preview.priority, repeat: preview.repeat },
    });
    setDraft('');
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const ids = visible.map((t) => t.id);
    const moved = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    dispatch({ type: 'reorderTasks', orderedIds: moved });
  };

  const doneCount = visible.filter((t) => t.done).length;
  const progress = visible.length ? Math.round((doneCount / visible.length) * 100) : 0;

  return (
    <div className={`app${openTask ? ' has-detail' : ''}`}>
      <Sidebar
        state={state}
        dispatch={dispatch}
        selection={selection}
        onSelect={(sel) => {
          setSelection(sel);
          setOpenTaskId(null);
        }}
      />

      <main className="main">
        <div className="main__drag" data-tauri-drag-region />
        {storageError && <div className="banner banner--error">Couldn't save your tasks: {storageError}</div>}
        <header className="main__header">
          <h1>
            <span className="main__icon">{header.icon}</span>
            {header.title}
          </h1>
          {selection.kind === 'smart' && selection.view === 'today' && (
            <p className="main__subtitle">
              {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
            </p>
          )}
          {visible.length > 0 && selection.kind !== 'smart' && (
            <div className="progress" title={`${doneCount} of ${visible.length} done`}>
              <div className="progress__bar" style={{ width: `${progress}%`, background: currentList?.color }} />
            </div>
          )}
          {visible.length > 0 && selection.kind === 'smart' && selection.view === 'today' && (
            <div className="progress" title={`${doneCount} of ${visible.length} done`}>
              <div className="progress__bar" style={{ width: `${progress}%` }} />
            </div>
          )}
        </header>

        {selection.kind === 'smart' && selection.view === 'today' && (
          <HabitStrip habits={state.habits} dispatch={dispatch} />
        )}

        {isHabits && <HabitsPage habits={state.habits} dispatch={dispatch} />}

        {canAdd && (
          <div className="quick-add">
            <span className="quick-add__plus">＋</span>
            <input
              ref={quickAddRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') addTask();
                if (e.key === 'Escape') setDraft('');
              }}
              placeholder='Add a task… try "Call library tomorrow !high" or "Workout daily"'
              aria-label="Add a task"
            />
            {preview && (preview.due || preview.priority !== 'none' || preview.repeat) && (
              <div className="quick-add__hints">
                {preview.due && <span className="chip">📅 {formatDue(preview.due)}</span>}
                {preview.repeat && <span className="chip">🔁 {describeRepeat(preview.repeat)}</span>}
                {preview.priority !== 'none' && (
                  <span className={`chip chip--prio-${preview.priority}`}>⚑ {preview.priority}</span>
                )}
              </div>
            )}
          </div>
        )}

        {isHabits ? null : visible.length === 0 ? (
          <div className="empty">
            <div className="empty__icon">{header.icon}</div>
            <p>{header.empty}</p>
          </div>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={visible.map((t) => t.id)} strategy={verticalListSortingStrategy}>
              <ul className="task-list">
                {visible.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    list={listsById.get(task.listId)}
                    showList={selection.kind === 'smart'}
                    selected={task.id === openTaskId}
                    draggable={canReorder && !task.done}
                    onToggle={() => dispatch({ type: 'toggleTask', id: task.id })}
                    onOpen={() => setOpenTaskId(task.id)}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        )}

        {doneCount > 0 && selection.kind === 'list' && (
          <button
            className="ghost-btn clear-done"
            onClick={() => dispatch({ type: 'clearCompleted', listId: selection.listId })}
          >
            Clear {doneCount} completed
          </button>
        )}
      </main>

      {openTask && (
        <TaskDetail task={openTask} lists={state.lists} dispatch={dispatch} onClose={() => setOpenTaskId(null)} />
      )}
    </div>
  );
}
