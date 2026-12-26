import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { useRef, useState, type Dispatch, type PointerEvent, type ReactNode } from 'react';
import { addDays, today } from '../dates';
import { clock, layoutBlocks, monday } from '../schedule';
import type { Action } from '../store';
import type { AppState, Task } from '../types';

const modes = ['Day', 'Week', 'Month'] as const;
const key = 'planner-lists-v1';
/** Height of one hour in the day/week grid, in pixels (matches .hours .slots in noir.css). */
const HOUR = 64;
const SNAP = 15; // minutes
const dateOf = (day: string) => new Date(day + 'T12:00');
const pad = (n: number) => String(n).padStart(2, '0');
const toTime = (mins: number) => pad(Math.floor(mins / 60)) + ':' + pad(mins % 60);
const minutesOf = (start: string) => Number(start.slice(11, 13)) * 60 + Number(start.slice(14, 16));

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
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Only a display preference; fine to lose.
    }
  }
  const inLists = (t: Task) => !ids.length || ids.includes(t.listId);
  // Completed blocks stay on the calendar (dimmed); only open tasks wait in the drawer.
  const scheduledTasks = state.tasks.filter((t) => t.start && inLists(t));
  const unscheduled = state.tasks.filter((t) => !t.start && !t.done && inLists(t));

  const month = mode === 'Month';
  const first = mode === 'Day' ? date : monday(month ? date.slice(0, 7) + '-01' : date);
  const days = Array.from({ length: month ? 42 : mode === 'Week' ? 7 : 1 }, (_, i) => addDays(first, i));
  function move(dir: number) {
    const d = dateOf(date);
    if (month) d.setMonth(d.getMonth() + dir, 1);
    else d.setDate(d.getDate() + dir * days.length);
    setDate(today(d));
  }

  const [dragging, setDragging] = useState<Task | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    setDragging(null);
    if (!over) return;
    const task = state.tasks.find((t) => t.id === active.id);
    if (!task) return;
    if (over.id === 'tray') {
      dispatch({ type: 'updateTask', id: task.id, patch: { start: undefined } });
      return;
    }
    const day = String(over.id).slice(4); // "day:YYYY-MM-DD"
    let time: string;
    if (month) {
      time = task.start?.slice(11, 16) || '09:00';
    } else {
      // Use where the top of the block landed, not where the pointer is.
      const top = (active.rect.current.translated?.top ?? over.rect.top) - over.rect.top;
      const mins = Math.round(((top / HOUR) * 60) / SNAP) * SNAP;
      time = toTime(Math.max(0, Math.min(24 * 60 - SNAP, mins)));
    }
    // Scheduling sets the start only; the deadline never changes.
    dispatch({ type: 'updateTask', id: task.id, patch: { start: day + 'T' + time } });
  }

  const tick = new Date(now);
  const todayIso = today(tick);

  return (
    <DndContext
      sensors={sensors}
      onDragStart={({ active }) => setDragging(state.tasks.find((t) => t.id === active.id) ?? null)}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(null)}
    >
      <div className="planhead">
        <button aria-label="Previous" onClick={() => move(-1)}>
          ‹
        </button>
        <button onClick={() => setDate(today())}>Today</button>
        <button aria-label="Next" onClick={() => move(1)}>
          ›
        </button>
        <strong>
          {mode === 'Day'
            ? dateOf(date).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })
            : dateOf(date).toLocaleDateString([], { month: 'long', year: 'numeric' })}
        </strong>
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
            node.scrollTop = 7 * HOUR;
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
            const scheduled = scheduledTasks
              .filter((t) => t.start!.startsWith(day))
              .sort((a, b) => a.start!.localeCompare(b.start!));
            const layout = layoutBlocks(
              scheduled.map((t) => {
                const start = minutesOf(t.start!);
                return { id: t.id, start, end: start + (t.duration ?? 60) };
              }),
            );
            const isToday = day === todayIso;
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
                <DayColumn day={day}>
                  {scheduled.map((t) => {
                    if (month) return <Block key={t.id} task={t} open={open} />;
                    const pos = layout.get(t.id)!;
                    return (
                      <TimedBlock
                        key={t.id}
                        task={t}
                        open={open}
                        dispatch={dispatch}
                        column={pos.column}
                        columns={pos.columns}
                      />
                    );
                  })}
                  {isToday && !month && (
                    <div className="now" style={{ top: (tick.getHours() + tick.getMinutes() / 60) * HOUR }} />
                  )}
                </DayColumn>
              </div>
            );
          })}
        </div>
      </div>
      <Tray count={unscheduled.length}>
        {unscheduled.map((t) => (
          <Block key={t.id} task={t} open={open} />
        ))}
      </Tray>
      {/* A floating copy follows the pointer, so it isn't clipped by the day columns. */}
      <DragOverlay dropAnimation={null}>
        {dragging && (
          <div className="block drag-overlay">
            {dragging.start && !month && clock(dragging.start) + ' '}
            {dragging.title}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function DayColumn({ day, children }: { day: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'day:' + day });
  return (
    <div ref={setNodeRef} className={'slots' + (isOver ? ' is-over' : '')}>
      {children}
    </div>
  );
}

function Tray({ count, children }: { count: number; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'tray' });
  return (
    <details ref={setNodeRef} className={'tray glass' + (isOver ? ' is-over' : '')}>
      <summary>Unscheduled ({count})</summary>
      <p>Drag a task onto the calendar to set its start. Drag it back here to unschedule. Deadlines stay unchanged.</p>
      {children}
    </details>
  );
}

