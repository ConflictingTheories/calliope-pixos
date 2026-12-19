use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::DialogExt;

struct DesktopState {
    mode: Mutex<String>,
    authorized_paths: Mutex<HashSet<PathBuf>>,
    pending_game: Mutex<Option<String>>,
    pending_avatar: Mutex<Option<String>>,
}

impl Default for DesktopState {
    fn default() -> Self {
        Self {
            mode: Mutex::new("console".to_string()),
            authorized_paths: Mutex::new(HashSet::new()),
            pending_game: Mutex::new(None),
            pending_avatar: Mutex::new(None),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PendingFiles {
    game: Option<String>,
    avatar: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FileReadResult {
    path: String,
    name: String,
    bytes_base64: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SaveListItem {
    slot: String,
    updated_at: u64,
    size: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AvatarListItem {
    id: String,
    format: String,
    size: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct OpenStudioOptions {
    file_path: Option<String>,
    pxz: Option<String>,
    demo: Option<String>,
}

fn sanitize_id(raw: &str) -> Result<String, String> {
    let clean: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .take(64)
        .collect();
    if clean.is_empty() {
        return Err("Invalid identifier".into());
    }
    Ok(clean)
}

fn app_sub_dir(app: &AppHandle, sub: &str) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Unable to resolve app data dir: {e}"))?;
    let dir = base.join(sub);
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create {sub} directory: {e}"))?;
    Ok(dir)
}

fn build_studio_route(options: &Option<OpenStudioOptions>) -> String {
    let mut query_parts: Vec<String> = Vec::new();
    if let Some(opts) = options {
        if let Some(pxz) = &opts.pxz {
            if !pxz.is_empty() {
                query_parts.push(format!("pxz={}", pxz));
            }
        }
        if let Some(demo) = &opts.demo {
            if !demo.is_empty() {
                query_parts.push(format!("demo={}", demo));
            }
        }
    }
    if query_parts.is_empty() {
        "editor/index.html".to_string()
    } else {
        format!("editor/index.html?{}", query_parts.join("&"))
    }
}

#[tauri::command]
fn get_app_mode(state: State<'_, DesktopState>) -> String {
    state.mode.lock().unwrap().clone()
}

#[tauri::command]
fn switch_mode(app: AppHandle, state: State<'_, DesktopState>, mode: String) -> Result<String, String> {
    let normalized = if mode == "studio" { "studio" } else { "console" };
    *state.mode.lock().unwrap() = normalized.to_string();
    if let Some(win) = app.get_webview_window("main") {
        let route = if normalized == "studio" {
            "/editor/index.html"
        } else {
            "/console/index.html"
        };
        let _ = win.eval(&format!("window.location.assign({:?});", route));
    }
    Ok(normalized.to_string())
}

#[tauri::command]
fn open_studio_window(app: AppHandle, options: Option<OpenStudioOptions>) -> Result<bool, String> {
    let route = build_studio_route(&options);
    let file_path = options.as_ref().and_then(|o| o.file_path.clone());
    if let Some(existing) = app.get_webview_window("studio") {
        let _ = existing.set_focus();
        if route.contains('?') {
            let _ = existing.eval(&format!("window.location.assign({:?});", format!("/{}", route)));
        }
        if let Some(fp) = file_path {
            let _ = existing.emit("load-game", fp);
        }
        return Ok(true);
    }
    let builder = WebviewWindowBuilder::new(&app, "studio", WebviewUrl::App(route.into()))
        .title("PixoSpritz Studio")
        .inner_size(1440.0, 900.0);
    let win = builder.build().map_err(|e| e.to_string())?;
    if let Some(fp) = file_path {
        let _ = win.emit("load-game", fp);
    }
    Ok(true)
}

#[tauri::command]
fn open_console_window(app: AppHandle, file_path: Option<String>) -> Result<bool, String> {
    if let Some(existing) = app.get_webview_window("console") {
        let _ = existing.set_focus();
        if let Some(fp) = file_path {
            let _ = existing.emit("load-game", fp);
        }
        return Ok(true);
    }
    let builder = WebviewWindowBuilder::new(
        &app,
        "console",
        WebviewUrl::App("console/index.html".into()),
    )
    .title("PixoSpritz Console")
    .inner_size(1280.0, 760.0);
    let win = builder.build().map_err(|e| e.to_string())?;
    if let Some(fp) = file_path {
        let _ = win.emit("load-game", fp);
    }
    Ok(true)
}

#[tauri::command]
async fn open_project_dialog(
    app: AppHandle,
    state: State<'_, DesktopState>,
) -> Result<Option<String>, String> {
    let app_clone = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app_clone
            .dialog()
            .file()
            .add_filter("PixoSpritz Archives", &["pxz", "pxpack"])
            .blocking_pick_file()
    })
    .await
    .map_err(|e| e.to_string())?;
    if let Some(fp) = picked.and_then(|p| p.into_path().ok()) {
        state.authorized_paths.lock().unwrap().insert(fp.clone());
        return Ok(Some(fp.to_string_lossy().to_string()));
    }
    Ok(None)
}

#[tauri::command]
async fn open_avatar_dialog(
    app: AppHandle,
    state: State<'_, DesktopState>,
) -> Result<Option<String>, String> {
    let app_clone = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app_clone
            .dialog()
            .file()
            .add_filter("PixoSpritz Avatars", &["pxa", "json"])
            .blocking_pick_file()
    })
    .await
    .map_err(|e| e.to_string())?;
    if let Some(fp) = picked.and_then(|p| p.into_path().ok()) {
        state.authorized_paths.lock().unwrap().insert(fp.clone());
        return Ok(Some(fp.to_string_lossy().to_string()));
    }
    Ok(None)
}

#[tauri::command]
async fn save_project_file(
    app: AppHandle,
    state: State<'_, DesktopState>,
    suggested_name: String,
    bytes_base64: String,
) -> Result<Option<String>, String> {
    let bytes = BASE64
        .decode(bytes_base64)
        .map_err(|e| format!("Invalid base64 payload: {e}"))?;
    let app_clone = app.clone();
    let name_clone = suggested_name.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app_clone
            .dialog()
            .file()
            .set_file_name(&name_clone)
            .add_filter("PixoSpritz Archive", &["pxz", "pxpack", "pxa"])
            .blocking_save_file()
    })
    .await
    .map_err(|e| e.to_string())?;
    if let Some(fp) = picked.and_then(|p| p.into_path().ok()) {
        fs::write(&fp, bytes).map_err(|e| format!("Failed to write file: {e}"))?;
        state.authorized_paths.lock().unwrap().insert(fp.clone());
        return Ok(Some(fp.to_string_lossy().to_string()));
    }
    Ok(None)
}

