use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use studio_core::fs_guard::{resolve_safe_relative, AuthorizedDirs};
use studio_protocol::WorkspaceId;

/// 文档批注引擎支持的核心文档扩展名白名单。
pub const SUPPORTED_DOC_EXTENSIONS: &[&str] = &["md", "markdown", "typ"];

/// 文档引擎运行态描述信息（供后续 `v1.1` 接入目录监听、批注引用块回写与 Typst 缓存编译扩展）。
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

    #[test]
    fn doc_engine_health_check_and_extensions() {
        let desc = engine_descriptor();
        assert_eq!(desc.workspace, WorkspaceId::Doc);
        assert!(desc.ready);
        let json = serde_json::to_value(&desc).unwrap();
        assert_eq!(json["workspace"], "doc");
        assert!(is_supported_doc_extension("md"));
        assert!(is_supported_doc_extension(".typ"));
        assert!(!is_supported_doc_extension("exe"));

        let tmp = std::env::temp_dir().join(format!("koka_doc_eng_{}", std::process::id()));
        std::fs::create_dir_all(&tmp).unwrap();
        let auth = AuthorizedDirs::default();
        auth.authorize(&tmp);
        assert!(resolve_authorized_doc_file(&auth, tmp.to_str().unwrap(), "notes/ch1.md").is_ok());
        assert!(resolve_authorized_doc_file(&auth, tmp.to_str().unwrap(), "../escape.md").is_err());
        assert!(resolve_authorized_doc_file(&auth, tmp.to_str().unwrap(), "bad.exe").is_err());
        let _ = std::fs::remove_dir_all(&tmp);
    }
}
