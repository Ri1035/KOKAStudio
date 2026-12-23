use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;
use studio_core::fs_guard::{
    atomic_write_bytes, atomic_write_text, is_allowed_engine_table_ext, resolve_safe_relative,
    unix_ms_now, AuthorizedDirs,
};
use studio_protocol::{
    AgentBridgeCommand, ExportResult, PickedEngineTableFile, RecentProjectEntry, SnapshotEntry,
};

pub const GAME_SETTINGS_FILE: &str = "game_settings.json";
pub const LEGACY_SETTINGS_FILE: &str = "settings.json";
pub const CUSTOM_TEMPLATES_FILE: &str = "custom_templates.json";
pub const PROJECT_FILE: &str = "project.json";
pub const PROJECT_BACKUP_FILE: &str = "project.json.bak";
pub const ASSETS_DIR: &str = "assets";
pub const EXPORTS_DIR: &str = "exports";
pub const SNAPSHOTS_DIR: &str = ".snapshots";
pub const AGENT_BRIDGE_DIR: &str = ".agent_bridge";
pub const AGENT_BRIDGE_INBOX: &str = "inbox";
pub const AGENT_BRIDGE_PROCESSED: &str = "processed";
pub const AGENT_BRIDGE_MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;
pub const AGENT_BRIDGE_SETTLE_MS: u128 = 800;
pub const MAX_RECENT_PROJECTS: usize = 10;
pub const MAX_AUTHORIZED_ENGINE_FILES: usize = 64;

fn default_close_to_tray() -> bool {
    true
}

/// 游戏构建工作台本地配置（持久化于配置目录 `game_settings.json`，向下兼容读取 `settings.json`）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GameSettings {
    pub last_project_dir: Option<String>,
    #[serde(default = "default_close_to_tray")]
    pub close_to_tray: bool,
    #[serde(default)]
    pub recent_projects: Vec<RecentProjectEntry>,
    #[serde(default)]
    pub authorized_engine_files: Vec<String>,
}

impl Default for GameSettings {
    fn default() -> Self {
        Self {
            last_project_dir: None,
            close_to_tray: true,
            recent_projects: Vec::new(),
            authorized_engine_files: Vec::new(),
        }
    }
}

pub fn sanitize_filename(name: &str) -> String {
    let raw = Path::new(name)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("asset.png");
    let cleaned: String = raw
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        return "asset.png".to_string();
    }
    let stem_upper = Path::new(trimmed)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_uppercase();
    let is_windows_reserved = matches!(
        stem_upper.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    );
    if is_windows_reserved {
        format!("_{trimmed}")
    } else {
        trimmed.to_string()
    }
}

