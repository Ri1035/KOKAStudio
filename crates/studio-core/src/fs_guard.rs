use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use studio_protocol::{AiSettings, StudioShellSettings};

pub const STUDIO_SETTINGS_FILE: &str = "studio_settings.json";
pub const AI_SETTINGS_FILE: &str = "ai_settings.json";

const AUTO_CREATABLE_SUBDIRS: &[&str] = &["exports", "assets", ".snapshots", ".agent_bridge"];

static TMP_COUNTER: AtomicU64 = AtomicU64::new(0);

/// 返回当前 Unix 毫秒时间戳。
pub fn unix_ms_now() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

/// 校验文件后缀是否属于允许绑定的外部引擎数据表（`.json` / `.csv`）。
pub fn is_allowed_engine_table_ext(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase())
            .as_deref(),
        Some("json" | "csv")
    )
}

/// 已授权的项目目录与外部引擎数据表白名单：
/// - 目录仅允许经目录选择框选中或本地配置文件记忆的历史目录；
/// - 外部引擎数据表仅允许经文件对话框选中的 `.json` / `.csv` 文件。
#[derive(Default)]
pub struct AuthorizedDirs {
    dirs: Mutex<HashSet<PathBuf>>,
    engine_files: Mutex<HashSet<PathBuf>>,
}

impl AuthorizedDirs {
    fn canonical_key(path: &Path) -> Option<PathBuf> {
        path.canonicalize().ok()
    }

    pub fn authorize(&self, path: &Path) {
        if let Some(key) = Self::canonical_key(path) {
            if let Ok(mut guard) = self.dirs.lock() {
                guard.insert(key);
            }
        }
    }

    pub fn authorize_engine_file(&self, file_path: &Path) -> Result<(), String> {
        if !is_allowed_engine_table_ext(file_path) {
            return Err("仅支持绑定 .json 或 .csv 数据表文件".to_string());
        }
        if let Some(key) = Self::canonical_key(file_path) {
            if let Ok(mut guard) = self.engine_files.lock() {
                guard.insert(key);
            }
            return Ok(());
        }
        Err(format!(
            "数据表文件不存在或无法访问: {}",
            file_path.display()
        ))
    }

    pub fn ensure(&self, dir_path: &str) -> Result<PathBuf, String> {
        let path = PathBuf::from(dir_path);
        let key = Self::canonical_key(&path)
            .ok_or_else(|| format!("项目目录不存在或无法访问: {dir_path}"))?;
        let allowed = self
            .dirs
            .lock()
            .map(|guard| guard.contains(&key))
            .unwrap_or(false);
        if allowed {
            Ok(path)
        } else {
            Err(format!(
                "未授权的项目目录，请通过「打开/切换目录」重新选择: {dir_path}"
            ))
        }
    }

    /// 解析并校验游戏引擎数据表路径：
    /// 1. 项目目录内的安全相对路径（如 `data/skills.json`）只要项目目录已授权即可读写（支持新建）；
    /// 2. 跨目录或绝对路径必须位于经文件对话框授权过的 `engine_files` 白名单中，且仅限 `.json` / `.csv`。
    pub fn resolve_engine_table_path(
        &self,
        project_dir: Option<&str>,
        binding_path: &str,
    ) -> Result<PathBuf, String> {
        let trimmed = binding_path.trim();
        if trimmed.is_empty() {
            return Err("数据表路径不能为空".to_string());
        }
        let raw_path = Path::new(trimmed);
        if !is_allowed_engine_table_ext(raw_path) {
            return Err("仅允许读写 .json 或 .csv 格式的数据表文件".to_string());
        }

        if let Some(proj_str) = project_dir.filter(|s| !s.trim().is_empty()) {
            let proj_base = self.ensure(proj_str)?;
            if !raw_path.is_absolute() {
                if let Ok(rel_target) = resolve_safe_relative(&proj_base, trimmed) {
                    return Ok(rel_target);
                }
            }
            let candidate = if raw_path.is_absolute() {
                raw_path.to_path_buf()
            } else {
                proj_base.join(raw_path)
            };
            if let Some(canon) = Self::canonical_key(&candidate) {
                if let Some(canon_proj) = Self::canonical_key(&proj_base) {
                    if canon.starts_with(&canon_proj) {
                        return Ok(candidate);
                    }
                }
                let allowed = self
                    .engine_files
                    .lock()
                    .map(|g| g.contains(&canon))
                    .unwrap_or(false);
                if allowed {
                    return Ok(candidate);
                }
            }
            return Err(format!(
                "外部引擎数据表未授权或不存在，请重新点击「绑定引擎表」选择文件: {trimmed}"
            ));
        }

        if raw_path.is_absolute() {
            if let Some(canon) = Self::canonical_key(raw_path) {
                let allowed = self
                    .engine_files
                    .lock()
                    .map(|g| g.contains(&canon))
                    .unwrap_or(false);
                if allowed {
                    return Ok(raw_path.to_path_buf());
                }
            }
        }
        Err("请先绑定项目目录或通过文件选择器授权该数据表文件".to_string())
    }
}