function Block({ task: t, open }: { task: Task; open: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: t.id });
  return (
    <button
      ref={setNodeRef}
      className={'block' + (t.done ? ' is-done' : '') + (isDragging ? ' is-dragging' : '')}
      onClick={() => open(t.id)}
      title={t.title + ' · ' + (t.duration ?? 60) + ' min'}
      {...attributes}
      {...listeners}
    >
      {t.start && clock(t.start) + ' '}
      {t.title}
    </button>
  );
}

/** A block in the day/week grid: positioned by time, with a handle to change its length. */
function TimedBlock({
  task: t,
  open,
  dispatch,
  column,
  columns,
}: {
  task: Task;
  open: (id: string) => void;
  dispatch: Dispatch<Action>;
  column: number;
  columns: number;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: t.id });
  const [preview, setPreview] = useState<number | null>(null);
  const resizing = useRef<{ y: number; duration: number } | null>(null);
  const duration = preview ?? t.duration ?? 60;
  const start = minutesOf(t.start!);

  const onResizeDown = (e: PointerEvent) => {
    e.stopPropagation(); // don't start a move
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    resizing.current = { y: e.clientY, duration: t.duration ?? 60 };
  };
  const onResizeMove = (e: PointerEvent) => {
    const r = resizing.current;
    if (!r) return;
    const mins = r.duration + ((e.clientY - r.y) / HOUR) * 60;
    const snapped = Math.round(mins / SNAP) * SNAP;
    setPreview(Math.max(SNAP, Math.min(24 * 60 - start, snapped)));
  };
  const onResizeUp = () => {
    if (resizing.current && preview != null && preview !== (t.duration ?? 60)) {
      dispatch({ type: 'updateTask', id: t.id, patch: { duration: preview } });
    }
    resizing.current = null;
    setPreview(null);
  };

  return (
    <div
      ref={setNodeRef}
      className={'slot' + (t.done ? ' is-done' : '') + (isDragging ? ' is-dragging' : '')}
      style={{
        top: (start / 60) * HOUR,
        height: Math.max((duration / 60) * HOUR, 18),
        width: 100 / columns + '%',
        left: (100 * column) / columns + '%',
      }}
    >
      <button
        className="block"
        onClick={() => open(t.id)}
        title={t.title + ' · ' + duration + ' min'}
        {...attributes}
        {...listeners}
      >
        {clock(t.start!)} {t.title}
        {preview != null && <span className="block__duration"> · {preview} min</span>}
      </button>
      {!t.done && (
        <span
          className="resize"
          role="separator"
          aria-label={'Change length of ' + t.title}
          onPointerDown={onResizeDown}
          onPointerMove={onResizeMove}
          onPointerUp={onResizeUp}
          onPointerCancel={onResizeUp}
        />
      )}
    </div>
  );
}
