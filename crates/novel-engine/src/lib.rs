pub mod agent;
pub mod agent_http;
pub mod fast_index;
pub mod files;
pub mod journal;
pub mod open;
pub mod update;
pub mod vault;
pub mod window_fx;

pub use window_fx::*;

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use studio_core::fs_guard::{resolve_safe_relative, AuthorizedDirs};
use studio_protocol::WorkspaceId;

/// 小说创作 Vault 元数据子目录约定。
pub const NOVEL_VAULT_META_DIR: &str = ".ocstudio";

/// 小说引擎运行态描述信息。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NovelEngineDescriptor {
    pub workspace: WorkspaceId,
    pub ready: bool,
    pub meta_dir_name: String,
}

pub fn engine_descriptor() -> NovelEngineDescriptor {
    NovelEngineDescriptor {
        workspace: WorkspaceId::Novel,
        ready: true,
        meta_dir_name: NOVEL_VAULT_META_DIR.to_string(),
    }
}

/// 解析已授权小说 Vault 下的 `.ocstudio` 元数据目录路径。
pub fn resolve_authorized_vault_meta_dir(
    auth: &AuthorizedDirs,
    vault_dir: &str,
) -> Result<PathBuf, String> {
    let base = auth.ensure(vault_dir)?;
    resolve_safe_relative(&base, NOVEL_VAULT_META_DIR)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn novel_engine_health_check() {
        let desc = engine_descriptor();
        assert_eq!(desc.workspace, WorkspaceId::Novel);
        assert!(desc.ready);
        assert_eq!(desc.meta_dir_name, ".ocstudio");
        let json = serde_json::to_value(&desc).unwrap();
        assert_eq!(json["workspace"], "novel");

        let tmp = std::env::temp_dir().join(format!("koka_novel_eng_{}", std::process::id()));
        std::fs::create_dir_all(&tmp).unwrap();
        let auth = AuthorizedDirs::default();
        auth.authorize(&tmp);
        let meta = resolve_authorized_vault_meta_dir(&auth, tmp.to_str().unwrap()).unwrap();
        assert!(meta.ends_with(".ocstudio"));
        let _ = std::fs::remove_dir_all(&tmp);
    }
}