#[tauri::command]
fn read_local_file(state: State<'_, DesktopState>, file_path: String) -> Result<FileReadResult, String> {
    let path = PathBuf::from(&file_path);
    let authorized = state.authorized_paths.lock().unwrap().contains(&path);
    if !authorized {
        return Err("Unauthorized file path".into());
    }
    let bytes = fs::read(&path).map_err(|e| format!("Failed to read file: {e}"))?;
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("archive.pxz")
        .to_string();
    Ok(FileReadResult {
        path: file_path,
        name,
        bytes_base64: BASE64.encode(bytes),
    })
}

#[tauri::command]
fn get_bundled_game(app: AppHandle, state: State<'_, DesktopState>) -> Option<String> {
    let res_dir = app.path().resource_dir().ok()?;
    let candidate = res_dir.join("game.pxz");
    if candidate.exists() {
        state.authorized_paths.lock().unwrap().insert(candidate.clone());
        return Some(candidate.to_string_lossy().to_string());
    }
    None
}

#[tauri::command]
fn get_pending_files(state: State<'_, DesktopState>) -> PendingFiles {
    PendingFiles {
        game: state.pending_game.lock().unwrap().take(),
        avatar: state.pending_avatar.lock().unwrap().take(),
    }
}

#[tauri::command]
fn get_save_dir(app: AppHandle) -> Result<String, String> {
    Ok(app_sub_dir(&app, "saves")?.to_string_lossy().to_string())
}

#[tauri::command]
fn list_saves(app: AppHandle) -> Result<Vec<SaveListItem>, String> {
    let dir = app_sub_dir(&app, "saves")?;
    let mut items = Vec::new();
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) == Some("json") {
            let meta = entry.metadata().map_err(|e| e.to_string())?;
            let updated_at = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                items.push(SaveListItem {
                    slot: stem.to_string(),
                    updated_at,
                    size: meta.len(),
                });
            }
        }
    }
    Ok(items)
}

#[tauri::command]
fn read_save(app: AppHandle, slot: String) -> Result<Option<String>, String> {
    let safe = sanitize_id(&slot)?;
    let path = app_sub_dir(&app, "saves")?.join(format!("{safe}.json"));
    if !path.exists() {
        return Ok(None);
    }
    let data = fs::read_to_string(path).map_err(|e| e.to_string())?;
    Ok(Some(data))
}

