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
    is_standalone: Mutex<bool>,
    authorized_paths: Mutex<HashSet<PathBuf>>,
    pending_game: Mutex<Option<String>>,
    pending_avatar: Mutex<Option<String>>,
}

impl Default for DesktopState {
    fn default() -> Self {
        Self {
            mode: Mutex::new("console".to_string()),
            is_standalone: Mutex::new(false),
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
struct BundledGameInfo {
    path: String,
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
    manifest_url: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportExecutableOptions {
    name: String,
    id: Option<String>,
    version: Option<String>,
    bytes_base64: String,
}

fn sanitize_app_name(raw: &str) -> String {
    let clean: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == ' ' || *c == '_' || *c == '-')
        .take(64)
        .collect();
    let trimmed = clean.trim();
    if trimmed.is_empty() {
        "PixoSpritz Game".to_string()
    } else {
        trimmed.to_string()
    }
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("Failed to create directory {}: {e}", dst.display()))?;
    for entry in fs::read_dir(src).map_err(|e| format!("Failed to read directory {}: {e}", src.display()))? {
        let entry = entry.map_err(|e| e.to_string())?;
        let ty = entry.file_type().map_err(|e| e.to_string())?;
        let src_path = entry.path();
        let dst_path = dst.join(entry.file_name());
        if ty.is_dir() {
            copy_dir_recursive(&src_path, &dst_path)?;
        } else if ty.is_symlink() {
            #[cfg(unix)]
            {
                let target = fs::read_link(&src_path).map_err(|e| e.to_string())?;
                let _ = fs::remove_file(&dst_path);
                std::os::unix::fs::symlink(target, &dst_path).map_err(|e| e.to_string())?;
            }
            #[cfg(not(unix))]
            {
                fs::copy(&src_path, &dst_path).map_err(|e| e.to_string())?;
            }
        } else {
            fs::copy(&src_path, &dst_path)
                .map_err(|e| format!("Failed to copy {}: {e}", src_path.display()))?;
            if let Ok(meta) = fs::metadata(&src_path) {
                let _ = fs::set_permissions(&dst_path, meta.permissions());
            }
        }
    }
    Ok(())
}

#[cfg(target_os = "macos")]
fn patch_plist_key(plist: &str, key: &str, new_val: &str) -> String {
    let key_tag = format!("<key>{key}</key>");
    if let Some(key_idx) = plist.find(&key_tag) {
        let after_key = &plist[key_idx + key_tag.len()..];
        if let Some(str_start_rel) = after_key.find("<string>") {
            let val_start = key_idx + key_tag.len() + str_start_rel + "<string>".len();
            if let Some(str_end_rel) = plist[val_start..].find("</string>") {
                let val_end = val_start + str_end_rel;
                let escaped = new_val
                    .replace('&', "&amp;")
                    .replace('<', "&lt;")
                    .replace('>', "&gt;");
                let mut out = String::with_capacity(plist.len() + escaped.len());
                out.push_str(&plist[..val_start]);
                out.push_str(&escaped);
                out.push_str(&plist[val_end..]);
                return out;
            }
        }
    }
    plist.to_string()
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

fn encode_query_component(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for byte in raw.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char);
            }
            _ => out.push_str(&format!("%{:02X}", byte)),
        }
    }
    out
}

