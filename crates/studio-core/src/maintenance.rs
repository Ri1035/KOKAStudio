use crate::fs_guard::{atomic_write_bytes, resolve_safe_relative, unix_ms_now};
use regex::Regex;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::OnceLock;
use studio_protocol::{
    BackupCreateRequest, BackupDiffStats, BackupEntryInfo, BackupFileDigest, BackupManifest,
    BackupRestoreRequest, BackupRestoreResult, CleanOrphansRequest, CleanOrphansResult,
    HealthAuditReport, HealthAuditRequest, HealthIssue, WorkspaceAuditSummary, WorkspaceId,
};
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

pub const BACKUP_MANIFEST_ENTRY: &str = "koka-backup-manifest.json";
pub const BACKUP_FILES_PREFIX: &str = "files/";
pub const AUDIT_TRASH_DIR_NAME: &str = ".koka_trash_audit";
pub const DEFAULT_BACKUPS_SUBDIR: &str = ".koka_backups";

const SKIP_DIR_NAMES: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "dist",
    AUDIT_TRASH_DIR_NAME,
    DEFAULT_BACKUPS_SUBDIR,
];

const RECLAIMABLE_DIR_SEGMENTS: &[&str] = &["assets", "附件", "images"];

fn md_image_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r#"!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)"#).unwrap())
}

fn html_img_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r#"(?i)<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']"#).unwrap())
}

fn typst_image_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r#"#image\(\s*"([^"]+)"\s*(?:,|\))"#).unwrap())
}

fn wikilink_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r#"\[\[([^\[\]\r\n]+)\]\]"#).unwrap())
}

fn fenced_code_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?s)```.*?```").unwrap())
}

fn inline_code_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"`[^`\r\n]+`").unwrap())
}

fn asset_inline_ref_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r#"(?:assets|附件|images)/[^\s"'()<>\]\\]+"#).unwrap())
}

fn should_skip_dir_name(name: &str) -> bool {
    SKIP_DIR_NAMES
        .iter()
        .any(|skip| skip.eq_ignore_ascii_case(name))
}

fn normalize_rel_slashes(path: &Path) -> String {
    path.to_string_lossy()
        .replace('\\', "/")
        .trim_start_matches("./")
        .trim_start_matches('/')
        .to_string()
}

fn normalize_lookup_key(rel: &str) -> String {
    rel.replace('\\', "/")
        .trim_start_matches("./")
        .trim_start_matches('/')
        .to_lowercase()
}

fn is_external_or_virtual_href(raw: &str) -> bool {
    let lower = raw.trim().to_ascii_lowercase();
    lower.is_empty()
        || lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("data:")
        || lower.starts_with("mailto:")
        || lower.starts_with("tel:")
        || lower.starts_with("blob:")
        || lower.starts_with("asset://")
        || lower.starts_with("tauri://")
        || lower.starts_with('#')
}

fn strip_query_and_decode(raw: &str) -> String {
    let base = raw
        .trim()
        .trim_matches(|c| c == '<' || c == '>' || c == '"' || c == '\'')
        .split(['?', '#'])
        .next()
        .unwrap_or("")
        .trim();
    percent_decode_utf8(base)
}

fn percent_decode_utf8(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let h1 = (bytes[i + 1] as char).to_digit(16);
            let h2 = (bytes[i + 2] as char).to_digit(16);
            if let (Some(a), Some(b)) = (h1, h2) {
                out.push(((a << 4) | b) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8(out).unwrap_or_else(|_| input.to_string())
}

fn canonicalize_relative_join(base_rel_dir: &str, target: &str) -> Option<String> {
    let cleaned = target.replace('\\', "/");
    if cleaned.starts_with('/') || (cleaned.len() >= 2 && cleaned.as_bytes()[1] == b':') {
        return None;
    }
    let mut parts: Vec<&str> = Vec::new();
    if !base_rel_dir.is_empty() {
        for seg in base_rel_dir.split('/').filter(|s| !s.is_empty() && *s != ".") {
            parts.push(seg);
        }
    }
    for seg in cleaned.split('/') {
        match seg {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            normal => parts.push(normal),
        }
    }
    if parts.is_empty() {
        None
    } else {
        Some(parts.join("/"))
    }
}

fn is_inside_reclaimable_dir(rel_path: &str) -> bool {
    let normalized = rel_path.replace('\\', "/");
    let segments: Vec<&str> = normalized.split('/').filter(|s| !s.is_empty()).collect();
    if segments.len() < 2 {
        return false;
    }
    segments[..segments.len() - 1].iter().any(|seg| {
        RECLAIMABLE_DIR_SEGMENTS
            .iter()
            .any(|allowed| allowed.eq_ignore_ascii_case(seg))
    })
}

fn sha256_hex_of_bytes(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(digest.len() * 2);
    for b in digest {
        hex.push_str(&format!("{b:02x}"));
    }
    hex
}

fn collect_walk_files(root: &Path) -> Vec<(String, PathBuf, u64)> {
    let mut out = Vec::new();
    if !root.is_dir() {
        return out;
    }
    let walker = WalkDir::new(root)
        .follow_links(false)
        .into_iter()
        .filter_entry(|entry| {
            if entry.depth() == 0 {
                return true;
            }
            if entry.file_type().is_dir() {
                let name = entry.file_name().to_string_lossy();
                return !should_skip_dir_name(&name);
            }
            true
        });

    for entry in walker.flatten() {
        if !entry.file_type().is_file() {
            continue;
        }
        if let Ok(rel) = entry.path().strip_prefix(root) {
            let rel_str = normalize_rel_slashes(rel);
            if rel_str.is_empty() {
                continue;
            }
            let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
            out.push((rel_str, entry.into_path(), size));
        }
    }
    out.sort_by(|a, b| a.0.cmp(&b.0));
    out
}

fn validate_local_dir_no_parent_traversal(raw: &str) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("目录路径不能为空".to_string());
    }
    let path = PathBuf::from(trimmed);
    if path
        .components()
        .any(|c| matches!(c, Component::ParentDir))
    {
        return Err(format!("不允许包含 .. 路径跳转: {trimmed}"));
    }
    Ok(path)
}

// ==================== 1. 游戏构建巡检 ====================

