import { useState, type Dispatch } from 'react';
import { addDays, today, weekday } from '../dates';
import { bestStreak, isDone, isScheduled, streak, WEEKDAYS_MON_FIRST, weekdayShort } from '../recurrence';
import type { Action } from '../store';
import type { Habit } from '../types';

const EMOJIS = ['✨', '💪', '📖', '🧘', '💧', '🏃', '🥗', '😴', '✍️', '🧠', '🙏', '🎯'];
const HISTORY_DAYS = 21;

/** Compact row of today's habits, shown at the top of the Today view. */
export function HabitStrip({ habits, dispatch }: { habits: Habit[]; dispatch: Dispatch<Action> }) {
  const now = today();
  const todays = habits.filter((h) => isScheduled(h, now));
  if (todays.length === 0) return null;
  return (
    <div className="habit-strip" aria-label="Today's habits">
      {todays.map((h) => {
        const done = isDone(h, now);
        const s = streak(h, now);
        return (
          <button
            key={h.id}
            className={`habit-pill${done ? ' is-done' : ''}`}
            style={{ ['--habit' as string]: h.color }}
            onClick={() => dispatch({ type: 'toggleHabit', id: h.id, date: now })}
            title={done ? 'Done today. Click to undo.' : 'Mark done for today'}
          >
            <span className="habit-pill__check">{done ? '✓' : h.emoji}</span>
            <span>{h.name}</span>
            {s > 0 && <span className="habit-pill__streak">🔥 {s}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Full Habits page: add habits, set their days, see history and streaks. */
export function HabitsPage({ habits, dispatch }: { habits: Habit[]; dispatch: Dispatch<Action> }) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const now = today();
  const days = Array.from({ length: HISTORY_DAYS }, (_, i) => addDays(now, i - HISTORY_DAYS + 1));

  const add = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    dispatch({ type: 'addHabit', habit: { name: trimmed, emoji: EMOJIS[habits.length % EMOJIS.length] } });
    setName('');
  };

  return (
    <div className="habits">
      <div className="quick-add">
        <span className="quick-add__plus">＋</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          placeholder='New habit, e.g. "Workout" or "Read Quran"'
          aria-label="Add a habit"
        />
      </div>

      {habits.length === 0 && (
        <div className="empty">
          <div className="empty__icon">🔥</div>
          <p>Habits are things you do on a schedule. Check them off each day to build a streak.</p>
        </div>
      )}

      <ul className="habit-list">
        {habits.map((h) => {
          const s = streak(h, now);
          const best = bestStreak(h);
          return (
            <li key={h.id} className="habit-card" style={{ ['--habit' as string]: h.color }}>
              <div className="habit-card__top">
                <button
                  className={`habit-today${isDone(h, now) ? ' is-done' : ''}`}
                  disabled={!isScheduled(h, now)}
                  onClick={() => dispatch({ type: 'toggleHabit', id: h.id, date: now })}
                  title={isScheduled(h, now) ? 'Done today?' : 'Not scheduled today'}
                >
                  {isDone(h, now) ? '✓' : h.emoji}
                </button>
                <div className="habit-card__name">
                  <div className="habit-card__title">{h.name}</div>
                  <div className="muted habit-card__sub">
                    {scheduleLabel(h.days)} · 🔥 {s} day{s === 1 ? '' : 's'} · best {best}
                  </div>
                </div>
                <button className="ghost-btn" onClick={() => setEditing(editing === h.id ? null : h.id)}>
                  {editing === h.id ? 'Done' : 'Edit'}
                </button>
              </div>

              <div className="habit-grid" role="grid" aria-label={`${h.name}, last ${HISTORY_DAYS} days`}>
                {days.map((d) => {
                  const scheduled = isScheduled(h, d);
                  const done = isDone(h, d);
                  return (
                    <button
                      key={d}
                      className={`habit-cell${done ? ' is-done' : ''}${scheduled ? '' : ' is-off'}${d === now ? ' is-today' : ''}`}
                      title={`${d}${done ? ': done' : ''}`}
                      onClick={() => dispatch({ type: 'toggleHabit', id: h.id, date: d })}
                    >
                      {weekdayShort(weekday(d))[0]}
                    </button>
                  );
                })}
              </div>

              {editing === h.id && (
                <div className="habit-edit">
                  <input
                    className="list-input"
                    value={h.name}
                    onChange={(e) => dispatch({ type: 'updateHabit', id: h.id, patch: { name: e.target.value } })}
                  />
                  <div className="day-picker">
                    {WEEKDAYS_MON_FIRST.map((d) => (
                      <button
                        key={d}
                        className={`day-picker__day${h.days.includes(d) ? ' is-active' : ''}`}
                        onClick={() =>
                          dispatch({
                            type: 'updateHabit',
                            id: h.id,
                            patch: { days: h.days.includes(d) ? h.days.filter((x) => x !== d) : [...h.days, d].sort() },
                          })
                        }
                      >
                        {weekdayShort(d).slice(0, 2)}
                      </button>
                    ))}
                  </div>
                  <div className="list-editor__row">
                    {EMOJIS.map((em) => (
                      <button
                        key={em}
                        className={`emoji-btn${em === h.emoji ? ' is-active' : ''}`}
                        onClick={() => dispatch({ type: 'updateHabit', id: h.id, patch: { emoji: em } })}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  <button
                    className="ghost-btn ghost-btn--danger"
                    onClick={() => window.confirm(`Delete "${h.name}" and its history?`) && dispatch({ type: 'deleteHabit', id: h.id })}
                  >
                    Delete habit
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function scheduleLabel(days: number[]): string {
  if (days.length === 7) return 'Every day';
  if (days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))) return 'Weekdays';
  if (days.length === 0) return 'No days set';
  return WEEKDAYS_MON_FIRST.filter((d) => days.includes(d))
    .map(weekdayShort)
    .join(', ');
}