pub fn sanitize_label(label: &str) -> String {
    let cleaned: String = label
        .chars()
        .map(|c| {
            if c.is_alphanumeric()
                || c == '-'
                || c == '_'
                || ('\u{4e00}'..='\u{9fff}').contains(&c)
            {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('_');
    if trimmed.is_empty() {
        "snapshot".to_string()
    } else {
        trimmed.chars().take(48).collect()
    }
}

fn strip_data_url_prefix(input: &str) -> &str {
    if let Some(pos) = input.find(";base64,") {
        &input[pos + ";base64,".len()..]
    } else if let Some(rest) = input.strip_prefix("data:") {
        if let Some(comma) = rest.find(',') {
            &rest[comma + 1..]
        } else {
            input
        }
    } else {
        input
    }
}

pub fn decode_base64_image(data_url_or_base64: &str) -> Result<Vec<u8>, String> {
    let payload: String = strip_data_url_prefix(data_url_or_base64)
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect();
    BASE64_STANDARD
        .decode(payload.as_bytes())
        .map_err(|e| format!("图片 Base64 解码失败: {e}"))
}

/// 读取项目目录中的 `project.json`（目录或文件不存在时返回 `Ok(None)`）。
pub fn read_project_from_dir(dir: &Path) -> Result<Option<String>, String> {
    if !dir.is_dir() {
        return Ok(None);
    }
    let file = dir.join(PROJECT_FILE);
    if !file.exists() {
        return Ok(None);
    }
    let content =
        fs::read_to_string(&file).map_err(|e| format!("读取 project.json 失败: {e}"))?;
    Ok(Some(content))
}

/// 写入 `project.json` 前把上一版内容备份为 `project.json.bak`（内容相同则跳过）。
pub fn write_project_with_backup(dir: &Path, json_string: &str) -> Result<PathBuf, String> {
    let file = dir.join(PROJECT_FILE);
    if let Ok(previous) = fs::read(&file) {
        if !previous.is_empty() && previous != json_string.as_bytes() {
            let _ = atomic_write_bytes(&dir.join(PROJECT_BACKUP_FILE), &previous);
        }
    }
    atomic_write_text(&file, json_string)?;
    Ok(file)
}

/// 从配置目录读取 `game_settings.json`（若不存在则回退读取旧版 `settings.json`）。
pub fn load_game_settings(config_dir: &Path) -> GameSettings {
    let primary = config_dir.join(GAME_SETTINGS_FILE);
    if let Ok(raw) = fs::read_to_string(&primary) {
        if let Ok(parsed) = serde_json::from_str::<GameSettings>(&raw) {
            return parsed;
        }
    }
    let legacy = config_dir.join(LEGACY_SETTINGS_FILE);
    fs::read_to_string(legacy)
        .ok()
        .and_then(|s| serde_json::from_str::<GameSettings>(&s).ok())
        .unwrap_or_default()
}

/// 将 `GameSettings` 原子写入配置目录 `game_settings.json`。
pub fn save_game_settings(config_dir: &Path, settings: &GameSettings) -> Result<(), String> {
    let path = config_dir.join(GAME_SETTINGS_FILE);
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("序列化游戏工作台配置失败: {e}"))?;
    atomic_write_text(&path, &json)
}

fn normalize_dir_compare_key(p: &str) -> String {
    p.trim()
        .trim_end_matches(['/', '\\'])
        .replace('\\', "/")
        .to_ascii_lowercase()
}

pub fn infer_project_name_from_dir(dir: &Path) -> String {
    let proj_file = dir.join(PROJECT_FILE);
    if let Ok(raw) = fs::read_to_string(&proj_file) {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
            if let Some(name) = val.get("name").and_then(|v| v.as_str()) {
                let trimmed = name.trim();
                if !trimmed.is_empty() {
                    return trimmed.to_string();
                }
            }
        }
    }
    dir.file_name()
        .and_then(|s| s.to_str())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("未命名项目")
        .to_string()
}

pub fn upsert_recent_project_list(
    list: &mut Vec<RecentProjectEntry>,
    dir_path: &str,
    project_name: &str,
    opened_at_ms: u128,
    max_items: usize,
) {
    let clean_dir = dir_path.trim().trim_end_matches(['/', '\\']).to_string();
    if clean_dir.is_empty() {
        return;
    }
    let key = normalize_dir_compare_key(&clean_dir);
    list.retain(|item| normalize_dir_compare_key(&item.path) != key);
    list.insert(
        0,
        RecentProjectEntry {
            path: clean_dir,
            name: if project_name.trim().is_empty() {
                "未命名项目".to_string()
            } else {
                project_name.trim().to_string()
            },
            opened_at_ms,
        },
    );
    if list.len() > max_items {
        list.truncate(max_items);
    }
}

pub fn remove_recent_project_from_list(list: &mut Vec<RecentProjectEntry>, dir_path: &str) {
    let key = normalize_dir_compare_key(dir_path);
    list.retain(|item| normalize_dir_compare_key(&item.path) != key);
}

pub fn record_recent_project_with_name(
    config_dir: &Path,
    dir_path: &str,
    explicit_name: Option<&str>,
) {
    let mut settings = load_game_settings(config_dir);
    settings.last_project_dir = Some(dir_path.to_string());
    let resolved_name = explicit_name
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| infer_project_name_from_dir(Path::new(dir_path)));
    upsert_recent_project_list(
        &mut settings.recent_projects,
        dir_path,
        &resolved_name,
        unix_ms_now(),
        MAX_RECENT_PROJECTS,
    );
    let _ = save_game_settings(config_dir, &settings);
}

pub fn save_last_dir(config_dir: &Path, dir_path: &str) {
    record_recent_project_with_name(config_dir, dir_path, None);
}

pub fn get_last_project_dir_in_dir(config_dir: &Path, auth: &AuthorizedDirs) -> Option<String> {
    let dir = load_game_settings(config_dir).last_project_dir?;
    let path = PathBuf::from(&dir);
    if path.is_dir() {
        auth.authorize(&path);
        Some(dir)
    } else {
        None
    }
}

pub fn get_recent_projects_in_dir(
    config_dir: &Path,
    auth: &AuthorizedDirs,
) -> Vec<RecentProjectEntry> {
    let mut settings = load_game_settings(config_dir);
    if let Some(ref last) = settings.last_project_dir.clone() {
        let last_path = PathBuf::from(last);
        if last_path.is_dir() && settings.recent_projects.is_empty() {
            let name = infer_project_name_from_dir(&last_path);
            upsert_recent_project_list(
                &mut settings.recent_projects,
                last,
                &name,
                unix_ms_now(),
                MAX_RECENT_PROJECTS,
            );
            let _ = save_game_settings(config_dir, &settings);
        }
    }

    let mut valid = Vec::new();
    for mut item in settings.recent_projects {
        let p = PathBuf::from(&item.path);
        if p.is_dir() {
            auth.authorize(&p);
            if item.name.trim().is_empty() {
                item.name = infer_project_name_from_dir(&p);
            }
            valid.push(item);
        }
    }
    valid
}

