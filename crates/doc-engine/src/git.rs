use std::io::ErrorKind;
use std::path::Path;
use std::process::Output;
use studio_core::fs_guard::resolve_safe_relative;
use studio_protocol::{DocGitCommitEntry, DocGitStatus};

use crate::fs_ops::normalize_rel_path;
use crate::new_hidden_command;

const DEFAULT_GIT_LOG_LIMIT: usize = 30;
const MAX_GIT_LOG_LIMIT: usize = 200;

fn run_git(root: &Path, args: &[&str]) -> Result<Output, std::io::Error> {
    new_hidden_command("git")
        .args(["-c", "core.quotepath=false"])
        .args(args)
        .current_dir(root)
        .env("GIT_TERMINAL_PROMPT", "0")
        .output()
}

fn parse_branch_header(header_line: &str) -> Option<String> {
    let trimmed = header_line.strip_prefix("## ")?.trim();
    if trimmed.is_empty() {
        return None;
    }
    // 例如 `## No commits yet on main` / `## Initial commit on main`
    if let Some((_, branch)) = trimmed.split_once(" on ") {
        let name = branch.trim();
        if !name.is_empty() {
            return Some(name.to_string());
        }
    }
    if trimmed.starts_with("HEAD ") || trimmed == "HEAD" {
        return Some("HEAD".to_string());
    }
    let before_upstream = trimmed.split("...").next().unwrap_or(trimmed).trim();
    let branch_token = before_upstream.split_whitespace().next().unwrap_or("");
    if branch_token.is_empty() {
        None
    } else {
        Some(branch_token.to_string())
    }
}

fn parse_porcelain_file_path(line: &str) -> Option<String> {
    if line.len() <= 3 {
        return None;
    }
    let raw = line[3..].trim();
    if raw.is_empty() {
        return None;
    }
    let unquoted = raw.trim_matches('"');
    Some(unquoted.to_string())
}

fn validate_git_commit_ref(commit_hash: &str) -> Result<String, String> {
    let trimmed = commit_hash.trim();
    if trimmed.is_empty() {
        return Err("提交哈希不能为空".to_string());
    }
    if trimmed.len() > 64 {
        return Err("提交引用长度超出合法范围".to_string());
    }
    if trimmed.starts_with('-') || trimmed.contains("..") || trimmed.contains(':') {
        return Err(format!("非法的 Git 提交标识: {trimmed}"));
    }
    let valid = trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '~' | '^' | '_' | '-' | '.'));
    if !valid {
        return Err(format!("非法的 Git 提交标识: {trimmed}"));
    }
    Ok(trimmed.to_string())
}

/// 查询文档根目录的 Git 状态（是否安装 Git、是否处于仓库、当前分支、脏文件数与清单）。
pub fn git_status(root: &Path) -> Result<DocGitStatus, String> {
    if !root.is_dir() {
        return Err(format!("文档根目录不存在: {}", root.display()));
    }
    let probe = match run_git(root, &["rev-parse", "--is-inside-work-tree"]) {
        Ok(out) => out,
        Err(e) if e.kind() == ErrorKind::NotFound => {
            return Ok(DocGitStatus {
                git_available: false,
                is_repo: false,
                branch: None,
                dirty_count: 0,
                changed_files: Vec::new(),
            });
        }
        Err(e) => return Err(format!("检测 Git 环境失败: {e}")),
    };

    let inside = probe.status.success()
        && String::from_utf8_lossy(&probe.stdout).trim() == "true";
    if !inside {
        return Ok(DocGitStatus {
            git_available: true,
            is_repo: false,
            branch: None,
            dirty_count: 0,
            changed_files: Vec::new(),
        });
    }

    let status_out = run_git(root, &["status", "--porcelain=v1", "-b"])
        .map_err(|e| format!("执行 git status 失败: {e}"))?;
    if !status_out.status.success() {
        let stderr = String::from_utf8_lossy(&status_out.stderr).trim().to_string();
        return Err(format!("获取 Git 状态失败: {stderr}"));
    }

    let stdout = String::from_utf8_lossy(&status_out.stdout);
    let mut branch: Option<String> = None;
    let mut changed_files: Vec<String> = Vec::new();
    for line in stdout.lines() {
        if line.starts_with("## ") {
            branch = parse_branch_header(line);
        } else if let Some(path) = parse_porcelain_file_path(line) {
            changed_files.push(path);
        }
    }

    Ok(DocGitStatus {
        git_available: true,
        is_repo: true,
        branch,
        dirty_count: changed_files.len(),
        changed_files,
    })
}

