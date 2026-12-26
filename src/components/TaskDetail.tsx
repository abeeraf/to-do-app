import { Timing } from './Reminders';
import type { Dispatch } from 'react';
import type { Action } from '../store';
import { today } from '../dates';
import { firstDue, WEEKDAYS_MON_FIRST, weekdayShort } from '../recurrence';
import type { List, Priority, Repeat, Task } from '../types';
import { RichEditor } from './RichEditor';

const PRIORITIES: { value: Priority; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

type RepeatChoice = 'never' | 'daily' | 'weekdays' | 'weekly' | 'monthly';

function choiceOf(r: Repeat | null | undefined): RepeatChoice {
  if (!r) return 'never';
  if (
    r.freq === 'weekly' &&
    r.weekdays?.length === 5 &&
    [1, 2, 3, 4, 5].every((d) => r.weekdays!.includes(d))
  ) {
    return 'weekdays';
  }
  return r.freq;
}

const ACCENTS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#0ea5e9', '#6366f1', '#a855f7', '#ec4899'];

interface Props {
  create?: () => void;
  task: Task;
  lists: List[];
  dispatch: Dispatch<Action>;
  onClose: () => void;
}

export function TaskDetail({ task, lists, dispatch, onClose, create }: Props) {
  const update = (patch: Partial<Task>) => dispatch({ type: 'updateTask', id: task.id, patch });

  const setRepeat = (choice: RepeatChoice) => {
    const rules: Record<RepeatChoice, Repeat | null> = {
      never: null,
      daily: { freq: 'daily', interval: 1 },
      weekdays: { freq: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5] },
      weekly: { freq: 'weekly', interval: 1, weekdays: task.due ? [] : [new Date().getDay()] },
      monthly: { freq: 'monthly', interval: 1 },
    };
    const repeat = rules[choice];
    // A repeating task needs a date to repeat from.
    update({ repeat, ...(repeat && !task.due ? { due: firstDue(repeat, today()) } : {}) });
  };

  const toggleWeekday = (d: number) => {
    if (!task.repeat) return;
    const current = task.repeat.weekdays ?? [];
    const weekdays = current.includes(d) ? current.filter((x) => x !== d) : [...current, d].sort();
    update({ repeat: { ...task.repeat, weekdays } });
  };

  const repeatChoice = choiceOf(task.repeat);

  return (
    <aside className="detail" aria-label="Task details">
      {create && <h2>New task</h2>}
      <div className="detail__header">
        {!create && (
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
        )}
        <textarea
          autoFocus={!!create}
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

      <div className="detail__notes">
        <div className="detail__label">Description</div>
        <RichEditor
          key={task.id}
          value={task.notes}
          onChange={(notes) => update({ notes })}
          placeholder="Add a description: details, links, steps…"
        />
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
          <span>Due date</span>
          <div className="field__row">
            <input
              type="date"
              value={task.due ?? ''}
              onChange={(e) => update({ due: e.target.value || null })}
            />
            {task.due && (
              <button className="ghost-btn" onClick={() => update({ due: null })}>
                Clear
              </button>
            )}
          </div>
        </label>

        <Timing task={task} update={update} />
        <div className="field">
          <span>Repeat</span>
          <div className="field__stack">
            <select value={repeatChoice} onChange={(e) => setRepeat(e.target.value as RepeatChoice)}>
              <option value="never">Never</option>
              <option value="daily">Every day</option>
              <option value="weekdays">Weekdays (Mon–Fri)</option>
              <option value="weekly">Weekly…</option>
              <option value="monthly">Monthly</option>
            </select>
            {repeatChoice === 'weekly' && (
              <div className="day-picker">
                {WEEKDAYS_MON_FIRST.map((d) => (
                  <button
                    key={d}
                    className={`day-picker__day${task.repeat?.weekdays?.includes(d) ? ' is-active' : ''}`}
                    onClick={() => toggleWeekday(d)}
                  >
                    {weekdayShort(d).slice(0, 2)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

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
            <button
              className="swatch swatch--clear"
              aria-label="No colour"
              onClick={() => update({ color: null })}
            />
          </div>
        </div>
      </div>

      {create ? (
        <div className="detail__footer">
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!task.title.trim()} onClick={create}>
            Create task
          </button>
        </div>
      ) : (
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
      )}
    </aside>
  );
}
