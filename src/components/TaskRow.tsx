import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { clock, deadline } from '../schedule';
import { formatDue } from '../dates';
import { describeRepeat } from '../recurrence';
import type { List, Task } from '../types';

interface Props {
  now: number;
  task: Task;
  list: List | undefined;
  showList: boolean;
  selected: boolean;
  draggable: boolean;
  onToggle: () => void;
  onOpen: () => void;
}

export function TaskRow({ now, task, list, showList, selected, draggable, onToggle, onOpen }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    disabled: !draggable,
  });

  const overdue = !task.done && task.due != null && deadline(task) < now;
  const description = notesPreview(task.notes);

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
        {description && <div className="task-row__desc">{description}</div>}
        {(task.due || task.repeat || (showList && list)) && (
          <div className="task-row__meta">
            {task.due && (
              <span className={`chip${overdue ? ' chip--overdue' : ''}`}>{formatDue(task.due)}</span>
            )}
            {task.repeat && !task.done && <span className="chip">↻ {describeRepeat(task.repeat)}</span>}
            {showList && list && (
              <span className="chip">
                <span className="chip__dot" style={{ background: list.color }} />
                {list.name}
              </span>
            )}
          </div>
        )}
      </div>

      {task.steps?.length ? (
        <small>
          {task.steps.filter((x) => x.done).length}/{task.steps.length}
        </small>
      ) : null}
      {task.dueTime && task.due && (
        <span className="time">
          {clock(deadline(task))}
          {task.reminder && <span title={task.reminder.mode}> ◷</span>}
        </span>
      )}
      {task.priority !== 'none' && (
        <span className={`prio-flag prio-flag--${task.priority}`} title={`${task.priority} priority`} />
      )}
    </li>
  );
}

/** Plain-text preview of the rich-text description (first ~140 characters). */
function notesPreview(html: string): string {
  if (!html) return '';
  const text =
    new DOMParser()
      .parseFromString(html.replace(/<\/(p|h2|li)>/g, ' </$1>'), 'text/html')
      .body.textContent?.replace(/\s+/g, ' ')
      .trim() ?? '';
  return text.length > 140 ? `${text.slice(0, 140).trimEnd()}…` : text;
}
