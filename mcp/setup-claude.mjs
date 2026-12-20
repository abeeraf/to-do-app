#!/usr/bin/env node
/**
 * Adds the to-do connector to Claude Desktop's config.
 *   npm run mcp:setup
 * A backup of the existing config is saved next to it first.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const server = resolve(here, 'dist', 'todo-mcp.mjs');
if (!existsSync(server)) {
  console.error('Build the connector first:  npm run mcp:build');
  process.exit(1);
}

const configPath =
  platform() === 'darwin'
    ? join(homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
    : platform() === 'win32'
      ? join(process.env.APPDATA ?? '', 'Claude', 'claude_desktop_config.json')
      : join(homedir(), '.config', 'Claude', 'claude_desktop_config.json');

let config = {};
if (existsSync(configPath)) {
  try {
    config = JSON.parse(readFileSync(configPath, 'utf8'));
  } catch {
    console.error(`Could not parse ${configPath}. Fix or remove it, then run this again.`);
    process.exit(1);
  }
  copyFileSync(configPath, `${configPath}.backup`);
}

config.mcpServers ??= {};
// Absolute path to node: Claude Desktop doesn't see your shell's PATH.
config.mcpServers['to-do-app'] = { command: process.execPath, args: [server] };

mkdirSync(dirname(configPath), { recursive: true });
writeFileSync(configPath, JSON.stringify(config, null, 2));
console.log(`Added "to-do-app" to ${configPath}`);
console.log('Now quit Claude completely (⌘Q) and reopen it.');
