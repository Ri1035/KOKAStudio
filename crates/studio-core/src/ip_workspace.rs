//! 同 IP 项目包（`koka-workspace.json`）管理器。
//!
//! 职责：
//! 1. 在单个项目包根目录下统一关联小说设定（`world-novel`）、游戏构建（`game-design`）与文档批注（`docs-review`）三个子工作区；
//! 2. 安全解析 `koka-workspace.json` 中的子路径，严格阻止 `..` 路径穿越与越界目录访问；
//! 3. 原子持久化当前绑定的同 IP 项目包至应用配置目录的 `ip_workspace.json`。

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use studio_protocol::IpWorkspaceBundle;

use crate::fs_guard::{atomic_write_text, resolve_safe_relative, AuthorizedDirs};

/// 项目包根目录清单文件名。
pub const IP_WORKSPACE_MANIFEST: &str = "koka-workspace.json";
/// 应用配置目录持久化文件名。
pub const IP_WORKSPACE_SETTINGS_FILE: &str = "ip_workspace.json";

const DEFAULT_NOVEL_SUBDIR: &str = "world-novel";
const DEFAULT_GAME_SUBDIR: &str = "game-design";
const DEFAULT_DOC_SUBDIR: &str = "docs-review";

const PROBE_NOVEL_CANDIDATES: &[&str] = &["world-novel", "novel", "world", "vault", "小说"];
const PROBE_GAME_CANDIDATES: &[&str] = &["game-design", "game", "design", "游戏"];
const PROBE_DOC_CANDIDATES: &[&str] = &["docs-review", "docs", "doc", "文档"];

fn default_manifest_version() -> u32 {
    1
}

fn default_cross_ref_enabled() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct IpWorkspaceManifest {
    #[serde(default = "default_manifest_version")]
    version: u32,
    #[serde(default, alias = "project_name", alias = "name")]
    project_name: Option<String>,
    #[serde(default, alias = "novel_dir")]
    novel_dir: Option<String>,
    #[serde(default, alias = "game_dir")]
    game_dir: Option<String>,
    #[serde(default, alias = "doc_dir")]
    doc_dir: Option<String>,
    #[serde(default = "default_cross_ref_enabled", alias = "cross_ref_enabled")]
    cross_ref_enabled: bool,
    #[serde(default, alias = "updated_at")]
    updated_at: Option<String>,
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
    let stripped = trimmed.trim_end_matches(['/', '\\']);
    if stripped.is_empty() {
        return trimmed
            .chars()
            .next()
            .map(|c| c.to_string())
            .unwrap_or_default();
    }
    if stripped.len() == 2 && stripped.as_bytes()[1] == b':' {
        return format!("{stripped}\\");
    }
    stripped.to_string()
}

/// 规范化展示目录路径：存在时 `canonicalize()` 并剥离 Windows `\\?\` 前缀与多余尾部分隔符。
pub fn normalize_workspace_display_path(dir: &Path) -> String {
    if let Ok(canon) = dir.canonicalize() {
        let cleaned = strip_verbatim_prefix(&canon.to_string_lossy());
        return trim_trailing_separators(&cleaned);
    }
    trim_trailing_separators(&strip_verbatim_prefix(&dir.to_string_lossy()))
}

/// 生成 UTC ISO-8601 时间戳（例如 `2026-04-12T08:30:00Z`），零外部时间库依赖。
pub fn utc_now_iso8601() -> String {
    let total_secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let days = (total_secs / 86_400) as i64;
    let rem = total_secs % 86_400;
    let hour = rem / 3_600;
    let minute = (rem % 3_600) / 60;
    let second = rem % 60;

    // Howard Hinnant 公历日期换算（1970-01-01 为 0）
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + i64::from(m <= 2);

    format!("{year:04}-{m:02}-{d:02}T{hour:02}:{minute:02}:{second:02}Z")
}

fn infer_project_name(root_dir: &Path, override_name: Option<&str>) -> String {
    if let Some(name) = override_name.map(str::trim).filter(|s| !s.is_empty()) {
        return name.to_string();
    }
    root_dir
        .file_name()
        .and_then(|s| s.to_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| "KOKA-IP".to_string())
}

