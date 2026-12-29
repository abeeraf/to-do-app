import { useEffect, useState, type Dispatch } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { disable, enable, isEnabled } from '@tauri-apps/plugin-autostart';
import { today } from '../dates';
import { isDone, isScheduled } from '../recurrence';
import { countOpen, LIST_COLORS, uid, type Action } from '../store';
import type { AppState, Selection, SmartView } from '../types';

const SMART_VIEWS: { view: SmartView; label: string; icon: string }[] = [
  { view: 'dashboard', label: 'Dashboard', icon: '◫' },
  { view: 'all', label: 'Tasks', icon: '☷' },
  { view: 'planner', label: 'Planner', icon: '▦' },
  { view: 'habits', label: 'Habits', icon: '◎' },
  { view: 'today', label: 'Today', icon: '☼' },
  { view: 'upcoming', label: 'Upcoming', icon: '◷' },
  { view: 'overdue', label: 'Overdue', icon: '!' },
  { view: 'completed', label: 'Completed', icon: '✓' },
];

const EMOJIS = ['📌', '🌿', '💼', '🎯', '📚', '💪', '🛒', '💡', '🧠', '✨', '🏠', '🎓'];

interface Props {
  state: AppState;
  dispatch: Dispatch<Action>;
  selection: Selection;
  onSelect: (sel: Selection) => void;
}

export function Sidebar({ state, dispatch, selection, onSelect }: Props) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);

  const isSel = (s: Selection) =>
    s.kind === selection.kind &&
    (s.kind === 'smart'
      ? s.view === (selection as typeof s).view
      : s.listId === (selection as typeof s).listId);

  const createList = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setAdding(false);
      return;
    }
    const id = uid();
    dispatch({
      type: 'addList',
      list: {
        id,
        name: trimmed,
        emoji: EMOJIS[state.lists.length % EMOJIS.length],
        color: LIST_COLORS[state.lists.length % LIST_COLORS.length],
      },
    });
    setName('');
    setAdding(false);
    onSelect({ kind: 'list', listId: id });
  };

  const cycleTheme = () => {
    const next = state.theme === 'system' ? 'light' : state.theme === 'light' ? 'dark' : 'system';
    dispatch({ type: 'setTheme', theme: next });
  };

  return (
    <aside className="sidebar">
      <div className="sidebar__drag" data-tauri-drag-region />
      <nav className="sidebar__section">
        {SMART_VIEWS.map(({ view, label, icon }) => {
          const sel: Selection = { kind: 'smart', view };
          const now = today();
          const count =
            view === 'completed'
              ? 0
              : view === 'habits'
                ? state.habits.filter((h) => isScheduled(h, now) && !isDone(h, now)).length
                : countOpen(state.tasks, sel);
          return (
            <div key={view}>
              {view === 'today' && <h4>Smart lists</h4>}
              <button
                key={view}
                className={`nav-item${isSel(sel) ? ' is-active' : ''}`}
                onClick={() => onSelect(sel)}
              >
                <span className="nav-item__icon">{icon}</span>
                <span className="nav-item__label">{label}</span>
                {count > 0 && <span className="nav-item__count">{count}</span>}
              </button>
            </div>
          );
        })}
      </nav>

      <div className="sidebar__heading">My lists</div>
      <nav className="sidebar__section sidebar__lists">
        {state.lists.map((list) => {
          const sel: Selection = { kind: 'list', listId: list.id };
          const count = countOpen(state.tasks, sel);
          if (editingId === list.id) {
            return (
              <ListEditor
                key={list.id}
                name={list.name}
                emoji={list.emoji}
                color={list.color}
                canDelete={state.lists.length > 1}
                onSave={(patch) => {
                  dispatch({ type: 'updateList', id: list.id, patch });
                  setEditingId(null);
                }}
                onDelete={() => {
                  const n = state.tasks.filter((t) => t.listId === list.id).length;
                  if (
                    n === 0 ||
                    window.confirm(`Delete "${list.name}" and its ${n} task${n === 1 ? '' : 's'}?`)
                  ) {
                    dispatch({ type: 'deleteList', id: list.id });
                    setEditingId(null);
                    if (isSel(sel)) onSelect({ kind: 'smart', view: 'today' });
                  }
                }}
                onCancel={() => setEditingId(null)}
              />
            );
          }
          return (
            <button
              key={list.id}
              className={`nav-item${isSel(sel) ? ' is-active' : ''}`}
              onClick={() => onSelect(sel)}
              onDoubleClick={() => setEditingId(list.id)}
              title="Double-click to edit"
            >
              <span className="nav-item__dot" style={{ background: list.color }} />
              <span className="nav-item__icon">{list.emoji}</span>
              <span className="nav-item__label">{list.name}</span>
              {count > 0 && <span className="nav-item__count">{count}</span>}
            </button>
          );
        })}

        {adding ? (
          <input
            className="list-input"
            autoFocus
            placeholder="List name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={createList}
            onKeyDown={(e) => {
              if (e.key === 'Enter') createList();
              if (e.key === 'Escape') {
                setName('');
                setAdding(false);
              }
            }}
          />
        ) : (
          <button className="nav-item nav-item--add" onClick={() => setAdding(true)}>
            <span className="nav-item__icon">＋</span>
            <span className="nav-item__label">New list</span>
          </button>
        )}
      </nav>

      <div className="sidebar__footer">
        <button className="ghost-btn" onClick={cycleTheme} title="Switch theme">
          {state.theme === 'dark' ? '🌙 Dark' : state.theme === 'light' ? '🌞 Light' : '🖥️ System'}
        </button>
        <OpenAtLogin />
      </div>
    </aside>
  );
}

