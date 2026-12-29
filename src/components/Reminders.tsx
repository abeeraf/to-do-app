import { useEffect, useRef, useState, type Dispatch } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { today } from '../dates';
import { alertAt, alertPlan, clock, deadline, defaults, type AlertPlan, type Reminder } from '../schedule';
import type { Task } from '../types';
import type { Action } from '../store';

export function Timing({ task: t, update }: { task: Task; update: (patch: Partial<Task>) => void }) {
  const r = t.reminder;
  const d = deadline(t);
  const [step, setStep] = useState('');
  const steps = t.steps ?? [];
  const options = (key: Exclude<keyof Reminder, 'mode'>, label: string, numbers: number[]) =>
    r && (
      <label className="field">
        <span>{label}</span>
        <select
          value={r[key]}
          onChange={(e) => update({ reminder: { ...r, [key]: Number(e.target.value) } })}
        >
          {numbers.map((n) => (
            <option key={n} value={n}>
              {n}
              {key === 'limit' ? '' : ' min'}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <>
      <label className="field">
        <span>Start</span>
        <input
          type="datetime-local"
          value={t.start ?? ''}
          onChange={(e) => update({ start: e.target.value })}
        />
      </label>
      <label className="field">
        <span>Duration</span>
        <select value={t.duration ?? 60} onChange={(e) => update({ duration: +e.target.value })}>
          {[15, 30, 45, 60, 90, 120, 180, 240].map((n) => (
            <option key={n} value={n}>
              {n} min
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Due time</span>
        <input
          type="time"
          disabled={!t.due}
          value={t.dueTime ?? ''}
          onChange={(e) =>
            update({ dueTime: e.target.value, ...(!e.target.value ? { reminder: undefined } : {}) })
          }
        />
      </label>
      {t.start && Date.parse(t.start) + (t.duration ?? 60) * 60000 > d && (
        <small role="alert">Your block ends after the deadline.</small>
      )}
      <details className="glass timing">
        <summary>Reminders · {r?.mode ?? 'Off'}</summary>
        {!t.dueTime ? (
          <p>Choose a due date and time first.</p>
        ) : (
          <>
            <div className="switch">
              {(['off', 'standard', 'strict'] as const).map((mode) => (
                <button
                  key={mode}
                  aria-pressed={mode === (r?.mode ?? 'off')}
                  onClick={() =>
                    update({ reminder: mode === 'off' ? undefined : { ...(r ?? defaults), mode } })
                  }
                >
                  {mode}
                </button>
              ))}
            </div>
            {options('lead', 'Minutes before', [0, 5, 10, 15, 30, 60, 120, 1440])}
            {r?.mode === 'strict' && (
              <>
                {options('interval', 'Overdue every', [1, 5, 10, 15, 30, 60])}
                {options('snooze', 'Snooze', [5, 10, 15, 30])}
                {options('limit', 'Limit', [0, 1, 2, 3, 5])}
              </>
            )}
            {r && (
              <p>
                {r.lead > 0 && 'First alert ' + new Date(d - r.lead * 60000).toLocaleString() + ' · '}Due{' '}
                {clock(d)}
                {r.mode === 'strict' && ' · Repeat from ' + clock(d + r.interval * 60000)}
              </p>
            )}
            <small>
              Alerts still arrive when the window is closed: To-Do keeps running in the menu bar. Quitting it
              stops them.
            </small>
          </>
        )}
      </details>
      <div className="steps">
        {steps.map((s, i) => (
          <div key={i}>
            <input
              type="checkbox"
              aria-label={s.title}
              checked={s.done}
              onChange={() => update({ steps: steps.map((a, j) => (i === j ? { ...a, done: !a.done } : a)) })}
            />
            <span>{s.title}</span>
            <button
              aria-label="Remove subtask"
              onClick={() => update({ steps: steps.filter((_, j) => i !== j) })}
            >
              ×
            </button>
          </div>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (step.trim()) {
              update({ steps: [...steps, { title: step.trim(), done: false }] });
              setStep('');
            }
          }}
        >
          <input value={step} onChange={(e) => setStep(e.target.value)} placeholder="Add subtask" />
          <button>Add</button>
        </form>
      </div>
    </>
  );
}

function localMinute(ms: number) {
  const d = new Date(ms);
  return (
    today(d) + 'T' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
  );
}
export function Alerts({ tasks, now, dispatch }: { tasks: Task[]; now: number; dispatch: Dispatch<Action> }) {
  const [active, setActive] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [failure, setFailure] = useState(false);
  const [pastError, setPastError] = useState(false);
  const sent = useRef(new Map<string, number>());
  const lastPlans = useRef('');

  // Desktop app: hand the upcoming alert times to the native side, which fires the
  // notifications itself, so they keep coming while the window is hidden.
  useEffect(() => {
    if (!isTauri()) return;
    const plans = tasks.map((t) => alertPlan(t, Date.now())).filter((p): p is AlertPlan => p !== null);
    const json = JSON.stringify(plans);
    if (json === lastPlans.current) return;
    lastPlans.current = json;
    invoke('set_reminders', { plans })
      .then(() => setFailure(false))
      .catch(() => setFailure(true));
  }, [tasks]);

  // In the window: show the alert panel and remember what's been alerted.
  useEffect(() => {
    for (const t of tasks) {
      const at = alertAt(t, now);
      if (at === null) {
        sent.current.delete(t.id);
        continue;
      }
      if (sent.current.get(t.id) === at) continue;
      sent.current.set(t.id, at);
      dispatch({ type: 'updateTask', id: t.id, patch: { alertedAt: at } });
      setActive((ids) => (ids.includes(t.id) ? ids : [...ids, t.id]));
    }
  }, [tasks, now, dispatch]);
  const t = tasks.find(
    (t) =>
      active.includes(t.id) &&
      !t.done &&
      t.reminder &&
      t.alertedAt &&
      !(t.snoozedUntil && t.snoozedUntil > now),
  );
  if (editing && t?.id === editing)
    return (
      <section className="glass alert">
        <h3>Reschedule {t.title}</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const value = String(new FormData(e.currentTarget).get('deadline'));
            if (Date.parse(value) <= Date.now()) {
              setPastError(true);
              return;
            }
            setPastError(false);
            dispatch({
              type: 'updateTask',
              id: t.id,
              patch: { due: value.slice(0, 10), dueTime: value.slice(11) },
            });
            setActive((ids) => ids.filter((id) => id !== t.id));
            setEditing(null);
          }}
        >
          <input
            type="datetime-local"
            name="deadline"
            required
            min={localMinute(now + 60000)}
            defaultValue={localMinute(now + 3600000)}
            onChange={() => setPastError(false)}
          />
          {pastError && <small role="alert">Pick a time in the future.</small>}
          <button>Save deadline</button>
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setPastError(false);
            }}
          >
            Back
          </button>
        </form>
      </section>
    );
  if (!t || !t.reminder) return null;
  const r = t.reminder;
  const close = () => setActive((ids) => ids.filter((id) => id !== t.id));
  return (
    <section role="alert" className="glass alert">
      <strong>
        {deadline(t) < now ? 'Overdue' : 'Due'} · {clock(deadline(t))}
      </strong>
      <h3>{t.title}</h3>
      {failure && <p>Couldn’t set up desktop notifications. Alerts will only show here.</p>}
      <button
        onClick={() => {
          dispatch({ type: 'toggleTask', id: t.id });
          close();
        }}
      >
        Complete
      </button>
      {r.mode === 'strict' && (t.snoozes ?? 0) < r.limit && (
        <button
          onClick={() => {
            dispatch({
              type: 'updateTask',
              id: t.id,
              patch: { snoozes: (t.snoozes ?? 0) + 1, snoozedUntil: Date.now() + r.snooze * 60000 },
            });
            close();
          }}
        >
          Snooze {r.snooze} min
        </button>
      )}
      <button
        onClick={() => {
          setEditing(t.id);
        }}
      >
        Reschedule
      </button>
      {r.mode === 'standard' && <button onClick={close}>Dismiss</button>}
    </section>
  );
}