/// 在 `root_canon` 内安全解析清单中声明的子目录路径，严禁 `..` 跳转或逃逸出 `root_canon`。
fn resolve_manifest_subdir(
    root_canon: &Path,
    raw_value: Option<&str>,
    field_label: &str,
    create_if_missing: bool,
) -> Result<Option<String>, String> {
    let Some(raw) = raw_value.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(None);
    };
    let unified = raw.replace('\\', "/");

    let target: PathBuf = if unified == "." || unified == "./" {
        root_canon.to_path_buf()
    } else {
        let candidate = Path::new(&unified);
        if candidate.is_absolute() {
            // 仅当绝对路径实际位于 root_canon 内部时才兼容放行，否则一律拒绝越界路径。
            let canon = candidate.canonicalize().map_err(|_| {
                format!("项目包清单字段 `{field_label}` 指向不存在或越界的绝对路径: {raw}")
            })?;
            if !canon.starts_with(root_canon) {
                return Err(format!(
                    "项目包清单字段 `{field_label}` 越界，不允许指向项目包目录之外: {raw}"
                ));
            }
            canon
        } else {
            resolve_safe_relative(root_canon, &unified).map_err(|err| {
                format!("项目包清单字段 `{field_label}` 路径不安全（{raw}）: {err}")
            })?
        }
    };

    if create_if_missing && !target.exists() {
        fs::create_dir_all(&target)
            .map_err(|e| format!("创建项目包子目录 `{field_label}` 失败: {e}"))?;
    }

    if !target.exists() {
        return Ok(None);
    }

    let canon = target
        .canonicalize()
        .map_err(|e| format!("无法规范化子目录 `{field_label}`: {e}"))?;
    if !canon.starts_with(root_canon) {
        return Err(format!(
            "项目包清单字段 `{field_label}` 解析后越界（可能包含外部符号链接）: {raw}"
        ));
    }
    if !canon.is_dir() {
        return Err(format!(
            "项目包清单字段 `{field_label}` 指向的不是目录: {raw}"
        ));
    }

    Ok(Some(normalize_workspace_display_path(&canon)))
}

fn probe_existing_subdir(root_canon: &Path, candidates: &[&str]) -> Option<String> {
    for name in candidates {
        if let Ok(path) = resolve_safe_relative(root_canon, name) {
            if path.is_dir() {
                if let Ok(canon) = path.canonicalize() {
                    if canon.starts_with(root_canon) && canon.is_dir() {
                        return Some(normalize_workspace_display_path(&canon));
                    }
                }
            }
        }
    }
    None
}

