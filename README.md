# To-Do

A fast, beautiful to-do list desktop app for macOS, built with **Tauri**, **React** and **TypeScript**.
Tasks get rich-text notes with custom sizes, colours and highlights, and you can reorder them with drag-and-drop.

![To-Do in light mode](docs/screenshot-light.png)
![To-Do in dark mode with quick-add parsing](docs/screenshot-dark.png)

## Features

- **Smart views:** Today (including overdue tasks), Upcoming, All tasks and Completed
- **Custom lists** with an emoji and a colour (double-click a list to edit it)
- **Natural-language quick add:** type `Call library tomorrow !high` and the app sets the due date and priority for you
- **Task descriptions** with rich text, previewed under each task: bold, italic, underline, headings, lists, font sizes, text colours and highlights
- **Priorities and colour labels** so important tasks stand out
- **Drag-and-drop reordering**, with mouse or keyboard
- **Light, dark or system theme**
- **Keyboard shortcuts:** `⌘N` focuses quick add, `Esc` closes the details panel
- Works offline, and data stays on your machine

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

## Project structure

```
src/
  App.tsx            # layout, shortcuts, drag-and-drop
  store.ts           # state (reducer), persistence and task selectors
  quickAdd.ts        # natural-language quick-add parser
  dates.ts           # local-date helpers
  components/
    Sidebar.tsx      # smart views and lists
    TaskRow.tsx      # one task in the list
    TaskDetail.tsx   # details panel
    RichEditor.tsx   # TipTap editor and formatting toolbar
src-tauri/           # Rust / Tauri desktop shell
```

## Roadmap

- [ ] Subtasks and checklists inside notes
- [ ] Recurring tasks (daily habits)
- [ ] Menu-bar quick add and native notifications for due tasks
- [ ] SQLite storage via a Tauri plugin
- [ ] iOS and Android builds with Tauri mobile

## License

MIT
