use serde::{Deserialize, Serialize};

/// 顶层激活工作台标识，默认进入游戏构建（`"game"`）。
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash, Default)]
#[serde(rename_all = "lowercase")]
pub enum WorkspaceId {
    #[default]
    Game,
    Doc,
    Novel,
}

impl WorkspaceId {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Game => "game",
            Self::Doc => "doc",
            Self::Novel => "novel",
        }
    }
}

fn default_theme_id() -> String {
    "gamec-dark".to_string()
}

fn default_custom_themes_json() -> String {
    "[]".to_string()
}

fn default_close_to_tray() -> bool {
    true
}

/// 三合一宿主外壳全局持久化配置（对应 `studio_settings.json`）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct StudioShellSettings {
    pub default_workspace: WorkspaceId,
    #[serde(default = "default_theme_id")]
    pub theme_id: String,
    #[serde(default = "default_custom_themes_json")]
    pub custom_themes_json: String,
    #[serde(default = "default_close_to_tray")]
    pub close_to_tray: bool,
}

impl Default for StudioShellSettings {
    fn default() -> Self {
        Self {
            default_workspace: WorkspaceId::Game,
            theme_id: default_theme_id(),
            custom_themes_json: default_custom_themes_json(),
            close_to_tray: default_close_to_tray(),
        }
    }
}

/// 前端设置面板展示的离线买断授权状态。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LicenseStatus {
    pub edition: String,
    pub active: bool,
    pub summary: String,
}

/// Ed25519 离线买断证书签名载荷。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LicensePayload {
    #[serde(alias = "license_id")]
    pub license_id: String,
    pub edition: String,
    #[serde(alias = "email_masked")]
    pub email_masked: String,
    #[serde(default, alias = "machine_id_hash")]
    pub machine_id_hash: Option<String>,
    #[serde(alias = "issued_at", alias = "activatedAt", alias = "activated_at")]
    pub issued_at: String,
    #[serde(default, alias = "expires_at")]
    pub expires_at: Option<String>,
}

/// AI 模型连接配置（与原 `game-canvas` 前端 `AiSettings` 字段 100% 对齐）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct AiSettings {
    pub preset_id: String,
    pub base_url: String,
    pub api_key: String,
    pub model: String,
    pub temperature: f32,
}

impl Default for AiSettings {
    fn default() -> Self {
        Self {
            preset_id: "ollama".to_string(),
            base_url: "http://localhost:11434/v1".to_string(),
            api_key: String::new(),
            model: String::new(),
            temperature: 0.4,
        }
    }
}

/// OpenAI 兼容对话消息结构。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

/// AI 流式输出事件载荷（发射至 `"ai-stream-chunk"` 事件，同时兼容 `delta/done` 与 `event/data` 两种消费格式）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StreamChunkPayload {
    pub request_id: String,
    pub event: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub data: Option<String>,
    #[serde(default)]
    pub delta: String,
    #[serde(default)]
    pub done: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

impl StreamChunkPayload {
    pub fn delta(request_id: impl Into<String>, chunk: impl Into<String>) -> Self {
        let text = chunk.into();
        Self {
            request_id: request_id.into(),
            event: "delta".to_string(),
            data: Some(text.clone()),
            delta: text,
            done: false,
            error: None,
        }
    }

    pub fn done(request_id: impl Into<String>) -> Self {
        Self {
            request_id: request_id.into(),
            event: "done".to_string(),
            data: None,
            delta: String::new(),
            done: true,
            error: None,
        }
    }

    pub fn error(request_id: impl Into<String>, err: impl Into<String>) -> Self {
        Self {
            request_id: request_id.into(),
            event: "error".to_string(),
            data: None,
            delta: String::new(),
            done: true,
            error: Some(err.into()),
        }
    }
}

/// 最近打开项目列表条目。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RecentProjectEntry {
    pub path: String,
    pub name: String,
    pub opened_at_ms: u128,
}

/// 绑定外部引擎数据表选择回执。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PickedEngineTableFile {
    pub binding_path: String,
    pub display_path: String,
    pub format: String,
    pub content: String,
}

/// 图片资产落盘回执。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SaveAssetResult {
    pub asset_path: String,
    pub full_path: String,
}

/// Markdown 导出包写入回执。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub export_dir: String,
    pub written: Vec<String>,
}

/// 项目历史快照元数据。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotEntry {
    pub file_name: String,
    pub label: String,
    pub created_at_ms: u128,
    pub size_bytes: u64,
}

/// 导入的 Markdown 文件内容。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ImportedMarkdownFile {
    pub file_name: String,
    pub content: String,
}

/// `.agent_bridge/inbox` 待执行指令条目。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AgentBridgeCommand {
    pub file_name: String,
    pub content: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn studio_shell_settings_defaults_and_camel_case_roundtrip() {
        let def = StudioShellSettings::default();
        assert_eq!(def.default_workspace, WorkspaceId::Game);
        assert_eq!(def.default_workspace.as_str(), "game");
        assert_eq!(def.theme_id, "gamec-dark");
        assert_eq!(def.custom_themes_json, "[]");
        assert!(def.close_to_tray);

        let json = serde_json::to_value(&def).unwrap();
        assert_eq!(json["defaultWorkspace"], "game");
        assert_eq!(json["themeId"], "gamec-dark");
        assert_eq!(json["customThemesJson"], "[]");
        assert_eq!(json["closeToTray"], true);

        let partial: StudioShellSettings =
            serde_json::from_str(r#"{"defaultWorkspace":"novel","closeToTray":false}"#).unwrap();
        assert_eq!(partial.default_workspace, WorkspaceId::Novel);
        assert_eq!(partial.theme_id, "gamec-dark");
        assert!(!partial.close_to_tray);
    }

    #[test]
    fn ai_and_game_protocol_field_names_match_frontend() {
        let ai = AiSettings::default();
        let ai_val = serde_json::to_value(&ai).unwrap();
        assert_eq!(ai_val["presetId"], "ollama");
        assert_eq!(ai_val["baseUrl"], "http://localhost:11434/v1");
        assert_eq!(ai_val["apiKey"], "");
        assert_eq!(ai_val["model"], "");

        let chunk = StreamChunkPayload::delta("req-42", "增量文本");
        let chunk_val = serde_json::to_value(&chunk).unwrap();
        assert_eq!(chunk_val["requestId"], "req-42");
        assert_eq!(chunk_val["event"], "delta");
        assert_eq!(chunk_val["data"], "增量文本");
        assert_eq!(chunk_val["delta"], "增量文本");
        assert_eq!(chunk_val["done"], false);

        let done = StreamChunkPayload::done("req-42");
        let done_val = serde_json::to_value(&done).unwrap();
        assert_eq!(done_val["event"], "done");
        assert_eq!(done_val["done"], true);
        assert!(done_val.get("data").is_none());

        let snap = SnapshotEntry {
            file_name: "170000__init.json".to_string(),
            label: "init".to_string(),
            created_at_ms: 170000,
            size_bytes: 512,
        };
        let snap_val = serde_json::to_value(&snap).unwrap();
        assert_eq!(snap_val["fileName"], "170000__init.json");
        assert_eq!(snap_val["createdAtMs"], 170000);
        assert_eq!(snap_val["sizeBytes"], 512);
    }
}
