/**
 * MCP server exposing the to-do app's tasks to AI assistants
 * (Claude Desktop, ChatGPT and any other MCP client).
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { addDays, today } from '../src/dates';
import { describeRepeat, firstDue, isDone, isScheduled, streak } from '../src/recurrence';
import { LIST_COLORS, selectTasks, uid } from '../src/store';
import type { AppState, Habit, List, Repeat, Selection, Task } from '../src/types';
import { htmlToText, textToHtml, TaskRepository } from './repository';

const DATE = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .describe('Date as YYYY-MM-DD in the user’s local time');
const PRIORITY = z.enum(['none', 'low', 'medium', 'high']);
const WEEKDAYS = z
  .array(z.number().int().min(0).max(6))
  .describe('Weekdays, 0 = Sunday … 6 = Saturday');
const REPEAT = z
  .object({
    freq: z.enum(['daily', 'weekly', 'monthly']),
    interval: z.number().int().min(1).optional().describe('Every N days/weeks/months (default 1)'),
    weekdays: WEEKDAYS.optional().describe('For weekly: which days, e.g. [1,3,5] for Mon/Wed/Fri'),
  })
  .describe('Make the task repeat. Completing it creates the next copy automatically.');

function toRepeat(r: z.infer<typeof REPEAT>): Repeat {
  return { freq: r.freq, interval: r.interval ?? 1, ...(r.weekdays ? { weekdays: r.weekdays } : {}) };
}

function habitView(h: Habit, now: string) {
  return {
    id: h.id,
    name: h.name,
    emoji: h.emoji,
    days: h.days,
    scheduled_today: isScheduled(h, now),
    done_today: isDone(h, now),
    streak: streak(h, now),
    last_7_days: Array.from({ length: 7 }, (_, i) => addDays(now, i - 6)).filter((d) => isDone(h, d)),
  };
}

function findHabit(state: AppState, ref: string): Habit {
  const q = ref.trim().toLowerCase();
  const habit = state.habits.find((h) => h.id === ref || h.name.toLowerCase() === q);
  if (!habit) throw new Error(`No habit "${ref}". Habits: ${state.habits.map((h) => h.name).join(', ') || 'none yet'}`);
  return habit;
}

function findList(state: AppState, ref: string): List {
  const q = ref.trim().toLowerCase();
  const list = state.lists.find((l) => l.id === ref || l.name.toLowerCase() === q);
  if (!list) {
    throw new Error(`No list named "${ref}". Available lists: ${state.lists.map((l) => l.name).join(', ')}`);
  }
  return list;
}

function findTask(state: AppState, id: string): Task {
  const task = state.tasks.find((t) => t.id === id);
  if (!task) throw new Error(`No task with id "${id}". Use list_tasks to find task ids.`);
  return task;
}

/** Compact, assistant-friendly view of a task. */
function view(task: Task, state: AppState) {
  return {
    id: task.id,
    title: task.title,
    description: htmlToText(task.notes) || undefined,
    list: state.lists.find((l) => l.id === task.listId)?.name ?? task.listId,
    due: task.due ?? undefined,
    priority: task.priority === 'none' ? undefined : task.priority,
    repeats: task.repeat ? describeRepeat(task.repeat) : undefined,
    done: task.done,
  };
}

/** For a completed repeating task, describe the next copy it created. */
function nextCopy(state: AppState, id: string) {
  const nextId = findTask(state, id).nextId;
  const next = nextId ? state.tasks.find((t) => t.id === nextId) : undefined;
  return next ? { next_occurrence: view(next, state) } : {};
}

function result(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  };
}