/// 打开或初始化同 IP 项目包（`koka-workspace.json`）。
///
/// - 校验 `root_dir` 存在且为目录；
/// - 若 `root_dir/koka-workspace.json` 已存在：严格按安全相对路径校验并解析子目录映射（防 `../` 越界）；
/// - 若清单不存在且 `create_subdirs == true`：创建 `world-novel/`、`game-design/`、`docs-review/` 并原子写入标准 `koka-workspace.json`；
/// - 若清单不存在且 `create_subdirs == false`：自动探测目录内已存在的子目录映射并返回（不修改磁盘）。
pub fn open_or_init_ip_workspace(
    root_dir: &Path,
    project_name: Option<&str>,
    create_subdirs: bool,
) -> Result<IpWorkspaceBundle, String> {
    if !root_dir.exists() {
        return Err(format!("同 IP 项目包目录不存在: {}", root_dir.display()));
    }
    if !root_dir.is_dir() {
        return Err(format!(
            "指定路径不是有效目录: {}",
            root_dir.display()
        ));
    }

    let root_canon = root_dir
        .canonicalize()
        .map_err(|e| format!("无法规范化项目包根目录: {e}"))?;
    let root_display = normalize_workspace_display_path(&root_canon);
    let manifest_path = root_canon.join(IP_WORKSPACE_MANIFEST);

    if manifest_path.is_file() {
        let raw = fs::read_to_string(&manifest_path)
            .map_err(|e| format!("读取 {IP_WORKSPACE_MANIFEST} 失败: {e}"))?;
        let manifest: IpWorkspaceManifest = serde_json::from_str(&raw)
            .map_err(|e| format!("解析 {IP_WORKSPACE_MANIFEST} 失败: {e}"))?;

        let novel_dir = resolve_manifest_subdir(
            &root_canon,
            manifest.novel_dir.as_deref(),
            "novelDir",
            create_subdirs,
        )?;
        let game_dir = resolve_manifest_subdir(
            &root_canon,
            manifest.game_dir.as_deref(),
            "gameDir",
            create_subdirs,
        )?;
        let doc_dir = resolve_manifest_subdir(
            &root_canon,
            manifest.doc_dir.as_deref(),
            "docDir",
            create_subdirs,
        )?;

        let resolved_name = manifest
            .project_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned)
            .unwrap_or_else(|| infer_project_name(&root_canon, project_name));
        let updated_at = manifest
            .updated_at
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned)
            .unwrap_or_else(utc_now_iso8601);

        return Ok(IpWorkspaceBundle {
            root_dir: root_display,
            project_name: resolved_name,
            novel_dir,
            game_dir,
            doc_dir,
            cross_ref_enabled: manifest.cross_ref_enabled,
            updated_at,
        });
    }

    let resolved_name = infer_project_name(&root_canon, project_name);
    let now = utc_now_iso8601();

    if create_subdirs {
        let novel_path = root_canon.join(DEFAULT_NOVEL_SUBDIR);
        let game_path = root_canon.join(DEFAULT_GAME_SUBDIR);
        let doc_path = root_canon.join(DEFAULT_DOC_SUBDIR);

        fs::create_dir_all(&novel_path)
            .map_err(|e| format!("创建小说工作区子目录 {DEFAULT_NOVEL_SUBDIR} 失败: {e}"))?;
        fs::create_dir_all(&game_path)
            .map_err(|e| format!("创建游戏工作区子目录 {DEFAULT_GAME_SUBDIR} 失败: {e}"))?;
        fs::create_dir_all(&doc_path)
            .map_err(|e| format!("创建文档工作区子目录 {DEFAULT_DOC_SUBDIR} 失败: {e}"))?;

        let manifest = IpWorkspaceManifest {
            version: default_manifest_version(),
            project_name: Some(resolved_name.clone()),
            novel_dir: Some(DEFAULT_NOVEL_SUBDIR.to_string()),
            game_dir: Some(DEFAULT_GAME_SUBDIR.to_string()),
            doc_dir: Some(DEFAULT_DOC_SUBDIR.to_string()),
            cross_ref_enabled: true,
            updated_at: Some(now.clone()),
        };
        let json = serde_json::to_string_pretty(&manifest)
            .map_err(|e| format!("序列化 {IP_WORKSPACE_MANIFEST} 失败: {e}"))?;
        atomic_write_text(&manifest_path, &json)?;

        return Ok(IpWorkspaceBundle {
            root_dir: root_display,
            project_name: resolved_name,
            novel_dir: Some(normalize_workspace_display_path(&novel_path)),
            game_dir: Some(normalize_workspace_display_path(&game_path)),
            doc_dir: Some(normalize_workspace_display_path(&doc_path)),
            cross_ref_enabled: true,
            updated_at: now,
        });
    }

    let novel_dir = probe_existing_subdir(&root_canon, PROBE_NOVEL_CANDIDATES);
    let game_dir = probe_existing_subdir(&root_canon, PROBE_GAME_CANDIDATES);
    let doc_dir = probe_existing_subdir(&root_canon, PROBE_DOC_CANDIDATES);

    Ok(IpWorkspaceBundle {
        root_dir: root_display,
        project_name: resolved_name,
        novel_dir,
        game_dir,
        doc_dir,
        cross_ref_enabled: true,
        updated_at: now,
    })
}

/// 将项目包根目录及其已存在的子工作区目录全部登记至 `AuthorizedDirs` 白名单。
pub fn authorize_ip_workspace_dirs(auth: &AuthorizedDirs, bundle: &IpWorkspaceBundle) {
    let root = Path::new(&bundle.root_dir);
    if root.is_dir() {
        auth.authorize(root);
    }
    for sub in [&bundle.novel_dir, &bundle.game_dir, &bundle.doc_dir]
        .into_iter()
        .flatten()
    {
        let p = Path::new(sub);
        if p.is_dir() {
            auth.authorize(p);
        }
    }
}