#[tauri::command]
fn write_save(app: AppHandle, slot: String, data: String) -> Result<bool, String> {
    let safe = sanitize_id(&slot)?;
    let path = app_sub_dir(&app, "saves")?.join(format!("{safe}.json"));
    fs::write(path, data).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
fn delete_save(app: AppHandle, slot: String) -> Result<bool, String> {
    let safe = sanitize_id(&slot)?;
    let path = app_sub_dir(&app, "saves")?.join(format!("{safe}.json"));
    if path.exists() {
        fs::remove_file(path).map_err(|e| e.to_string())?;
        return Ok(true);
    }
    Ok(false)
}

#[tauri::command]
fn list_avatars(app: AppHandle) -> Result<Vec<AvatarListItem>, String> {
    let dir = app_sub_dir(&app, "avatars")?;
    let mut out = Vec::new();
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("");
        if ext == "pxa" || ext == "json" {
            let meta = entry.metadata().map_err(|e| e.to_string())?;
            if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                out.push(AvatarListItem {
                    id: stem.to_string(),
                    format: ext.to_string(),
                    size: meta.len(),
                });
            }
        }
    }
    Ok(out)
}

#[tauri::command]
fn read_avatar(app: AppHandle, avatar_id: String) -> Result<Option<FileReadResult>, String> {
    let safe = sanitize_id(&avatar_id)?;
    let dir = app_sub_dir(&app, "avatars")?;
    for ext in ["pxa", "json"] {
        let candidate = dir.join(format!("{safe}.{ext}"));
        if candidate.exists() {
            let bytes = fs::read(&candidate).map_err(|e| e.to_string())?;
            return Ok(Some(FileReadResult {
                path: candidate.to_string_lossy().to_string(),
                name: format!("{safe}.{ext}"),
                bytes_base64: BASE64.encode(bytes),
            }));
        }
    }
    Ok(None)
}

#[tauri::command]
fn write_avatar(
    app: AppHandle,
    avatar_id: String,
    payload_base64: String,
    format: Option<String>,
) -> Result<bool, String> {
    let safe = sanitize_id(&avatar_id)?;
    let ext = match format.as_deref() {
        Some("json") => "json",
        _ => "pxa",
    };
    let bytes = BASE64
        .decode(payload_base64)
        .map_err(|e| format!("Invalid base64 avatar payload: {e}"))?;
    let path = app_sub_dir(&app, "avatars")?.join(format!("{safe}.{ext}"));
    fs::write(path, bytes).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
fn toggle_fullscreen(app: AppHandle) -> Result<bool, String> {
    if let Some(win) = app.get_webview_window("main") {
        let next = !win.is_fullscreen().unwrap_or(false);
        win.set_fullscreen(next).map_err(|e| e.to_string())?;
        let _ = win.emit("fullscreen-change", next);
        return Ok(next);
    }
    Ok(false)
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state = DesktopState::default();
    let mut start_in_studio = false;

    for arg in std::env::args().skip(1) {
        if arg == "--studio" {
            *state.mode.lock().unwrap() = "studio".to_string();
            start_in_studio = true;
        } else if arg == "--console" {
            *state.mode.lock().unwrap() = "console".to_string();
        } else if arg.ends_with(".pxz") || arg.ends_with(".pxpack") {
            let p = Path::new(&arg).to_path_buf();
            state.authorized_paths.lock().unwrap().insert(p);
            *state.pending_game.lock().unwrap() = Some(arg);
        } else if arg.ends_with(".pxa") {
            let p = Path::new(&arg).to_path_buf();
            state.authorized_paths.lock().unwrap().insert(p);
            *state.pending_avatar.lock().unwrap() = Some(arg);
        }
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(state)
        .setup(move |app| {
            if start_in_studio {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.eval("window.location.assign('/editor/index.html');");
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_app_mode,
            switch_mode,
            open_studio_window,
            open_console_window,
            open_project_dialog,
            open_avatar_dialog,
            save_project_file,
            read_local_file,
            get_bundled_game,
            get_pending_files,
            get_save_dir,
            list_saves,
            read_save,
            write_save,
            delete_save,
            list_avatars,
            read_avatar,
            write_avatar,
            toggle_fullscreen,
            quit_app,
        ])
        .run(tauri::generate_context!())
        .expect("error while running PixoSpritz Tauri application");
}
