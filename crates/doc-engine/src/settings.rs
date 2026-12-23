use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use studio_core::fs_guard::{atomic_write_text, unix_ms_now, AuthorizedDirs};
use studio_protocol::DocRootEntry;

/// 文档批注工作台本地持久化配置文件名。
pub const DOC_SETTINGS_FILE: &str = "doc_settings.json";
/// 最近打开的文档根目录列表最大保留条数。
pub const MAX_RECENT_DOC_ROOTS: usize = 10;

/// 文档批注工作台持久化设置（对应 `doc_settings.json`）。
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct DocSettings {
    pub last_root_dir: Option<String>,
    pub recent_roots: Vec<DocRootEntry>,
}

fn strip_verbatim_prefix(path: &str) -> String {
    if let Some(rest) = path.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = path.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        path.to_string()
    }
}

fn trim_trailing_separators(path: &str) -> String {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    // 保留 Unix 根目录 `/` 与 Windows 盘符根目录 `C:\`
    let stripped = trimmed.trim_end_matches(['/', '\\']);
    if stripped.is_empty() {
        return trimmed.chars().next().map(|c| c.to_string()).unwrap_or_default();
    }
    if stripped.len() == 2 && stripped.as_bytes()[1] == b':' {
        return format!("{stripped}\\");
    }
    stripped.to_string()
}

/// 规范化用于展示与存储的文档根目录路径：
/// 若目录存在则先 `canonicalize()` 消除 `.` / `..` / 符号链接并剥离 Windows `\\?\` 前缀。
pub fn normalize_root_display_path(dir_path: &str) -> String {
    let trimmed = dir_path.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if let Ok(canon) = Path::new(trimmed).canonicalize() {
        let cleaned = strip_verbatim_prefix(&canon.to_string_lossy());
        return trim_trailing_separators(&cleaned);
    }
    trim_trailing_separators(&strip_verbatim_prefix(trimmed))
}

/// 生成跨分隔符、大小写无关的目录去重比较键。
pub(crate) fn normalize_root_compare_key(dir_path: &str) -> String {
    let display = normalize_root_display_path(dir_path);
    let unified = display.replace('\\', "/");
    let trimmed = if unified == "/" {
        "/"
    } else {
        unified.trim_end_matches('/')
    };
    trimmed.to_ascii_lowercase()
}

/// 从目录路径推导可读目录名。
pub fn infer_root_name(dir: &Path) -> String {
    dir.file_name()
        .and_then(|s| s.to_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| {
            let fallback = normalize_root_display_path(&dir.to_string_lossy());
            if fallback.is_empty() {
                "文档目录".to_string()
            } else {
                fallback
            }
        })
}

/// 从应用配置目录读取 `doc_settings.json`（文件不存在或损坏时返回默认配置）。
pub fn load_doc_settings(config_dir: &Path) -> DocSettings {
    let path = config_dir.join(DOC_SETTINGS_FILE);
    fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<DocSettings>(&raw).ok())
        .unwrap_or_default()
}

/// 将 `DocSettings` 原子写入配置目录 `doc_settings.json`。
pub fn save_doc_settings(config_dir: &Path, settings: &DocSettings) -> Result<(), String> {
    let path = config_dir.join(DOC_SETTINGS_FILE);
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("序列化文档工作台配置失败: {e}"))?;
    atomic_write_text(&path, &json)
}

/// 将目录规范化去重并置顶插入最近目录列表，超出 `max_items` 时截断。
pub fn upsert_recent_doc_root(
    list: &mut Vec<DocRootEntry>,
    dir_path: &str,
    opened_at_ms: u128,
    max_items: usize,
) {
    let normalized = normalize_root_display_path(dir_path);
    if normalized.is_empty() {
        return;
    }
    let key = normalize_root_compare_key(&normalized);
    list.retain(|entry| normalize_root_compare_key(&entry.path) != key);
    let name = infer_root_name(Path::new(&normalized));
    list.insert(
        0,
        DocRootEntry {
            path: normalized,
            name,
            opened_at_ms,
        },
    );
    if list.len() > max_items {
        list.truncate(max_items);
    }
}

