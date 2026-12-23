//! 高性能小说实体摘要提取与 SQLite FTS5 全文检索索引。
//!
//! 特性：
//! 1. 使用 `walkdir` 递归扫描 Markdown 设定文件，跳过隐藏目录及缓存/构建目录；
//! 2. 轻量解析 YAML Frontmatter（`id` / `name` / `title` / `summary` / `description` / `tagline` / `tags`）并按父目录名推断实体分类；
//! 3. 基于 `(file_count, max_mtime_ms, total_bytes)` 目录指纹的内存缓存，文件变动自动毫秒级重建；
//! 4. SQLite `FTS5 (unicode61)` + 配套普通表 `LIKE` 双路召回，确保任意中文 2 字及以上子串与英文词前缀 100% 命中并按相关性排序。

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::UNIX_EPOCH;

use rusqlite::{params, types::Value as SqlValue, Connection};
use studio_protocol::{NovelEntitySummary, NovelSearchHit};
use walkdir::{DirEntry, WalkDir};

/// 单个 Markdown 设定文件读取上限（8 MiB），防止病态大文件拖垮扫描。
const MAX_ENTITY_FILE_BYTES: u64 = 8 * 1024 * 1024;
/// 无 Frontmatter 摘要时，从正文截取的最大字符数。
const MAX_FALLBACK_SUMMARY_CHARS: usize = 160;
/// 检索摘要上下文单侧窗口字符数。
const SNIPPET_SIDE_CHARS: usize = 48;

/// 判断目录名是否应当被扫描跳过（跳过 `.git` / `.ocstudio` / `.trash` / 其他隐藏目录以及 `assets` / `node_modules` / `exports`）。
fn is_ignored_dir_name(name: &str) -> bool {
    if name.starts_with('.') {
        return true;
    }
    matches!(
        name.to_ascii_lowercase().as_str(),
        "assets" | "node_modules" | "exports"
    )
}

fn is_markdown_file(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase())
            .as_deref(),
        Some("md" | "markdown")
    )
}

fn metadata_mtime_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
        .unwrap_or(0)
}

fn metadata_mtime_ns(meta: &fs::Metadata) -> u128 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_nanos())
        .unwrap_or(0)
}

fn should_descend(entry: &DirEntry) -> bool {
    if entry.depth() == 0 {
        return true;
    }
    if entry.path_is_symlink() {
        return false;
    }
    if entry.file_type().is_dir() {
        let name = entry.file_name().to_string_lossy();
        return !is_ignored_dir_name(&name);
    }
    true
}

fn iter_vault_markdown_entries(vault_root: &Path) -> impl Iterator<Item = DirEntry> {
    WalkDir::new(vault_root)
        .follow_links(false)
        .into_iter()
        .filter_entry(should_descend)
        .filter_map(Result::ok)
        .filter(|entry| {
            entry.depth() > 0
                && !entry.path_is_symlink()
                && entry.file_type().is_file()
                && is_markdown_file(entry.path())
        })
}

fn to_rel_path(vault_root: &Path, full_path: &Path) -> String {
    full_path
        .strip_prefix(vault_root)
        .unwrap_or(full_path)
        .to_string_lossy()
        .replace('\\', "/")
}

/// 按父目录名推断实体分类（从最近父目录向根目录匹配）。
fn infer_entity_kind(rel_path: &str) -> &'static str {
    let parent = Path::new(rel_path).parent();
    let Some(parent_path) = parent else {
        return "other";
    };
    let segments: Vec<String> = parent_path
        .components()
        .filter_map(|c| c.as_os_str().to_str())
        .map(str::to_lowercase)
        .collect();

    for seg in segments.iter().rev() {
        if seg.contains("character") || seg.contains("角色") {
            return "character";
        }
        if seg.contains("event") || seg.contains("事件") {
            return "event";
        }
        if seg.contains("countr")
            || seg.contains("国家")
            || seg.contains("势力")
            || seg.contains("faction")
        {
            return "country";
        }
        if seg.contains("world") || seg.contains("世界") || seg.contains("设定") {
            return "world";
        }
        if seg.contains("novel")
            || seg.contains("chapter")
            || seg.contains("小说")
            || seg.contains("章节")
        {
            return "chapter";
        }
    }
    "other"
}

#[derive(Default)]
struct ParsedFrontmatter {
    id: Option<String>,
    name: Option<String>,
    title: Option<String>,
    summary: Option<String>,
    description: Option<String>,
    tagline: Option<String>,
    tags: Vec<String>,
}

fn unquote_yaml_scalar(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.len() >= 2 && trimmed.starts_with('"') && trimmed.ends_with('"') {
        let inner = &trimmed[1..trimmed.len() - 1];
        return inner.replace("\\\"", "\"").replace("\\\\", "\\");
    }
    if trimmed.len() >= 2 && trimmed.starts_with('\'') && trimmed.ends_with('\'') {
        let inner = &trimmed[1..trimmed.len() - 1];
        return inner.replace("''", "'");
    }
    trimmed.to_string()
}

fn push_unique_tag(tags: &mut Vec<String>, raw: &str) {
    let cleaned = unquote_yaml_scalar(raw);
    if !cleaned.is_empty() && !tags.iter().any(|t| t == &cleaned) {
        tags.push(cleaned);
    }
}

