//! Desktop shell for the to-do app.
//!
//! Tasks are stored in a plain JSON file so that other programs, like the
//! MCP connector used by Claude and ChatGPT, can read and edit them too.
//! On macOS the file lives at:
//!   ~/Library/Application Support/com.abeeraf.todo/tasks.json

use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::time::UNIX_EPOCH;

use tauri::{AppHandle, Manager};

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

// Pass task text as data, never as AppleScript source.
#[tauri::command]
async fn deadline_alert(message: String) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let result = std::process::Command::new("/usr/bin/osascript")
            .args(["-e", "on run argv", "-e", r#"display notification (item 1 of argv) with title "To-Do""#, "-e", "end run", "--"])
            .arg(message)
            .status()
            .map_err(|e| e.to_string())?;
        if !result.success() {
            return Err("Notification failed".into());
        }
    }
    #[cfg(not(target_os = "macos"))]
    let _ = message;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![read_state, write_state, state_mtime, deadline_alert])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
