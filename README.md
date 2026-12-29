# To-Do

A fast, beautiful to-do list desktop app for macOS, built with **Tauri**, **React** and **TypeScript**.
Tasks get rich-text notes with custom sizes, colours and highlights, and you can reorder them with drag-and-drop.

![To-Do in light mode](docs/screenshot-light.png)
![To-Do in dark mode with quick-add parsing](docs/screenshot-dark.png)
![Habits with streaks](docs/screenshot-habits.png)

## Features

- **Smart views:** Today (including overdue tasks), Upcoming, All tasks and Completed
- **Recurring tasks:** every day, weekdays, weekly on chosen days, or monthly. Completing one creates the next copy
- **Habits with streaks:** check them off from the Today view, with a 3-week history grid and your best streak
- **Custom lists** with an emoji and a colour (double-click a list to edit it)
- **Natural-language quick add:** type `Call library tomorrow !high` and the app sets the due date and priority for you
- **Task descriptions** with rich text, previewed under each task: bold, italic, underline, headings, lists, font sizes, text colours and highlights
- **Priorities and colour labels** so important tasks stand out
- **Drag-and-drop reordering**, with mouse or keyboard
- **Light, dark or system theme**
- **Keyboard shortcuts:** `⌘N` focuses quick add, `Esc` closes the details panel
- **Reminders that keep working with the window closed:** To-Do stays in the menu bar, and you can have it open at login
- Works offline, and data stays on your machine
- **AI connector (MCP):** Claude and ChatGPT can read, add, edit and complete your tasks

### Quick-add syntax

| Type | Meaning |
| --- | --- |
| `today`, `tomorrow`, `tmr` | Due today / tomorrow |
| `mon` … `sun`, `friday` | Next occurrence of that weekday |
| `next week` | One week from today |
| `2027-01-10` | A specific date |
| `!high` / `!!!` | High priority |
| `!medium` / `!!` | Medium priority |
| `!low` / `!` | Low priority |
| `daily`, `every day` | Repeat every day |
| `weekdays`, `every weekday` | Repeat Monday to Friday |
| `weekly`, `monthly` | Repeat weekly / monthly |
| `every mon wed fri` | Repeat on those days |

## Tech stack

| Layer | Choice |
| --- | --- |
| Desktop shell | [Tauri 2](https://tauri.app) (Rust, native WebKit view, small binaries) |
| UI | React 19 + TypeScript, built with Vite |
| Rich text | [TipTap](https://tiptap.dev) (ProseMirror) |
| Drag and drop | [dnd-kit](https://dndkit.com) |
| Tests | Vitest |

## Getting started

### Prerequisites (macOS)

```bash
xcode-select --install                                         # Apple build tools
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh # Rust
# Node.js 20+ (e.g. `brew install node`)
```

### Run it

```bash
npm install
npm run tauri dev     # launches the desktop app with hot reload
```

To develop just the UI in a browser, run `npm run dev` and open http://localhost:5173.

### Build a .app / .dmg

```bash
npm run tauri build
```

The bundle ends up in `src-tauri/target/release/bundle/`.

### Test

```bash
npm test
```

## Connect Claude and ChatGPT (MCP)

The app saves tasks to a plain JSON file:

```
~/Library/Application Support/com.abeeraf.todo/tasks.json
```

The connector in `mcp/` is a [Model Context Protocol](https://modelcontextprotocol.io) server that reads and writes that same file.
The app checks the file every second, so changes made by an assistant appear right away.

**Tools it provides:** `list_lists`, `list_tasks` (today / upcoming / all / completed, by list, or by search), `add_task` and `update_task` (including repeat rules), `complete_task`, `delete_task`, `create_list`, `list_habits`, `add_habit` and `check_habit`.

### Claude Desktop

```bash
npm run mcp:setup
```

This builds the connector and adds it to Claude Desktop's config, saving a backup of the old config first.
Quit Claude completely (⌘Q) and reopen it. Then try *"What's on my to-do list today?"* or *"Add 'LeetCode: two sum' for tomorrow, high priority."*

### ChatGPT

ChatGPT only connects to MCP servers over public HTTPS, so run the connector in HTTP mode and expose it with a tunnel:

```bash
npm run mcp:build
node mcp/dist/todo-mcp.mjs --http          # prints a URL with a secret path
cloudflared tunnel --url http://127.0.0.1:8787   # brew install cloudflared
```

In ChatGPT, turn on **Developer mode** (Settings → Apps → Advanced), create an app with the URL `https://<tunnel-host>/mcp/<secret>` and choose **No authentication**.

> The secret in the URL is the only protection, and anyone who has the full URL can edit your tasks. Don't share it. Stop the tunnel when you're not using it. To change the secret, delete `mcp-token` in the data folder.

Your Mac has to be awake, with the connector and the tunnel running, for ChatGPT to reach it. Depending on your plan, ChatGPT may only allow read-only tools for custom connectors.

## Project structure

```
src/
  App.tsx            # layout, shortcuts, drag-and-drop
  store.ts           # state (reducer), persistence and task selectors
  quickAdd.ts        # natural-language quick-add parser
  recurrence.ts      # repeat rules and habit streaks
  dates.ts           # local-date helpers
  components/
    Sidebar.tsx      # smart views and lists
    TaskRow.tsx      # one task in the list
    TaskDetail.tsx   # details panel
    RichEditor.tsx   # TipTap editor and formatting toolbar
    Habits.tsx       # Today habit strip and Habits page
mcp/
  index.ts           # connector entry point (stdio or --http)
  server.ts          # MCP tools
  repository.ts      # reads/writes tasks.json using the app's reducer
src-tauri/           # Rust / Tauri desktop shell (file storage commands)
```

## Roadmap

- [ ] Subtasks and checklists inside notes
- [x] Recurring tasks and habits
- [x] Reminders and notifications
- [ ] Day timeline view (time-blocking with calendar events)
- [ ] Menu-bar quick add and native notifications for due tasks
- [ ] Calendar view (Google / iCloud)
- [ ] Home-screen and desktop widgets
- [ ] iOS and Android builds with Tauri mobile

## License

MIT
