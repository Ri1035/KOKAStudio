use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use sha2::{Digest, Sha256};
use std::cmp::Ordering;
use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::time::UNIX_EPOCH;
use studio_core::fs_guard::{atomic_write_bytes, atomic_write_text, resolve_safe_relative};
use studio_protocol::{DocFileContent, DocSaveAssetResult, DocSaveResult, DocTreeNode};

use crate::{is_supported_asset_extension, is_supported_doc_extension, MAX_DOC_ASSET_BYTES};

const ASSETS_DIR: &str = "assets";
const MAX_TREE_DEPTH: usize = 32;

const IGNORED_DIR_NAMES: &[&str] = &[
    ".git",
    "node_modules",
    ".snapshots",
    "target",
    "dist",
    ".agent_bridge",
    "$recycle.bin",
    "system volume information",
];

/// 提取文件或目录元数据中的精确毫秒 Unix 时间戳。
pub fn metadata_mtime_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
        .unwrap_or(0)
}

/// 读取指定路径的精确毫秒修改时间。
pub fn path_mtime_ms(path: &Path) -> Result<u64, String> {
    let meta = fs::metadata(path)
        .map_err(|e| format!("读取文件修改时间失败 ({}): {e}", path.display()))?;
    Ok(metadata_mtime_ms(&meta))
}

/// 将相对路径标准化为正斜杠 `/` 分隔格式，同时阻断绝对路径或 `..` 跳转。
pub(crate) fn normalize_rel_path(rel_path: &str) -> Result<String, String> {
    let candidate = Path::new(rel_path.trim());
    if candidate.is_absolute() {
        return Err(format!("不允许绝对路径: {rel_path}"));
    }
    let mut parts: Vec<String> = Vec::new();
    for comp in candidate.components() {
        match comp {
            Component::Normal(seg) => {
                let s = seg
                    .to_str()
                    .ok_or_else(|| format!("路径包含无效 UTF-8 字符: {rel_path}"))?;
                parts.push(s.to_string());
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(format!("检测到非法路径跳转: {rel_path}"));
            }
        }
    }
    if parts.is_empty() {
        return Err("相对路径不能为空".to_string());
    }
    Ok(parts.join("/"))
}

/// 校验相对路径安全且扩展名为 `.md` / `.markdown` / `.typ`。
pub(crate) fn resolve_safe_doc_path(root: &Path, rel_path: &str) -> Result<(PathBuf, String), String> {
    let normalized = normalize_rel_path(rel_path)?;
    let target = resolve_safe_relative(root, &normalized)?;
    let allowed = target
        .extension()
        .and_then(|s| s.to_str())
        .is_some_and(is_supported_doc_extension);
    if !allowed {
        return Err(format!(
            "不支持的文档格式，仅允许 .md / .markdown / .typ: {rel_path}"
        ));
    }
    Ok((target, normalized))
}

fn should_ignore_dir_name(name: &str) -> bool {
    if name.starts_with('.') {
        return true;
    }
    let lower = name.to_ascii_lowercase();
    IGNORED_DIR_NAMES.contains(&lower.as_str())
}

fn has_doc_descendant(node: &DocTreeNode) -> bool {
    if !node.is_dir {
        return true;
    }
    node.children.iter().any(has_doc_descendant)
}

fn compare_tree_nodes(a: &DocTreeNode, b: &DocTreeNode) -> Ordering {
    // 1. 文件夹在前、文件在后
    match b.is_dir.cmp(&a.is_dir) {
        Ordering::Equal => {}
        ord => return ord,
    }
    // 2. 同为文件夹时，含文档子项的目录优先展示
    if a.is_dir && b.is_dir {
        match has_doc_descendant(b).cmp(&has_doc_descendant(a)) {
            Ordering::Equal => {}
            ord => return ord,
        }
    }
    // 3. 名称升序（大小写无关主序 + 字典序稳定兜底）
    match a.name.to_lowercase().cmp(&b.name.to_lowercase()) {
        Ordering::Equal => a.name.cmp(&b.name),
        ord => ord,
    }
}