fn audit_single_game_project(
    project_dir: &Path,
    prefix: &str,
    issues: &mut Vec<HealthIssue>,
) {
    let join_prefix = |rel: &str| -> String {
        if prefix.is_empty() {
            rel.to_string()
        } else {
            format!("{prefix}/{rel}")
        }
    };

    let project_json_path = project_dir.join("project.json");
    if !project_json_path.is_file() {
        return;
    }
    let raw = match fs::read_to_string(&project_json_path) {
        Ok(s) => s,
        Err(e) => {
            issues.push(HealthIssue {
                id: format!("game:read_err:{}", join_prefix("project.json")),
                workspace: WorkspaceId::Game,
                category: "invalid_json".to_string(),
                severity: "error".to_string(),
                title: "无法读取游戏项目文件".to_string(),
                detail: format!("读取 {} 失败：{e}", join_prefix("project.json")),
                rel_path: Some(join_prefix("project.json")),
                source_path: Some(join_prefix("project.json")),
                size_bytes: None,
                reclaimable: false,
            });
            return;
        }
    };

    let val: Value = match serde_json::from_str(&raw) {
        Ok(v) => v,
        Err(e) => {
            issues.push(HealthIssue {
                id: format!("game:json_err:{}", join_prefix("project.json")),
                workspace: WorkspaceId::Game,
                category: "invalid_json".to_string(),
                severity: "error".to_string(),
                title: "project.json 格式损坏".to_string(),
                detail: format!("{} 解析 JSON 失败：{e}", join_prefix("project.json")),
                rel_path: Some(join_prefix("project.json")),
                source_path: Some(join_prefix("project.json")),
                size_bytes: None,
                reclaimable: false,
            });
            return;
        }
    };

    let canvases = val
        .get("canvases")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let mut canvas_ids: HashSet<String> = HashSet::new();
    let mut canvas_nodes: HashMap<String, HashSet<String>> = HashMap::new();
    for canvas in &canvases {
        if let Some(cid) = canvas.get("id").and_then(|v| v.as_str()) {
            canvas_ids.insert(cid.to_string());
            let mut node_set = HashSet::new();
            if let Some(nodes) = canvas.get("nodes").and_then(|v| v.as_array()) {
                for node in nodes {
                    if let Some(nid) = node.get("id").and_then(|v| v.as_str()) {
                        node_set.insert(nid.to_string());
                    }
                }
            }
            canvas_nodes.insert(cid.to_string(), node_set);
        }
    }

    let mut referenced_assets: HashSet<String> = HashSet::new();
    for cap in asset_inline_ref_regex().find_iter(&raw) {
        referenced_assets.insert(normalize_lookup_key(cap.as_str()));
    }

    for canvas in &canvases {
        let canvas_name = canvas
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("未命名画布");
        let Some(nodes) = canvas.get("nodes").and_then(|v| v.as_array()) else {
            continue;
        };
        for node in nodes {
            let node_id = node
                .get("id")
                .and_then(|v| v.as_str())
                .unwrap_or("unknown");
            let Some(data) = node.get("data") else {
                continue;
            };
            let node_title = data
                .get("title")
                .and_then(|v| v.as_str())
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(node_id);

            // 检查跨画布传送门指向（优先读取标准 GameNodeData.portalTarget，同时兼容旧字段）
            let portal_canvas = data
                .get("portalTarget")
                .and_then(|v| v.get("canvasId"))
                .or_else(|| data.get("portalTargetCanvasId"))
                .or_else(|| data.get("targetCanvasId"))
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| !s.is_empty());
            let portal_node = data
                .get("portalTarget")
                .and_then(|v| v.get("nodeId"))
                .or_else(|| data.get("portalTargetNodeId"))
                .or_else(|| data.get("targetNodeId"))
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| !s.is_empty());
            if let Some(target_cid) = portal_canvas {
                if !canvas_ids.contains(target_cid) {
                    issues.push(HealthIssue {
                        id: format!("game:portal:{}:{}:{}", join_prefix("project.json"), node_id, target_cid),
                        workspace: WorkspaceId::Game,
                        category: "broken_portal".to_string(),
                        severity: "warning".to_string(),
                        title: format!("失效画布传送门：{node_title}"),
                        detail: format!(
                            "画布「{canvas_name}」中的节点「{node_title}」指向不存在的目标画布 ID：{target_cid}"
                        ),
                        rel_path: None,
                        source_path: Some(join_prefix("project.json")),
                        size_bytes: None,
                        reclaimable: false,
                    });
                } else if let Some(target_nid) = portal_node {
                    let exists = canvas_nodes
                        .get(target_cid)
                        .map(|set| set.contains(target_nid))
                        .unwrap_or(false);
                    if !exists {
                        issues.push(HealthIssue {
                            id: format!(
                                "game:portal_node:{}:{}:{}",
                                join_prefix("project.json"),
                                node_id,
                                target_nid
                            ),
                            workspace: WorkspaceId::Game,
                            category: "broken_portal".to_string(),
                            severity: "warning".to_string(),
                            title: format!("失效传送门目标节点：{node_title}"),
                            detail: format!(
                                "画布「{canvas_name}」节点「{node_title}」指向的节点 ID「{target_nid}」在目标画布中不存在"
                            ),
                            rel_path: None,
                            source_path: Some(join_prefix("project.json")),
                            size_bytes: None,
                            reclaimable: false,
                        });
                    }
                }
            }

            // 检查节点内容块：图片块与外部引擎数据表（优先读取标准 ContentBlock.kind，同时兼容旧字段 type）
            if let Some(blocks) = data.get("blocks").and_then(|v| v.as_array()) {
                for (idx, block) in blocks.iter().enumerate() {
                    let btype = block
                        .get("kind")
                        .or_else(|| block.get("type"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    if btype == "image" {
                        let candidate = block
                            .get("assetPath")
                            .or_else(|| block.get("src"))
                            .and_then(|v| v.as_str())
                            .map(str::trim)
                            .unwrap_or("");
                        if !candidate.is_empty() && !is_external_or_virtual_href(candidate) {
                            let decoded = strip_query_and_decode(candidate);
                            let rel_norm = decoded.replace('\\', "/");
                            referenced_assets.insert(normalize_lookup_key(&rel_norm));
                            let target_path = if Path::new(&decoded).is_absolute() {
                                PathBuf::from(&decoded)
                            } else {
                                project_dir.join(&decoded)
                            };
                            if !target_path.is_file() {
                                issues.push(HealthIssue {
                                    id: format!(
                                        "game:missing_img:{}:{}:{}:{}",
                                        join_prefix("project.json"),
                                        node_id,
                                        idx,
                                        rel_norm
                                    ),
                                    workspace: WorkspaceId::Game,
                                    category: "missing_image".to_string(),
                                    severity: "warning".to_string(),
                                    title: format!("缺失节点配图：{node_title}"),
                                    detail: format!(
                                        "画布「{canvas_name}」节点「{node_title}」引用的本地图片不存在：{rel_norm}"
                                    ),
                                    rel_path: Some(join_prefix(&rel_norm)),
                                    source_path: Some(join_prefix("project.json")),
                                    size_bytes: None,
                                    reclaimable: false,
                                });
                            }
                        }
                    } else if btype == "table" || btype == "data_table" {
                        let binding = block
                            .get("fileBinding")
                            .and_then(|v| v.get("filePath"))
                            .or_else(|| {
                                block
                                    .get("engineSync")
                                    .and_then(|v| v.get("filePath").or_else(|| v.get("bindingPath")))
                            })
                            .or_else(|| block.get("externalFile").and_then(|v| v.get("path")))
                            .or_else(|| block.get("externalFilePath"))
                            .or_else(|| block.get("bindingPath"))
                            .and_then(|v| v.as_str())
                            .map(str::trim)
                            .unwrap_or("");
                        if !binding.is_empty() {
                            let target_path = if Path::new(binding).is_absolute() {
                                PathBuf::from(binding)
                            } else {
                                project_dir.join(binding)
                            };
                            if !target_path.is_file() {
                                issues.push(HealthIssue {
                                    id: format!(
                                        "game:missing_table:{}:{}:{}:{}",
                                        join_prefix("project.json"),
                                        node_id,
                                        idx,
                                        binding
                                    ),
                                    workspace: WorkspaceId::Game,
                                    category: "missing_table".to_string(),
                                    severity: "warning".to_string(),
                                    title: format!("失效外部引擎数据表：{node_title}"),
                                    detail: format!(
                                        "画布「{canvas_name}」节点「{node_title}」绑定的外部表文件不存在：{binding}"
                                    ),
                                    rel_path: Some(binding.replace('\\', "/")),
                                    source_path: Some(join_prefix("project.json")),
                                    size_bytes: None,
                                    reclaimable: false,
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    // 扫描 assets/ 目录下未被任何节点或文本引用的孤立附件
    let assets_dir = project_dir.join("assets");
    if assets_dir.is_dir() {
        for (rel_in_assets, _full, size) in collect_walk_files(&assets_dir) {
            let local_rel = format!("assets/{rel_in_assets}");
            let key = normalize_lookup_key(&local_rel);
            let name_only = Path::new(&rel_in_assets)
                .file_name()
                .and_then(|n| n.to_str())
                .map(|s| s.to_lowercase());
            let is_referenced = referenced_assets.contains(&key)
                || name_only
                    .as_deref()
                    .map(|fname| raw.to_lowercase().contains(fname))
                    .unwrap_or(false);
            if !is_referenced {
                let full_rel = join_prefix(&local_rel);
                issues.push(HealthIssue {
                    id: format!("game:orphan:{full_rel}"),
                    workspace: WorkspaceId::Game,
                    category: "orphan_asset".to_string(),
                    severity: "info".to_string(),
                    title: format!("孤立附件：{local_rel}"),
                    detail: format!(
                        "{full_rel} 位于 assets/ 目录中但未被 project.json 任何节点引用，可安全移入回收区"
                    ),
                    rel_path: Some(full_rel),
                    source_path: None,
                    size_bytes: Some(size),
                    reclaimable: true,
                });
            }
        }
    }
}

fn audit_game_workspace(root_opt: Option<&str>) -> (WorkspaceAuditSummary, Vec<HealthIssue>) {
    let Some(root_str) = root_opt.map(str::trim).filter(|s| !s.is_empty()) else {
        return (
            WorkspaceAuditSummary {
                workspace: WorkspaceId::Game,
                root_dir: None,
                scanned: false,
                file_count: 0,
                total_bytes: 0,
                issue_count: 0,
                reclaimable_count: 0,
                reclaimable_bytes: 0,
            },
            Vec::new(),
        );
    };
    let root = PathBuf::from(root_str);
    if !root.is_dir() {
        return (
            WorkspaceAuditSummary {
                workspace: WorkspaceId::Game,
                root_dir: Some(root_str.to_string()),
                scanned: false,
                file_count: 0,
                total_bytes: 0,
                issue_count: 0,
                reclaimable_count: 0,
                reclaimable_bytes: 0,
            },
            Vec::new(),
        );
    }

    let all_files = collect_walk_files(&root);
    let total_bytes: u64 = all_files.iter().map(|(_, _, sz)| *sz).sum();
    let mut issues = Vec::new();

    if root.join("project.json").is_file() {
        audit_single_game_project(&root, "", &mut issues);
    } else if let Ok(entries) = fs::read_dir(&root) {
        let mut sub_dirs: Vec<PathBuf> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.is_dir() && p.join("project.json").is_file())
            .collect();
        sub_dirs.sort();
        for sub in sub_dirs {
            let sub_name = sub
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or_default()
                .to_string();
            if !sub_name.is_empty() && !should_skip_dir_name(&sub_name) {
                audit_single_game_project(&sub, &sub_name, &mut issues);
            }
        }
    }

    let summary = build_workspace_summary(
        WorkspaceId::Game,
        Some(root_str.to_string()),
        true,
        all_files.len(),
        total_bytes,
        &issues,
    );
    (summary, issues)
}

// ==================== 2. 文档批注巡检 ====================

fn extract_doc_image_targets(content: &str, is_typst: bool) -> Vec<String> {
    let mut targets = Vec::new();
    let stripped = fenced_code_regex().replace_all(content, "");
    if is_typst {
        for cap in typst_image_regex().captures_iter(&stripped) {
            if let Some(m) = cap.get(1) {
                targets.push(m.as_str().to_string());
            }
        }
    } else {
        for cap in md_image_regex().captures_iter(&stripped) {
            if let Some(m) = cap.get(1) {
                targets.push(m.as_str().to_string());
            }
        }
        for cap in html_img_regex().captures_iter(&stripped) {
            if let Some(m) = cap.get(1) {
                targets.push(m.as_str().to_string());
            }
        }
    }
    targets
}

fn audit_doc_workspace(root_opt: Option<&str>) -> (WorkspaceAuditSummary, Vec<HealthIssue>) {
    let Some(root_str) = root_opt.map(str::trim).filter(|s| !s.is_empty()) else {
        return (
            WorkspaceAuditSummary {
                workspace: WorkspaceId::Doc,
                root_dir: None,
                scanned: false,
                file_count: 0,
                total_bytes: 0,
                issue_count: 0,
                reclaimable_count: 0,
                reclaimable_bytes: 0,
            },
            Vec::new(),
        );
    };
    let root = PathBuf::from(root_str);
    if !root.is_dir() {
        return (
            WorkspaceAuditSummary {
                workspace: WorkspaceId::Doc,
                root_dir: Some(root_str.to_string()),
                scanned: false,
                file_count: 0,
                total_bytes: 0,
                issue_count: 0,
                reclaimable_count: 0,
                reclaimable_bytes: 0,
            },
            Vec::new(),
        );
    }

    let all_files = collect_walk_files(&root);
    let total_bytes: u64 = all_files.iter().map(|(_, _, sz)| *sz).sum();
    let mut file_lookup: HashMap<String, String> = HashMap::new();
    for (rel, _, _) in &all_files {
        file_lookup.insert(normalize_lookup_key(rel), rel.clone());
    }

    let mut referenced_keys: HashSet<String> = HashSet::new();
    let mut issues = Vec::new();
    let mut seen_missing: HashSet<String> = HashSet::new();

    for (rel, full_path, _) in &all_files {
        let ext = full_path
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase());
        let is_typst = matches!(ext.as_deref(), Some("typ"));
        let is_md = matches!(ext.as_deref(), Some("md" | "markdown"));
        if !is_md && !is_typst {
            continue;
        }
        let Ok(content) = fs::read_to_string(full_path) else {
            continue;
        };
        let doc_parent_rel = Path::new(rel)
            .parent()
            .map(normalize_rel_slashes)
            .unwrap_or_default();

        for raw_target in extract_doc_image_targets(&content, is_typst) {
            if is_external_or_virtual_href(&raw_target) {
                continue;
            }
            let decoded = strip_query_and_decode(&raw_target);
            if decoded.is_empty() {
                continue;
            }
            // 先按文档相对目录解析，再回退按文档根目录解析
            let rel_from_doc = canonicalize_relative_join(&doc_parent_rel, &decoded);
            let rel_from_root = canonicalize_relative_join("", &decoded);

            let matched_key = rel_from_doc
                .as_deref()
                .map(normalize_lookup_key)
                .filter(|k| file_lookup.contains_key(k))
                .or_else(|| {
                    rel_from_root
                        .as_deref()
                        .map(normalize_lookup_key)
                        .filter(|k| file_lookup.contains_key(k))
                });

            if let Some(key) = matched_key {
                referenced_keys.insert(key);
            } else {
                let display_target = rel_from_doc
                    .or(rel_from_root)
                    .unwrap_or_else(|| decoded.replace('\\', "/"));
                let dedup_key = format!("{rel}::{display_target}");
                if seen_missing.insert(dedup_key) {
                    issues.push(HealthIssue {
                        id: format!("doc:missing_img:{rel}:{display_target}"),
                        workspace: WorkspaceId::Doc,
                        category: "missing_image".to_string(),
                        severity: "warning".to_string(),
                        title: format!("文档图片失效：{display_target}"),
                        detail: format!(
                            "文档 {rel} 中引用的本地图片「{decoded}」未找到，请检查路径或重新插入图片"
                        ),
                        rel_path: Some(display_target),
                        source_path: Some(rel.clone()),
                        size_bytes: None,
                        reclaimable: false,
                    });
                }
            }
        }
    }

    for (rel, _, size) in &all_files {
        if !is_inside_reclaimable_dir(rel) {
            continue;
        }
        let key = normalize_lookup_key(rel);
        if !referenced_keys.contains(&key) {
            issues.push(HealthIssue {
                id: format!("doc:orphan:{rel}"),
                workspace: WorkspaceId::Doc,
                category: "orphan_asset".to_string(),
                severity: "info".to_string(),
                title: format!("孤立文档附件：{rel}"),
                detail: format!(
                    "{rel} 未被任何 Markdown 或 Typst 文档引用，可安全移入回收区释放空间"
                ),
                rel_path: Some(rel.clone()),
                source_path: None,
                size_bytes: Some(*size),
                reclaimable: true,
            });
        }
    }

    let summary = build_workspace_summary(
        WorkspaceId::Doc,
        Some(root_str.to_string()),
        true,
        all_files.len(),
        total_bytes,
        &issues,
    );
    (summary, issues)
}

// ==================== 3. 小说创作巡检 ====================

fn parse_frontmatter_names_and_assets(content: &str) -> (Vec<String>, Vec<String>) {
    let mut names = Vec::new();
    let mut assets = Vec::new();
    let trimmed = content.trim_start_matches('\u{feff}');
    if !trimmed.starts_with("---") {
        return (names, assets);
    }
    let mut lines = trimmed.lines();
    let _first = lines.next();
    let mut current_list_key: Option<String> = None;

    for line in lines {
        let line_trim = line.trim();
        if line_trim == "---" {
            break;
        }
        if line_trim.is_empty() || line_trim.starts_with('#') {
            continue;
        }
        let is_indented = line.starts_with(' ') || line.starts_with('\t');

        if is_indented {
            // 处理多行 YAML 列表项（如 aliases / gallery / avatars）
            if let Some(active_key) = current_list_key.as_deref() {
                if let Some(rest) = line_trim.strip_prefix('-') {
                    let item = rest.trim();
                    if active_key == "aliases" {
                        let alias = item.trim_matches(|c| c == '"' || c == '\'').trim();
                        if !alias.is_empty() {
                            names.push(alias.to_string());
                        }
                        continue;
                    }
                    if matches!(active_key, "gallery" | "avatars" | "images") {
                        if let Some((ik, iv)) = item.split_once(':') {
                            let ik_lower = ik.trim().to_ascii_lowercase();
                            let iv_clean = iv.trim().trim_matches(|c| c == '"' || c == '\'').trim();
                            if matches!(ik_lower.as_str(), "url" | "src" | "path" | "image" | "file")
                                && !iv_clean.is_empty()
                                && !is_external_or_virtual_href(iv_clean)
                            {
                                assets.push(iv_clean.to_string());
                            }
                        } else {
                            let clean = item.trim_matches(|c| c == '"' || c == '\'').trim();
                            if !clean.is_empty() && !is_external_or_virtual_href(clean) {
                                assets.push(clean.to_string());
                            }
                        }
                        continue;
                    }
                } else if matches!(active_key, "gallery" | "avatars" | "images") {
                    if let Some((ik, iv)) = line_trim.split_once(':') {
                        let ik_lower = ik.trim().to_ascii_lowercase();
                        let iv_clean = iv.trim().trim_matches(|c| c == '"' || c == '\'').trim();
                        if matches!(ik_lower.as_str(), "url" | "src" | "path" | "image" | "file")
                            && !iv_clean.is_empty()
                            && !is_external_or_virtual_href(iv_clean)
                        {
                            assets.push(iv_clean.to_string());
                        }
                    }
                    continue;
                }
            }
            // 兜底提取任意嵌套行中的本地附件路径（如 gallery / avatars / custom blocks）
            for m in asset_inline_ref_regex().find_iter(line_trim) {
                let raw = m.as_str().trim_matches(|c| c == '"' || c == '\'');
                if !is_external_or_virtual_href(raw) {
                    assets.push(raw.to_string());
                }
            }
            continue;
        }

        let Some((k, v)) = line.split_once(':') else {
            current_list_key = None;
            continue;
        };
        let key = k.trim().to_ascii_lowercase();
        let val = v.trim().trim_matches(|c| c == '"' || c == '\'').trim();
        if val.is_empty() {
            current_list_key = Some(key);
            continue;
        }
        current_list_key = None;
        match key.as_str() {
            "name" | "title" | "id" => names.push(val.to_string()),
            "aliases" => {
                let inner = val.trim_matches(|c| c == '[' || c == ']');
                for part in inner.split([',', '，']) {
                    let alias = part.trim().trim_matches(|c| c == '"' || c == '\'').trim();
                    if !alias.is_empty() {
                        names.push(alias.to_string());
                    }
                }
            }
            "avatar"
            | "cover"
            | "image"
            | "header"
            | "header_image"
            | "flag"
            | "emblem"
            | "mapimage"
            | "map_image"
            | "bg"
            | "bg_image"
            | "portrait"
            | "banner"
                if !is_external_or_virtual_href(val) =>
            {
                assets.push(val.to_string());
            }
            _ => {}
        }
    }
    (names, assets)
}

fn audit_single_novel_vault(vault_dir: &Path, prefix: &str, issues: &mut Vec<HealthIssue>) {
    let join_prefix = |rel: &str| -> String {
        if prefix.is_empty() {
            rel.to_string()
        } else {
            format!("{prefix}/{rel}")
        }
    };

    let vault_files = collect_walk_files(vault_dir);
    let mut file_lookup: HashMap<String, String> = HashMap::new();
    let mut known_targets: HashSet<String> = HashSet::new();

    for (rel, full_path, _) in &vault_files {
        file_lookup.insert(normalize_lookup_key(rel), rel.clone());
        let is_md = full_path
            .extension()
            .and_then(|s| s.to_str())
            .map(|e| e.eq_ignore_ascii_case("md"))
            .unwrap_or(false);
        if is_md {
            if let Some(stem) = full_path.file_stem().and_then(|s| s.to_str()) {
                known_targets.insert(stem.trim().to_lowercase());
            }
            let rel_no_ext = rel.strip_suffix(".md").unwrap_or(rel);
            known_targets.insert(rel_no_ext.to_lowercase());
            if let Ok(content) = fs::read_to_string(full_path) {
                let (names, _) = parse_frontmatter_names_and_assets(&content);
                for n in names {
                    known_targets.insert(n.to_lowercase());
                }
            }
        }
    }

    let mut referenced_assets: HashSet<String> = HashSet::new();
    let mut referenced_filenames: HashSet<String> = HashSet::new();
    let mut seen_broken_links: HashSet<String> = HashSet::new();
    let mut seen_missing_imgs: HashSet<String> = HashSet::new();

    for (rel, full_path, _) in &vault_files {
        let ext = full_path
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase());
        if matches!(ext.as_deref(), Some("json" | "jsonl")) {
            if let Ok(raw) = fs::read_to_string(full_path) {
                for m in asset_inline_ref_regex().find_iter(&raw) {
                    let norm = normalize_lookup_key(m.as_str());
                    referenced_assets.insert(norm);
                    if let Some(fname) = Path::new(m.as_str()).file_name().and_then(|n| n.to_str()) {
                        referenced_filenames.insert(fname.to_lowercase());
                    }
                }
            }
            continue;
        }
        if !matches!(ext.as_deref(), Some("md" | "markdown")) {
            continue;
        }
        let Ok(content) = fs::read_to_string(full_path) else {
            continue;
        };
        let doc_parent_rel = Path::new(rel)
            .parent()
            .map(normalize_rel_slashes)
            .unwrap_or_default();

        // 1) Frontmatter 与正文图片/附件引用
        let (_, mut asset_refs) = parse_frontmatter_names_and_assets(&content);
        asset_refs.extend(extract_doc_image_targets(&content, false));

        for raw_target in asset_refs {
            if is_external_or_virtual_href(&raw_target) {
                continue;
            }
            let decoded = strip_query_and_decode(&raw_target);
            if decoded.is_empty() {
                continue;
            }
            let rel_from_doc = canonicalize_relative_join(&doc_parent_rel, &decoded);
            let rel_from_root = canonicalize_relative_join("", &decoded);
            let matched = rel_from_doc
                .as_deref()
                .map(normalize_lookup_key)
                .filter(|k| file_lookup.contains_key(k))
                .or_else(|| {
                    rel_from_root
                        .as_deref()
                        .map(normalize_lookup_key)
                        .filter(|k| file_lookup.contains_key(k))
                });
            if let Some(key) = matched {
                referenced_assets.insert(key);
            } else {
                let display = rel_from_root
                    .or(rel_from_doc)
                    .unwrap_or_else(|| decoded.replace('\\', "/"));
                let dedup = format!("{rel}::{display}");
                if seen_missing_imgs.insert(dedup) {
                    issues.push(HealthIssue {
                        id: format!("novel:missing_img:{}:{}", join_prefix(rel), display),
                        workspace: WorkspaceId::Novel,
                        category: "missing_image".to_string(),
                        severity: "warning".to_string(),
                        title: format!("缺失小说附件：{display}"),
                        detail: format!(
                            "文稿 {} 引用的本地附件「{decoded}」不存在",
                            join_prefix(rel)
                        ),
                        rel_path: Some(join_prefix(&display)),
                        source_path: Some(join_prefix(rel)),
                        size_bytes: None,
                        reclaimable: false,
                    });
                }
            }
        }

        // 2) 检查正文中的 [[双向链接]] 是否断链
        let no_fence = fenced_code_regex().replace_all(&content, "");
        let no_code = inline_code_regex().replace_all(&no_fence, "");
        for cap in wikilink_regex().captures_iter(&no_code) {
            let raw_inner = cap.get(1).map(|m| m.as_str()).unwrap_or("").trim();
            let target_part = raw_inner
                .split('|')
                .next()
                .unwrap_or("")
                .split('#')
                .next()
                .unwrap_or("")
                .trim();
            if target_part.is_empty() {
                continue;
            }
            let lower = target_part.to_lowercase();
            let tail_name = target_part
                .rsplit('/')
                .next()
                .unwrap_or(target_part)
                .to_lowercase();
            if !known_targets.contains(&lower) && !known_targets.contains(&tail_name) {
                let dedup = format!("{rel}::{lower}");
                if seen_broken_links.insert(dedup) {
                    issues.push(HealthIssue {
                        id: format!("novel:wikilink:{}:{target_part}", join_prefix(rel)),
                        workspace: WorkspaceId::Novel,
                        category: "broken_wikilink".to_string(),
                        severity: "warning".to_string(),
                        title: format!("未命中双链：[[{target_part}]]"),
                        detail: format!(
                            "文稿 {} 中引用了 [[{target_part}]]，但创作库中未找到同名角色、事件、设定或章节",
                            join_prefix(rel)
                        ),
                        rel_path: None,
                        source_path: Some(join_prefix(rel)),
                        size_bytes: None,
                        reclaimable: false,
                    });
                }
            }
        }
    }

    // 3) 孤立附件扫描（附件/、assets/、images/）
    for (rel, full_path, size) in &vault_files {
        if !is_inside_reclaimable_dir(rel) {
            continue;
        }
        let key = normalize_lookup_key(rel);
        let fname_lower = full_path
            .file_name()
            .and_then(|n| n.to_str())
            .map(|s| s.to_lowercase());
        let is_ref = referenced_assets.contains(&key)
            || fname_lower
                .as_deref()
                .map(|f| referenced_filenames.contains(f))
                .unwrap_or(false);
        if !is_ref {
            let full_rel = join_prefix(rel);
            issues.push(HealthIssue {
                id: format!("novel:orphan:{full_rel}"),
                workspace: WorkspaceId::Novel,
                category: "orphan_asset".to_string(),
                severity: "info".to_string(),
                title: format!("孤立小说附件：{rel}"),
                detail: format!(
                    "{full_rel} 未被任何角色卡、章节或配置文件引用，可安全移入回收区"
                ),
                rel_path: Some(full_rel),
                source_path: None,
                size_bytes: Some(*size),
                reclaimable: true,
            });
        }
    }
}

fn audit_novel_workspace(root_opt: Option<&str>) -> (WorkspaceAuditSummary, Vec<HealthIssue>) {
    let Some(root_str) = root_opt.map(str::trim).filter(|s| !s.is_empty()) else {
        return (
            WorkspaceAuditSummary {
                workspace: WorkspaceId::Novel,
                root_dir: None,
                scanned: false,
                file_count: 0,
                total_bytes: 0,
                issue_count: 0,
                reclaimable_count: 0,
                reclaimable_bytes: 0,
            },
            Vec::new(),
        );
    };
    let root = PathBuf::from(root_str);
    if !root.is_dir() {
        return (
            WorkspaceAuditSummary {
                workspace: WorkspaceId::Novel,
                root_dir: Some(root_str.to_string()),
                scanned: false,
                file_count: 0,
                total_bytes: 0,
                issue_count: 0,
                reclaimable_count: 0,
                reclaimable_bytes: 0,
            },
            Vec::new(),
        );
    }

    let all_files = collect_walk_files(&root);
    let total_bytes: u64 = all_files.iter().map(|(_, _, sz)| *sz).sum();
    let mut issues = Vec::new();

    if root.join(".ocstudio").is_dir() {
        audit_single_novel_vault(&root, "", &mut issues);
    } else if let Ok(entries) = fs::read_dir(&root) {
        let mut vaults: Vec<PathBuf> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.is_dir() && p.join(".ocstudio").is_dir())
            .collect();
        vaults.sort();
        if vaults.is_empty() {
            audit_single_novel_vault(&root, "", &mut issues);
        } else {
            for sub in vaults {
                let sub_name = sub
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or_default()
                    .to_string();
                if !sub_name.is_empty() && !should_skip_dir_name(&sub_name) {
                    audit_single_novel_vault(&sub, &sub_name, &mut issues);
                }
            }
        }
    }

    let summary = build_workspace_summary(
        WorkspaceId::Novel,
        Some(root_str.to_string()),
        true,
        all_files.len(),
        total_bytes,
        &issues,
    );
    (summary, issues)
}

fn build_workspace_summary(
    workspace: WorkspaceId,
    root_dir: Option<String>,
    scanned: bool,
    file_count: usize,
    total_bytes: u64,
    issues: &[HealthIssue],
) -> WorkspaceAuditSummary {
    let mut reclaimable_count = 0usize;
    let mut reclaimable_bytes = 0u64;
    for item in issues {
        if item.reclaimable {
            reclaimable_count += 1;
            reclaimable_bytes = reclaimable_bytes.saturating_add(item.size_bytes.unwrap_or(0));
        }
    }
    WorkspaceAuditSummary {
        workspace,
        root_dir,
        scanned,
        file_count,
        total_bytes,
        issue_count: issues.len(),
        reclaimable_count,
        reclaimable_bytes,
    }
}

/// 执行三工作台统一本地数据健康巡检。
pub fn run_health_audit(req: &HealthAuditRequest) -> Result<HealthAuditReport, String> {
    for dir in [&req.game_dir, &req.doc_dir, &req.novel_dir]
        .into_iter()
        .flatten()
    {
        if !dir.trim().is_empty() {
            let _ = validate_local_dir_no_parent_traversal(dir)?;
        }
    }

    let (game_summary, game_issues) = audit_game_workspace(req.game_dir.as_deref());
    let (doc_summary, doc_issues) = audit_doc_workspace(req.doc_dir.as_deref());
    let (novel_summary, novel_issues) = audit_novel_workspace(req.novel_dir.as_deref());

    let summaries = vec![game_summary, doc_summary, novel_summary];
    let mut issues = Vec::new();
    issues.extend(game_issues);
    issues.extend(doc_issues);
    issues.extend(novel_issues);

    let total_issues = issues.len();
    let mut reclaimable_count = 0usize;
    let mut reclaimable_bytes = 0u64;
    for item in &issues {
        if item.reclaimable {
            reclaimable_count += 1;
            reclaimable_bytes = reclaimable_bytes.saturating_add(item.size_bytes.unwrap_or(0));
        }
    }

    Ok(HealthAuditReport {
        audited_at_ms: unix_ms_now() as u64,
        summaries,
        issues,
        total_issues,
        reclaimable_count,
        reclaimable_bytes,
    })
}

// ==================== 4. 孤立附件安全回收 ====================

/// 将选中的孤立附件安全移入工作台根目录下的 `.koka_trash_audit/<时间戳>/`（绝不硬删除）。
pub fn clean_orphan_assets(req: &CleanOrphansRequest) -> Result<CleanOrphansResult, String> {
    let root = validate_local_dir_no_parent_traversal(&req.root_dir)?;
    if !root.is_dir() {
        return Err(format!("目标工作台目录不存在：{}", root.display()));
    }
    if req.rel_paths.is_empty() {
        return Err("请至少选择一项待回收的孤立附件".to_string());
    }

    let stamp = unix_ms_now();
    let trash_dir = root.join(AUDIT_TRASH_DIR_NAME).join(stamp.to_string());
    let mut moved_count = 0usize;
    let mut reclaimed_bytes = 0u64;
    let mut skipped = Vec::new();

    for raw_rel in &req.rel_paths {
        let rel = raw_rel.trim().replace('\\', "/");
        if rel.is_empty() || !is_inside_reclaimable_dir(&rel) {
            skipped.push(format!("{raw_rel}（非附件目录文件，已跳过保护）"));
            continue;
        }
        let src = match resolve_safe_relative(&root, &rel) {
            Ok(p) => p,
            Err(e) => {
                skipped.push(format!("{raw_rel}（{e}）"));
                continue;
            }
        };
        let meta = match fs::symlink_metadata(&src) {
            Ok(m) => m,
            Err(_) => {
                skipped.push(format!("{raw_rel}（文件已不存在）"));
                continue;
            }
        };
        if !meta.is_file() || meta.file_type().is_symlink() {
            skipped.push(format!("{raw_rel}（不是普通文件，已跳过）"));
            continue;
        }

        let dst = resolve_safe_relative(&trash_dir, &rel)?;
        if let Some(parent) = dst.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("创建回收区子目录失败: {e}"))?;
        }
        let size = meta.len();
        if fs::rename(&src, &dst).is_err() {
            fs::copy(&src, &dst).map_err(|e| format!("复制文件到回收区失败: {e}"))?;
            fs::remove_file(&src).map_err(|e| format!("移除原孤立附件失败: {e}"))?;
        }
        moved_count += 1;
        reclaimed_bytes = reclaimed_bytes.saturating_add(size);
    }

    Ok(CleanOrphansResult {
        moved_count,
        reclaimed_bytes,
        trash_dir: trash_dir.to_string_lossy().to_string(),
        skipped,
    })
}

// ==================== 5. 增量 ZIP 备份与安全回滚 ====================

fn read_manifest_from_zip(zip_path: &Path) -> Result<BackupManifest, String> {
    let file = File::open(zip_path).map_err(|e| format!("打开备份包失败: {e}"))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("解析 ZIP 备份包失败: {e}"))?;
    let mut entry = archive
        .by_name(BACKUP_MANIFEST_ENTRY)
        .map_err(|_| "该压缩包缺少 koka-backup-manifest.json 清单，不是有效的 KOKAStudio 备份包".to_string())?;
    let mut json = String::new();
    entry
        .read_to_string(&mut json)
        .map_err(|e| format!("读取备份清单失败: {e}"))?;
    serde_json::from_str::<BackupManifest>(&json).map_err(|e| format!("解析备份清单 JSON 失败: {e}"))
}

fn find_latest_manifest_for_workspace(
    backup_dir: &Path,
    workspace: WorkspaceId,
) -> Option<(String, BackupManifest)> {
    let entries = fs::read_dir(backup_dir).ok()?;
    let mut latest: Option<(String, BackupManifest)> = None;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(fname) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if !fname.to_ascii_lowercase().ends_with(".zip")
            || fname.starts_with("pre-restore-safety-")
        {
            continue;
        }
        let Ok(manifest) = read_manifest_from_zip(&path) else {
            continue;
        };
        if manifest.workspace != workspace {
            continue;
        }
        let replace = latest
            .as_ref()
            .map(|(_, cur)| manifest.created_at_ms > cur.created_at_ms)
            .unwrap_or(true);
        if replace {
            latest = Some((fname.to_string(), manifest));
        }
    }
    latest
}

fn compute_diff_stats(
    prev: Option<&(String, BackupManifest)>,
    current_files: &[BackupFileDigest],
) -> BackupDiffStats {
    let Some((base_name, prev_manifest)) = prev else {
        return BackupDiffStats {
            base_backup_file: None,
            added: current_files.len(),
            modified: 0,
            removed: 0,
            unchanged: 0,
        };
    };
    let prev_map: HashMap<&str, &str> = prev_manifest
        .files
        .iter()
        .map(|f| (f.rel_path.as_str(), f.sha256.as_str()))
        .collect();
    let cur_set: HashSet<&str> = current_files.iter().map(|f| f.rel_path.as_str()).collect();

    let mut added = 0usize;
    let mut modified = 0usize;
    let mut unchanged = 0usize;
    for f in current_files {
        match prev_map.get(f.rel_path.as_str()) {
            None => added += 1,
            Some(old_hash) if *old_hash == f.sha256 => unchanged += 1,
            Some(_) => modified += 1,
        }
    }
    let removed = prev_map
        .keys()
        .filter(|old_rel| !cur_set.contains(**old_rel))
        .count();

    BackupDiffStats {
        base_backup_file: Some(base_name.clone()),
        added,
        modified,
        removed,
        unchanged,
    }
}

fn write_backup_archive(
    workspace: WorkspaceId,
    source_dir: &Path,
    backup_dir: &Path,
    file_prefix: &str,
    label: String,
    prev_manifest: Option<&(String, BackupManifest)>,
) -> Result<BackupEntryInfo, String> {
    if !source_dir.is_dir() {
        return Err(format!("待备份的工作台目录不存在：{}", source_dir.display()));
    }
    fs::create_dir_all(backup_dir).map_err(|e| format!("创建备份目录失败: {e}"))?;

    let files = collect_walk_files(source_dir);
    let created_at_ms = unix_ms_now() as u64;
    let file_name = format!("{file_prefix}-{}-{created_at_ms}.zip", workspace.as_str());
    let final_path = backup_dir.join(&file_name);
    let tmp_path = backup_dir.join(format!(".{file_name}.tmp"));

    let mut digests = Vec::with_capacity(files.len());
    let mut total_raw_bytes = 0u64;
    let mut file_blobs: Vec<(String, Vec<u8>)> = Vec::with_capacity(files.len());

    for (rel, full_path, _) in &files {
        let bytes =
            fs::read(full_path).map_err(|e| format!("读取待备份文件 {} 失败: {e}", rel))?;
        let size = bytes.len() as u64;
        let sha256 = sha256_hex_of_bytes(&bytes);
        total_raw_bytes = total_raw_bytes.saturating_add(size);
        digests.push(BackupFileDigest {
            rel_path: rel.clone(),
            sha256,
            size_bytes: size,
        });
        file_blobs.push((rel.clone(), bytes));
    }

    let diff = compute_diff_stats(prev_manifest, &digests);
    let manifest = BackupManifest {
        format_version: 1,
        workspace,
        source_dir: source_dir.to_string_lossy().to_string(),
        label: label.clone(),
        created_at_ms,
        file_count: digests.len(),
        total_raw_bytes,
        diff: diff.clone(),
        files: digests,
    };
    let manifest_json = serde_json::to_string_pretty(&manifest)
        .map_err(|e| format!("序列化备份清单失败: {e}"))?;

    {
        let out_file = File::create(&tmp_path).map_err(|e| format!("创建临时备份包失败: {e}"))?;
        let mut zip = ZipWriter::new(out_file);
        let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

        zip.start_file(BACKUP_MANIFEST_ENTRY, opts)
            .map_err(|e| format!("写入备份清单条目失败: {e}"))?;
        zip.write_all(manifest_json.as_bytes())
            .map_err(|e| format!("写入备份清单内容失败: {e}"))?;

        for (rel, bytes) in &file_blobs {
            let entry_name = format!("{BACKUP_FILES_PREFIX}{rel}");
            zip.start_file(entry_name, opts)
                .map_err(|e| format!("写入备份文件 {rel} 条目失败: {e}"))?;
            zip.write_all(bytes)
                .map_err(|e| format!("写入备份文件 {rel} 数据失败: {e}"))?;
        }
        zip.finish().map_err(|e| format!("封装 ZIP 备份包失败: {e}"))?;
    }

    fs::rename(&tmp_path, &final_path).map_err(|e| {
        let _ = fs::remove_file(&tmp_path);
        format!("落盘最终备份包失败: {e}")
    })?;
    let archive_bytes = fs::metadata(&final_path).map(|m| m.len()).unwrap_or(0);

    Ok(BackupEntryInfo {
        file_name,
        file_path: final_path.to_string_lossy().to_string(),
        archive_bytes,
        workspace,
        source_dir: manifest.source_dir,
        label,
        created_at_ms,
        file_count: manifest.file_count,
        total_raw_bytes,
        diff,
    })
}

/// 创建工作台本地增量统计 ZIP 压缩备份。
pub fn create_studio_backup(req: &BackupCreateRequest) -> Result<BackupEntryInfo, String> {
    let source_dir = validate_local_dir_no_parent_traversal(&req.source_dir)?;
    let backup_dir = validate_local_dir_no_parent_traversal(&req.backup_dir)?;
    let label = req
        .label
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("手动增量备份")
        .to_string();
    let prev = find_latest_manifest_for_workspace(&backup_dir, req.workspace);
    write_backup_archive(
        req.workspace,
        &source_dir,
        &backup_dir,
        "kokastudio",
        label,
        prev.as_ref(),
    )
}

/// 列出指定备份目录中的全部 KOKAStudio 历史 ZIP 备份包（按时间倒序）。
pub fn list_studio_backups(backup_dir: &Path) -> Result<Vec<BackupEntryInfo>, String> {
    if !backup_dir.is_dir() {
        return Ok(Vec::new());
    }
    let entries = fs::read_dir(backup_dir).map_err(|e| format!("读取备份目录失败: {e}"))?;
    let mut list = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(fname) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if !fname.to_ascii_lowercase().ends_with(".zip") {
            continue;
        }
        let Ok(manifest) = read_manifest_from_zip(&path) else {
            continue;
        };
        let archive_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
        list.push(BackupEntryInfo {
            file_name: fname.to_string(),
            file_path: path.to_string_lossy().to_string(),
            archive_bytes,
            workspace: manifest.workspace,
            source_dir: manifest.source_dir,
            label: manifest.label,
            created_at_ms: manifest.created_at_ms,
            file_count: manifest.file_count,
            total_raw_bytes: manifest.total_raw_bytes,
            diff: manifest.diff,
        });
    }
    list.sort_by_key(|a| std::cmp::Reverse(a.created_at_ms));
    Ok(list)
}