pub fn remove_recent_project_in_dir(
    config_dir: &Path,
    auth: &AuthorizedDirs,
    dir_path: &str,
) -> Result<Vec<RecentProjectEntry>, String> {
    let mut settings = load_game_settings(config_dir);
    remove_recent_project_from_list(&mut settings.recent_projects, dir_path);
    if settings
        .last_project_dir
        .as_deref()
        .is_some_and(|last| normalize_dir_compare_key(last) == normalize_dir_compare_key(dir_path))
    {
        settings.last_project_dir = settings.recent_projects.first().map(|e| e.path.clone());
    }
    save_game_settings(config_dir, &settings)?;
    Ok(get_recent_projects_in_dir(config_dir, auth))
}

pub fn record_authorized_engine_file(config_dir: &Path, file_path: &Path) {
    let full = file_path.to_string_lossy().to_string();
    let key = normalize_dir_compare_key(&full);
    let mut settings = load_game_settings(config_dir);
    settings
        .authorized_engine_files
        .retain(|item| normalize_dir_compare_key(item) != key);
    settings.authorized_engine_files.insert(0, full);
    if settings.authorized_engine_files.len() > MAX_AUTHORIZED_ENGINE_FILES {
        settings
            .authorized_engine_files
            .truncate(MAX_AUTHORIZED_ENGINE_FILES);
    }
    let _ = save_game_settings(config_dir, &settings);
}

/// 启动时将 `game_settings.json` 中记录的历史项目目录与外部引擎数据表预授权到 `AuthorizedDirs`。
pub fn restore_authorized_paths_from_settings(config_dir: &Path, auth: &AuthorizedDirs) {
    let settings = load_game_settings(config_dir);
    if let Some(ref last_dir) = settings.last_project_dir {
        let p = PathBuf::from(last_dir);
        if p.is_dir() {
            auth.authorize(&p);
        }
    }
    for item in &settings.recent_projects {
        let p = PathBuf::from(&item.path);
        if p.is_dir() {
            auth.authorize(&p);
        }
    }
    for ef in &settings.authorized_engine_files {
        let p = PathBuf::from(ef);
        if p.is_file() {
            let _ = auth.authorize_engine_file(&p);
        }
    }
}

pub fn format_engine_binding_path(project_dir: Option<&str>, picked_file: &Path) -> String {
    if let Some(proj_str) = project_dir.filter(|s| !s.trim().is_empty()) {
        if let (Ok(canon_proj), Ok(canon_file)) =
            (Path::new(proj_str).canonicalize(), picked_file.canonicalize())
        {
            if let Ok(rel) = canon_file.strip_prefix(&canon_proj) {
                let slash = rel
                    .components()
                    .filter_map(|c| c.as_os_str().to_str())
                    .collect::<Vec<_>>()
                    .join("/");
                if !slash.is_empty() {
                    return slash;
                }
            }
        }
    }
    picked_file.to_string_lossy().to_string()
}

pub fn build_picked_engine_table_file(
    project_dir: Option<&str>,
    path: &Path,
) -> Result<PickedEngineTableFile, String> {
    let content = fs::read_to_string(path)
        .map_err(|e| format!("读取数据表文件失败 ({}): {e}", path.display()))?;
    let format = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .filter(|s| s == "csv")
        .unwrap_or_else(|| "json".to_string());
    let binding_path = format_engine_binding_path(project_dir, path);
    let display_path = path.to_string_lossy().to_string();

    Ok(PickedEngineTableFile {
        binding_path,
        display_path,
        format,
        content,
    })
}

pub fn write_engine_table_with_backup(target: &Path, content: &str) -> Result<PathBuf, String> {
    if !is_allowed_engine_table_ext(target) {
        return Err("仅允许写入 .json 或 .csv 数据表文件".to_string());
    }
    if let Ok(previous) = fs::read(target) {
        if !previous.is_empty() && previous != content.as_bytes() {
            let bak_name = format!(
                "{}.bak",
                target
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("table.json")
            );
            if let Some(parent) = target.parent() {
                let _ = atomic_write_bytes(&parent.join(bak_name), &previous);
            }
        }
    }
    atomic_write_text(target, content)?;
    Ok(target.to_path_buf())
}

pub fn write_asset_to_dir(
    dir_path: &Path,
    filename: &str,
    base64_data: &str,
) -> Result<(String, PathBuf), String> {
    let assets_dir = dir_path.join(ASSETS_DIR);
    fs::create_dir_all(&assets_dir).map_err(|e| format!("创建 assets 目录失败: {e}"))?;

    let bytes = decode_base64_image(base64_data)?;
    let safe_name = sanitize_filename(filename);
    let mut final_name = safe_name.clone();
    let mut target = assets_dir.join(&final_name);

    if target.exists() {
        let existing = fs::read(&target).ok();
        if existing.as_deref() != Some(bytes.as_slice()) {
            let stem = Path::new(&safe_name)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("asset");
            let ext = Path::new(&safe_name)
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("");
            final_name = if ext.is_empty() {
                format!("{stem}_{}", unix_ms_now())
            } else {
                format!("{stem}_{}.{ext}", unix_ms_now())
            };
            target = assets_dir.join(&final_name);
        }
    }

    if !target.exists() {
        atomic_write_bytes(&target, &bytes)?;
    }
    Ok((format!("{ASSETS_DIR}/{final_name}"), target))
}

