#!/usr/bin/env node
/**
 * To-do app MCP connector.
 *
 *   node mcp/dist/todo-mcp.mjs                 # stdio (Claude Desktop)
 *   node mcp/dist/todo-mcp.mjs --http          # HTTP on port 8787 (ChatGPT, via a tunnel)
 *   node mcp/dist/todo-mcp.mjs --http --port 9000
 *
 * Set TODO_DATA_FILE to use a different tasks.json.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer, type IncomingMessage } from 'node:http';
import { dirname, join } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { defaultDataFile, TaskRepository } from './repository';
import { createServer } from './server';

const args = process.argv.slice(2);
const repo = new TaskRepository(defaultDataFile());

if (args.includes('--http')) {
  const portArg = args[args.indexOf('--port') + 1];
  const port = args.includes('--port') ? Number(portArg) : 8787;
  startHttp(port);
} else {
  const server = createServer(repo);
  await server.connect(new StdioServerTransport());
  // stdout carries the protocol, so log to stderr only.
  console.error(`to-do MCP connector running on stdio (data: ${repo.file})`);
}

/**
 * ChatGPT only connects to MCP servers over HTTPS without custom headers,
 * so the server is protected by a long secret in the URL path instead.
 * Anyone with the full URL can edit your tasks: keep it private.
 */
function loadToken(): string {
  if (process.env.TODO_MCP_TOKEN) return process.env.TODO_MCP_TOKEN;
  const file = join(dirname(repo.file), 'mcp-token');
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  const token = randomBytes(24).toString('base64url');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, token, { mode: 0o600 });
  return token;
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : undefined;
}

function startHttp(port: number) {
  const path = `/mcp/${loadToken()}`;

  const http = createHttpServer(async (req, res) => {
    if (req.url?.split('?')[0] !== path) {
      res.writeHead(404).end('Not found');
      return;
    }
    try {
      // Stateless mode: a fresh server per request keeps things simple.
      const server = createServer(repo);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on('close', () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.method === 'POST' ? await readBody(req) : undefined);
    } catch (err) {
      console.error(err);
      if (!res.headersSent) res.writeHead(500).end('Internal error');
    }
  });

  http.listen(port, '127.0.0.1', () => {
    console.error(`to-do MCP connector listening on http://127.0.0.1:${port}${path}`);
    console.error(`data file: ${repo.file}`);
    console.error('Expose it with a tunnel, e.g.:  cloudflared tunnel --url http://127.0.0.1:' + port);
    console.error(`then give ChatGPT:  https://<your-tunnel-host>${path}`);
  });
}