export function createServer(repo: TaskRepository = new TaskRepository()): McpServer {
  const server = new McpServer(
    { name: 'to-do-app', version: '0.3.0' },
    {
      instructions:
        "Tools for the user's personal to-do list app. Use list_tasks before updating or " +
        'deleting so you have the right task id. Dates are YYYY-MM-DD in local time; ' +
        'list_tasks reports today’s date.',
    },
  );

  server.registerTool(
    'list_lists',
    {
      title: 'List task lists',
      description: 'Show all task lists (e.g. Personal, Work) with how many open tasks each has.',
      annotations: { readOnlyHint: true },
    },
    async () => {
      const state = repo.read();
      return result(
        state.lists.map((l) => ({
          id: l.id,
          name: l.name,
          emoji: l.emoji,
          open_tasks: state.tasks.filter((t) => t.listId === l.id && !t.done).length,
        })),
      );
    },
  );

  server.registerTool(
    'list_tasks',
    {
      title: 'List tasks',
      description:
        'Find tasks. Filter by a smart view (today = due today, overdue = past its deadline, upcoming = due later, ' +
        'all = every open task, completed), by list, or by text search. Returns task ids for other tools.',
      inputSchema: {
        view: z.enum(['today', 'overdue', 'upcoming', 'all', 'completed']).optional().describe('Defaults to "all"'),
        list: z.string().optional().describe('List name or id'),
        search: z.string().optional().describe('Case-insensitive text to look for in titles and descriptions'),
        include_completed: z.boolean().optional().describe('Include completed tasks when filtering by list'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ view: v, list, search, include_completed }) => {
      const state = repo.read();
      const sel: Selection = list
        ? { kind: 'list', listId: findList(state, list).id }
        : { kind: 'smart', view: v ?? 'all' };
      let tasks = selectTasks(state.tasks, sel);
      if (sel.kind === 'list' && !include_completed) tasks = tasks.filter((t) => !t.done);
      if (search) {
        const q = search.toLowerCase();
        tasks = tasks.filter((t) => t.title.toLowerCase().includes(q) || htmlToText(t.notes).toLowerCase().includes(q));
      }
      return result({ today: today(), count: tasks.length, tasks: tasks.map((t) => view(t, state)) });
    },
  );

  server.registerTool(
    'add_task',
    {
      title: 'Add task',
      description: 'Create a new task. Use "- " at the start of lines in the description for bullet points.',
      inputSchema: {
        title: z.string().min(1),
        description: z.string().optional(),
        list: z.string().optional().describe('List name or id; defaults to the first list'),
        due: DATE.optional(),
        priority: PRIORITY.optional(),
        repeat: REPEAT.optional(),
      },
    },
    async ({ title, description, list, due, priority, repeat }) => {
      const before = repo.read();
      const listId = list ? findList(before, list).id : before.lists[0].id;
      const rule = repeat ? toRepeat(repeat) : null;
      const next = repo.apply({
        type: 'addTask',
        task: {
          title: title.trim(),
          listId,
          notes: description ? textToHtml(description) : '',
          due: due ?? (rule ? firstDue(rule) : null),
          priority: priority ?? 'none',
          repeat: rule,
        },
      });
      return result({ created: view(next.tasks[0], next) });
    },
  );

  server.registerTool(
    'update_task',
    {
      title: 'Update task',
      description:
        'Change a task’s title, description, list, due date or priority, or mark it done/not done. ' +
        'Only the fields you pass are changed. Pass due: null to remove the due date.',
      inputSchema: {
        id: z.string(),
        title: z.string().min(1).optional(),
        description: z.string().optional().describe('Replaces the whole description; empty string clears it'),
        list: z.string().optional(),
        due: DATE.nullable().optional(),
        priority: PRIORITY.optional(),
        repeat: REPEAT.nullable().optional().describe('Pass null to stop repeating'),
        done: z.boolean().optional(),
      },
      annotations: { idempotentHint: true },
    },
    async ({ id, title, description, list, due, priority, repeat, done }) => {
      const state = repo.read();
      const task = findTask(state, id);
      const patch: Partial<Task> = {};
      if (title !== undefined) patch.title = title.trim();
      if (description !== undefined) patch.notes = textToHtml(description);
      if (list !== undefined) patch.listId = findList(state, list).id;
      if (due !== undefined) patch.due = due;
      if (priority !== undefined) patch.priority = priority;
      if (repeat !== undefined) patch.repeat = repeat ? toRepeat(repeat) : null;
      const actions: Parameters<typeof repo.apply> = [{ type: 'updateTask', id, patch }];
      // Toggling goes through the app's logic so repeating tasks get their next copy.
      if (done !== undefined && done !== task.done) actions.push({ type: 'toggleTask', id });
      const next = repo.apply(...actions);
      return result({ updated: view(findTask(next, id), next), ...nextCopy(next, id) });
    },
  );

  server.registerTool(
    'complete_task',
    {
      title: 'Complete task',
      description: 'Mark a task as done (or pass done: false to reopen it).',
      inputSchema: { id: z.string(), done: z.boolean().optional().describe('Defaults to true') },
      annotations: { idempotentHint: true },
    },
    async ({ id, done = true }) => {
      const task = findTask(repo.read(), id);
      const next = task.done === done ? repo.read() : repo.apply({ type: 'toggleTask', id });
      return result({ updated: view(findTask(next, id), next), ...nextCopy(next, id) });
    },
  );

  server.registerTool(
    'delete_task',
    {
      title: 'Delete task',
      description: 'Permanently delete a task. Confirm with the user before deleting.',
      inputSchema: { id: z.string() },
      annotations: { destructiveHint: true },
    },
    async ({ id }) => {
      const task = findTask(repo.read(), id);
      repo.apply({ type: 'deleteTask', id });
      return result({ deleted: { id, title: task.title } });
    },
  );

  server.registerTool(
    'create_list',
    {
      title: 'Create list',
      description: 'Create a new task list.',
      inputSchema: {
        name: z.string().min(1),
        emoji: z.string().optional().describe('One emoji, e.g. 📚'),
      },
    },
    async ({ name, emoji }) => {
      const state = repo.read();
      if (state.lists.some((l) => l.name.toLowerCase() === name.trim().toLowerCase())) {
        throw new Error(`A list named "${name}" already exists.`);
      }
      const list: List = {
        id: uid(),
        name: name.trim(),
        emoji: emoji ?? '📌',
        color: LIST_COLORS[state.lists.length % LIST_COLORS.length],
      };
      repo.apply({ type: 'addList', list });
      return result({ created: list });
    },
  );

  server.registerTool(
    'list_habits',
    {
      title: 'List habits',
      description: 'Show daily habits (e.g. workout, reading) with today’s status, streaks and the last 7 days.',
      annotations: { readOnlyHint: true },
    },
    async () => {
      const state = repo.read();
      const now = today();
      return result({ today: now, habits: state.habits.map((h) => habitView(h, now)) });
    },
  );

  server.registerTool(
    'add_habit',
    {
      title: 'Add habit',
      description: 'Create a habit to track with a streak.',
      inputSchema: {
        name: z.string().min(1),
        emoji: z.string().optional(),
        days: WEEKDAYS.optional().describe('Scheduled weekdays; defaults to every day'),
      },
    },
    async ({ name, emoji, days }) => {
      const next = repo.apply({
        type: 'addHabit',
        habit: { name: name.trim(), ...(emoji ? { emoji } : {}), ...(days ? { days: [...days].sort() } : {}) },
      });
      return result({ created: habitView(next.habits[next.habits.length - 1], today()) });
    },
  );

  server.registerTool(
    'check_habit',
    {
      title: 'Check off habit',
      description: 'Mark a habit as done (or not done) for a day. Defaults to today.',
      inputSchema: {
        habit: z.string().describe('Habit name or id'),
        date: DATE.optional(),
        done: z.boolean().optional().describe('Defaults to true'),
      },
      annotations: { idempotentHint: true },
    },
    async ({ habit, date, done = true }) => {
      const h = findHabit(repo.read(), habit);
      const day = date ?? today();
      const next = isDone(h, day) === done ? repo.read() : repo.apply({ type: 'toggleHabit', id: h.id, date: day });
      return result({ updated: habitView(findHabit(next, h.id), today()) });
    },
  );

  return server;
}