interface ListEditorProps {
  name: string;
  emoji: string;
  color: string;
  canDelete: boolean;
  onSave: (patch: { name: string; emoji: string; color: string }) => void;
  onDelete: () => void;
  onCancel: () => void;
}

function ListEditor(props: ListEditorProps) {
  const [name, setName] = useState(props.name);
  const [emoji, setEmoji] = useState(props.emoji);
  const [color, setColor] = useState(props.color);
  const save = () => props.onSave({ name: name.trim() || props.name, emoji, color });

  return (
    <div className="list-editor">
      <input
        className="list-input"
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
          if (e.key === 'Escape') props.onCancel();
        }}
      />
      <div className="list-editor__row">
        {EMOJIS.map((em) => (
          <button
            key={em}
            className={`emoji-btn${em === emoji ? ' is-active' : ''}`}
            onClick={() => setEmoji(em)}
          >
            {em}
          </button>
        ))}
      </div>
      <div className="list-editor__row">
        {LIST_COLORS.map((c) => (
          <button
            key={c}
            className={`swatch${c === color ? ' is-active' : ''}`}
            style={{ background: c }}
            aria-label={`List colour ${c}`}
            onClick={() => setColor(c)}
          />
        ))}
      </div>
      <div className="list-editor__actions">
        {props.canDelete && (
          <button className="ghost-btn ghost-btn--danger" onClick={props.onDelete}>
            Delete
          </button>
        )}
        <span style={{ flex: 1 }} />
        <button className="ghost-btn" onClick={props.onCancel}>
          Cancel
        </button>
        <button className="primary-btn" onClick={save}>
          Save
        </button>
      </div>
    </div>
  );
}

/** Desktop only: start To-Do (hidden, in the menu bar) when you log in, so reminders are never missed. */
function OpenAtLogin() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    isEnabled()
      .then(setEnabled)
      .catch(() => setEnabled(null));
  }, []);
  if (enabled === null) return null;
  return (
    <label className="login-toggle" title="Start To-Do in the menu bar when you log in">
      <input
        type="checkbox"
        checked={enabled}
        onChange={async (e) => {
          const on = e.target.checked;
          try {
            await (on ? enable() : disable());
            setEnabled(on);
          } catch {
            setEnabled(!on);
          }
        }}
      />
      Open at login
    </label>
  );
}