fn parse_inline_tags(val: &str, tags: &mut Vec<String>) {
    let trimmed = val.trim();
    if trimmed.is_empty() {
        return;
    }
    let inner = if trimmed.starts_with('[') && trimmed.ends_with(']') && trimmed.len() >= 2 {
        &trimmed[1..trimmed.len() - 1]
    } else {
        trimmed
    };

    let mut current = String::new();
    let mut in_single = false;
    let mut in_double = false;
    let mut escaped = false;

    for ch in inner.chars() {
        if escaped {
            current.push(ch);
            escaped = false;
            continue;
        }
        if ch == '\\' && in_double {
            escaped = true;
            current.push(ch);
            continue;
        }
        if ch == '\'' && !in_double {
            in_single = !in_single;
            current.push(ch);
            continue;
        }
        if ch == '"' && !in_single {
            in_double = !in_double;
            current.push(ch);
            continue;
        }
        if (ch == ',' || ch == '，') && !in_single && !in_double {
            push_unique_tag(tags, &current);
            current.clear();
            continue;
        }
        current.push(ch);
    }
    push_unique_tag(tags, &current);
}

#[derive(Clone, Copy)]
enum BlockScalarField {
    Summary,
    Description,
    Tagline,
}

fn assign_block_field(fm: &mut ParsedFrontmatter, field: BlockScalarField, lines: &[String]) {
    let joined = lines
        .iter()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    if joined.is_empty() {
        return;
    }
    match field {
        BlockScalarField::Summary => fm.summary = Some(joined),
        BlockScalarField::Description => fm.description = Some(joined),
        BlockScalarField::Tagline => fm.tagline = Some(joined),
    }
}

/// 轻量解析首部 YAML Frontmatter（首行 `---` 直到下一个 `---`），返回 `(Frontmatter, 正文切片)`。
fn split_and_parse_frontmatter(raw: &str) -> (ParsedFrontmatter, &str) {
    let content = raw.strip_prefix('\u{feff}').unwrap_or(raw);
    let mut line_starts: Vec<(usize, usize, &str)> = Vec::new();
    let mut offset = 0usize;
    for part in content.split_inclusive('\n') {
        let len = part.len();
        let line = part.trim_end_matches(['\r', '\n']);
        line_starts.push((offset, offset + len, line));
        offset += len;
    }
    if offset < content.len() {
        let line = content[offset..].trim_end_matches(['\r', '\n']);
        line_starts.push((offset, content.len(), line));
    }

    let Some((_, _, first_line)) = line_starts.first() else {
        return (ParsedFrontmatter::default(), content);
    };
    if first_line.trim() != "---" {
        return (ParsedFrontmatter::default(), content);
    }

    let mut end_idx = None;
    for (idx, (_, _, line)) in line_starts.iter().enumerate().skip(1) {
        if line.trim() == "---" {
            end_idx = Some(idx);
            break;
        }
    }
    let Some(close_idx) = end_idx else {
        return (ParsedFrontmatter::default(), content);
    };

    let mut fm = ParsedFrontmatter::default();
    let mut in_tags_list = false;
    let mut block_field: Option<BlockScalarField> = None;
    let mut block_lines: Vec<String> = Vec::new();

    for (_, _, line) in &line_starts[1..close_idx] {
        let trimmed = line.trim();
        let is_indented = line.starts_with(' ') || line.starts_with('\t');

        if let Some(field) = block_field {
            if trimmed.is_empty() {
                continue;
            }
            if is_indented {
                block_lines.push(trimmed.to_string());
                continue;
            }
            assign_block_field(&mut fm, field, &block_lines);
            block_lines.clear();
            block_field = None;
        }

        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }

        if in_tags_list {
            if let Some(rest) = trimmed
                .strip_prefix("- ")
                .or_else(|| trimmed.strip_prefix("-\t"))
            {
                push_unique_tag(&mut fm.tags, rest);
                continue;
            }
            if is_indented {
                continue;
            }
            in_tags_list = false;
        }

        if is_indented {
            continue;
        }

        let Some((raw_key, raw_val)) = line.split_once(':') else {
            continue;
        };
        let key = raw_key.trim().to_ascii_lowercase();
        let val = raw_val.trim();

        match key.as_str() {
            "id" => {
                let v = unquote_yaml_scalar(val);
                if !v.is_empty() {
                    fm.id = Some(v);
                }
            }
            "name" => {
                let v = unquote_yaml_scalar(val);
                if !v.is_empty() {
                    fm.name = Some(v);
                }
            }
            "title" => {
                let v = unquote_yaml_scalar(val);
                if !v.is_empty() {
                    fm.title = Some(v);
                }
            }
            "summary" | "description" | "tagline" => {
                let target_field = match key.as_str() {
                    "summary" => BlockScalarField::Summary,
                    "description" => BlockScalarField::Description,
                    _ => BlockScalarField::Tagline,
                };
                if matches!(val, "|" | ">" | "|-" | ">-" | "|+" | ">+") {
                    block_field = Some(target_field);
                    block_lines.clear();
                } else {
                    let v = unquote_yaml_scalar(val);
                    if !v.is_empty() {
                        match target_field {
                            BlockScalarField::Summary => fm.summary = Some(v),
                            BlockScalarField::Description => fm.description = Some(v),
                            BlockScalarField::Tagline => fm.tagline = Some(v),
                        }
                    }
                }
            }
            "tags" | "tag" => {
                if val.is_empty() {
                    in_tags_list = true;
                } else {
                    parse_inline_tags(val, &mut fm.tags);
                }
            }
            _ => {}
        }
    }

    if let Some(field) = block_field {
        assign_block_field(&mut fm, field, &block_lines);
    }

    let body_start = line_starts[close_idx].1;
    let body = if body_start <= content.len() {
        &content[body_start..]
    } else {
        ""
    };
    (fm, body)
}

