import { useState, type Dispatch, type DragEvent } from 'react';
import { today, addDays } from '../dates';
import { monday, matches, clock } from '../schedule';
import type { Action } from '../store';
import type { Task, AppState } from '../types';

const modes = ['Day', 'Week', 'Month'] as const;
const key = 'planner-lists-v1';
const dateOf = (day: string) => new Date(day + 'T12:00');
export function Planner({
  state,
  dispatch,
  open,
  now,
}: {
  state: AppState;
  dispatch: Dispatch<Action>;
  open: (id: string) => void;
  now: number;
}) {
  const [mode, setMode] = useState<(typeof modes)[number]>('Week');
  const [date, setDate] = useState(today);
  const [filter, setFilter] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || '[]') ?? [];
    } catch {
      return [];
    }
  });
  const ids = state.lists.map((l) => l.id).filter((id) => filter.includes(id));
  function choose(next: string[]) {
    setFilter(next);
    localStorage.setItem(key, JSON.stringify(next));
  }
  const tasks = state.tasks.filter((t) => matches(t, ids));
  const month = mode === 'Month';
  const first = mode === 'Day' ? date : monday(month ? date.slice(0, 7) + '-01' : date);
  const days = Array.from({ length: month ? 42 : mode === 'Week' ? 7 : 1 }, (_, i) => addDays(first, i));
  function move(dir: number) {
    const d = dateOf(date);
    if (month) d.setMonth(d.getMonth() + dir, 1);
    else d.setDate(d.getDate() + dir * days.length);
    setDate(today(d));
  }
  function drop(e: DragEvent, day?: string) {
    e.preventDefault();
    const task = tasks.find((t) => t.id === e.dataTransfer.getData('text/plain'));
    if (!task) return;
    const box = e.currentTarget.getBoundingClientRect();
    const mins = Math.max(0, Math.min(1425, Math.floor(((e.clientY - box.top) / box.height) * 96) * 15));
    const time = month
      ? task.start?.slice(11, 16) || '09:00'
      : String(Math.floor(mins / 60)).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0');
    dispatch({ type: 'updateTask', id: task.id, patch: { start: day ? day + 'T' + time : undefined } });
  }
  const tick = new Date(now);
  const block = (t: Task) => (
    <button
      key={t.id}
      className="block"
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)}
      onClick={() => open(t.id)}
      title={t.title + ' · ' + (t.duration ?? 60) + ' min'}
    >
      {t.start && clock(t.start) + ' '}
      {t.title}
    </button>
  );
  const unscheduled = tasks.filter((t) => !t.start);
  return (
    <>
      <div className="planhead">
        <button aria-label="Previous" onClick={() => move(-1)}>
          ‹
        </button>
        <button onClick={() => setDate(today())}>Today</button>
        <button aria-label="Next" onClick={() => move(1)}>
          ›
        </button>
        <strong>{dateOf(date).toLocaleDateString([], { month: 'long', year: 'numeric' })}</strong>
        <div className="switch">
          {modes.map((m) => (
            <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>
              {m}
            </button>
          ))}
        </div>
        <details className="filters">
          <summary>
            {!ids.length
              ? 'All Lists'
              : ids.length === 1
                ? state.lists.find((l) => l.id === ids[0])?.name
                : ids.length + ' lists'}{' '}
            ▾
          </summary>
          <div className="glass">
            <button onClick={() => choose([])}>{!ids.length ? '✓ ' : ''}All Lists</button>
            {state.lists.map((l) => (
              <label key={l.id}>
                <input
                  type="checkbox"
                  checked={ids.includes(l.id)}
                  onChange={() =>
                    choose(ids.includes(l.id) ? ids.filter((id) => id !== l.id) : [...ids, l.id])
                  }
                />
                {l.name}
              </label>
            ))}
          </div>
        </details>
      </div>
      <div
        className="calendar glass"
        key={mode + first}
        ref={(node) => {
          if (node && !month && !node.dataset.ready) {
            node.scrollTop = 7 * 64;
            node.dataset.ready = '1';
          }
        }}
      >
        <div
          className={month ? 'month' : 'hours'}
          style={{
            gridTemplateColumns:
              (month ? '' : '58px ') + 'repeat(' + Math.min(7, days.length) + ',minmax(82px,1fr))',
          }}
        >
          {!month && (
            <div className="axis">
              {Array.from({ length: 24 }, (_, n) => (
                <div key={n}>
                  {n % 12 || 12} {n < 12 ? 'AM' : 'PM'}
                </div>
              ))}
            </div>
          )}
          {days.map((day) => {
            const scheduled = tasks
              .filter((t) => t.start?.startsWith(day))
              .sort((a, b) => a.start!.localeCompare(b.start!));
            const isToday = day === today(tick);
            return (
              <div key={day} className="day">
                <button
                  className="date"
                  aria-current={isToday ? 'date' : undefined}
                  onClick={() => {
                    setDate(day);
                    setMode('Day');
                  }}
                >
                  {dateOf(day).toLocaleDateString([], { weekday: 'short', day: 'numeric' })}
                </button>
                <div className="slots" onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, day)}>
                  {scheduled.map((t) => {
                    if (month) return block(t);
                    const start = Date.parse(t.start!);
                    const overlaps = scheduled.filter(
                      (a) =>
                        Date.parse(a.start!) < start + (t.duration ?? 60) * 60000 &&
                        Date.parse(a.start!) + (a.duration ?? 60) * 60000 > start,
                    );
                    const d = new Date(start);
                    return (
                      <div
                        key={t.id}
                        className="slot"
                        style={{
                          top: (d.getHours() + d.getMinutes() / 60) * 64,
                          height: ((t.duration ?? 60) * 64) / 60,
                          width: 100 / overlaps.length + '%',
                          left: (100 * overlaps.indexOf(t)) / overlaps.length + '%',
                        }}
                      >
                        {block(t)}
                      </div>
                    );
                  })}
                  {isToday && !month && (
                    <div className="now" style={{ top: (tick.getHours() + tick.getMinutes() / 60) * 64 }} />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <details className="tray glass" onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e)}>
        <summary>Unscheduled ({unscheduled.length})</summary>
        <p>Drag a task onto the calendar to set its start. Deadlines stay unchanged.</p>
        {unscheduled.map(block)}
      </details>
    </>
  );
}
