import type { Dispatch } from 'react';
import type { Action } from '../store';
import type { List, Priority, Task } from '../types';
import { RichEditor } from './RichEditor';

const PRIORITIES: { value: Priority; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

const ACCENTS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#0ea5e9', '#6366f1', '#a855f7', '#ec4899'];

interface Props {
  task: Task;
  lists: List[];
  dispatch: Dispatch<Action>;
  onClose: () => void;
}

export function TaskDetail({ task, lists, dispatch, onClose }: Props) {
  const update = (patch: Partial<Task>) => dispatch({ type: 'updateTask', id: task.id, patch });

  return (
    <aside className="detail" aria-label="Task details">
      <div className="detail__header">
        <button
          className={`checkbox checkbox--lg${task.done ? ' is-checked' : ''}`}
          role="checkbox"
          aria-checked={task.done}
          aria-label={task.done ? 'Mark as not done' : 'Mark as done'}
          onClick={() => dispatch({ type: 'toggleTask', id: task.id })}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3.5 8.5l3 3 6-7" />
          </svg>
        </button>
        <textarea
          className="detail__title"
          value={task.title}
          rows={1}
          placeholder="Task name"
          onChange={(e) => update({ title: e.target.value.replace(/\n/g, ' ') })}
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
        />
        <button className="icon-btn" onClick={onClose} aria-label="Close details" title="Close (Esc)">
          ✕
        </button>
      </div>

      <div className="detail__fields">
        <label className="field">
          <span>List</span>
          <select value={task.listId} onChange={(e) => update({ listId: e.target.value })}>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.emoji} {l.name}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Due</span>
          <div className="field__row">
            <input type="date" value={task.due ?? ''} onChange={(e) => update({ due: e.target.value || null })} />
            {task.due && (
              <button className="ghost-btn" onClick={() => update({ due: null })}>
                Clear
              </button>
            )}
          </div>
        </label>

        <div className="field">
          <span>Priority</span>
          <div className="segmented">
            {PRIORITIES.map((p) => (
              <button
                key={p.value}
                className={`segmented__btn prio-${p.value}${task.priority === p.value ? ' is-active' : ''}`}
                onClick={() => update({ priority: p.value })}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span>Colour</span>
          <div className="tb-swatches">
            {ACCENTS.map((c) => (
              <button
                key={c}
                className={`swatch${task.color === c ? ' is-active' : ''}`}
                style={{ background: c }}
                aria-label={`Task colour ${c}`}
                onClick={() => update({ color: task.color === c ? null : c })}
              />
            ))}
            <button className="swatch swatch--clear" aria-label="No colour" onClick={() => update({ color: null })} />
          </div>
        </div>
      </div>

      <div className="detail__notes">
        <div className="detail__label">Description</div>
        <RichEditor key={task.id} value={task.notes} onChange={(notes) => update({ notes })} placeholder="Add a description: details, links, steps…" />
      </div>

      <div className="detail__footer">
        <span className="muted">Created {new Date(task.createdAt).toLocaleDateString()}</span>
        <button
          className="ghost-btn ghost-btn--danger"
          onClick={() => {
            dispatch({ type: 'deleteTask', id: task.id });
            onClose();
          }}
        >
          Delete task
        </button>
      </div>
    </aside>
  );
}