/// 在 `base_dir` 内安全解析相对子路径，阻断任何 `..`、绝对根或符号链接越界逃逸。
pub fn resolve_safe_relative(base_dir: &Path, rel_path: &str) -> Result<PathBuf, String> {
    let candidate = Path::new(rel_path);
    if candidate.is_absolute() {
        return Err(format!("不允许绝对路径: {rel_path}"));
    }
    let mut joined = base_dir.to_path_buf();
    let mut has_normal = false;
    for comp in candidate.components() {
        match comp {
            Component::Normal(part) => {
                joined.push(part);
                has_normal = true;
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(format!("检测到非法路径跳转: {rel_path}"));
            }
        }
    }
    if !has_normal {
        return Err("相对路径不能为空".to_string());
    }
    if base_dir.exists() {
        let canon_base = base_dir
            .canonicalize()
            .map_err(|e| format!("无法规范化基准目录: {e}"))?;
        let mut check = joined.as_path();
        while !check.exists() {
            if let Some(parent) = check.parent() {
                check = parent;
            } else {
                break;
            }
        }
        if check.exists() {
            let canon_existing = check
                .canonicalize()
                .map_err(|e| format!("无法校验目标路径: {e}"))?;
            if !canon_existing.starts_with(&canon_base) {
                return Err(format!("目标路径超出允许目录: {rel_path}"));
            }
        }
    }
    Ok(joined)
}

/// 原子写入字节流：先写同目录隐藏临时文件，再通过 `rename` 原子替换目标文件（含 Windows 短暂占用重试）。
pub fn atomic_write_bytes(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = target
        .parent()
        .ok_or_else(|| "目标路径缺少父目录".to_string())?;
    fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    let tmp_name = format!(
        ".{}.{}.{}.tmp",
        target
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("file"),
        unix_ms_now(),
        TMP_COUNTER.fetch_add(1, Ordering::Relaxed)
    );
    let tmp_path = parent.join(tmp_name);
    fs::write(&tmp_path, bytes).map_err(|e| format!("写入临时文件失败: {e}"))?;
    if let Err(first_err) = fs::rename(&tmp_path, target) {
        std::thread::sleep(std::time::Duration::from_millis(60));
        if let Err(second_err) = fs::rename(&tmp_path, target) {
            if !target.exists() {
                let _ = fs::remove_file(&tmp_path);
            }
            return Err(format!(
                "替换目标文件失败（原文件未改动）: {second_err} ({first_err})"
            ));
        }
    }
    Ok(())
}

/// 原子写入 UTF-8 文本。
pub fn atomic_write_text(target: &Path, content: &str) -> Result<(), String> {
    atomic_write_bytes(target, content.as_bytes())
}