fn scan_doc_dir(
    dir: &Path,
    prefix: &str,
    depth: usize,
) -> Result<Vec<DocTreeNode>, String> {
    if depth > MAX_TREE_DEPTH {
        return Ok(Vec::new());
    }
    let entries = fs::read_dir(dir)
        .map_err(|e| format!("读取文档目录失败 ({}): {e}", dir.display()))?;

    let mut nodes: Vec<DocTreeNode> = Vec::new();
    for entry_res in entries {
        let Ok(entry) = entry_res else {
            continue;
        };
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        // 跳过符号链接，防止循环遍历或越出文档根目录
        if file_type.is_symlink() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        let rel_path = if prefix.is_empty() {
            name.clone()
        } else {
            format!("{prefix}/{name}")
        };

        if file_type.is_dir() {
            if should_ignore_dir_name(&name) {
                continue;
            }
            let meta = entry.metadata().ok();
            let mtime_ms = meta.as_ref().map(metadata_mtime_ms).unwrap_or(0);
            let children = scan_doc_dir(&entry.path(), &rel_path, depth + 1)?;
            nodes.push(DocTreeNode {
                rel_path,
                name,
                is_dir: true,
                ext: None,
                mtime_ms,
                size_bytes: 0,
                children,
            });
        } else if file_type.is_file() {
            if name.starts_with('.') {
                continue;
            }
            let ext_opt = entry
                .path()
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| s.to_ascii_lowercase());
            let Some(ext) = ext_opt.filter(|e| is_supported_doc_extension(e)) else {
                continue;
            };
            let meta = entry.metadata().ok();
            let mtime_ms = meta.as_ref().map(metadata_mtime_ms).unwrap_or(0);
            let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
            nodes.push(DocTreeNode {
                rel_path,
                name,
                is_dir: false,
                ext: Some(ext),
                mtime_ms,
                size_bytes,
                children: Vec::new(),
            });
        }
    }

    nodes.sort_by(compare_tree_nodes);
    Ok(nodes)
}

/// 递归扫描文档根目录树：
/// 忽略 `.git`、`node_modules`、`.snapshots`、`target`、`dist` 及隐藏系统目录，
/// 仅保留目录（含文档子项优先展示）与 `.md` / `.markdown` / `.typ` 文件，按文件夹在前、名称升序稳定排序。
pub fn list_doc_tree(root: &Path) -> Result<Vec<DocTreeNode>, String> {
    if !root.is_dir() {
        return Err(format!("文档根目录不存在或不可访问: {}", root.display()));
    }
    scan_doc_dir(root, "", 0)
}

/// 安全读取文档根目录内的单个 `.md` / `.markdown` / `.typ` 文件。
pub fn read_doc_file(root: &Path, rel_path: &str) -> Result<DocFileContent, String> {
    let (target, normalized_rel) = resolve_safe_doc_path(root, rel_path)?;
    if !target.exists() {
        return Err(format!("文档文件不存在: {normalized_rel}"));
    }
    let mut file = fs::File::open(&target)
        .map_err(|e| format!("打开文档失败 ({normalized_rel}): {e}"))?;
    let meta = file
        .metadata()
        .map_err(|e| format!("读取文档元数据失败 ({normalized_rel}): {e}"))?;
    if !meta.is_file() {
        return Err(format!("目标路径不是常规文件: {normalized_rel}"));
    }
    let mut content = String::new();
    file.read_to_string(&mut content)
        .map_err(|e| format!("读取文档 UTF-8 内容失败 ({normalized_rel}): {e}"))?;
    Ok(DocFileContent {
        rel_path: normalized_rel,
        content,
        mtime_ms: metadata_mtime_ms(&meta),
        size_bytes: meta.len(),
    })
}