fn build_studio_route(options: &Option<OpenStudioOptions>) -> String {
    let mut query_parts: Vec<String> = Vec::new();
    if let Some(opts) = options {
        if let Some(pxz) = &opts.pxz {
            if !pxz.is_empty() {
                query_parts.push(format!("pxz={}", encode_query_component(pxz)));
            }
        }
        if let Some(manifest) = &opts.manifest_url {
            if !manifest.is_empty() {
                query_parts.push(format!("manifest={}", encode_query_component(manifest)));
            }
        }
        if let Some(demo) = &opts.demo {
            if !demo.is_empty() {
                query_parts.push(format!("demo={}", encode_query_component(demo)));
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
    if *state.is_standalone.lock().unwrap() {
        return Err("Standalone exported games cannot switch into Studio mode.".into());
    }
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
fn open_studio_window(
    app: AppHandle,
    state: State<'_, DesktopState>,
    options: Option<OpenStudioOptions>,
) -> Result<bool, String> {
    if *state.is_standalone.lock().unwrap() {
        return Err("Standalone exported games cannot open Studio.".into());
    }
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
    if let Some(fp) = &file_path {
        let p = Path::new(fp).to_path_buf();
        state.authorized_paths.lock().unwrap().insert(p);
        *state.pending_game.lock().unwrap() = Some(fp.clone());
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
fn open_console_window(
    app: AppHandle,
    state: State<'_, DesktopState>,
    file_path: Option<String>,
) -> Result<bool, String> {
    if let Some(existing) = app.get_webview_window("console") {
        let _ = existing.set_focus();
        if let Some(fp) = file_path {
            let _ = existing.emit("load-game", fp);
        }
        return Ok(true);
    }
    if let Some(fp) = &file_path {
        let p = Path::new(fp).to_path_buf();
        state.authorized_paths.lock().unwrap().insert(p);
        *state.pending_game.lock().unwrap() = Some(fp.clone());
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
async fn export_executable(
    app: AppHandle,
    options: ExportExecutableOptions,
) -> Result<Option<String>, String> {
    let pxz_bytes = BASE64
        .decode(&options.bytes_base64)
        .map_err(|e| format!("Invalid base64 cartridge payload: {e}"))?;
    let safe_name = sanitize_app_name(&options.name);
    let safe_slug = sanitize_id(options.id.as_deref().unwrap_or(&safe_name))
        .unwrap_or_else(|_| "game".to_string())
        .to_lowercase();
    let version = options
        .version
        .as_deref()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or("1.0.0")
        .to_string();
    let standalone_meta = serde_json::json!({
        "title": safe_name,
        "id": safe_slug,
        "version": version,
        "mode": "console",
        "locked": true,
        "bundledGame": "game.pxz"
    });
    let standalone_json = serde_json::to_string_pretty(&standalone_meta)
        .map_err(|e| format!("Failed to serialize standalone metadata: {e}"))?;

    #[cfg(target_os = "macos")]
    {
        let current_exe = std::env::current_exe()
            .map_err(|e| format!("Unable to resolve current executable: {e}"))?;
        let current_bundle = current_exe
            .parent()
            .and_then(|p| p.parent())
            .and_then(|p| p.parent())
            .filter(|p| p.extension().and_then(|e| e.to_str()) == Some("app"))
            .ok_or_else(|| {
                "Executable export requires running from the bundled PixoSpritz Studio .app."
                    .to_string()
            })?
            .to_path_buf();

        // Prefer a slim Player-only runtime bundle (without Studio/Monaco) if bundled alongside Studio
        // at Contents/Resources/player-runtime/PixoSpritz.app or as a sibling PixoSpritz.app.
        let embedded_player = current_bundle
            .join("Contents")
            .join("Resources")
            .join("player-runtime")
            .join("PixoSpritz.app");
        let sibling_player = current_bundle
            .parent()
            .map(|p| p.join("PixoSpritz.app"))
            .filter(|p| p != &current_bundle);
        let src_bundle = if embedded_player.exists() {
            embedded_player
        } else if let Some(sib) = sibling_player.filter(|p| p.exists()) {
            sib
        } else {
            current_bundle
        };

        let app_clone = app.clone();
        let suggested = format!("{safe_name}.app");
        let picked = tauri::async_runtime::spawn_blocking(move || {
            app_clone
                .dialog()
                .file()
                .set_file_name(&suggested)
                .add_filter("macOS Application", &["app"])
                .blocking_save_file()
        })
        .await
        .map_err(|e| e.to_string())?;

        let Some(mut dest_bundle) = picked.and_then(|p| p.into_path().ok()) else {
            return Ok(None);
        };
        if dest_bundle.extension().and_then(|e| e.to_str()) != Some("app") {
            dest_bundle.set_extension("app");
        }
        if dest_bundle.starts_with(&src_bundle) || src_bundle.starts_with(&dest_bundle) {
            return Err("Destination cannot overlap the running PixoSpritz Studio bundle.".into());
        }

        let dest_clone = dest_bundle.clone();
        tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
            if dest_clone.exists() {
                fs::remove_dir_all(&dest_clone)
                    .map_err(|e| format!("Failed to replace existing app bundle: {e}"))?;
            }
            copy_dir_recursive(&src_bundle, &dest_clone)?;
            let res_dir = dest_clone.join("Contents").join("Resources");
            fs::create_dir_all(&res_dir).map_err(|e| e.to_string())?;
            fs::write(res_dir.join("game.pxz"), &pxz_bytes)
                .map_err(|e| format!("Failed to embed game.pxz: {e}"))?;
            fs::write(res_dir.join("standalone.json"), &standalone_json)
                .map_err(|e| format!("Failed to write standalone.json: {e}"))?;

            let plist_path = dest_clone.join("Contents").join("Info.plist");
            if let Ok(plist_raw) = fs::read_to_string(&plist_path) {
                let bundle_id = format!("com.pixospritz.game.{safe_slug}");
                let patched = patch_plist_key(&plist_raw, "CFBundleName", &safe_name);
                let patched = patch_plist_key(&patched, "CFBundleDisplayName", &safe_name);
                let patched = patch_plist_key(&patched, "CFBundleIdentifier", &bundle_id);
                let patched = patch_plist_key(&patched, "CFBundleShortVersionString", &version);
                let _ = fs::write(&plist_path, patched);
            }

            let _ = std::process::Command::new("codesign")
                .args(["--force", "--deep", "--sign", "-"])
                .arg(&dest_clone)
                .status();
            Ok(())
        })
        .await
        .map_err(|e| e.to_string())??;

        return Ok(Some(dest_bundle.to_string_lossy().to_string()));
    }

    #[cfg(not(target_os = "macos"))]
    {
        let current_exe = std::env::current_exe()
            .map_err(|e| format!("Unable to resolve current executable: {e}"))?;
        let ext = current_exe.extension().and_then(|e| e.to_str()).unwrap_or("");
        // Prefer a slim Player-only binary staged in resources/player-runtime/ over cloning Studio
        let player_bin_name = if ext.is_empty() {
            "pixospritz-player".to_string()
        } else {
            format!("pixospritz-player.{ext}")
        };
        let src_exe = app
            .path()
            .resource_dir()
            .ok()
            .map(|r| r.join("player-runtime").join(&player_bin_name))
            .filter(|p| p.exists())
            .unwrap_or(current_exe);

        let app_clone = app.clone();
        let picked = tauri::async_runtime::spawn_blocking(move || {
            app_clone.dialog().file().blocking_pick_folder()
        })
        .await
        .map_err(|e| e.to_string())?;
        let Some(parent_dir) = picked.and_then(|p| p.into_path().ok()) else {
            return Ok(None);
        };
        let out_dir = parent_dir.join(&safe_name);
        let out_clone = out_dir.clone();
        let ext_owned = ext.to_string();
        tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
            fs::create_dir_all(&out_clone).map_err(|e| e.to_string())?;
            let bin_name = if ext_owned.is_empty() {
                safe_name.clone()
            } else {
                format!("{safe_name}.{ext_owned}")
            };
            let dest_bin = out_clone.join(bin_name);
            fs::copy(&src_exe, &dest_bin).map_err(|e| e.to_string())?;
            fs::write(out_clone.join("game.pxz"), &pxz_bytes).map_err(|e| e.to_string())?;
            fs::write(out_clone.join("standalone.json"), &standalone_json)
                .map_err(|e| e.to_string())?;
            Ok(())
        })
        .await
        .map_err(|e| e.to_string())??;
        Ok(Some(out_dir.to_string_lossy().to_string()))
    }
}

fn canonicalize_or_owned(path: &Path) -> PathBuf {
    fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
}

#[tauri::command]
fn read_local_file(state: State<'_, DesktopState>, file_path: String) -> Result<FileReadResult, String> {
    let raw_path = PathBuf::from(&file_path);
    let canon_path = canonicalize_or_owned(&raw_path);
    let auth_set = state.authorized_paths.lock().unwrap();
    let authorized = auth_set.contains(&canon_path)
        || auth_set.contains(&raw_path)
        || auth_set.iter().any(|p| canonicalize_or_owned(p) == canon_path);
    drop(auth_set);
    if !authorized {
        return Err("Unauthorized file path".into());
    }
    let bytes = fs::read(&canon_path).map_err(|e| format!("Failed to read file: {e}"))?;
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

fn resolve_bundled_game_path(app: &AppHandle) -> Option<PathBuf> {
    if let Ok(res_dir) = app.path().resource_dir() {
        let candidate = res_dir.join("game.pxz");
        if candidate.exists() {
            return Some(candidate);
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let candidate = dir.join("game.pxz");
            if candidate.exists() {
                return Some(candidate);
            }
        }
    }
    None
}

#[tauri::command]
fn get_bundled_game(app: AppHandle, state: State<'_, DesktopState>) -> Option<BundledGameInfo> {
    let candidate = resolve_bundled_game_path(&app)?;
    state.authorized_paths.lock().unwrap().insert(candidate.clone());
    Some(BundledGameInfo {
        path: candidate.to_string_lossy().to_string(),
    })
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
fn toggle_fullscreen(window: tauri::WebviewWindow) -> Result<bool, String> {
    let next = !window.is_fullscreen().unwrap_or(false);
    window.set_fullscreen(next).map_err(|e| e.to_string())?;
    let _ = window.emit("fullscreen-change", next);
    Ok(next)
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
            let mut bundled_standalone = false;
            let mut standalone_title: Option<String> = None;
            if let Some(candidate) = resolve_bundled_game_path(app.handle()) {
                bundled_standalone = true;
                let st = app.state::<DesktopState>();
                *st.is_standalone.lock().unwrap() = true;
                *st.mode.lock().unwrap() = "console".to_string();
                st.authorized_paths.lock().unwrap().insert(candidate.clone());
                *st.pending_game.lock().unwrap() = Some(candidate.to_string_lossy().to_string());
                if let Some(parent) = candidate.parent() {
                    if let Ok(raw) = fs::read_to_string(parent.join("standalone.json")) {
                        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
                            standalone_title = v
                                .get("title")
                                .and_then(|t| t.as_str())
                                .map(|s| s.to_string());
                        }
                    }
                }
            }
            if let Some(win) = app.get_webview_window("main") {
                if bundled_standalone {
                    if let Some(title) = standalone_title {
                        let _ = win.set_title(&title);
                    }
                    // Ensure exported executables cloned from Studio always boot straight into Console Player.
                    let _ = win.eval(
                        "if (!window.location.pathname.includes('/console/')) { window.location.assign('/console/index.html'); }",
                    );
                } else if start_in_studio {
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
            export_executable,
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