fn extract_first_h1(body: &str) -> Option<String> {
    for line in body.lines() {
        let trimmed = line.trim_start();
        if let Some(rest) = trimmed.strip_prefix("# ") {
            let heading = rest.trim().trim_end_matches('#').trim();
            if !heading.is_empty() {
                return Some(heading.to_string());
            }
        }
    }
    None
}

fn strip_basic_markdown_for_summary(body: &str, max_chars: usize) -> String {
    let mut out = String::with_capacity(max_chars.min(256) * 3);
    let mut char_count = 0usize;
    let mut prev_space = true;

    for ch in body.chars() {
        if matches!(ch, '#' | '*' | '>' | '`') {
            continue;
        }
        if ch.is_whitespace() {
            if !prev_space {
                if char_count >= max_chars {
                    break;
                }
                out.push(' ');
                char_count += 1;
                prev_space = true;
            }
            continue;
        }
        if char_count >= max_chars {
            break;
        }
        out.push(ch);
        char_count += 1;
        prev_space = false;
    }

    out.trim().to_string()
}

fn default_entity_id(rel_path: &str) -> String {
    let lower = rel_path.to_ascii_lowercase();
    if lower.ends_with(".markdown") {
        rel_path[..rel_path.len() - ".markdown".len()].to_string()
    } else if lower.ends_with(".md") {
        rel_path[..rel_path.len() - ".md".len()].to_string()
    } else {
        rel_path.to_string()
    }
}

fn fallback_file_stem(path: &Path, rel_path: &str) -> String {
    path.file_stem()
        .and_then(|s| s.to_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| rel_path.to_string())
}