pub fn resolve_asset_in_dir(dir_path: &Path, asset_path: &str) -> Result<Option<PathBuf>, String> {
    if !dir_path.is_dir() {
        return Ok(None);
    }
    let target = resolve_safe_relative(dir_path, asset_path)?;
    if !target.is_file() {
        return Ok(None);
    }
    Ok(Some(target))
}

pub fn write_exports_to_dir(
    dir_path: &Path,
    files_map: &HashMap<String, String>,
) -> Result<ExportResult, String> {
    let export_dir = dir_path.join(EXPORTS_DIR);
    fs::create_dir_all(&export_dir).map_err(|e| format!("创建 exports 目录失败: {e}"))?;
    let mut written = Vec::with_capacity(files_map.len());
    for (rel_name, content) in files_map {
        let target = resolve_safe_relative(&export_dir, rel_name)?;
        atomic_write_text(&target, content)?;
        written.push(target.to_string_lossy().to_string());
    }
    written.sort();
    Ok(ExportResult {
        export_dir: export_dir.to_string_lossy().to_string(),
        written,
    })
}

pub fn write_snapshot_to_dir(
    dir_path: &Path,
    label: &str,
    json_string: &str,
) -> Result<SnapshotEntry, String> {
    let snap_dir = dir_path.join(SNAPSHOTS_DIR);
    fs::create_dir_all(&snap_dir).map_err(|e| format!("创建快照目录失败: {e}"))?;
    let ts = unix_ms_now();
    let safe_label = sanitize_label(label);
    let file_name = format!("{ts}__{safe_label}.json");
    let target = snap_dir.join(&file_name);
    atomic_write_text(&target, json_string)?;
    Ok(SnapshotEntry {
        file_name,
        label: safe_label,
        created_at_ms: ts,
        size_bytes: json_string.len() as u64,
    })
}

pub fn list_snapshots_in_dir(dir_path: &Path) -> Result<Vec<SnapshotEntry>, String> {
    let snap_dir = dir_path.join(SNAPSHOTS_DIR);
    if !snap_dir.exists() {
        return Ok(Vec::new());
    }
    let mut entries = Vec::new();
    for item in fs::read_dir(&snap_dir).map_err(|e| format!("读取快照目录失败: {e}"))? {
        let item = item.map_err(|e| format!("读取快照项失败: {e}"))?;
        let path = item.path();
        if path.extension().and_then(|s| s.to_str()) != Some("json") {
            continue;
        }
        let file_name = item.file_name().to_string_lossy().to_string();
        let meta = item.metadata().ok();
        let size_bytes = meta.map(|m| m.len()).unwrap_or(0);
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or(&file_name);
        let (created_at_ms, label) = if let Some((ts_str, lbl)) = stem.split_once("__") {
            (ts_str.parse::<u128>().unwrap_or(0), lbl.to_string())
        } else {
            (0, stem.to_string())
        };
        entries.push(SnapshotEntry {
            file_name,
            label,
            created_at_ms,
            size_bytes,
        });
    }
    entries.sort_by_key(|a| std::cmp::Reverse(a.created_at_ms));
    Ok(entries)
}

pub fn read_snapshot_in_dir(dir_path: &Path, file_name: &str) -> Result<String, String> {
    let snap_dir = dir_path.join(SNAPSHOTS_DIR);
    let target = resolve_safe_relative(&snap_dir, file_name)?;
    fs::read_to_string(&target).map_err(|e| format!("读取快照失败: {e}"))
}

pub fn load_custom_templates_from_dir(config_dir: &Path) -> String {
    let path = config_dir.join(CUSTOM_TEMPLATES_FILE);
    fs::read_to_string(path).unwrap_or_else(|_| "[]".to_string())
}

pub fn save_custom_templates_to_dir(config_dir: &Path, json_string: &str) -> Result<(), String> {
    let path = config_dir.join(CUSTOM_TEMPLATES_FILE);
    atomic_write_text(&path, json_string)
}

pub fn init_agent_bridge_dir(
    dir_path: &Path,
    state_json: &str,
    protocol_md: &str,
) -> Result<String, String> {
    let bridge = dir_path.join(AGENT_BRIDGE_DIR);
    let inbox = bridge.join(AGENT_BRIDGE_INBOX);
    let processed = bridge.join(AGENT_BRIDGE_PROCESSED);
    fs::create_dir_all(&inbox).map_err(|e| format!("创建 Agent 信箱目录失败: {e}"))?;
    fs::create_dir_all(&processed).map_err(|e| format!("创建 Agent 已处理目录失败: {e}"))?;
    atomic_write_text(&bridge.join("state.json"), state_json)?;
    atomic_write_text(&bridge.join("PROTOCOL.md"), protocol_md)?;
    Ok(bridge.to_string_lossy().to_string())
}