/// 在系统资源管理器中打开已授权目录或其安全子目录。
pub fn open_directory_in_explorer(
    base_dir: &Path,
    sub_dir: Option<&str>,
) -> Result<String, String> {
    let target = if let Some(sub) = sub_dir.map(str::trim).filter(|s| !s.is_empty()) {
        let joined = resolve_safe_relative(base_dir, sub)?;
        if AUTO_CREATABLE_SUBDIRS.contains(&sub) && !joined.exists() {
            fs::create_dir_all(&joined).map_err(|e| format!("创建目录 {sub} 失败: {e}"))?;
        }
        if joined.exists() {
            joined
        } else {
            base_dir.to_path_buf()
        }
    } else {
        base_dir.to_path_buf()
    };

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&target)
            .spawn()
            .map_err(|e| format!("启动资源管理器失败: {e}"))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&target)
            .spawn()
            .map_err(|e| format!("打开访达失败: {e}"))?;
    }
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&target)
            .spawn()
            .map_err(|e| format!("打开文件管理器失败: {e}"))?;
    }

    Ok(target.to_string_lossy().to_string())
}

/// 从配置目录读取全局 `studio_settings.json`。
pub fn load_studio_settings_from_dir(config_dir: &Path) -> StudioShellSettings {
    let path = config_dir.join(STUDIO_SETTINGS_FILE);
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<StudioShellSettings>(&s).ok())
        .unwrap_or_default()
}

/// 将全局 `StudioShellSettings` 原子写入配置目录 `studio_settings.json`。
pub fn save_studio_settings_to_dir(
    config_dir: &Path,
    settings: &StudioShellSettings,
) -> Result<(), String> {
    let path = config_dir.join(STUDIO_SETTINGS_FILE);
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("序列化全局外壳配置失败: {e}"))?;
    atomic_write_text(&path, &json)
}

/// 从配置目录读取全局 `ai_settings.json`。
pub fn load_ai_settings_from_dir(config_dir: &Path) -> AiSettings {
    let path = config_dir.join(AI_SETTINGS_FILE);
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str::<AiSettings>(&s).ok())
        .unwrap_or_default()
}

/// 将全局 `AiSettings` 原子写入配置目录 `ai_settings.json`。
pub fn save_ai_settings_to_dir(config_dir: &Path, settings: &AiSettings) -> Result<(), String> {
    let path = config_dir.join(AI_SETTINGS_FILE);
    let json =
        serde_json::to_string_pretty(settings).map_err(|e| format!("序列化模型配置失败: {e}"))?;
    atomic_write_text(&path, &json)
}

#[cfg(test)]
mod tests {
    use super::*;
    use studio_protocol::WorkspaceId;

    static TEST_SEQ: AtomicU64 = AtomicU64::new(0);

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "koka_studio_core_test_{tag}_{}_{}_{}",
            std::process::id(),
            unix_ms_now(),
            TEST_SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn studio_and_ai_settings_persistence_roundtrip() {
        let cfg = temp_dir("cfg");
        assert_eq!(
            load_studio_settings_from_dir(&cfg),
            StudioShellSettings::default()
        );
        assert_eq!(load_ai_settings_from_dir(&cfg), AiSettings::default());

        let custom_shell = StudioShellSettings {
            default_workspace: WorkspaceId::Doc,
            theme_id: "gamec-light".to_string(),
            custom_themes_json: "[{\"id\":\"my-theme\"}]".to_string(),
            close_to_tray: false,
            storage_root_dir: Some("D:\\KokaRoot".to_string()),
            game_storage_dir: None,
            doc_storage_dir: Some("E:\\DocNotes".to_string()),
            novel_storage_dir: None,
            backup_dir: Some("D:\\KokaBackups".to_string()),
            backup_reminder_days: 14,
            last_backup_at_ms: Some(1_700_000_000_000),
        };
        save_studio_settings_to_dir(&cfg, &custom_shell).unwrap();
        assert_eq!(load_studio_settings_from_dir(&cfg), custom_shell);

        let custom_ai = AiSettings {
            preset_id: "deepseek".to_string(),
            base_url: "https://api.deepseek.com/v1".to_string(),
            api_key: "sk-local-test".to_string(),
            model: "deepseek-chat".to_string(),
            temperature: 0.6,
        };
        save_ai_settings_to_dir(&cfg, &custom_ai).unwrap();
        assert_eq!(load_ai_settings_from_dir(&cfg), custom_ai);

        let _ = fs::remove_dir_all(&cfg);
    }
}