/// 递归扫描小说 Vault 目录下的全部 Markdown 设定文件，返回 `(NovelEntitySummary, 正文)` 列表。
pub fn scan_novel_entities(vault_root: &Path) -> Result<Vec<(NovelEntitySummary, String)>, String> {
    if !vault_root.exists() {
        return Err(format!("小说 Vault 目录不存在: {}", vault_root.display()));
    }
    if !vault_root.is_dir() {
        return Err(format!("指定路径不是目录: {}", vault_root.display()));
    }

    let mut entries: Vec<(NovelEntitySummary, String)> = Vec::new();

    for entry in iter_vault_markdown_entries(vault_root) {
        let full_path = entry.path();
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.len() > MAX_ENTITY_FILE_BYTES {
            continue;
        }
        let Ok(bytes) = fs::read(full_path) else {
            continue;
        };
        let trimmed_bytes = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(&bytes);
        let raw_text = String::from_utf8_lossy(trimmed_bytes);
        let (fm, body_slice) = split_and_parse_frontmatter(&raw_text);
        let rel_path = to_rel_path(vault_root, full_path);
        let kind = infer_entity_kind(&rel_path).to_string();

        let id = fm.id.unwrap_or_else(|| default_entity_id(&rel_path));
        let name = fm
            .name
            .or(fm.title)
            .or_else(|| extract_first_h1(body_slice))
            .unwrap_or_else(|| fallback_file_stem(full_path, &rel_path));
        let summary = fm
            .summary
            .or(fm.description)
            .or(fm.tagline)
            .unwrap_or_else(|| {
                strip_basic_markdown_for_summary(body_slice, MAX_FALLBACK_SUMMARY_CHARS)
            });

        let entity = NovelEntitySummary {
            id,
            kind,
            name,
            rel_path,
            summary,
            tags: fm.tags,
            mtime_ms: metadata_mtime_ms(&meta),
        };
        entries.push((entity, body_slice.trim().to_string()));
    }

    entries.sort_by(|a, b| a.0.rel_path.cmp(&b.0.rel_path));
    Ok(entries)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct VaultFingerprint {
    file_count: usize,
    max_mtime_ms: u64,
    total_bytes: u64,
    max_mtime_ns: u128,
    mtime_sum_ns: u128,
}

fn compute_vault_fingerprint(vault_root: &Path) -> Result<VaultFingerprint, String> {
    if !vault_root.exists() {
        return Err(format!("小说 Vault 目录不存在: {}", vault_root.display()));
    }
    if !vault_root.is_dir() {
        return Err(format!("指定路径不是目录: {}", vault_root.display()));
    }

    let mut file_count = 0usize;
    let mut max_mtime_ms = 0u64;
    let mut total_bytes = 0u64;
    let mut max_mtime_ns = 0u128;
    let mut mtime_sum_ns = 0u128;

    for entry in iter_vault_markdown_entries(vault_root) {
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.len() > MAX_ENTITY_FILE_BYTES {
            continue;
        }
        file_count += 1;
        total_bytes = total_bytes.saturating_add(meta.len());
        let ms = metadata_mtime_ms(&meta);
        if ms > max_mtime_ms {
            max_mtime_ms = ms;
        }
        let ns = metadata_mtime_ns(&meta);
        if ns > max_mtime_ns {
            max_mtime_ns = ns;
        }
        mtime_sum_ns = mtime_sum_ns.wrapping_add(ns);
    }

    Ok(VaultFingerprint {
        file_count,
        max_mtime_ms,
        total_bytes,
        max_mtime_ns,
        mtime_sum_ns,
    })
}

struct CachedVaultIndex {
    fingerprint: VaultFingerprint,
    entities: Vec<NovelEntitySummary>,
    conn: Connection,
}

impl CachedVaultIndex {
    fn build(vault_root: &Path, fingerprint: VaultFingerprint) -> Result<Self, String> {
        let scanned = scan_novel_entities(vault_root)?;
        let conn = Connection::open_in_memory()
            .map_err(|e| format!("初始化内存 SQLite FTS5 索引失败: {e}"))?;

        conn.execute_batch(
            r#"
            CREATE VIRTUAL TABLE docs_fts USING fts5(
                entity_id UNINDEXED,
                kind UNINDEXED,
                name,
                rel_path UNINDEXED,
                tags,
                body,
                tokenize='unicode61'
            );
            CREATE TABLE docs_plain (
                entity_id TEXT PRIMARY KEY,
                kind      TEXT NOT NULL,
                name      TEXT NOT NULL,
                rel_path  TEXT NOT NULL,
                summary   TEXT NOT NULL,
                tags      TEXT NOT NULL,
                body      TEXT NOT NULL
            );
            "#,
        )
        .map_err(|e| format!("创建 FTS5 索引表失败: {e}"))?;

        conn.execute_batch("BEGIN TRANSACTION;")
            .map_err(|e| format!("开启 FTS5 事务失败: {e}"))?;

        let mut entities = Vec::with_capacity(scanned.len());
        let mut used_ids: HashSet<String> = HashSet::with_capacity(scanned.len());
        {
            let mut insert_fts = conn
                .prepare(
                    "INSERT INTO docs_fts (entity_id, kind, name, rel_path, tags, body)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                )
                .map_err(|e| format!("准备 FTS5 写入语句失败: {e}"))?;
            let mut insert_plain = conn
                .prepare(
                    "INSERT INTO docs_plain (entity_id, kind, name, rel_path, summary, tags, body)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                )
                .map_err(|e| format!("准备普通索引表写入语句失败: {e}"))?;

            for (mut summary, body) in scanned {
                // 防止用户在不同文件手写重复 frontmatter id 导致主键冲突
                if !used_ids.insert(summary.id.clone()) {
                    let unique_id = format!("{}#{}", summary.id, summary.rel_path);
                    used_ids.insert(unique_id.clone());
                    summary.id = unique_id;
                }
                let tags_joined = summary.tags.join(" ");
                insert_fts
                    .execute(params![
                        summary.id,
                        summary.kind,
                        summary.name,
                        summary.rel_path,
                        tags_joined,
                        body,
                    ])
                    .map_err(|e| format!("写入 FTS5 索引行失败: {e}"))?;
                insert_plain
                    .execute(params![
                        summary.id,
                        summary.kind,
                        summary.name,
                        summary.rel_path,
                        summary.summary,
                        tags_joined,
                        body,
                    ])
                    .map_err(|e| format!("写入普通索引行失败: {e}"))?;
                entities.push(summary);
            }
        }

        conn.execute_batch("COMMIT;")
            .map_err(|e| format!("提交 FTS5 索引事务失败: {e}"))?;

        Ok(Self {
            fingerprint,
            entities,
            conn,
        })
    }
}

/// 线程安全的小说 Vault FTS5 索引管理器（按目录指纹自动缓存与重建）。
#[derive(Clone, Default)]
pub struct NovelFtsIndex {
    cache: Arc<Mutex<HashMap<PathBuf, CachedVaultIndex>>>,
}

fn canonical_vault_key(vault_root: &Path) -> PathBuf {
    vault_root
        .canonicalize()
        .unwrap_or_else(|_| vault_root.to_path_buf())
}

fn build_fts5_match_query(raw_query: &str) -> Option<String> {
    let mut tokens: Vec<String> = Vec::new();
    let mut current = String::new();

    for ch in raw_query.chars() {
        if ch.is_alphanumeric() || ch == '_' {
            current.push(ch);
        } else if !current.is_empty() {
            let tok = std::mem::take(&mut current);
            if !tokens.iter().any(|t| t == &tok) {
                tokens.push(tok);
            }
        }
    }
    if !current.is_empty() && !tokens.iter().any(|t| t == &current) {
        tokens.push(current);
    }

    if tokens.is_empty() {
        return None;
    }

    let expr = tokens
        .into_iter()
        .take(12)
        .map(|tok| format!("\"{}\"*", tok.replace('"', "\"\"")))
        .collect::<Vec<_>>()
        .join(" ");
    Some(expr)
}

fn escape_like_pattern(term: &str) -> String {
    let mut out = String::with_capacity(term.len() + 2);
    out.push('%');
    for ch in term.chars() {
        match ch {
            '\\' | '%' | '_' => {
                out.push('\\');
                out.push(ch);
            }
            _ => out.push(ch),
        }
    }
    out.push('%');
    out
}

fn collapse_whitespace(text: &str) -> String {
    let mut out = String::with_capacity(text.len().min(256));
    let mut prev_space = true;
    for ch in text.chars() {
        if ch.is_whitespace() {
            if !prev_space {
                out.push(' ');
                prev_space = true;
            }
        } else {
            out.push(ch);
            prev_space = false;
        }
    }
    out.trim().to_string()
}

/// 在 `text` 中大小写不敏感查找 `needle` 首次命中的字符下标（按 `char` 计，确保 UTF-8 安全）。
fn find_char_match_range(text: &str, needle: &str) -> Option<(usize, usize)> {
    let needle_chars: Vec<char> = needle.to_lowercase().chars().collect();
    if needle_chars.is_empty() {
        return None;
    }
    let hay_chars: Vec<char> = text.chars().collect();
    let hay_lower: Vec<char> = hay_chars
        .iter()
        .map(|c| c.to_lowercase().next().unwrap_or(*c))
        .collect();

    if needle_chars.len() > hay_lower.len() {
        return None;
    }
    for start in 0..=(hay_lower.len() - needle_chars.len()) {
        if hay_lower[start..start + needle_chars.len()] == needle_chars[..] {
            return Some((start, start + needle_chars.len()));
        }
    }
    None
}

fn build_context_snippet(
    body: &str,
    summary: &str,
    full_query: &str,
    terms: &[String],
) -> String {
    let clean_body = collapse_whitespace(body);
    if !clean_body.is_empty() {
        let hit_range = find_char_match_range(&clean_body, full_query)
            .or_else(|| terms.iter().find_map(|t| find_char_match_range(&clean_body, t)));

        if let Some((start, end)) = hit_range {
            let chars: Vec<char> = clean_body.chars().collect();
            let win_start = start.saturating_sub(SNIPPET_SIDE_CHARS);
            let win_end = (end + SNIPPET_SIDE_CHARS).min(chars.len());
            let mut snippet = String::new();
            if win_start > 0 {
                snippet.push_str("...");
            }
            for &ch in &chars[win_start..win_end] {
                snippet.push(ch);
            }
            if win_end < chars.len() {
                snippet.push_str("...");
            }
            return snippet;
        }
    }

    if !summary.trim().is_empty() {
        return summary.trim().to_string();
    }

    let chars: Vec<char> = clean_body.chars().take(120).collect();
    chars.into_iter().collect()
}

fn count_occurrences_ci(haystack_lower: &str, needle_lower: &str) -> usize {
    if needle_lower.is_empty() {
        return 0;
    }
    haystack_lower.matches(needle_lower).count()
}

struct CandidateDoc {
    id: String,
    kind: String,
    name: String,
    rel_path: String,
    summary: String,
    tags: String,
    body: String,
    fts_bm25: Option<f64>,
}

fn compute_relevance_score(doc: &CandidateDoc, query_lower: &str, terms_lower: &[String]) -> f64 {
    let mut score = 0.0f64;

    if let Some(rank) = doc.fts_bm25 {
        // SQLite FTS5 bm25() 越小（越负）越相关
        let normalized_fts = (-rank).clamp(0.0, 50.0);
        score += 15.0 + normalized_fts;
    }

    let name_lower = doc.name.to_lowercase();
    let tags_lower = doc.tags.to_lowercase();
    let body_lower = doc.body.to_lowercase();

    // 标题精确命中加权置顶
    if name_lower == query_lower {
        score += 1000.0;
    } else if name_lower.starts_with(query_lower) {
        score += 320.0;
    } else if name_lower.contains(query_lower) {
        score += 160.0;
    } else if !terms_lower.is_empty() && terms_lower.iter().all(|t| name_lower.contains(t)) {
        score += 120.0;
    } else {
        for term in terms_lower {
            if name_lower.contains(term) {
                score += 45.0;
            }
        }
    }

    // 标签命中加权
    if tags_lower
        .split_whitespace()
        .any(|tag| tag == query_lower)
    {
        score += 80.0;
    } else if tags_lower.contains(query_lower) {
        score += 40.0;
    } else {
        for term in terms_lower {
            if tags_lower.contains(term) {
                score += 18.0;
            }
        }
    }

    // 正文命中与词频加权
    let full_hits = count_occurrences_ci(&body_lower, query_lower);
    if full_hits > 0 {
        score += 25.0 + (full_hits.min(10) as f64) * 2.0;
    } else {
        for term in terms_lower {
            let term_hits = count_occurrences_ci(&body_lower, term);
            if term_hits > 0 {
                score += 10.0 + (term_hits.min(6) as f64) * 1.5;
            }
        }
    }

    if score <= 0.0 {
        1.0
    } else {
        score
    }
}

impl NovelFtsIndex {
    fn with_fresh_index<T, F>(&self, vault_root: &Path, op: F) -> Result<T, String>
    where
        F: FnOnce(&CachedVaultIndex) -> Result<T, String>,
    {
        let key = canonical_vault_key(vault_root);
        let fingerprint = compute_vault_fingerprint(&key)?;

        let mut cache_guard = self
            .cache
            .lock()
            .map_err(|_| "小说索引缓存锁异常".to_string())?;

        let needs_rebuild = cache_guard
            .get(&key)
            .is_none_or(|entry| entry.fingerprint != fingerprint);

        if needs_rebuild {
            let rebuilt = CachedVaultIndex::build(&key, fingerprint)?;
            cache_guard.insert(key.clone(), rebuilt);
        }

        let cached = cache_guard
            .get(&key)
            .ok_or_else(|| "无法获取重建后的小说索引缓存".to_string())?;
        op(cached)
    }

    /// 列出小说 Vault 中的全部实体摘要；支持按 `kind_filter`（如 `"character"`）筛选。
    pub fn list_entities_summary(
        &self,
        vault_root: &Path,
        kind_filter: Option<&str>,
    ) -> Result<Vec<NovelEntitySummary>, String> {
        let normalized_filter = kind_filter
            .map(str::trim)
            .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"))
            .map(str::to_ascii_lowercase);

        self.with_fresh_index(vault_root, |cached| {
            let list = match normalized_filter.as_deref() {
                Some(kind) => cached
                    .entities
                    .iter()
                    .filter(|e| e.kind.eq_ignore_ascii_case(kind))
                    .cloned()
                    .collect(),
                None => cached.entities.clone(),
            };
            Ok(list)
        })
    }

    /// 毫秒级 FTS5 + 中文子串双路全文检索，空查询返回空列表，结果按相关性降序且标题精确命中加权置顶。
    pub fn fast_search(
        &self,
        vault_root: &Path,
        query: &str,
        limit: usize,
    ) -> Result<Vec<NovelSearchHit>, String> {
        let trimmed = query.trim();
        if trimmed.is_empty() || limit == 0 {
            if !vault_root.exists() || !vault_root.is_dir() {
                return Err(format!("小说 Vault 目录不存在或不可访问: {}", vault_root.display()));
            }
            return Ok(Vec::new());
        }

        let query_lower = trimmed.to_lowercase();
        let terms_lower: Vec<String> = trimmed
            .split_whitespace()
            .map(str::to_lowercase)
            .filter(|t| !t.is_empty())
            .take(8)
            .collect();
        let fts_query = build_fts5_match_query(trimmed);
        let candidate_cap = (limit.saturating_mul(4)).clamp(40, 400);

        self.with_fresh_index(vault_root, |cached| {
            let mut candidates: HashMap<String, CandidateDoc> = HashMap::new();

            // 路径 1：SQLite FTS5 BM25 检索（英文词前缀、分词高亮与多词相关性）
            if let Some(ref match_expr) = fts_query {
                let sql = "
                    SELECT f.entity_id, f.kind, f.name, f.rel_path,
                           bm25(docs_fts, 0.0, 0.0, 10.0, 0.0, 5.0, 1.0) AS rank,
                           p.summary, p.tags, p.body
                    FROM docs_fts f
                    JOIN docs_plain p ON p.entity_id = f.entity_id
                    WHERE docs_fts MATCH ?1
                    ORDER BY rank ASC
                    LIMIT ?2
                ";
                if let Ok(mut stmt) = cached.conn.prepare(sql) {
                    if let Ok(rows) = stmt.query_map(
                        params![match_expr, candidate_cap as i64],
                        |row| {
                            Ok(CandidateDoc {
                                id: row.get(0)?,
                                kind: row.get(1)?,
                                name: row.get(2)?,
                                rel_path: row.get(3)?,
                                fts_bm25: Some(row.get(4)?),
                                summary: row.get(5)?,
                                tags: row.get(6)?,
                                body: row.get(7)?,
                            })
                        },
                    ) {
                        for doc in rows.flatten() {
                            candidates.insert(doc.id.clone(), doc);
                        }
                    }
                }
            }

            // 路径 2：普通表 LIKE 双路补全（确保中文任意 2 字及以上子串与英文子串 100% 召回）
            if !terms_lower.is_empty() {
                let mut clauses: Vec<String> = Vec::with_capacity(terms_lower.len());
                let mut bind_values: Vec<SqlValue> = Vec::with_capacity(terms_lower.len() + 1);

                for (idx, term) in terms_lower.iter().enumerate() {
                    let placeholder = idx + 1;
                    clauses.push(format!(
                        "(LOWER(name) LIKE ?{placeholder} ESCAPE '\\' \
                          OR LOWER(tags) LIKE ?{placeholder} ESCAPE '\\' \
                          OR LOWER(body) LIKE ?{placeholder} ESCAPE '\\')"
                    ));
                    bind_values.push(SqlValue::Text(escape_like_pattern(term)));
                }
                let limit_placeholder = terms_lower.len() + 1;
                bind_values.push(SqlValue::Integer(candidate_cap as i64));

                let like_sql = format!(
                    "SELECT entity_id, kind, name, rel_path, summary, tags, body
                     FROM docs_plain
                     WHERE {}
                     LIMIT ?{limit_placeholder}",
                    clauses.join(" AND ")
                );

                let mut stmt = cached
                    .conn
                    .prepare(&like_sql)
                    .map_err(|e| format!("准备中文子串补全检索语句失败: {e}"))?;
                let rows = stmt
                    .query_map(rusqlite::params_from_iter(bind_values.iter()), |row| {
                        Ok(CandidateDoc {
                            id: row.get(0)?,
                            kind: row.get(1)?,
                            name: row.get(2)?,
                            rel_path: row.get(3)?,
                            summary: row.get(4)?,
                            tags: row.get(5)?,
                            body: row.get(6)?,
                            fts_bm25: None,
                        })
                    })
                    .map_err(|e| format!("执行中文子串补全检索失败: {e}"))?;

                for doc in rows.flatten() {
                    candidates.entry(doc.id.clone()).or_insert(doc);
                }
            }

            let mut hits: Vec<NovelSearchHit> = candidates
                .into_values()
                .map(|doc| {
                    let score = compute_relevance_score(&doc, &query_lower, &terms_lower);
                    let snippet =
                        build_context_snippet(&doc.body, &doc.summary, trimmed, &terms_lower);
                    NovelSearchHit {
                        id: doc.id,
                        kind: doc.kind,
                        name: doc.name,
                        rel_path: doc.rel_path,
                        snippet,
                        score,
                    }
                })
                .collect();

            hits.sort_by(|a, b| {
                b.score
                    .total_cmp(&a.score)
                    .then_with(|| a.rel_path.cmp(&b.rel_path))
            });
            hits.truncate(limit);
            Ok(hits)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::SystemTime;

    static TEST_SEQ: AtomicU64 = AtomicU64::new(0);

    fn temp_vault(tag: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!(
            "koka_novel_fts_test_{tag}_{}_{}_{}",
            std::process::id(),
            nanos,
            TEST_SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write_md(root: &Path, rel: &str, content: &str) {
        let full = root.join(rel);
        if let Some(parent) = full.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(full, content).unwrap();
    }

    #[test]
    fn classifies_chinese_and_english_entity_kinds() {
        let vault = temp_vault("kinds");
        write_md(&vault, "characters/alice.md", "# 艾莉丝\n主角法师。");
        write_md(&vault, "角色档案/林霜.md", "# 林霜\n北境剑客。");
        write_md(&vault, "events/eclipse.md", "# 血月之夜\n灾变爆发。");
        write_md(&vault, "历史事件/建国战争.md", "# 建国战争\n历时十年。");
        write_md(&vault, "countries/valoria.md", "# 瓦洛里亚\n海上帝国。");
        write_md(&vault, "势力/星穹议会.md", "# 星穹议会\n法师联盟。");
        write_md(&vault, "world/magic.md", "# 魔导体系\n以太共鸣。");
        write_md(&vault, "世界设定/历法.md", "# 历法\n星历纪年。");
        write_md(&vault, "chapters/ch01.md", "# 第一章 启程\n故事开始。");
        write_md(&vault, "小说正文/第二章.markdown", "# 第二章 迷雾\n踏入深林。");
        write_md(&vault, "misc/note.md", "# 随笔\n灵感碎片。");

        let scanned = scan_novel_entities(&vault).unwrap();
        let kind_by_path: HashMap<String, String> = scanned
            .into_iter()
            .map(|(e, _)| (e.rel_path, e.kind))
            .collect();

        assert_eq!(kind_by_path["characters/alice.md"], "character");
        assert_eq!(kind_by_path["角色档案/林霜.md"], "character");
        assert_eq!(kind_by_path["events/eclipse.md"], "event");
        assert_eq!(kind_by_path["历史事件/建国战争.md"], "event");
        assert_eq!(kind_by_path["countries/valoria.md"], "country");
        assert_eq!(kind_by_path["势力/星穹议会.md"], "country");
        assert_eq!(kind_by_path["world/magic.md"], "world");
        assert_eq!(kind_by_path["世界设定/历法.md"], "world");
        assert_eq!(kind_by_path["chapters/ch01.md"], "chapter");
        assert_eq!(kind_by_path["小说正文/第二章.markdown"], "chapter");
        assert_eq!(kind_by_path["misc/note.md"], "other");

        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn parses_yaml_frontmatter_and_fallback_summary() {
        let vault = temp_vault("frontmatter");
        write_md(
            &vault,
            "characters/hero.md",
            "---\nid: char-001\nname: \"阿莱克西斯\"\nsummary: 帝国第七骑士团团长\ntags: [主角, 骑士, \"星辉\"]\n---\n\n正文详细经历。",
        );
        write_md(
            &vault,
            "events/multiline.md",
            "---\ntitle: 银月盟约\ntags:\n  - 政治\n  - 外交\n---\n\n# 银月盟约\n> **核心内容**：`星辰帝国`与北境诸侯签署停战协议。",
        );
        write_md(
            &vault,
            "world/no_fm.md",
            "# 以太潮汐\n每隔百年出现一次的魔力风暴，席卷整片大陆。",
        );

        let scanned = scan_novel_entities(&vault).unwrap();
        let by_path: HashMap<String, NovelEntitySummary> = scanned
            .into_iter()
            .map(|(e, _)| (e.rel_path.clone(), e))
            .collect();

        let hero = &by_path["characters/hero.md"];
        assert_eq!(hero.id, "char-001");
        assert_eq!(hero.name, "阿莱克西斯");
        assert_eq!(hero.summary, "帝国第七骑士团团长");
        assert_eq!(hero.tags, vec!["主角", "骑士", "星辉"]);

        let multi = &by_path["events/multiline.md"];
        assert_eq!(multi.name, "银月盟约");
        assert_eq!(multi.tags, vec!["政治", "外交"]);
        assert!(!multi.summary.contains('#'));
        assert!(!multi.summary.contains('*'));
        assert!(!multi.summary.contains('>'));
        assert!(!multi.summary.contains('`'));
        assert!(multi.summary.contains("星辰帝国"));

        let no_fm = &by_path["world/no_fm.md"];
        assert_eq!(no_fm.name, "以太潮汐");
        assert!(no_fm.summary.contains("每隔百年出现一次的魔力风暴"));

        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn skips_hidden_trash_ocstudio_assets_and_exports_dirs() {
        let vault = temp_vault("skip_dirs");
        write_md(&vault, ".git/HEAD.md", "# git");
        write_md(&vault, ".ocstudio/meta.md", "# ocstudio");
        write_md(&vault, ".trash/deleted.md", "# deleted");
        write_md(&vault, ".hidden/secret.md", "# hidden");
        write_md(&vault, "assets/readme.md", "# assets");
        write_md(&vault, "node_modules/pkg/doc.md", "# dep");
        write_md(&vault, "exports/book.md", "# export");
        write_md(&vault, "characters/valid.md", "# 合法角色\n有效设定。");

        let scanned = scan_novel_entities(&vault).unwrap();
        assert_eq!(scanned.len(), 1);
        assert_eq!(scanned[0].0.rel_path, "characters/valid.md");

        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn fast_search_hits_chinese_substrings_english_prefixes_and_boosts_exact_title() {
        let vault = temp_vault("search");
        write_md(
            &vault,
            "characters/dragon_lord.md",
            "---\nid: c-dragon\nname: 星辰龙王\ntags: [Dragonborn, 龙族]\n---\n\n沉睡在古老火山深处的星辰龙王，掌握着失落的龙语魔法。",
        );
        write_md(
            &vault,
            "chapters/ch01.md",
            "# 第一章 传说\n古籍反复提到星辰龙王、星辰龙王与星辰龙王的三次降临，以及远古的龙语契约。",
        );
        write_md(
            &vault,
            "world/chronicle.md",
            "# 编年史\n古老的星辰帝国建立于第三纪元，曾与龙族爆发星穹大战。",
        );

        let index = NovelFtsIndex::default();

        // 空查询返回空列表
        assert!(index.fast_search(&vault, "   ", 10).unwrap().is_empty());

        // 标题精确命中置顶（尽管 ch01 正文出现多次“星辰龙王”）
        let exact_hits = index.fast_search(&vault, "星辰龙王", 10).unwrap();
        assert!(exact_hits.len() >= 2);
        assert_eq!(exact_hits[0].id, "c-dragon");
        assert!(exact_hits[0].score > exact_hits[1].score);
        assert!(exact_hits[0].snippet.contains("星辰龙王"));

        // 中文任意 2 字及以上正文中间片段精准召回
        let cn_mid_hits = index.fast_search(&vault, "第三纪元", 10).unwrap();
        assert_eq!(cn_mid_hits.len(), 1);
        assert_eq!(cn_mid_hits[0].rel_path, "world/chronicle.md");
        assert!(cn_mid_hits[0].snippet.contains("第三纪元"));

        // 英文词前缀高速命中（大小写不敏感）
        let en_prefix_hits = index.fast_search(&vault, "dragon", 10).unwrap();
        assert_eq!(en_prefix_hits.len(), 1);
        assert_eq!(en_prefix_hits[0].id, "c-dragon");

        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn fingerprint_invalidation_refreshes_index_after_disk_modification() {
        let vault = temp_vault("refresh");
        write_md(
            &vault,
            "characters/mage.md",
            "---\nid: mage-1\nname: 瑟琳娜\n---\n\n擅长寒冰魔法的宫廷导师。",
        );

        let index = NovelFtsIndex::default();
        let before = index.fast_search(&vault, "雷霆圣剑", 10).unwrap();
        assert!(before.is_empty());

        // 修改已有文件并新增实体
        write_md(
            &vault,
            "characters/mage.md",
            "---\nid: mage-1\nname: 瑟琳娜\n---\n\n觉醒了雷霆圣剑之力的传奇魔导师，守护整个北境王国。",
        );
        write_md(
            &vault,
            "events/awakening.md",
            "# 圣剑觉醒\n雷霆圣剑在极光祭坛重现人间。",
        );

        let after = index.fast_search(&vault, "雷霆圣剑", 10).unwrap();
        assert_eq!(after.len(), 2);

        let all_entities = index.list_entities_summary(&vault, None).unwrap();
        assert_eq!(all_entities.len(), 2);

        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn list_entities_summary_filters_by_kind() {
        let vault = temp_vault("filter_kind");
        write_md(&vault, "characters/a.md", "# 角色甲\n简介");
        write_md(&vault, "characters/b.md", "# 角色乙\n简介");
        write_md(&vault, "events/e1.md", "# 事件一\n简介");
        write_md(&vault, "world/w1.md", "# 世界观一\n简介");

        let index = NovelFtsIndex::default();
        let all = index.list_entities_summary(&vault, None).unwrap();
        assert_eq!(all.len(), 4);

        let chars = index
            .list_entities_summary(&vault, Some("character"))
            .unwrap();
        assert_eq!(chars.len(), 2);
        assert!(chars.iter().all(|e| e.kind == "character"));

        let events = index.list_entities_summary(&vault, Some("event")).unwrap();
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].name, "事件一");

        let empty = index.list_entities_summary(&vault, Some("country")).unwrap();
        assert!(empty.is_empty());

        let _ = fs::remove_dir_all(&vault);
    }
}