/// 带 Zip Slip 严格防御、SHA-256 完整性校验与回滚前自动保护快照的安全回滚。
pub fn restore_studio_backup(req: &BackupRestoreRequest) -> Result<BackupRestoreResult, String> {
    let backup_path = validate_local_dir_no_parent_traversal(&req.backup_file)?;
    if !backup_path.is_file() {
        return Err(format!("备份包不存在：{}", backup_path.display()));
    }
    let target_dir = validate_local_dir_no_parent_traversal(&req.target_dir)?;

    let manifest = read_manifest_from_zip(&backup_path)?;
    let expected_digests: HashMap<String, String> = manifest
        .files
        .iter()
        .map(|f| (f.rel_path.clone(), f.sha256.clone()))
        .collect();

    // 第一阶段：全部条目的防 Zip Slip 安全预检与内存解包校验
    let file = File::open(&backup_path).map_err(|e| format!("打开备份包失败: {e}"))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("解析 ZIP 备份包失败: {e}"))?;
    let mut staged_files: BTreeMap<String, Vec<u8>> = BTreeMap::new();

    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| format!("读取 ZIP 条目 #{i} 失败: {e}"))?;
        let raw_name = entry
            .name()
            .map_err(|e| format!("读取 ZIP 条目 #{i} 路径名失败: {e}"))?
            .to_string();
        if raw_name == BACKUP_MANIFEST_ENTRY || entry.is_dir() {
            continue;
        }
        let enclosed = entry
            .enclosed_name()
            .ok_or_else(|| format!("检测到非法压缩包路径（已阻止 Zip Slip）：{raw_name}"))?;
        let enclosed_norm = normalize_rel_slashes(&enclosed);
        let Some(rel_inner) = enclosed_norm.strip_prefix(BACKUP_FILES_PREFIX) else {
            return Err(format!("检测到非标准备份条目路径：{raw_name}"));
        };
        if rel_inner.is_empty()
            || Path::new(rel_inner)
                .components()
                .any(|c| !matches!(c, Component::Normal(_)))
        {
            return Err(format!("检测到越界备份路径（已阻止）：{raw_name}"));
        }

        let mut buf = Vec::new();
        entry
            .read_to_end(&mut buf)
            .map_err(|e| format!("解压条目 {rel_inner} 失败: {e}"))?;
        if let Some(expected_sha) = expected_digests.get(rel_inner) {
            let actual_sha = sha256_hex_of_bytes(&buf);
            if &actual_sha != expected_sha {
                return Err(format!(
                    "备份包完整性校验失败（{rel_inner} SHA-256 不匹配），已终止回滚以保护当前数据"
                ));
            }
        }
        staged_files.insert(rel_inner.to_string(), buf);
    }

    // 第二阶段：回滚前若目标目录已有数据，先自动生成保护快照
    let mut safety_backup_file: Option<String> = None;
    if target_dir.is_dir() && !collect_walk_files(&target_dir).is_empty() {
        let safety_dir = req
            .safety_backup_dir
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(PathBuf::from)
            .or_else(|| backup_path.parent().map(Path::to_path_buf))
            .ok_or_else(|| "无法确定回滚前保护快照保存目录".to_string())?;
        let safety_info = write_backup_archive(
            manifest.workspace,
            &target_dir,
            &safety_dir,
            "pre-restore-safety",
            format!("回滚前自动保护快照（来源：{}）", manifest.label),
            None,
        )?;
        safety_backup_file = Some(safety_info.file_path);
    }

    // 第三阶段：安全原子写盘恢复
    fs::create_dir_all(&target_dir).map_err(|e| format!("创建恢复目标目录失败: {e}"))?;
    let mut restored_files = 0usize;
    for (rel, bytes) in &staged_files {
        let dst = resolve_safe_relative(&target_dir, rel)?;
        atomic_write_bytes(&dst, bytes)?;
        restored_files += 1;
    }

    Ok(BackupRestoreResult {
        restored_files,
        target_dir: target_dir.to_string_lossy().to_string(),
        safety_backup_file,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static MAINT_TEST_SEQ: AtomicU64 = AtomicU64::new(0);

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "koka_maint_test_{tag}_{}_{}_{}",
            std::process::id(),
            unix_ms_now(),
            MAINT_TEST_SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn health_audit_detects_issues_across_all_three_workspaces_and_reclaims_safely() {
        let root = temp_dir("audit_all");

        // 1) 游戏构建夹具：失效传送门、缺失图片、缺失外部表、1 个已用图 + 1 个孤立图
        let game_dir = root.join("game");
        fs::create_dir_all(game_dir.join("assets")).unwrap();
        fs::write(game_dir.join("assets").join("used.png"), b"PNG-USED").unwrap();
        fs::write(game_dir.join("assets").join("orphan_banner.png"), b"PNG-ORPHAN-DATA").unwrap();
        let game_json = serde_json::json!({
            "name": "测试游戏",
            "canvases": [{
                "id": "canvas-main",
                "name": "主画布",
                "nodes": [{
                    "id": "node-1",
                    "data": {
                        "title": "战斗主循环",
                        "portalTargetCanvasId": "canvas-missing",
                        "blocks": [
                            { "type": "image", "assetPath": "assets/used.png" },
                            { "type": "image", "assetPath": "assets/missing_boss.png" },
                            { "type": "table", "externalFilePath": "data/not_exists.csv" }
                        ]
                    }
                }]
            }]
        });
        fs::write(
            game_dir.join("project.json"),
            serde_json::to_string_pretty(&game_json).unwrap(),
        )
        .unwrap();

        // 2) 文档批注夹具：1 个有效相对图、1 个失效图、1 个孤立图
        let doc_dir = root.join("doc");
        fs::create_dir_all(doc_dir.join("assets")).unwrap();
        fs::write(doc_dir.join("assets").join("diagram.png"), b"DIAGRAM").unwrap();
        fs::write(doc_dir.join("assets").join("unused_doc.png"), b"UNUSED-DOC").unwrap();
        fs::write(
            doc_dir.join("guide.md"),
            "# 指南\n![图1](assets/diagram.png)\n![缺失](assets/gone.png)\n",
        )
        .unwrap();

        // 3) 小说创作夹具：有效角色、断链 [[未建角色]]、缺失附件、孤立附件
        let novel_dir = root.join("novel");
        fs::create_dir_all(novel_dir.join(".ocstudio")).unwrap();
        fs::create_dir_all(novel_dir.join("角色")).unwrap();
        fs::create_dir_all(novel_dir.join("章节")).unwrap();
        fs::create_dir_all(novel_dir.join("附件")).unwrap();
        fs::write(novel_dir.join("附件").join("hero.png"), b"HERO").unwrap();
        fs::write(novel_dir.join("附件").join("orphan_sketch.png"), b"SKETCH").unwrap();
        fs::write(
            novel_dir.join("角色").join("林雾.md"),
            "---\nname: 林雾\navatar: 附件/hero.png\n---\n主角设定。\n",
        )
        .unwrap();
        fs::write(
            novel_dir.join("章节").join("01-开端.md"),
            "# 开端\n[[林雾]]见到了[[未创建反派]]。\n![插画](附件/missing_scene.png)\n",
        )
        .unwrap();

        let report = run_health_audit(&HealthAuditRequest {
            game_dir: Some(game_dir.to_string_lossy().to_string()),
            doc_dir: Some(doc_dir.to_string_lossy().to_string()),
            novel_dir: Some(novel_dir.to_string_lossy().to_string()),
        })
        .unwrap();

        assert!(report.issues.iter().any(|i| i.workspace == WorkspaceId::Game && i.category == "broken_portal"));
        assert!(report.issues.iter().any(|i| i.workspace == WorkspaceId::Game && i.category == "missing_image"));
        assert!(report.issues.iter().any(|i| i.workspace == WorkspaceId::Game && i.category == "missing_table"));
        assert!(report.issues.iter().any(|i| i.workspace == WorkspaceId::Game && i.category == "orphan_asset" && i.reclaimable));

        assert!(report.issues.iter().any(|i| i.workspace == WorkspaceId::Doc && i.category == "missing_image"));
        assert!(report.issues.iter().any(|i| i.workspace == WorkspaceId::Doc && i.category == "orphan_asset" && i.reclaimable));

        assert!(report.issues.iter().any(|i| i.workspace == WorkspaceId::Novel && i.category == "broken_wikilink" && i.title.contains("未创建反派")));
        assert!(!report.issues.iter().any(|i| i.workspace == WorkspaceId::Novel && i.category == "broken_wikilink" && i.title.contains("林雾")));
        assert!(report.issues.iter().any(|i| i.workspace == WorkspaceId::Novel && i.category == "missing_image"));
        assert!(report.issues.iter().any(|i| i.workspace == WorkspaceId::Novel && i.category == "orphan_asset" && i.reclaimable));
        assert_eq!(report.reclaimable_count, 3);

        // 安全回收游戏构建的孤立附件，同时验证非附件文件（project.json）被强制保护跳过
        let clean = clean_orphan_assets(&CleanOrphansRequest {
            workspace: WorkspaceId::Game,
            root_dir: game_dir.to_string_lossy().to_string(),
            rel_paths: vec![
                "assets/orphan_banner.png".to_string(),
                "project.json".to_string(),
            ],
        })
        .unwrap();
        assert_eq!(clean.moved_count, 1);
        assert_eq!(clean.skipped.len(), 1);
        assert!(!game_dir.join("assets").join("orphan_banner.png").exists());
        assert!(game_dir.join("project.json").is_file());
        assert!(PathBuf::from(&clean.trash_dir)
            .join("assets")
            .join("orphan_banner.png")
            .is_file());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn incremental_backup_tracks_diff_and_restore_creates_safety_snapshot() {
        let root = temp_dir("backup_flow");
        let work_dir = root.join("doc_work");
        let backup_dir = root.join("backups");
        fs::create_dir_all(work_dir.join("notes")).unwrap();
        fs::write(work_dir.join("notes").join("a.md"), "版本一内容").unwrap();
        fs::write(work_dir.join("notes").join("b.md"), "保持不变内容").unwrap();

        let b1 = create_studio_backup(&BackupCreateRequest {
            workspace: WorkspaceId::Doc,
            source_dir: work_dir.to_string_lossy().to_string(),
            backup_dir: backup_dir.to_string_lossy().to_string(),
            label: Some("首次基线".to_string()),
        })
        .unwrap();
        assert_eq!(b1.file_count, 2);
        assert_eq!(b1.diff.added, 2);
        assert!(b1.diff.base_backup_file.is_none());

        // 稍微推进时间戳并改动：改 a.md，新增 c.md，删 b.md
        std::thread::sleep(std::time::Duration::from_millis(5));
        fs::write(work_dir.join("notes").join("a.md"), "版本二已修改").unwrap();
        fs::write(work_dir.join("notes").join("c.md"), "新增文稿").unwrap();
        fs::remove_file(work_dir.join("notes").join("b.md")).unwrap();

        let b2 = create_studio_backup(&BackupCreateRequest {
            workspace: WorkspaceId::Doc,
            source_dir: work_dir.to_string_lossy().to_string(),
            backup_dir: backup_dir.to_string_lossy().to_string(),
            label: Some("第二版增量".to_string()),
        })
        .unwrap();
        assert_eq!(b2.diff.base_backup_file.as_deref(), Some(b1.file_name.as_str()));
        assert_eq!(b2.diff.added, 1);
        assert_eq!(b2.diff.modified, 1);
        assert_eq!(b2.diff.removed, 1);
        assert_eq!(b2.diff.unchanged, 0);

        let listed = list_studio_backups(&backup_dir).unwrap();
        assert_eq!(listed.len(), 2);
        assert_eq!(listed[0].file_name, b2.file_name);

        // 从 b1 回滚，验证 a.md 和 b.md 恢复为版本一，且自动生成了回滚前保护快照
        let restored = restore_studio_backup(&BackupRestoreRequest {
            backup_file: b1.file_path.clone(),
            target_dir: work_dir.to_string_lossy().to_string(),
            safety_backup_dir: Some(backup_dir.to_string_lossy().to_string()),
        })
        .unwrap();
        assert_eq!(restored.restored_files, 2);
        assert!(restored.safety_backup_file.is_some());
        assert!(PathBuf::from(restored.safety_backup_file.unwrap()).is_file());
        assert_eq!(
            fs::read_to_string(work_dir.join("notes").join("a.md")).unwrap(),
            "版本一内容"
        );
        assert_eq!(
            fs::read_to_string(work_dir.join("notes").join("b.md")).unwrap(),
            "保持不变内容"
        );

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn restore_blocks_zip_slip_payload() {
        let root = temp_dir("zip_slip");
        let malicious_zip = root.join("evil.zip");
        let target_dir = root.join("safe_target");
        fs::create_dir_all(&target_dir).unwrap();

        let manifest = BackupManifest {
            format_version: 1,
            workspace: WorkspaceId::Doc,
            source_dir: target_dir.to_string_lossy().to_string(),
            label: "evil".to_string(),
            created_at_ms: 1,
            file_count: 1,
            total_raw_bytes: 4,
            diff: BackupDiffStats::default(),
            files: vec![],
        };

        {
            let file = File::create(&malicious_zip).unwrap();
            let mut zip = ZipWriter::new(file);
            let opts = SimpleFileOptions::default();
            zip.start_file(BACKUP_MANIFEST_ENTRY, opts).unwrap();
            zip.write_all(serde_json::to_string(&manifest).unwrap().as_bytes())
                .unwrap();
            zip.start_file("files/../../escape.txt", opts).unwrap();
            zip.write_all(b"evil").unwrap();
            zip.finish().unwrap();
        }

        let err = restore_studio_backup(&BackupRestoreRequest {
            backup_file: malicious_zip.to_string_lossy().to_string(),
            target_dir: target_dir.to_string_lossy().to_string(),
            safety_backup_dir: None,
        })
        .unwrap_err();
        assert!(err.contains("Zip Slip") || err.contains("越界") || err.contains("非法"));
        assert!(!root.join("escape.txt").exists());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn bundled_examples_pass_health_audit_with_zero_false_positives() {
        let repo_root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .and_then(|p| p.parent())
            .expect("应能定位仓库根目录");
        let game_dir = repo_root.join("examples").join("游戏构建-全功能示例");
        let doc_dir = repo_root.join("examples").join("文档批注-全功能示例");
        let novel_dir = repo_root.join("examples").join("小说创作-全功能示例");
        assert!(game_dir.is_dir() && doc_dir.is_dir() && novel_dir.is_dir());

        let report = run_health_audit(&HealthAuditRequest {
            game_dir: Some(game_dir.to_string_lossy().to_string()),
            doc_dir: Some(doc_dir.to_string_lossy().to_string()),
            novel_dir: Some(novel_dir.to_string_lossy().to_string()),
        })
        .unwrap();

        assert_eq!(
            report.total_issues, 0,
            "随包三大全功能示例应保持 0 断链 0 缺图 0 误报孤立附件，实际检出: {:?}",
            report.issues
        );
        assert_eq!(report.summaries.len(), 3);
        assert!(report.summaries.iter().all(|s| s.scanned && s.file_count > 0));
    }

    #[test]
    fn game_audit_detects_standard_schema_portal_image_and_file_binding_errors() {
        let root = temp_dir("game_schema_audit");
        fs::create_dir_all(&root).unwrap();
        let proj = serde_json::json!({
            "version": "3.0",
            "name": "Schema校验",
            "activeCanvasId": "c1",
            "canvases": [{
                "id": "c1",
                "name": "主画布",
                "nodes": [
                    {
                        "id": "n_portal",
                        "type": "gameNode",
                        "position": { "x": 0, "y": 0 },
                        "data": {
                            "shortId": "P-01",
                            "title": "失效标准传送门",
                            "category": "flow",
                            "status": "draft",
                            "blocks": [],
                            "ports": [],
                            "portalTarget": { "canvasId": "c_missing", "nodeId": "n_missing" }
                        }
                    },
                    {
                        "id": "n_assets",
                        "type": "gameNode",
                        "position": { "x": 100, "y": 0 },
                        "data": {
                            "shortId": "D-01",
                            "title": "缺图与缺外部表节点",
                            "category": "data_table",
                            "status": "draft",
                            "ports": [],
                            "blocks": [
                                { "id": "b1", "kind": "image", "filename": "x.png", "src": "", "assetPath": "assets/missing_schema.png", "description": "" },
                                { "id": "b2", "kind": "table", "title": "表", "columns": ["a"], "rows": [], "fileBinding": { "filePath": "tables/missing_schema.csv", "format": "csv" } }
                            ]
                        }
                    }
                ],
                "edges": []
            }]
        });
        fs::write(root.join("project.json"), serde_json::to_string_pretty(&proj).unwrap()).unwrap();

        let report = run_health_audit(&HealthAuditRequest {
            game_dir: Some(root.to_string_lossy().to_string()),
            doc_dir: None,
            novel_dir: None,
        })
        .unwrap();

        assert!(report.issues.iter().any(|i| i.category == "broken_portal"));
        assert!(report.issues.iter().any(|i| i.category == "missing_image"));
        assert!(report.issues.iter().any(|i| i.category == "missing_table"));

        let _ = fs::remove_dir_all(&root);
    }
}
