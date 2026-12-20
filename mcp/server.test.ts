import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { htmlToText, TaskRepository, textToHtml } from './repository';
import { createServer } from './server';

let client: Client;
let file: string;

async function call(name: string, args: Record<string, unknown> = {}) {
  const res = await client.callTool({ name, arguments: args });
  const text = (res.content as { type: string; text: string }[])[0].text;
  if (res.isError) throw new Error(text);
  return JSON.parse(text);
}

beforeEach(async () => {
  file = join(mkdtempSync(join(tmpdir(), 'todo-mcp-')), 'tasks.json');
  const server = createServer(new TaskRepository(file));
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
});

describe('MCP connector', () => {
  it('exposes the task tools', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      [
        'add_habit',
        'add_task',
        'check_habit',
        'complete_task',
        'create_list',
        'delete_task',
        'list_habits',
        'list_lists',
        'list_tasks',
        'update_task',
      ],
    );
  });

  it('adds, updates, completes and deletes tasks in the shared file', async () => {
    const { created } = await call('add_task', {
      title: 'Read system design chapter',
      description: 'Focus on:\n- caching\n- sharding',
      list: 'work',
      due: '2026-12-20',
      priority: 'high',
    });
    expect(created).toMatchObject({ list: 'Work', due: '2026-12-20', priority: 'high', done: false });
    expect(created.description).toBe('Focus on:\n- caching\n- sharding');

    // The app's file was written, with the description as HTML.
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    expect(saved.tasks[0].notes).toContain('<ul>');

    const { updated } = await call('update_task', { id: created.id, due: null, title: 'Read chapter 5' });
    expect(updated).toMatchObject({ title: 'Read chapter 5' });
    expect(updated.due).toBeUndefined();

    expect((await call('complete_task', { id: created.id })).updated.done).toBe(true);
    expect((await call('list_tasks', { view: 'completed' })).count).toBe(1);

    await call('delete_task', { id: created.id });
    expect((await call('list_tasks', { view: 'completed' })).count).toBe(0);
  });

  it('gives a helpful error for unknown lists', async () => {
    await expect(call('add_task', { title: 'x', list: 'Nope' })).rejects.toThrow(/Available lists: Personal, Work/);
  });

  it('creates lists and searches tasks', async () => {
    await call('create_list', { name: 'Errands', emoji: '🛒' });
    await call('add_task', { title: 'Buy sunscreen', list: 'errands' });
    await call('add_task', { title: 'Something else' });
    const found = await call('list_tasks', { search: 'sunscreen' });
    expect(found.tasks).toHaveLength(1);
    expect(found.tasks[0].list).toBe('Errands');
  });
});

describe('repeating tasks and habits', () => {
  it('completing a repeating task creates the next occurrence', async () => {
    const { created } = await call('add_task', { title: 'Workout', repeat: { freq: 'daily' } });
    expect(created.repeats).toBe('Every day');
    const res = await call('complete_task', { id: created.id });
    expect(res.next_occurrence).toMatchObject({ title: 'Workout', done: false, repeats: 'Every day' });
    expect((await call('list_tasks', { view: 'all' })).count).toBe(1);
  });

  it('adds and checks off habits', async () => {
    await call('add_habit', { name: 'Read Quran', emoji: '📖' });
    const { updated } = await call('check_habit', { habit: 'read quran' });
    expect(updated).toMatchObject({ done_today: true, streak: 1 });
    expect((await call('list_habits')).habits).toHaveLength(1);
  });
});

describe('description conversion', () => {
  it('round-trips text with bullets and escapes HTML', () => {
    const text = 'Notes <b>here</b>\n- one\n- two';
    expect(htmlToText(textToHtml(text))).toBe(text);
  });
});
