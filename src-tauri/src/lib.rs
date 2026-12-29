//! Desktop shell for the to-do app.
//!
//! Tasks are stored in a plain JSON file so that other programs, like the
//! MCP connector used by Claude and ChatGPT, can read and edit them too.
//! On macOS the file lives at:
//!   ~/Library/Application Support/com.abeeraf.todo/tasks.json

use std::collections::HashSet;
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_plugin_notification::NotificationExt;

const DATA_FILE: &str = "tasks.json";

fn data_path(app: &AppHandle) -> Result<PathBuf, String> {
    if let Ok(custom) = std::env::var("TODO_DATA_FILE") {
        return Ok(PathBuf::from(custom));
    }
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(DATA_FILE))
}

/// Modification time in milliseconds, or 0 if the file does not exist.
fn mtime_ms(path: &PathBuf) -> u64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(serde::Serialize)]
struct Snapshot {
    /// File contents, or None if no data file exists yet.
    contents: Option<String>,
    mtime: u64,
    path: String,
}

/// Read the data file and its modification time.
#[tauri::command]
fn read_state(app: AppHandle) -> Result<Snapshot, String> {
    let path = data_path(&app)?;
    let contents = match fs::read_to_string(&path) {
        Ok(s) => Some(s),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(e) => return Err(e.to_string()),
    };
    Ok(Snapshot { contents, mtime: mtime_ms(&path), path: path.display().to_string() })
}

/// Write the data file atomically (temp file + rename) and return the new mtime.
#[tauri::command]
fn write_state(app: AppHandle, contents: String) -> Result<u64, String> {
    let path = data_path(&app)?;
    let tmp = path.with_extension("json.tmp");
    {
        let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(contents.as_bytes()).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(mtime_ms(&path))
}

/// Cheap check used for polling: has someone else changed the file?
#[tauri::command]
fn state_mtime(app: AppHandle) -> Result<u64, String> {
    Ok(mtime_ms(&data_path(&app)?))
}

// ---------- Reminders ----------
//
// The app works out when each task's alerts are due (the rules live in
// src/schedule.ts) and hands that plan over with `set_reminders`. A background
// thread here fires the notifications, so they keep working when the window
// is closed and macOS has paused the web view.

/// Alerts more than this late (e.g. the Mac was asleep) are skipped, not replayed.
const GRACE_MS: u64 = 10 * 60 * 1000;
const DAY_MS: u64 = 24 * 60 * 60 * 1000;

#[derive(serde::Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Plan {
    id: String,
    message: String,
    /// Strict reminders also bring the window to the front.
    strict: bool,
    /// One-off alert times (ms since epoch).
    times: Vec<u64>,
    /// Strict mode: keep alerting every `repeat_every` ms from `repeat_from`.
    repeat_from: Option<u64>,
    repeat_every: Option<u64>,
}

#[derive(Default)]
struct Reminders {
    plans: Mutex<Vec<Plan>>,
    fired: Mutex<HashSet<(String, u64)>>,
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// The latest alert time for this plan that is due now (within the grace period).
fn due_alert(p: &Plan, now: u64) -> Option<u64> {
    let mut best = None;
    for &t in &p.times {
        if t <= now && t + GRACE_MS > now {
            best = best.max(Some(t));
        }
    }
    if let (Some(from), Some(every)) = (p.repeat_from, p.repeat_every) {
        if every > 0 && now >= from {
            let slot = from + (now - from) / every * every;
            if slot + GRACE_MS > now {
                best = best.max(Some(slot));
            }
        }
    }
    best
}

/// Re-check the data file before alerting, in case the task was completed
/// elsewhere (e.g. by Claude through the MCP connector) while the window was hidden.
fn task_still_open(app: &AppHandle, id: &str) -> bool {
    let Ok(path) = data_path(app) else { return true };
    let Ok(text) = fs::read_to_string(path) else { return true };
    let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) else { return true };
    json["tasks"]
        .as_array()
        .and_then(|tasks| tasks.iter().find(|t| t["id"] == id))
        .map(|t| !t["done"].as_bool().unwrap_or(false))
        .unwrap_or(false)
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn fire(app: &AppHandle, plan: &Plan, at: u64) {
    if let Err(e) = app.notification().builder().title("To-Do").body(&plan.message).show() {
        log::warn!("notification failed: {e}");
    }
    if plan.strict {
        show_main(app);
    }
    let _ = app.emit("reminder-fired", (&plan.id, at));
}

fn start_reminder_thread(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(5));
        let now = now_ms();
        let due: Vec<(Plan, u64)> = {
            let state = app.state::<Reminders>();
            let plans = state.plans.lock().unwrap();
            let mut fired = state.fired.lock().unwrap();
            fired.retain(|(_, at)| at + DAY_MS > now);
            plans
                .iter()
                .filter_map(|p| due_alert(p, now).map(|at| (p, at)))
                .filter(|(p, at)| fired.insert((p.id.clone(), *at)))
                .map(|(p, at)| (p.clone(), at))
                .collect()
        };
        for (plan, at) in due {
            if task_still_open(&app, &plan.id) {
                fire(&app, &plan, at);
            }
        }
    });
}

/// Replace the reminder plan. Called by the app whenever tasks change.
#[tauri::command]
fn set_reminders(state: tauri::State<Reminders>, plans: Vec<Plan>) {
    *state.plans.lock().unwrap() = plans;
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .manage(Reminders::default());

    // Launched at login with --hidden: start quietly in the menu bar.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_autostart::init(
        tauri_plugin_autostart::MacosLauncher::LaunchAgent,
        Some(vec!["--hidden"]),
    ));

    builder
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            // Menu-bar icon, so To-Do keeps running (and reminding) with the window closed.
            let open = MenuItem::with_id(app, "open", "Open To-Do", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit To-Do", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &quit])?;
            let mut tray = TrayIconBuilder::with_id("main")
                .tooltip("To-Do")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_main(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            if std::env::args().any(|a| a == "--hidden") {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.hide();
                }
            }

            start_reminder_thread(app.handle().clone());
            Ok(())
        })
        // Closing the window hides it; quit from the menu-bar icon or with ⌘Q.
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![read_state, write_state, state_mtime, set_reminders])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // Clicking the Dock icon brings the window back.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                show_main(app);
            }
            let _ = (app, event);
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn plan(times: Vec<u64>, repeat: Option<(u64, u64)>) -> Plan {
        Plan {
            id: "t".into(),
            message: "m".into(),
            strict: true,
            times,
            repeat_from: repeat.map(|r| r.0),
            repeat_every: repeat.map(|r| r.1),
        }
    }

    #[test]
    fn fires_one_off_alerts_once_they_are_due() {
        let p = plan(vec![1_000_000], None);
        assert_eq!(due_alert(&p, 999_999), None);
        assert_eq!(due_alert(&p, 1_000_000), Some(1_000_000));
        assert_eq!(due_alert(&p, 1_000_000 + GRACE_MS), None); // too late: skipped
    }

    #[test]
    fn repeats_strict_alerts() {
        let p = plan(vec![], Some((1_000_000, 300_000)));
        assert_eq!(due_alert(&p, 1_000_000), Some(1_000_000));
        assert_eq!(due_alert(&p, 1_400_000), Some(1_300_000));
        assert_eq!(due_alert(&p, 10_100_000), Some(10_000_000));
    }
}
