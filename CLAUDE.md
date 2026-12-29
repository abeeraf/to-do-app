# CLAUDE.md

Context for AI coding assistants working on this repo.

## What this is

A personal to-do list desktop app for macOS (later mobile), built by Abeera Fatima as a daily-use tool and a GitHub portfolio project.
Stack: **Tauri 2** (Rust shell) + **React 19 + TypeScript** (Vite), **TipTap** for rich text and **dnd-kit** for drag-and-drop. Tests use **Vitest**.

## Commands

```bash
npm run tauri dev      # run the desktop app (hot reload)
npm run dev            # UI only, in a browser at http://localhost:5173 (uses localStorage)
npm test               # all unit tests (app logic and MCP connector)
npm run build          # type-check and build the frontend
npm run typecheck:mcp  # type-check the connector
npm run mcp:build      # bundle the connector to mcp/dist/todo-mcp.mjs
npm run mcp:setup      # build and register the connector in Claude Desktop
```

Run `npm test` and `npm run build` before committing.

## Architecture

- `src/types.ts`: data model (`AppState` = lists, tasks, habits and theme; `Task`, `List`, `Habit`, `Repeat`). Tasks also have optional `start` (local `YYYY-MM-DDTHH:mm`), `duration` (minutes), `dueTime`, `steps` (subtasks) and `reminder` plus reminder state (`alertedAt`, `snoozes`, `snoozedUntil`).
- `src/store.ts`: the **single reducer** (`reducer`, `Action`) plus selectors (`selectTasks`, `countOpen`). All state changes go through this reducer, which the app and the MCP connector both use. Add new behaviour here as an action, not in components.
- `src/useTodoStore.ts`: React hook that wraps the reducer and handles persistence (debounced saves, and polls for outside changes every second).
- `src/persistence.ts`: storage backends. In Tauri: a JSON file via the Rust commands `read_state`, `write_state` and `state_mtime`. In a browser: localStorage.
- `src-tauri/src/lib.rs`: Rust commands for file storage, with atomic writes. Data file: `~/Library/Application Support/com.abeeraf.todo/tasks.json` (can be overridden with `TODO_DATA_FILE`). Also: the menu-bar (tray) icon, hide-on-close, launch at login (`tauri-plugin-autostart`, started with `--hidden`) and the **reminder thread**. The app sends alert plans with `set_reminders` (built by `alertPlan` in `schedule.ts`), and Rust fires them with `tauri-plugin-notification`. Strict alerts also bring the window forward. Before firing, Rust re-checks `tasks.json` so tasks completed elsewhere don't alert.
- `src/recurrence.ts`: repeat rules (`nextDue`, `firstDue`, `describeRepeat`) and habit streaks (`streak`, `bestStreak`).
- `src/quickAdd.ts`: natural-language parser for the add box (dates, `!high` priorities, repeat phrases such as `every mon wed fri`).
- `src/dates.ts`: local-date helpers. **All dates are local `YYYY-MM-DD` strings**; never use UTC `toISOString()` for dates.
- `src/schedule.ts`: deadlines (`deadline`), reminder timing (`alertAt`), Today grouping by planned time (`group`, `plannedTime`), `humanize` countdowns and `layoutBlocks` for overlapping calendar blocks.
- `src/sky.ts`: sun/moon position, weather codes, `approxLocation` (from the time zone) and `usesFahrenheit`.
- `src/components/`: `Sidebar`, `TaskRow`, `TaskDetail` (right panel), `RichEditor` (TipTap and toolbar), `Habits` (Today strip and Habits page), `Dashboard` (deadline card with sky/weather, ring, workload, habits), `Planner` (day/week/month calendar; dnd-kit drag and resize) and `Reminders` (`Timing` fields in the detail panel, `Alerts` popup).
- Styles: `src/index.css` (base) plus `src/noir.css` (Noir & Ivory design, loaded after it).
- `mcp/`: MCP connector so Claude and ChatGPT can manage tasks. `server.ts` defines the tools, `repository.ts` reads and writes the same `tasks.json` using the app's reducer, and `index.ts` runs it over stdio (Claude Desktop) or `--http` (ChatGPT via a tunnel; a secret URL path is the only auth).

### Behaviour to preserve

- Completing a repeating task creates the next copy (`toggleTask` in the reducer). Un-completing removes that copy if it hasn't been touched.
- Task descriptions are stored as HTML (`Task.notes`). The connector converts them to and from plain text with `- ` bullets.
- New tasks go to the top (`order` = min − 1). Completed tasks sink to the bottom of a list.
- **Scheduling never changes the deadline**: the Planner only sets `start`/`duration`.
- Today = tasks due today (plus ones finished today). Tasks from earlier days are in Overdue.
- Reminder state resets only when the deadline moves or reminders are switched on, not when settings change.
- The next copy of a repeating task keeps its time block, shifted by the same number of days as the deadline.
- Reminder rules live only in TypeScript (`alertAt`/`alertPlan`). Rust just keeps the timers, so don't duplicate the rules in Rust.
- Closing the window hides it; reminders keep working until the app is quit from the menu bar or with ⌘Q.
- The data file format must stay backward compatible: new fields are optional, and `parseState` merges with `initialState()`.

## Conventions

- TypeScript strict, functional React components, no state libraries beyond the reducer.
- Styling lives in `src/index.css` with CSS variables for light and dark themes (`data-theme` on `<html>`). Keep the clean macOS look.
- Add Vitest tests for any new logic (reducer actions, parsing, dates, connector tools).
- British/Commonwealth spelling in UI text is fine ("colour").
- Write clear commit messages: a summary line, then bullet points.

## Roadmap (next up, in order)

1. MCP connector support for start, duration, due time, subtasks and reminders
2. Design pass against the Noir & Ivory mockups (merge the two stylesheets, smaller headings, thin monochrome icons)
3. Calendar events in the Planner (Google and iCloud through private iCal links, read-only); global quick-entry shortcut
4. Tags and saved filters; focus (Pomodoro) timer; stats
5. Widgets: these need **Swift WidgetKit** extensions (Tauri can't build widgets). Small/medium = upcoming tasks; large = today's schedule. They need shared storage (an App Group).
6. Sync across devices, then iOS and Android builds through Tauri mobile
