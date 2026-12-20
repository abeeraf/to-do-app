import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { daysUntil, formatDue } from '../dates';
import type { List, Task } from '../types';

interface Props {
  task: Task;
  list: List | undefined;
  showList: boolean;
  selected: boolean;
  draggable: boolean;
  onToggle: () => void;
  onOpen: () => void;
}

export function TaskRow({ task, list, showList, selected, draggable, onToggle, onOpen }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    disabled: !draggable,
  });

  const overdue = !task.done && task.due != null && daysUntil(task.due) < 0;
  const hasNotes = task.notes.replace(/<[^>]*>/g, '').trim().length > 0;

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        ...(task.color ? { ['--accent' as string]: task.color } : {}),
      }}
      className={[
        'task-row',
        task.done && 'is-done',
        selected && 'is-selected',
        isDragging && 'is-dragging',
        task.color && 'has-accent',
        `prio-${task.priority}`,
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={onOpen}
      {...attributes}
      {...listeners}
    >
      <button
        className="checkbox"
        role="checkbox"
        aria-checked={task.done}
        aria-label={task.done ? 'Mark as not done' : 'Mark as done'}
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3.5 8.5l3 3 6-7" />
        </svg>
      </button>

      <div className="task-row__body">
        <div className="task-row__title">{task.title || <span className="muted">Untitled</span>}</div>
        {(task.due || hasNotes || (showList && list)) && (
          <div className="task-row__meta">
            {task.due && <span className={`chip${overdue ? ' chip--overdue' : ''}`}>📅 {formatDue(task.due)}</span>}
            {hasNotes && <span className="chip">📝 Notes</span>}
            {showList && list && (
              <span className="chip">
                <span className="chip__dot" style={{ background: list.color }} />
                {list.name}
              </span>
            )}
          </div>
        )}
      </div>

      {task.priority !== 'none' && <span className={`prio-flag prio-flag--${task.priority}`} title={`${task.priority} priority`} />}
    </li>
  );
}