/// 读取文档根目录或指定文件的 Git 提交历史。
pub fn git_log(
    root: &Path,
    rel_path: Option<&str>,
    limit: usize,
) -> Result<Vec<DocGitCommitEntry>, String> {
    if !root.is_dir() {
        return Err(format!("文档根目录不存在: {}", root.display()));
    }
    let effective_limit = if limit == 0 {
        DEFAULT_GIT_LOG_LIMIT
    } else {
        limit.min(MAX_GIT_LOG_LIMIT)
    };
    let limit_arg = effective_limit.to_string();

    let safe_rel = if let Some(p) = rel_path.map(str::trim).filter(|s| !s.is_empty()) {
        let norm = normalize_rel_path(p)?;
        let _ = resolve_safe_relative(root, &norm)?;
        Some(norm)
    } else {
        None
    };

    let mut args: Vec<&str> = vec![
        "log",
        "-n",
        &limit_arg,
        "--format=%H%x1f%h%x1f%s%x1f%cI%x1f%an%x1e",
    ];
    if let Some(ref p) = safe_rel {
        args.push("--");
        args.push(p.as_str());
    }

    let out = match run_git(root, &args) {
        Ok(o) => o,
        Err(e) if e.kind() == ErrorKind::NotFound => {
            return Err("系统未安装 Git，无法读取提交历史".to_string());
        }
        Err(e) => return Err(format!("执行 git log 失败: {e}")),
    };

    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        let lower = stderr.to_ascii_lowercase();
        if lower.contains("does not have any commits yet")
            || lower.contains("bad default revision")
            || lower.contains("unknown revision")
        {
            return Ok(Vec::new());
        }
        return Err(format!("读取 Git 提交历史失败: {}", stderr.trim()));
    }

    let stdout = String::from_utf8_lossy(&out.stdout);
    let mut commits = Vec::new();
    for raw_record in stdout.split('\x1e') {
        let record = raw_record.trim();
        if record.is_empty() {
            continue;
        }
        let mut fields = record.split('\x1f');
        let (Some(hash), Some(short_hash), Some(message), Some(date), Some(author)) = (
            fields.next(),
            fields.next(),
            fields.next(),
            fields.next(),
            fields.next(),
        ) else {
            continue;
        };
        commits.push(DocGitCommitEntry {
            hash: hash.to_string(),
            short_hash: short_hash.to_string(),
            message: message.to_string(),
            date: date.to_string(),
            author: author.to_string(),
        });
    }
    Ok(commits)
}

/// 将文档根目录当前全部变更暂存并提交，返回新提交短哈希。
pub fn git_commit(root: &Path, message: &str) -> Result<String, String> {
    if !root.is_dir() {
        return Err(format!("文档根目录不存在: {}", root.display()));
    }
    let msg = message.trim();
    if msg.is_empty() {
        return Err("Git 提交说明不能为空".to_string());
    }

    let add_out = match run_git(root, &["add", "-A"]) {
        Ok(o) => o,
        Err(e) if e.kind() == ErrorKind::NotFound => {
            return Err("系统未安装 Git，无法执行提交".to_string());
        }
        Err(e) => return Err(format!("执行 git add 失败: {e}")),
    };
    if !add_out.status.success() {
        let stderr = String::from_utf8_lossy(&add_out.stderr).trim().to_string();
        return Err(format!("暂存文档变更失败: {stderr}"));
    }

    let diff_out = run_git(root, &["diff", "--cached", "--quiet"])
        .map_err(|e| format!("检查待提交变更失败: {e}"))?;
    if diff_out.status.success() {
        return Err("当前工作区没有需要提交的变更".to_string());
    }

    let commit_out = run_git(root, &["commit", "-m", msg])
        .map_err(|e| format!("执行 git commit 失败: {e}"))?;
    if !commit_out.status.success() {
        let stderr = String::from_utf8_lossy(&commit_out.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&commit_out.stdout).trim().to_string();
        let detail = if !stderr.is_empty() { stderr } else { stdout };
        return Err(format!("Git 提交失败: {detail}"));
    }

    if let Ok(rev_out) = run_git(root, &["rev-parse", "--short", "HEAD"]) {
        if rev_out.status.success() {
            let short_hash = String::from_utf8_lossy(&rev_out.stdout).trim().to_string();
            if !short_hash.is_empty() {
                return Ok(short_hash);
            }
        }
    }
    Ok(String::from_utf8_lossy(&commit_out.stdout).trim().to_string())
}

/// 读取指定历史提交中的文档内容（不直接改写工作区文件，供前端预览或按需恢复）。
pub fn git_restore_file(root: &Path, commit_hash: &str, rel_path: &str) -> Result<String, String> {
    if !root.is_dir() {
        return Err(format!("文档根目录不存在: {}", root.display()));
    }
    let valid_ref = validate_git_commit_ref(commit_hash)?;
    let norm_rel = normalize_rel_path(rel_path)?;
    let _ = resolve_safe_relative(root, &norm_rel)?;

    // 使用 `<rev>:./<rel>` 语法，确保当文档根目录为仓库子目录时仍能正确定位历史文件
    let spec = format!("{valid_ref}:./{norm_rel}");
    let out = match run_git(root, &["show", &spec]) {
        Ok(o) => o,
        Err(e) if e.kind() == ErrorKind::NotFound => {
            return Err("系统未安装 Git，无法读取历史版本".to_string());
        }
        Err(e) => return Err(format!("执行 git show 失败: {e}")),
    };
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(format!("读取历史提交文件失败 ({spec}): {stderr}"));
    }

    String::from_utf8(out.stdout)
        .map_err(|e| format!("历史提交文件内容不是有效 UTF-8 文本: {e}"))
}