/// 从应用配置目录读取已持久化的同 IP 项目包绑定（对应 `ip_workspace.json`）。
///
/// 若根目录已不存在则返回 `None`；若单个子目录已被删除则自动过滤为 `None`。
pub fn load_saved_ip_workspace(config_dir: &Path) -> Option<IpWorkspaceBundle> {
    let path = config_dir.join(IP_WORKSPACE_SETTINGS_FILE);
    let raw = fs::read_to_string(path).ok()?;
    let mut bundle: IpWorkspaceBundle = serde_json::from_str(&raw).ok()?;
    let root = Path::new(&bundle.root_dir);
    if !root.is_dir() {
        return None;
    }
    bundle.root_dir = normalize_workspace_display_path(root);
    bundle.novel_dir = bundle
        .novel_dir
        .filter(|d| Path::new(d).is_dir())
        .map(|d| normalize_workspace_display_path(Path::new(&d)));
    bundle.game_dir = bundle
        .game_dir
        .filter(|d| Path::new(d).is_dir())
        .map(|d| normalize_workspace_display_path(Path::new(&d)));
    bundle.doc_dir = bundle
        .doc_dir
        .filter(|d| Path::new(d).is_dir())
        .map(|d| normalize_workspace_display_path(Path::new(&d)));
    Some(bundle)
}

