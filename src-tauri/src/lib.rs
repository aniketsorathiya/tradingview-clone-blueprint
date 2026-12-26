use std::sync::Mutex;

use core_backend::persistence::sqlite_db::{StorageHealthReport, WorkspaceDb};
use core_backend::persistence::workspace_save::{
    ReplaySessionCheckpointInput, SaveAllReceipt, SaveAllRequest,
};
use tauri::{AppHandle, Manager, State};

pub struct AppState {
    pub db: Mutex<WorkspaceDb>,
}

#[tauri::command]
fn get_storage_health(state: State<'_, AppState>) -> Result<StorageHealthReport, String> {
    let db = state
        .db
        .lock()
        .map_err(|_| "Workspace database lock poisoned".to_string())?;
    db.health_report().map_err(|e| e.to_string())
}

#[tauri::command]
fn save_all_state(
    state: State<'_, AppState>,
    request: SaveAllRequest,
) -> Result<SaveAllReceipt, String> {
    let mut db = state
        .db
        .lock()
        .map_err(|_| "Workspace database lock poisoned".to_string())?;
    db.save_all_state(&request).map_err(|e| e.to_string())
}

#[tauri::command]
fn load_replay_sessions(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<Vec<ReplaySessionCheckpointInput>, String> {
    let db = state
        .db
        .lock()
        .map_err(|_| "Workspace database lock poisoned".to_string())?;
    db.load_replay_sessions(&workspace_id)
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("Failed to resolve local app data directory");
            let db_path = data_dir.join("meridian_workspace.db");
            let backup_dir = data_dir.join("backups");
            let db = WorkspaceDb::open(&db_path, &backup_dir, 14)
                .expect("Failed to initialize crash-safe SQLite workspace store");
            app.manage(AppState { db: Mutex::new(db) });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_storage_health,
            save_all_state,
            load_replay_sessions
        ])
        .run(tauri::generate_context!())
        .expect("error while running Meridian Chart desktop shell");
}

#[allow(dead_code)]
fn _app_handle_type_check(_h: &AppHandle) {}
