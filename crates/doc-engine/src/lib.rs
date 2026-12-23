pub mod fs_ops;
pub mod git;
pub mod settings;
pub mod typst;

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::process::Command;
use studio_core::fs_guard::{resolve_safe_relative, AuthorizedDirs};
use studio_protocol::WorkspaceId;

pub use fs_ops::{
    create_doc_file, delete_doc_file, list_doc_tree, metadata_mtime_ms, path_mtime_ms,
    read_doc_file, rename_doc_file, save_doc_asset, save_doc_file,
};
pub use git::{git_commit, git_log, git_restore_file, git_status};
pub use settings::{
    get_last_doc_root, get_recent_doc_roots, infer_root_name, load_doc_settings,
    normalize_root_display_path, record_doc_root, remove_recent_doc_root,
    restore_authorized_doc_roots, save_doc_settings, upsert_recent_doc_root, DocSettings,
    DOC_SETTINGS_FILE, MAX_RECENT_DOC_ROOTS,
};
pub use typst::{compile_typst_file, TypstCache};

/// 文档批注引擎支持的核心文档扩展名白名单。
pub const SUPPORTED_DOC_EXTENSIONS: &[&str] = &["md", "markdown", "typ"];
/// 文档批注引擎允许粘贴/上传的图片资产扩展名白名单。
pub const SUPPORTED_ASSET_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "svg"];
/// 文档图片资产单文件上限（8 MiB）。
pub const MAX_DOC_ASSET_BYTES: usize = 8 * 1024 * 1024;

/// 文档引擎运行态描述信息。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DocEngineDescriptor {
    pub workspace: WorkspaceId,
    pub ready: bool,
    pub supported_extensions: Vec<String>,
}

pub fn engine_descriptor() -> DocEngineDescriptor {
    DocEngineDescriptor {
        workspace: WorkspaceId::Doc,
        ready: true,
        supported_extensions: SUPPORTED_DOC_EXTENSIONS
            .iter()
            .map(|ext| (*ext).to_string())
            .collect(),
    }
}

pub fn is_supported_doc_extension(ext: &str) -> bool {
    let lower = ext.trim().trim_start_matches('.').to_ascii_lowercase();
    SUPPORTED_DOC_EXTENSIONS.contains(&lower.as_str())
}

pub fn is_supported_asset_extension(ext: &str) -> bool {
    let lower = ext.trim().trim_start_matches('.').to_ascii_lowercase();
    SUPPORTED_ASSET_EXTENSIONS.contains(&lower.as_str())
}