/// 原子持久化或清空同 IP 项目包绑定（传 `None` 时移除 `ip_workspace.json` 解绑）。
pub fn save_saved_ip_workspace(
    config_dir: &Path,
    bundle: Option<&IpWorkspaceBundle>,
) -> Result<(), String> {
    let path = config_dir.join(IP_WORKSPACE_SETTINGS_FILE);
    match bundle {
        Some(data) => {
            let json = serde_json::to_string_pretty(data)
                .map_err(|e| format!("序列化同 IP 项目包配置失败: {e}"))?;
            atomic_write_text(&path, &json)
        }
        None => {
            if path.exists() {
                fs::remove_file(&path)
                    .map_err(|e| format!("清理同 IP 项目包绑定配置失败: {e}"))?;
            }
            Ok(())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fs_guard::unix_ms_now;
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEST_SEQ: AtomicU64 = AtomicU64::new(0);

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "koka_ip_ws_test_{tag}_{}_{}_{}",
            std::process::id(),
            unix_ms_now(),
            TEST_SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn init_creates_standard_subdirs_and_manifest() {
        let root = temp_dir("init");
        let bundle = open_or_init_ip_workspace(&root, Some("星海编年史"), true).unwrap();

        assert_eq!(bundle.project_name, "星海编年史");
        assert!(bundle.cross_ref_enabled);
        assert!(!bundle.updated_at.is_empty());
        assert!(root.join(IP_WORKSPACE_MANIFEST).is_file());
        assert!(root.join("world-novel").is_dir());
        assert!(root.join("game-design").is_dir());
        assert!(root.join("docs-review").is_dir());

        assert!(bundle
            .novel_dir
            .as_deref()
            .is_some_and(|p| Path::new(p).ends_with("world-novel")));
        assert!(bundle
            .game_dir
            .as_deref()
            .is_some_and(|p| Path::new(p).ends_with("game-design")));
        assert!(bundle
            .doc_dir
            .as_deref()
            .is_some_and(|p| Path::new(p).ends_with("docs-review")));

        let manifest_text = fs::read_to_string(root.join(IP_WORKSPACE_MANIFEST)).unwrap();
        let val: serde_json::Value = serde_json::from_str(&manifest_text).unwrap();
        assert_eq!(val["projectName"], "星海编年史");
        assert_eq!(val["novelDir"], "world-novel");
        assert_eq!(val["gameDir"], "game-design");
        assert_eq!(val["docDir"], "docs-review");
        assert_eq!(val["crossRefEnabled"], true);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn reopen_manifest_is_lossless_and_supports_dot_relative_paths() {
        let root = temp_dir("reopen");
        fs::create_dir_all(root.join("world-novel")).unwrap();
        fs::create_dir_all(root.join("custom/game-design")).unwrap();
        fs::create_dir_all(root.join("docs-review")).unwrap();

        let manifest_json = r#"{
            "version": 1,
            "projectName": "暗潮纪元",
            "novelDir": "world-novel",
            "gameDir": "./custom/game-design",
            "docDir": "docs-review",
            "crossRefEnabled": false,
            "updatedAt": "2026-05-01T10:00:00Z"
        }"#;
        fs::write(root.join(IP_WORKSPACE_MANIFEST), manifest_json).unwrap();

        let bundle = open_or_init_ip_workspace(&root, Some("覆盖名不应生效"), false).unwrap();
        assert_eq!(bundle.project_name, "暗潮纪元");
        assert!(!bundle.cross_ref_enabled);
        assert_eq!(bundle.updated_at, "2026-05-01T10:00:00Z");
        assert!(bundle
            .novel_dir
            .as_deref()
            .is_some_and(|p| Path::new(p).ends_with("world-novel")));
        assert!(bundle
            .game_dir
            .as_deref()
            .is_some_and(|p| Path::new(p).ends_with("game-design")));
        assert!(bundle
            .doc_dir
            .as_deref()
            .is_some_and(|p| Path::new(p).ends_with("docs-review")));

        // 确认原始清单未被改写
        let after = fs::read_to_string(root.join(IP_WORKSPACE_MANIFEST)).unwrap();
        assert_eq!(after, manifest_json);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn rejects_parent_traversal_and_outside_paths_in_manifest() {
        let parent = temp_dir("escape_parent");
        let root = parent.join("bundle");
        let outside = parent.join("outside_secret");
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&outside).unwrap();

        let bad_relative = r#"{
            "projectName": "恶意包",
            "novelDir": "../outside_secret",
            "gameDir": "game-design"
        }"#;
        fs::write(root.join(IP_WORKSPACE_MANIFEST), bad_relative).unwrap();
        let err = open_or_init_ip_workspace(&root, None, false).unwrap_err();
        assert!(
            err.contains("不安全") || err.contains("非法路径跳转"),
            "unexpected error: {err}"
        );

        let bad_abs = serde_json::json!({
            "projectName": "外部绝对路径",
            "docDir": outside.to_string_lossy().to_string()
        });
        fs::write(
            root.join(IP_WORKSPACE_MANIFEST),
            serde_json::to_string_pretty(&bad_abs).unwrap(),
        )
        .unwrap();
        let abs_err = open_or_init_ip_workspace(&root, None, false).unwrap_err();
        assert!(
            abs_err.contains("越界"),
            "unexpected abs error: {abs_err}"
        );

        let _ = fs::remove_dir_all(&parent);
    }

    #[test]
    fn probe_existing_subdirs_without_creating_manifest() {
        let root = temp_dir("probe_only");
        fs::create_dir_all(root.join("world-novel")).unwrap();
        fs::create_dir_all(root.join("docs")).unwrap();

        let bundle = open_or_init_ip_workspace(&root, None, false).unwrap();
        assert!(!root.join(IP_WORKSPACE_MANIFEST).exists());
        assert!(bundle.novel_dir.is_some());
        assert!(bundle.game_dir.is_none());
        assert!(bundle
            .doc_dir
            .as_deref()
            .is_some_and(|p| Path::new(p).ends_with("docs")));

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn settings_persistence_and_clear_roundtrip() {
        let cfg = temp_dir("cfg");
        let root = temp_dir("saved_bundle");
        let bundle = open_or_init_ip_workspace(&root, Some("持久测试IP"), true).unwrap();

        assert!(load_saved_ip_workspace(&cfg).is_none());

        save_saved_ip_workspace(&cfg, Some(&bundle)).unwrap();
        let loaded = load_saved_ip_workspace(&cfg).expect("应读取到已保存的项目包");
        assert_eq!(loaded.project_name, "持久测试IP");
        assert_eq!(loaded.root_dir, bundle.root_dir);
        assert_eq!(loaded.novel_dir, bundle.novel_dir);
        assert_eq!(loaded.game_dir, bundle.game_dir);
        assert_eq!(loaded.doc_dir, bundle.doc_dir);

        // 清空解绑
        save_saved_ip_workspace(&cfg, None).unwrap();
        assert!(load_saved_ip_workspace(&cfg).is_none());
        // 幂等再次清空不报错
        save_saved_ip_workspace(&cfg, None).unwrap();

        let _ = fs::remove_dir_all(&cfg);
        let _ = fs::remove_dir_all(&root);
    }
}