pub fn write_agent_bridge_state_file(dir_path: &Path, state_json: &str) -> Result<(), String> {
    let bridge = dir_path.join(AGENT_BRIDGE_DIR);
    fs::create_dir_all(&bridge).map_err(|e| format!("创建 Agent 桥接目录失败: {e}"))?;
    atomic_write_text(&bridge.join("state.json"), state_json)
}

pub fn poll_agent_bridge_inbox_dir(dir_path: &Path) -> Result<Vec<AgentBridgeCommand>, String> {
    poll_agent_bridge_inbox_dir_with_settle(dir_path, AGENT_BRIDGE_SETTLE_MS)
}

pub fn poll_agent_bridge_inbox_dir_with_settle(
    dir_path: &Path,
    settle_ms: u128,
) -> Result<Vec<AgentBridgeCommand>, String> {
    let inbox = dir_path.join(AGENT_BRIDGE_DIR).join(AGENT_BRIDGE_INBOX);
    if !inbox.exists() {
        return Ok(Vec::new());
    }
    let mut file_names: Vec<String> = Vec::new();
    for item in fs::read_dir(&inbox).map_err(|e| format!("读取 Agent 信箱失败: {e}"))? {
        let item = item.map_err(|e| format!("读取信箱项失败: {e}"))?;
        let path = item.path();
        if !path.is_file() {
            continue;
        }
        if path
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.eq_ignore_ascii_case("json"))
            != Some(true)
        {
            continue;
        }
        let name = item.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let meta = match item.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        if meta.len() > AGENT_BRIDGE_MAX_FILE_BYTES {
            continue;
        }
        // 最近 settle_ms 内仍在写入的文件先跳过，避免读到半个 JSON 被当作失败归档
        if settle_ms > 0 {
            let still_writing = meta
                .modified()
                .ok()
                .and_then(|t| SystemTime::now().duration_since(t).ok())
                .map(|age| age.as_millis() < settle_ms)
                .unwrap_or(false);
            if still_writing {
                continue;
            }
        }
        file_names.push(name);
    }
    file_names.sort();
    file_names.truncate(10);

    let mut commands = Vec::with_capacity(file_names.len());
    for file_name in file_names {
        let target = resolve_safe_relative(&inbox, &file_name)?;
        if let Ok(content) = fs::read_to_string(&target) {
            commands.push(AgentBridgeCommand { file_name, content });
        }
    }
    Ok(commands)
}