/// 原子保存文档文件，带严格毫秒级乐观并发冲突保护：
/// - 若文件已存在且传入 `Some(expected)` 与磁盘 `mtime_ms` 不等，禁止覆写并返回冲突快照；
/// - 否则原子写入并返回最新 `mtime_ms`。
pub fn save_doc_file(
    root: &Path,
    rel_path: &str,
    content: &str,
    expected_mtime_ms: Option<u64>,
) -> Result<DocSaveResult, String> {
    let (target, normalized_rel) = resolve_safe_doc_path(root, rel_path)?;
    if target.exists() {
        let meta = fs::metadata(&target)
            .map_err(|e| format!("检查目标文档状态失败 ({normalized_rel}): {e}"))?;
        if !meta.is_file() {
            return Err(format!("目标路径是目录而非文件: {normalized_rel}"));
        }
        if let Some(expected) = expected_mtime_ms {
            let current_mtime = metadata_mtime_ms(&meta);
            if current_mtime != expected {
                let disk_text = fs::read_to_string(&target)
                    .map_err(|e| format!("读取外部变更内容失败 ({normalized_rel}): {e}"))?;
                return Ok(DocSaveResult {
                    saved: false,
                    conflict: true,
                    mtime_ms: current_mtime,
                    disk_content: Some(disk_text),
                });
            }
        }
    }

    atomic_write_text(&target, content)?;
    let new_mtime = path_mtime_ms(&target)?;
    Ok(DocSaveResult {
        saved: true,
        conflict: false,
        mtime_ms: new_mtime,
        disk_content: None,
    })
}

/// 新建 `.md` / `.markdown` / `.typ` 文档（自动校验扩展名与路径安全，目标已存在时拒绝覆写）。
pub fn create_doc_file(
    root: &Path,
    rel_path: &str,
    initial_content: &str,
) -> Result<DocFileContent, String> {
    let (target, normalized_rel) = resolve_safe_doc_path(root, rel_path)?;
    if target.exists() {
        return Err(format!("目标文档已存在，无法重复创建: {normalized_rel}"));
    }
    atomic_write_text(&target, initial_content)?;
    let meta = fs::metadata(&target)
        .map_err(|e| format!("读取新建文档元数据失败 ({normalized_rel}): {e}"))?;
    Ok(DocFileContent {
        rel_path: normalized_rel,
        content: initial_content.to_string(),
        mtime_ms: metadata_mtime_ms(&meta),
        size_bytes: meta.len(),
    })
}

/// 在已授权文档根目录内安全重命名或移动文档（双向路径越界校验）。
pub fn rename_doc_file(
    root: &Path,
    old_rel_path: &str,
    new_rel_path: &str,
) -> Result<String, String> {
    let (old_target, old_norm) = resolve_safe_doc_path(root, old_rel_path)?;
    let (new_target, new_norm) = resolve_safe_doc_path(root, new_rel_path)?;
    if !old_target.is_file() {
        return Err(format!("原文档不存在: {old_norm}"));
    }
    if old_norm == new_norm {
        return Ok(new_norm);
    }
    if new_target.exists() {
        let same_case_insensitive_file = old_norm.eq_ignore_ascii_case(&new_norm)
            && old_target
                .canonicalize()
                .ok()
                .zip(new_target.canonicalize().ok())
                .is_some_and(|(a, b)| a == b);
        if !same_case_insensitive_file {
            return Err(format!("目标文档已存在，无法重命名覆盖: {new_norm}"));
        }
    }
    if let Some(parent) = new_target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目标父目录失败: {e}"))?;
    }
    fs::rename(&old_target, &new_target)
        .map_err(|e| format!("重命名文档失败 ({old_norm} -> {new_norm}): {e}"))?;
    Ok(new_norm)
}

