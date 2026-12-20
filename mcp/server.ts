/**
 * MCP server exposing the to-do app's tasks to AI assistants
 * (Claude Desktop, ChatGPT and any other MCP client).
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { today } from '../src/dates';
import { LIST_COLORS, selectTasks, uid } from '../src/store';
import type { AppState, List, Selection, Task } from '../src/types';
import { htmlToText, textToHtml, TaskRepository } from './repository';

const DATE = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .describe('Date as YYYY-MM-DD in the user’s local time');
const PRIORITY = z.enum(['none', 'low', 'medium', 'high']);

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
    done: task.done,
  };
}

function result(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  };
}

export function createServer(repo: TaskRepository = new TaskRepository()): McpServer {
  const server = new McpServer(
    { name: 'to-do-app', version: '0.2.0' },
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
        'Find tasks. Filter by a smart view (today = due today or overdue, upcoming = due later, ' +
        'all = every open task, completed), by list, or by text search. Returns task ids for other tools.',
      inputSchema: {
        view: z.enum(['today', 'upcoming', 'all', 'completed']).optional().describe('Defaults to "all"'),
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
      },
    },
    async ({ title, description, list, due, priority }) => {
      const before = repo.read();
      const listId = list ? findList(before, list).id : before.lists[0].id;
      const next = repo.apply({
        type: 'addTask',
        task: {
          title: title.trim(),
          listId,
          notes: description ? textToHtml(description) : '',
          due: due ?? null,
          priority: priority ?? 'none',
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
        done: z.boolean().optional(),
      },
      annotations: { idempotentHint: true },
    },
    async ({ id, title, description, list, due, priority, done }) => {
      const state = repo.read();
      const task = findTask(state, id);
      const patch: Partial<Task> = {};
      if (title !== undefined) patch.title = title.trim();
      if (description !== undefined) patch.notes = textToHtml(description);
      if (list !== undefined) patch.listId = findList(state, list).id;
      if (due !== undefined) patch.due = due;
      if (priority !== undefined) patch.priority = priority;
      if (done !== undefined && done !== task.done) {
        patch.done = done;
        patch.completedAt = done ? Date.now() : null;
      }
      const next = repo.apply({ type: 'updateTask', id, patch });
      return result({ updated: view(findTask(next, id), next) });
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
      const next =
        task.done === done
          ? repo.read()
          : repo.apply({ type: 'updateTask', id, patch: { done, completedAt: done ? Date.now() : null } });
      return result({ updated: view(findTask(next, id), next) });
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

  return server;
}