pub fn complete_agent_bridge_cmd(
    dir_path: &Path,
    file_name: &str,
    result_json: &str,
) -> Result<(), String> {
    let bridge = dir_path.join(AGENT_BRIDGE_DIR);
    let inbox = bridge.join(AGENT_BRIDGE_INBOX);
    let processed = bridge.join(AGENT_BRIDGE_PROCESSED);
    fs::create_dir_all(&processed).map_err(|e| format!("创建 Agent 已处理目录失败: {e}"))?;

    let src = resolve_safe_relative(&inbox, file_name)?;
    let safe_name = sanitize_filename(file_name);
    let archived_name = format!("{}__{}", unix_ms_now(), safe_name);
    let dst = processed.join(&archived_name);
    if src.exists() {
        fs::rename(&src, &dst)
            .or_else(|_| {
                fs::copy(&src, &dst)?;
                fs::remove_file(&src)
            })
            .map_err(|e| format!("归档 Agent 指令失败: {e}"))?;
    }
    let result_path = processed.join(format!("{archived_name}.result.json"));
    atomic_write_text(&result_path, result_json)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEST_SEQ: AtomicU64 = AtomicU64::new(0);

    fn temp_test_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "koka_game_engine_test_{tag}_{}_{}_{}",
            std::process::id(),
            unix_ms_now(),
            TEST_SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn sanitize_filename_blocks_traversal_and_invalid_chars() {
        assert_eq!(sanitize_filename("../evil:a*b?.png"), "evil_a_b_.png");
        assert_eq!(sanitize_filename(".."), "asset.png");
        assert_eq!(sanitize_filename("   "), "asset.png");
        assert_eq!(sanitize_filename("CON.png"), "_CON.png");
        assert_eq!(sanitize_filename("hero_ref.webp"), "hero_ref.webp");
    }

    #[test]
    fn sanitize_label_preserves_cjk_and_truncates() {
        assert_eq!(sanitize_label("v1.0 战斗里程碑!"), "v1_0_战斗里程碑");
        assert_eq!(sanitize_label("///"), "snapshot");
        let long_label = "a".repeat(80);
        assert_eq!(sanitize_label(&long_label).len(), 48);
    }

    #[test]
    fn resolve_safe_relative_rejects_escape() {
        let base = temp_test_dir("safe");
        assert!(resolve_safe_relative(&base, "../secret.md").is_err());
        assert!(resolve_safe_relative(&base, "sub/../../secret.md").is_err());
        assert!(resolve_safe_relative(&base, "INDEX.md").is_ok());
        assert!(resolve_safe_relative(&base, "nested/doc.md").is_ok());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn decode_svg_and_png_data_urls() {
        let svg_raw = "<svg></svg>";
        let svg_b64 = BASE64_STANDARD.encode(svg_raw.as_bytes());
        let url = format!("data:image/svg+xml;base64,{svg_b64}");
        assert_eq!(decode_base64_image(&url).unwrap(), svg_raw.as_bytes());

        let png_b64 = BASE64_STANDARD.encode(b"fake-png");
        let url2 = format!("data:image/png;base64,{png_b64}");
        assert_eq!(decode_base64_image(&url2).unwrap(), b"fake-png");
    }

    #[test]
    fn asset_write_dedup_rename_and_resolve() {
        let base = temp_test_dir("asset");
        let b1 = format!("data:image/png;base64,{}", BASE64_STANDARD.encode(b"same"));
        let b2 = format!("data:image/png;base64,{}", BASE64_STANDARD.encode(b"diff"));
        let (rel1, _) = write_asset_to_dir(&base, "shot.png", &b1).unwrap();
        let (rel_same, _) = write_asset_to_dir(&base, "shot.png", &b1).unwrap();
        let (rel_diff, _) = write_asset_to_dir(&base, "shot.png", &b2).unwrap();
        assert_eq!(rel1, "assets/shot.png");
        assert_eq!(rel_same, "assets/shot.png");
        assert_ne!(rel_diff, "assets/shot.png");
        assert!(resolve_asset_in_dir(&base, &rel1).unwrap().is_some());
        assert!(resolve_asset_in_dir(&base, &rel_diff).unwrap().is_some());
        assert!(resolve_asset_in_dir(&base, "assets/missing.png")
            .unwrap()
            .is_none());
        assert!(resolve_asset_in_dir(&base, "../outside.png").is_err());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn exports_and_snapshots_roundtrip() {
        let base = temp_test_dir("io");
        let mut files = HashMap::new();
        files.insert("INDEX.md".to_string(), "# Index".to_string());
        let res = write_exports_to_dir(&base, &files).unwrap();
        assert_eq!(res.written.len(), 1);
        assert_eq!(
            fs::read_to_string(base.join("exports").join("INDEX.md")).unwrap(),
            "# Index"
        );

        let mut bad = HashMap::new();
        bad.insert("../escape.md".to_string(), "nope".to_string());
        assert!(write_exports_to_dir(&base, &bad).is_err());

        let snap = write_snapshot_to_dir(&base, "v1.0_里程碑", "{\"ok\":true}").unwrap();
        let list = list_snapshots_in_dir(&base).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].file_name, snap.file_name);
        assert_eq!(
            read_snapshot_in_dir(&base, &snap.file_name).unwrap(),
            "{\"ok\":true}"
        );
        assert!(read_snapshot_in_dir(&base, "../project.json").is_err());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn agent_bridge_mailbox_roundtrip() {
        let base = temp_test_dir("bridge");
        let bridge_path = init_agent_bridge_dir(&base, "{\"v\":1}", "# Protocol").unwrap();
        assert!(Path::new(&bridge_path).join("state.json").exists());
        assert!(Path::new(&bridge_path).join("PROTOCOL.md").exists());

        write_agent_bridge_state_file(&base, "{\"v\":2}").unwrap();
        assert_eq!(
            fs::read_to_string(base.join(AGENT_BRIDGE_DIR).join("state.json")).unwrap(),
            "{\"v\":2}"
        );

        let cmd_file = base
            .join(AGENT_BRIDGE_DIR)
            .join(AGENT_BRIDGE_INBOX)
            .join("001_patch.json");
        fs::write(&cmd_file, "{\"patch\":{\"auto_layout\":\"LR\"}}").unwrap();
        // 刚落盘的文件在默认 settle 窗口内被跳过，防止读到半截 JSON
        assert!(poll_agent_bridge_inbox_dir(&base).unwrap().is_empty());
        // 稳定后（settle_ms = 0）可正常读出
        let polled = poll_agent_bridge_inbox_dir_with_settle(&base, 0).unwrap();
        assert_eq!(polled.len(), 1);
        assert_eq!(polled[0].file_name, "001_patch.json");

        assert!(complete_agent_bridge_cmd(&base, "../evil.json", "{}").is_err());
        complete_agent_bridge_cmd(&base, "001_patch.json", "{\"ok\":true}").unwrap();
        assert!(!cmd_file.exists());
        assert!(poll_agent_bridge_inbox_dir_with_settle(&base, 0)
            .unwrap()
            .is_empty());

        let processed_entries: Vec<_> =
            fs::read_dir(base.join(AGENT_BRIDGE_DIR).join(AGENT_BRIDGE_PROCESSED))
                .unwrap()
                .collect();
        assert_eq!(processed_entries.len(), 2);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn authorized_dirs_only_allow_registered_paths() {
        let base = temp_test_dir("auth");
        let other = temp_test_dir("auth_other");
        let auth = AuthorizedDirs::default();
        assert!(auth.ensure(base.to_str().unwrap()).is_err());
        auth.authorize(&base);
        assert!(auth.ensure(base.to_str().unwrap()).is_ok());
        assert!(auth.ensure(other.to_str().unwrap()).is_err());
        assert!(auth.ensure("Z:/definitely/not/exist/koka").is_err());
        let _ = fs::remove_dir_all(&base);
        let _ = fs::remove_dir_all(&other);
    }

    #[test]
    fn project_read_and_write_keeps_previous_backup() {
        let base = temp_test_dir("backup");
        assert_eq!(read_project_from_dir(&base).unwrap(), None);

        write_project_with_backup(&base, "{\"name\":\"Demo\",\"v\":1}").unwrap();
        assert!(!base.join(PROJECT_BACKUP_FILE).exists());
        assert_eq!(
            read_project_from_dir(&base).unwrap().as_deref(),
            Some("{\"name\":\"Demo\",\"v\":1}")
        );
        assert_eq!(infer_project_name_from_dir(&base), "Demo");

        write_project_with_backup(&base, "{\"name\":\"Demo\",\"v\":2}").unwrap();
        assert_eq!(
            fs::read_to_string(base.join(PROJECT_FILE)).unwrap(),
            "{\"name\":\"Demo\",\"v\":2}"
        );
        assert_eq!(
            fs::read_to_string(base.join(PROJECT_BACKUP_FILE)).unwrap(),
            "{\"name\":\"Demo\",\"v\":1}"
        );
        let leftovers = fs::read_dir(&base)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().ends_with(".tmp"))
            .count();
        assert_eq!(leftovers, 0);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn agent_inbox_skips_oversized_and_hidden_files() {
        let base = temp_test_dir("bridge_big");
        init_agent_bridge_dir(&base, "{}", "#").unwrap();
        let inbox = base.join(AGENT_BRIDGE_DIR).join(AGENT_BRIDGE_INBOX);
        fs::write(
            inbox.join("big.json"),
            vec![b' '; (AGENT_BRIDGE_MAX_FILE_BYTES + 1) as usize],
        )
        .unwrap();
        fs::write(inbox.join(".tmp_partial.json"), "{}").unwrap();
        fs::write(inbox.join("note.txt"), "{}").unwrap();
        fs::write(inbox.join("ok.json"), "{}").unwrap();
        let polled = poll_agent_bridge_inbox_dir_with_settle(&base, 0).unwrap();
        assert_eq!(polled.len(), 1);
        assert_eq!(polled[0].file_name, "ok.json");
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn game_settings_defaults_close_to_tray_on_legacy_json() {
        let legacy = r#"{"lastProjectDir":"C:/demo"}"#;
        let parsed: GameSettings = serde_json::from_str(legacy).unwrap();
        assert_eq!(parsed.last_project_dir.as_deref(), Some("C:/demo"));
        assert!(parsed.close_to_tray);

        let explicit_off = r#"{"lastProjectDir":null,"closeToTray":false}"#;
        let parsed_off: GameSettings = serde_json::from_str(explicit_off).unwrap();
        assert!(!parsed_off.close_to_tray);
        assert!(parsed_off.recent_projects.is_empty());
        assert!(parsed_off.authorized_engine_files.is_empty());
    }

    #[test]
    fn game_settings_fallback_loads_legacy_settings_file() {
        let cfg = temp_test_dir("legacy_cfg");
        fs::write(
            cfg.join(LEGACY_SETTINGS_FILE),
            r#"{"lastProjectDir":"C:/legacy_game","closeToTray":false}"#,
        )
        .unwrap();
        let loaded = load_game_settings(&cfg);
        assert_eq!(loaded.last_project_dir.as_deref(), Some("C:/legacy_game"));
        assert!(!loaded.close_to_tray);
        let _ = fs::remove_dir_all(&cfg);
    }

    #[test]
    fn recent_projects_dedup_order_and_limit() {
        let mut list = Vec::new();
        for i in 1..=12 {
            upsert_recent_project_list(
                &mut list,
                &format!("C:\\Projects\\Game{i}\\"),
                &format!("项目 {i}"),
                i as u128 * 100,
                MAX_RECENT_PROJECTS,
            );
        }
        assert_eq!(list.len(), MAX_RECENT_PROJECTS);
        assert_eq!(list[0].path, "C:\\Projects\\Game12");
        assert_eq!(list[0].name, "项目 12");

        // 大小写或正反斜杠不同的同一目录应去重并置顶
        upsert_recent_project_list(
            &mut list,
            "c:/projects/game5",
            "项目 5 重命名",
            9999,
            MAX_RECENT_PROJECTS,
        );
        assert_eq!(list.len(), MAX_RECENT_PROJECTS);
        assert_eq!(list[0].name, "项目 5 重命名");
        assert_eq!(
            list.iter()
                .filter(|x| normalize_dir_compare_key(&x.path) == "c:/projects/game5")
                .count(),
            1
        );

        remove_recent_project_from_list(&mut list, "C:\\Projects\\Game5");
        assert_eq!(list.len(), MAX_RECENT_PROJECTS - 1);
    }

    #[test]
    fn recent_projects_disk_persistence_and_authorization() {
        let cfg = temp_test_dir("recent_cfg");
        let proj1 = temp_test_dir("proj_alpha");
        let proj2 = temp_test_dir("proj_beta");
        write_project_with_backup(&proj1, "{\"name\":\"阿尔法行动\"}").unwrap();
        write_project_with_backup(&proj2, "{\"name\":\"贝塔防线\"}").unwrap();

        record_recent_project_with_name(&cfg, proj1.to_str().unwrap(), None);
        record_recent_project_with_name(&cfg, proj2.to_str().unwrap(), Some("贝塔防线 v2"));

        let auth = AuthorizedDirs::default();
        assert_eq!(
            get_last_project_dir_in_dir(&cfg, &auth).as_deref(),
            proj2.to_str()
        );
        let recents = get_recent_projects_in_dir(&cfg, &auth);
        assert_eq!(recents.len(), 2);
        assert_eq!(recents[0].name, "贝塔防线 v2");
        assert_eq!(recents[1].name, "阿尔法行动");
        assert!(auth.ensure(proj1.to_str().unwrap()).is_ok());

        let after_remove =
            remove_recent_project_in_dir(&cfg, &auth, proj2.to_str().unwrap()).unwrap();
        assert_eq!(after_remove.len(), 1);
        assert_eq!(after_remove[0].name, "阿尔法行动");

        let _ = fs::remove_dir_all(&cfg);
        let _ = fs::remove_dir_all(&proj1);
        let _ = fs::remove_dir_all(&proj2);
    }

    #[test]
    fn custom_templates_persistence_roundtrip() {
        let cfg = temp_test_dir("tpl_cfg");
        assert_eq!(load_custom_templates_from_dir(&cfg), "[]");
        save_custom_templates_to_dir(&cfg, "[{\"id\":\"ctpl_1\"}]").unwrap();
        assert_eq!(load_custom_templates_from_dir(&cfg), "[{\"id\":\"ctpl_1\"}]");
        let _ = fs::remove_dir_all(&cfg);
    }

    #[test]
    fn engine_table_binding_allows_project_relative_and_authorized_external_with_backup() {
        let cfg = temp_test_dir("engine_cfg");
        let proj = temp_test_dir("engine_proj");
        let ext_dir = temp_test_dir("engine_ext");
        let auth = AuthorizedDirs::default();
        auth.authorize(&proj);

        // 1. 拒绝非 .json/.csv 后缀与路径逃逸
        assert!(auth
            .resolve_engine_table_path(proj.to_str(), "data/evil.exe")
            .is_err());
        assert!(auth
            .resolve_engine_table_path(proj.to_str(), "../engine_ext/skills.json")
            .is_err());

        // 2. 项目内部安全相对路径可直接新建写入并自动生成 .bak
        let rel_target = auth
            .resolve_engine_table_path(proj.to_str(), "data/skills.json")
            .unwrap();
        write_engine_table_with_backup(&rel_target, "[{\"id\":\"slash\",\"dmg\":30}]").unwrap();
        assert!(!proj.join("data/skills.json.bak").exists());
        write_engine_table_with_backup(&rel_target, "[{\"id\":\"slash\",\"dmg\":45}]").unwrap();
        assert_eq!(
            fs::read_to_string(proj.join("data/skills.json.bak")).unwrap(),
            "[{\"id\":\"slash\",\"dmg\":30}]"
        );
        assert_eq!(
            format_engine_binding_path(proj.to_str(), &rel_target),
            "data/skills.json"
        );

        let picked_rel = build_picked_engine_table_file(proj.to_str(), &rel_target).unwrap();
        assert_eq!(picked_rel.binding_path, "data/skills.json");
        assert_eq!(picked_rel.format, "json");

        // 3. 外部引擎目录文件经授权后可跨目录读写，并可从配置目录恢复白名单
        let ext_file = ext_dir.join("monsters.csv");
        fs::write(&ext_file, "id,hp\nslime,10").unwrap();
        assert!(auth
            .resolve_engine_table_path(proj.to_str(), ext_file.to_str().unwrap())
            .is_err());
        auth.authorize_engine_file(&ext_file).unwrap();
        record_authorized_engine_file(&cfg, &ext_file);

        let resolved_ext = auth
            .resolve_engine_table_path(proj.to_str(), ext_file.to_str().unwrap())
            .unwrap();
        assert_eq!(resolved_ext, ext_file);

        let picked_csv = build_picked_engine_table_file(proj.to_str(), &ext_file).unwrap();
        assert_eq!(picked_csv.format, "csv");

        let restored_auth = AuthorizedDirs::default();
        restore_authorized_paths_from_settings(&cfg, &restored_auth);
        assert!(restored_auth
            .resolve_engine_table_path(None, ext_file.to_str().unwrap())
            .is_ok());

        let _ = fs::remove_dir_all(&cfg);
        let _ = fs::remove_dir_all(&proj);
        let _ = fs::remove_dir_all(&ext_dir);
    }
}