/// 构造无黑框子进程命令（Windows 上自动附加 `CREATE_NO_WINDOW` 标志位）。
pub(crate) fn new_hidden_command(program: &str) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// 校验并返回已授权文档目录下允许读写的 `.md` / `.markdown` / `.typ` 文件安全路径。
pub fn resolve_authorized_doc_file(
    auth: &AuthorizedDirs,
    dir_path: &str,
    rel_file: &str,
) -> Result<PathBuf, String> {
    let base = auth.ensure(dir_path)?;
    let target = resolve_safe_relative(&base, rel_file)?;
    let allowed = target
        .extension()
        .and_then(|s| s.to_str())
        .is_some_and(is_supported_doc_extension);
    if !allowed {
        return Err(format!("不支持的文档批注文件格式: {rel_file}"));
    }
    Ok(target)
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
    use base64::Engine;
    use std::fs;
    use std::path::Path;
    use std::sync::atomic::{AtomicU64, Ordering};
    use studio_core::fs_guard::unix_ms_now;

    static TEST_SEQ: AtomicU64 = AtomicU64::new(0);

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "koka_doc_engine_test_{tag}_{}_{}_{}",
            std::process::id(),
            unix_ms_now(),
            TEST_SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn doc_engine_health_check_and_extensions() {
        let desc = engine_descriptor();
        assert_eq!(desc.workspace, WorkspaceId::Doc);
        assert!(desc.ready);
        let json = serde_json::to_value(&desc).unwrap();
        assert_eq!(json["workspace"], "doc");
        assert!(is_supported_doc_extension("md"));
        assert!(is_supported_doc_extension(".markdown"));
        assert!(is_supported_doc_extension(".typ"));
        assert!(!is_supported_doc_extension("exe"));
        assert!(is_supported_asset_extension("png"));
        assert!(is_supported_asset_extension(".SVG"));
        assert!(!is_supported_asset_extension("html"));

        let tmp = temp_dir("auth");
        let auth = AuthorizedDirs::default();
        auth.authorize(&tmp);
        assert!(resolve_authorized_doc_file(&auth, tmp.to_str().unwrap(), "notes/ch1.md").is_ok());
        assert!(resolve_authorized_doc_file(&auth, tmp.to_str().unwrap(), "../escape.md").is_err());
        assert!(resolve_authorized_doc_file(&auth, tmp.to_str().unwrap(), "bad.exe").is_err());
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn list_doc_tree_filters_ignored_dirs_and_sorts_stably() {
        let root = temp_dir("tree");
        // 应被忽略的目录与文件
        fs::create_dir_all(root.join(".git")).unwrap();
        fs::write(root.join(".git/config.md"), "ignored").unwrap();
        fs::create_dir_all(root.join("node_modules/pkg")).unwrap();
        fs::write(root.join("node_modules/pkg/README.md"), "ignored").unwrap();
        fs::create_dir_all(root.join(".snapshots")).unwrap();
        fs::write(root.join(".snapshots/s1.md"), "ignored").unwrap();
        fs::create_dir_all(root.join("target")).unwrap();
        fs::write(root.join("target/out.md"), "ignored").unwrap();
        fs::create_dir_all(root.join("dist")).unwrap();
        fs::write(root.join("dist/bundle.md"), "ignored").unwrap();
        fs::create_dir_all(root.join(".hidden_sys")).unwrap();
        fs::write(root.join(".hidden_sys/secret.md"), "ignored").unwrap();
        fs::write(root.join("binary.exe"), "ignored").unwrap();
        fs::write(root.join("notes.txt"), "ignored").unwrap();

        // 合法目录与文档
        fs::create_dir_all(root.join("empty_folder")).unwrap();
        fs::create_dir_all(root.join("zeta_docs")).unwrap();
        fs::write(root.join("zeta_docs/b.typ"), "= Title").unwrap();
        fs::write(root.join("zeta_docs/a.markdown"), "# A").unwrap();
        fs::create_dir_all(root.join("alpha_docs/sub")).unwrap();
        fs::write(root.join("alpha_docs/sub/ch1.md"), "# Ch1").unwrap();
        fs::write(root.join("README.md"), "# Root").unwrap();
        fs::write(root.join("appendix.typ"), "= Appendix").unwrap();

        let tree = list_doc_tree(&root).unwrap();
        let top_names: Vec<&str> = tree.iter().map(|n| n.name.as_str()).collect();
        // 含子项目录在前（alpha_docs, zeta_docs），空目录在后（empty_folder），最后是按名称升序的文件
        assert_eq!(
            top_names,
            vec![
                "alpha_docs",
                "zeta_docs",
                "empty_folder",
                "appendix.typ",
                "README.md"
            ]
        );
        assert!(tree[0].is_dir);
        assert_eq!(tree[0].children[0].rel_path, "alpha_docs/sub");
        assert_eq!(
            tree[0].children[0].children[0].rel_path,
            "alpha_docs/sub/ch1.md"
        );
        assert_eq!(tree[0].children[0].children[0].ext.as_deref(), Some("md"));

        let zeta_children: Vec<&str> = tree[1].children.iter().map(|n| n.name.as_str()).collect();
        assert_eq!(zeta_children, vec!["a.markdown", "b.typ"]);
        assert_eq!(tree[1].children[0].ext.as_deref(), Some("markdown"));
        assert_eq!(tree[1].children[1].ext.as_deref(), Some("typ"));

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn save_doc_file_detects_mtime_conflict_and_allows_force_save() {
        let root = temp_dir("conflict");
        let created = create_doc_file(&root, "spec/design.md", "v1").unwrap();
        assert_eq!(created.rel_path, "spec/design.md");
        assert_eq!(created.content, "v1");

        // 传入与磁盘不匹配的 expected_mtime_ms -> 拒绝覆写并返回当前磁盘快照
        let stale_mtime = created.mtime_ms.saturating_sub(1);
        let conflict = save_doc_file(&root, "spec/design.md", "v2-stale", Some(stale_mtime))
            .unwrap();
        assert!(!conflict.saved);
        assert!(conflict.conflict);
        assert_eq!(conflict.mtime_ms, created.mtime_ms);
        assert_eq!(conflict.disk_content.as_deref(), Some("v1"));

        // 磁盘内容保持原样未被破坏
        let still_v1 = read_doc_file(&root, "spec/design.md").unwrap();
        assert_eq!(still_v1.content, "v1");

        // 使用精确匹配 mtime 保存成功
        let ok_save =
            save_doc_file(&root, "spec/design.md", "v2-clean", Some(created.mtime_ms)).unwrap();
        assert!(ok_save.saved);
        assert!(!ok_save.conflict);
        assert!(ok_save.disk_content.is_none());
        assert_eq!(read_doc_file(&root, "spec/design.md").unwrap().content, "v2-clean");

        // 强制保存（expected_mtime_ms = None）始终成功覆写
        let forced = save_doc_file(&root, "spec/design.md", "v3-forced", None).unwrap();
        assert!(forced.saved);
        assert!(!forced.conflict);
        assert_eq!(
            read_doc_file(&root, "spec/design.md").unwrap().content,
            "v3-forced"
        );

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn path_traversal_blocked_across_all_doc_operations() {
        let root = temp_dir("traversal");
        create_doc_file(&root, "ok.md", "safe").unwrap();

        assert!(read_doc_file(&root, "../secret.md").is_err());
        assert!(read_doc_file(&root, "sub/../../secret.md").is_err());
        assert!(save_doc_file(&root, "../escape.md", "boom", None).is_err());
        assert!(create_doc_file(&root, "../escape.md", "boom").is_err());
        assert!(rename_doc_file(&root, "ok.md", "../escape.md").is_err());
        assert!(rename_doc_file(&root, "../ok.md", "safe.md").is_err());
        assert!(delete_doc_file(&root, "../ok.md").is_err());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn create_rename_and_delete_doc_file_lifecycle() {
        let root = temp_dir("crud");
        let f = create_doc_file(&root, "drafts/ch1.md", "# Chapter 1").unwrap();
        assert_eq!(f.rel_path, "drafts/ch1.md");
        assert_eq!(f.size_bytes, "# Chapter 1".len() as u64);

        // 重复创建必须报错
        assert!(create_doc_file(&root, "drafts/ch1.md", "dup").is_err());
        // 非白名单扩展必须报错
        assert!(create_doc_file(&root, "drafts/bad.txt", "no").is_err());

        // 跨子目录安全重命名
        let renamed = rename_doc_file(&root, "drafts/ch1.md", "published/chapter-01.markdown")
            .unwrap();
        assert_eq!(renamed, "published/chapter-01.markdown");
        assert!(read_doc_file(&root, "drafts/ch1.md").is_err());
        let read_back = read_doc_file(&root, "published/chapter-01.markdown").unwrap();
        assert_eq!(read_back.content, "# Chapter 1");

        // 重命名目标已存在时拒绝覆写
        create_doc_file(&root, "published/existing.md", "keep").unwrap();
        assert!(rename_doc_file(&root, "published/chapter-01.markdown", "published/existing.md").is_err());

        // 重命名到不允许的扩展必须报错
        assert!(rename_doc_file(&root, "published/chapter-01.markdown", "bad.exe").is_err());

        // 删除后不可再读
        delete_doc_file(&root, "published/chapter-01.markdown").unwrap();
        assert!(read_doc_file(&root, "published/chapter-01.markdown").is_err());
        assert!(delete_doc_file(&root, "published/chapter-01.markdown").is_err());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn save_doc_asset_content_addressed_dedup_and_extension_whitelist() {
        let root = temp_dir("assets");
        let payload = b"fake-png-binary-content-123456";
        let data_url = format!("data:image/png;base64,{}", BASE64_STANDARD.encode(payload));
        let raw_b64 = BASE64_STANDARD.encode(payload);

        let first = save_doc_asset(&root, "../evil:shot?.png", &data_url).unwrap();
        assert!(first.asset_path.starts_with("assets/"));
        assert!(first.asset_path.ends_with("-evil_shot.png"));
        assert_eq!(first.sha256_prefix.len(), 8);
        assert!(Path::new(&first.full_path).is_file());

        // 相同内容同名与不同名均直接复用已有内容寻址文件，不重复写入
        let second_same_name = save_doc_asset(&root, "../evil:shot?.png", &raw_b64).unwrap();
        assert_eq!(second_same_name.asset_path, first.asset_path);
        assert_eq!(second_same_name.sha256_prefix, first.sha256_prefix);

        let third_diff_name = save_doc_asset(&root, "copy.png", &raw_b64).unwrap();
        assert_eq!(third_diff_name.asset_path, first.asset_path);

        // 不同内容生成不同的 SHA-256 前缀路径
        let other = save_doc_asset(
            &root,
            "diagram.svg",
            &format!(
                "data:image/svg+xml;base64,{}",
                BASE64_STANDARD.encode(b"<svg></svg>")
            ),
        )
        .unwrap();
        assert_ne!(other.sha256_prefix, first.sha256_prefix);
        assert!(other.asset_path.ends_with("-diagram.svg"));

        // 仅允许图片白名单扩展
        assert!(save_doc_asset(&root, "payload.exe", &raw_b64).is_err());
        assert!(save_doc_asset(&root, "page.html", &raw_b64).is_err());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn save_doc_asset_enforces_8mib_limit() {
        let root = temp_dir("asset_limit");
        let oversized = vec![0xABu8; MAX_DOC_ASSET_BYTES + 1];
        let b64 = BASE64_STANDARD.encode(&oversized);
        let err = save_doc_asset(&root, "huge.png", &b64).unwrap_err();
        assert!(err.contains("8 MiB"));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn recent_doc_roots_dedup_reorder_cap_and_remove() {
        let cfg = temp_dir("doc_cfg");
        let base = temp_dir("doc_roots");
        let auth = AuthorizedDirs::default();

        let mut created_dirs = Vec::new();
        for idx in 0..12 {
            let d = base.join(format!("ws_{idx:02}"));
            fs::create_dir_all(&d).unwrap();
            record_doc_root(&cfg, d.to_str().unwrap()).unwrap();
            created_dirs.push(d);
        }

        // 最多保留 10 条，最新在最前
        let recent = get_recent_doc_roots(&cfg, &auth);
        assert_eq!(recent.len(), MAX_RECENT_DOC_ROOTS);
        assert_eq!(recent[0].name, "ws_11");
        assert_eq!(recent[9].name, "ws_02");

        // 带尾部斜杠重复记录已存在目录应去重并置顶
        let dup_with_slash = format!("{}\\", created_dirs[5].display());
        record_doc_root(&cfg, &dup_with_slash).unwrap();
        let reordered = get_recent_doc_roots(&cfg, &auth);
        assert_eq!(reordered.len(), MAX_RECENT_DOC_ROOTS);
        assert_eq!(reordered[0].name, "ws_05");
        assert_eq!(
            get_last_doc_root(&cfg, &auth).as_deref(),
            Some(reordered[0].path.as_str())
        );

        // 移除当前置顶目录后 last_root_dir 自动回落到下一条
        let after_remove =
            remove_recent_doc_root(&cfg, &auth, &reordered[0].path).unwrap();
        assert_eq!(after_remove.len(), MAX_RECENT_DOC_ROOTS - 1);
        assert_eq!(after_remove[0].name, "ws_11");
        assert_eq!(
            get_last_doc_root(&cfg, &auth).as_deref(),
            Some(after_remove[0].path.as_str())
        );

        // 启动恢复白名单能够重新授权已记录目录
        let fresh_auth = AuthorizedDirs::default();
        restore_authorized_doc_roots(&cfg, &fresh_auth);
        assert!(fresh_auth.ensure(&after_remove[0].path).is_ok());

        let _ = fs::remove_dir_all(&cfg);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn typst_cache_hits_on_matching_mtime_and_invalidates_on_change() {
        let root = temp_dir("typst_cache");
        let file_info = create_doc_file(&root, "paper.typ", "= Hello").unwrap();
        let canon = root.join("paper.typ").canonicalize().unwrap();
        let cache = TypstCache::new();
        cache.insert(
            canon.clone(),
            file_info.mtime_ms,
            file_info.size_bytes,
            "JVBERi0xLjc=".to_string(),
        );

        let hit = compile_typst_file(&root, "paper.typ", &cache);
        assert!(hit.ok);
        assert!(hit.typst_available);
        assert!(hit.cached);
        assert_eq!(hit.pdf_base64.as_deref(), Some("JVBERi0xLjc="));

        // 拒绝非 .typ 文件与路径穿越
        let bad_ext = compile_typst_file(&root, "readme.md", &cache);
        assert!(!bad_ext.ok);
        let escape = compile_typst_file(&root, "../evil.typ", &cache);
        assert!(!escape.ok);

        // 文件尺寸变化后缓存失效
        cache.invalidate(&canon);
        assert!(cache
            .get(&canon, file_info.mtime_ms, file_info.size_bytes)
            .is_none());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn git_wrapper_status_commit_log_and_restore() {
        let root = temp_dir("git_ops");
        // 非 Git 仓库场景
        let non_repo = git_status(&root).unwrap();
        if !non_repo.git_available {
            let _ = fs::remove_dir_all(&root);
            return;
        }
        assert!(!non_repo.is_repo);

        // 初始化临时 Git 仓库并设置本地作者信息
        let init = new_hidden_command("git")
            .args(["init"])
            .current_dir(&root)
            .output()
            .unwrap();
        assert!(init.status.success());
        let _ = new_hidden_command("git")
            .args(["config", "user.name", "KOKA Test"])
            .current_dir(&root)
            .output();
        let _ = new_hidden_command("git")
            .args(["config", "user.email", "test@example.com"])
            .current_dir(&root)
            .output();

        // 空仓库无提交时 git_log 应平滑返回空列表
        assert!(git_log(&root, None, 10).unwrap().is_empty());

        // 创建文档并提交 v1
        create_doc_file(&root, "docs/guide.md", "# v1 内容").unwrap();
        let dirty = git_status(&root).unwrap();
        assert!(dirty.is_repo);
        assert_eq!(dirty.dirty_count, 1);

        let commit1 = git_commit(&root, "feat: add guide v1").unwrap();
        assert!(!commit1.is_empty());

        // 修改文档并提交 v2
        save_doc_file(&root, "docs/guide.md", "# v2 更新内容", None).unwrap();
        let _commit2 = git_commit(&root, "feat: update guide v2").unwrap();

        let clean = git_status(&root).unwrap();
        assert_eq!(clean.dirty_count, 0);

        let logs = git_log(&root, Some("docs/guide.md"), 10).unwrap();
        assert_eq!(logs.len(), 2);
        assert_eq!(logs[0].message, "feat: update guide v2");
        assert_eq!(logs[1].message, "feat: add guide v1");

        // 从首次提交读取历史内容用于预览/恢复
        let restored_v1 = git_restore_file(&root, &logs[1].hash, "docs/guide.md").unwrap();
        assert_eq!(restored_v1, "# v1 内容");

        // 非法 commit ref 注入必须被阻断
        assert!(git_restore_file(&root, "--exec=evil", "docs/guide.md").is_err());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn read_doc_file_returns_exact_metadata_and_rejects_missing() {
        let root = temp_dir("read_meta");
        assert!(read_doc_file(&root, "missing.md").is_err());
        let created = create_doc_file(&root, "中文目录/批注说明.md", "你好，文档批注").unwrap();
        let loaded = read_doc_file(&root, "中文目录/批注说明.md").unwrap();
        assert_eq!(loaded.rel_path, "中文目录/批注说明.md");
        assert_eq!(loaded.content, "你好，文档批注");
        assert_eq!(loaded.mtime_ms, created.mtime_ms);
        assert_eq!(loaded.size_bytes, "你好，文档批注".len() as u64);
        let _ = fs::remove_dir_all(&root);
    }
}