/// 在已授权文档根目录内安全删除单个文档文件。
pub fn delete_doc_file(root: &Path, rel_path: &str) -> Result<(), String> {
    let (target, normalized_rel) = resolve_safe_doc_path(root, rel_path)?;
    if !target.exists() {
        return Err(format!("待删除文档不存在: {normalized_rel}"));
    }
    if !target.is_file() {
        return Err(format!("禁止通过文档删除接口移除目录: {normalized_rel}"));
    }
    fs::remove_file(&target).map_err(|e| format!("删除文档失败 ({normalized_rel}): {e}"))?;
    Ok(())
}

fn sanitize_asset_filename(name: &str, fallback_ext: Option<&str>) -> Result<String, String> {
    let raw = Path::new(name)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .trim();

    let cleaned: String = raw
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() || c.is_whitespace() => '_',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim_matches(['.', '_']);

    let (stem_raw, ext_raw) = if trimmed.is_empty() {
        ("image".to_string(), fallback_ext.map(ToOwned::to_owned))
    } else {
        let p = Path::new(trimmed);
        let ext = p
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase());
        if let Some(ext) = ext {
            let stem = p
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("image")
                .trim_matches(['.', '_']);
            (
                if stem.is_empty() {
                    "image".to_string()
                } else {
                    stem.to_string()
                },
                Some(ext),
            )
        } else {
            (trimmed.to_string(), fallback_ext.map(ToOwned::to_owned))
        }
    };

    let Some(ext) = ext_raw else {
        return Err(
            "缺少有效的图片文件扩展名，仅允许 png/jpg/jpeg/gif/webp/svg".to_string(),
        );
    };
    if !is_supported_asset_extension(&ext) {
        return Err(format!(
            "不支持的图片格式 .{ext}，仅允许 png/jpg/jpeg/gif/webp/svg"
        ));
    }

    let safe_stem: String = stem_raw.chars().take(64).collect();
    let upper = safe_stem.to_ascii_uppercase();
    let is_windows_reserved = matches!(
        upper.as_str(),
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
    let final_stem = if is_windows_reserved {
        format!("_{safe_stem}")
    } else {
        safe_stem
    };
    Ok(format!("{final_stem}.{ext}"))
}

fn parse_data_url_or_raw_base64(input: &str) -> (Option<&'static str>, &str) {
    let trimmed = input.trim();
    if let Some(rest) = trimmed.strip_prefix("data:") {
        if let Some(pos) = rest.find(";base64,") {
            let mime = rest[..pos].trim().to_ascii_lowercase();
            let ext = match mime.as_str() {
                "image/png" => Some("png"),
                "image/jpeg" | "image/jpg" => Some("jpg"),
                "image/gif" => Some("gif"),
                "image/webp" => Some("webp"),
                "image/svg+xml" => Some("svg"),
                _ => None,
            };
            return (ext, &rest[pos + ";base64,".len()..]);
        }
        if let Some(comma) = rest.find(',') {
            return (None, &rest[comma + 1..]);
        }
    }
    (None, trimmed)
}

fn find_reusable_asset_by_digest(
    assets_dir: &Path,
    sha256_prefix: &str,
    full_digest: &[u8],
) -> Option<(String, PathBuf)> {
    let prefix_dash = format!("{sha256_prefix}-");
    let entries = fs::read_dir(assets_dir).ok()?;
    let mut matches: Vec<(String, PathBuf)> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let file_name = entry.file_name().to_string_lossy().to_string();
        if !file_name.starts_with(&prefix_dash) {
            continue;
        }
        if let Ok(existing_bytes) = fs::read(&path) {
            if Sha256::digest(&existing_bytes).as_slice() == full_digest {
                matches.push((file_name, path));
            }
        }
    }
    matches.sort_by(|a, b| a.0.cmp(&b.0));
    matches.into_iter().next()
}