/// 记录最近打开的文档根目录并持久化至 `doc_settings.json`。
pub fn record_doc_root(config_dir: &Path, dir_path: &str) -> Result<DocSettings, String> {
    let normalized = normalize_root_display_path(dir_path);
    if normalized.is_empty() {
        return Err("文档根目录路径不能为空".to_string());
    }
    let mut settings = load_doc_settings(config_dir);
    settings.last_root_dir = Some(normalized.clone());
    upsert_recent_doc_root(
        &mut settings.recent_roots,
        &normalized,
        unix_ms_now(),
        MAX_RECENT_DOC_ROOTS,
    );
    save_doc_settings(config_dir, &settings)?;
    Ok(settings)
}

/// 获取上次打开且仍然存在的文档根目录，并同步加入 `AuthorizedDirs` 白名单。
pub fn get_last_doc_root(config_dir: &Path, auth: &AuthorizedDirs) -> Option<String> {
    let dir = load_doc_settings(config_dir).last_root_dir?;
    let path = PathBuf::from(&dir);
    if path.is_dir() {
        auth.authorize(&path);
        Some(dir)
    } else {
        None
    }
}

/// 获取所有仍存在于磁盘的最近文档根目录，并自动授权至 `AuthorizedDirs`。
pub fn get_recent_doc_roots(config_dir: &Path, auth: &AuthorizedDirs) -> Vec<DocRootEntry> {
    let mut settings = load_doc_settings(config_dir);
    if let Some(last) = settings.last_root_dir.clone() {
        let last_path = PathBuf::from(&last);
        if last_path.is_dir() && settings.recent_roots.is_empty() {
            upsert_recent_doc_root(
                &mut settings.recent_roots,
                &last,
                unix_ms_now(),
                MAX_RECENT_DOC_ROOTS,
            );
            let _ = save_doc_settings(config_dir, &settings);
        }
    }

    let mut valid = Vec::new();
    for mut item in settings.recent_roots {
        let path = PathBuf::from(&item.path);
        if path.is_dir() {
            auth.authorize(&path);
            if item.name.trim().is_empty() {
                item.name = infer_root_name(&path);
            }
            valid.push(item);
        }
    }
    valid
}

/// 从最近文档根目录列表中移除指定路径，并返回更新后的有效目录列表。
pub fn remove_recent_doc_root(
    config_dir: &Path,
    auth: &AuthorizedDirs,
    dir_path: &str,
) -> Result<Vec<DocRootEntry>, String> {
    let mut settings = load_doc_settings(config_dir);
    let target_key = normalize_root_compare_key(dir_path);
    settings
        .recent_roots
        .retain(|item| normalize_root_compare_key(&item.path) != target_key);
    if settings
        .last_root_dir
        .as_deref()
        .is_some_and(|last| normalize_root_compare_key(last) == target_key)
    {
        settings.last_root_dir = settings.recent_roots.first().map(|e| e.path.clone());
    }
    save_doc_settings(config_dir, &settings)?;
    Ok(get_recent_doc_roots(config_dir, auth))
}

/// 应用启动时将 `doc_settings.json` 中记录的历史文档根目录登记到 `AuthorizedDirs` 白名单。
pub fn restore_authorized_doc_roots(config_dir: &Path, auth: &AuthorizedDirs) {
    let settings = load_doc_settings(config_dir);
    if let Some(ref last) = settings.last_root_dir {
        let path = PathBuf::from(last);
        if path.is_dir() {
            auth.authorize(&path);
        }
    }
    for entry in &settings.recent_roots {
        let path = PathBuf::from(&entry.path);
        if path.is_dir() {
            auth.authorize(&path);
        }
    }
}