/// 解码 data URL / raw base64 图片并以 SHA-256 前 8 位内容寻址落盘至 `assets/<hash8>-<sanitized_name>`。
/// - 严格校验大小 ≤ 8 MiB 与图片扩展名白名单（`png/jpg/jpeg/gif/webp/svg`）；
/// - 相同内容已存在时跳过重写并直接复用已有路径。
pub fn save_doc_asset(
    root: &Path,
    filename: &str,
    base64_data: &str,
) -> Result<DocSaveAssetResult, String> {
    if !root.is_dir() {
        return Err(format!("文档根目录不存在: {}", root.display()));
    }
    let (inferred_ext, payload_raw) = parse_data_url_or_raw_base64(base64_data);
    let safe_name = sanitize_asset_filename(filename, inferred_ext)?;

    let compact_b64: String = payload_raw
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect();
    if compact_b64.is_empty() {
        return Err("图片 Base64 数据不能为空".to_string());
    }
    // Base64 编码后最大长度粗校验，防止恶意超大字符串消耗过多内存
    let max_b64_len = (MAX_DOC_ASSET_BYTES / 3 + 2) * 4;
    if compact_b64.len() > max_b64_len {
        return Err("图片大小超过 8 MiB 上限，无法保存".to_string());
    }

    let bytes = BASE64_STANDARD
        .decode(compact_b64.as_bytes())
        .map_err(|e| format!("图片 Base64 解码失败: {e}"))?;
    if bytes.is_empty() {
        return Err("解码后的图片内容为空".to_string());
    }
    if bytes.len() > MAX_DOC_ASSET_BYTES {
        return Err(format!(
            "图片大小 ({} 字节) 超过 8 MiB 上限，无法保存",
            bytes.len()
        ));
    }

    let digest = Sha256::digest(&bytes);
    let sha256_prefix = format!(
        "{:02x}{:02x}{:02x}{:02x}",
        digest[0], digest[1], digest[2], digest[3]
    );

    let assets_dir = root.join(ASSETS_DIR);
    fs::create_dir_all(&assets_dir).map_err(|e| format!("创建 assets 目录失败: {e}"))?;

    let expected_name = format!("{sha256_prefix}-{safe_name}");
    let expected_rel = format!("{ASSETS_DIR}/{expected_name}");
    let expected_target = resolve_safe_relative(root, &expected_rel)?;

    // 优先检查同名目标文件是否已为相同内容
    if expected_target.is_file() {
        if let Ok(existing) = fs::read(&expected_target) {
            if Sha256::digest(&existing).as_slice() == digest.as_slice() {
                return Ok(DocSaveAssetResult {
                    asset_path: expected_rel,
                    full_path: expected_target.to_string_lossy().to_string(),
                    sha256_prefix,
                });
            }
        }
    }

    // 检查 assets/ 目录中是否已存在同内容文件（支持不同文件名去重复用）
    if let Some((existing_name, existing_path)) =
        find_reusable_asset_by_digest(&assets_dir, &sha256_prefix, digest.as_slice())
    {
        return Ok(DocSaveAssetResult {
            asset_path: format!("{ASSETS_DIR}/{existing_name}"),
            full_path: existing_path.to_string_lossy().to_string(),
            sha256_prefix,
        });
    }

    // 极端情况下若前 8 位哈希碰撞但完整摘要不同，扩展至 16 位前缀避免覆写旧资源
    let (final_rel, final_target) = if expected_target.exists() {
        let extended_prefix = format!(
            "{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
            digest[0],
            digest[1],
            digest[2],
            digest[3],
            digest[4],
            digest[5],
            digest[6],
            digest[7]
        );
        let alt_rel = format!("{ASSETS_DIR}/{extended_prefix}-{safe_name}");
        let alt_target = resolve_safe_relative(root, &alt_rel)?;
        (alt_rel, alt_target)
    } else {
        (expected_rel, expected_target)
    };

    atomic_write_bytes(&final_target, &bytes)?;
    Ok(DocSaveAssetResult {
        asset_path: final_rel,
        full_path: final_target.to_string_lossy().to_string(),
        sha256_prefix,
    })
}
