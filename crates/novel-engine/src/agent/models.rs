//! Wire types shared with the React front end.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Conversation {
    pub id: String,
    pub title: String,
    /// CREATIVE | ROLEPLAY | AGENT
    pub mode: String,
    pub provider: String,
    pub model: String,
    pub system_prompt: Option<String>,
    /// Agent sandbox root. `None` = agent tools disabled for this conversation.
    pub workspace: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
    pub pinned: bool,
    pub pinned_at: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewConversation {
    pub mode: String,
    pub provider: String,
    pub model: String,
    pub system_prompt: Option<String>,
    pub workspace: Option<String>,
    pub title: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversationPatch {
    pub title: Option<String>,
    pub mode: Option<String>,
    pub system_prompt: Option<String>,
    pub workspace: Option<String>,
    pub pinned: Option<bool>,
    pub model: Option<String>,
    pub provider: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    pub id: String,
    pub conversation_id: String,
    pub parent_id: String,
    pub variant_index: i64,
    pub active: bool,
    /// user | assistant | tool
    pub role: String,
    pub content: String,
    pub attachments: Option<String>,
    pub reasoning: Option<String>,
    /// Agent transcript (JSON array).
    pub steps: Option<String>,
    /// DONE | STREAMING | STOPPED | ERROR
    pub status: String,
    pub error_message: Option<String>,
    pub model: Option<String>,
    pub thinking_ms: Option<i64>,
    pub ttft_ms: Option<i64>,
    pub tps: Option<f64>,
    pub tokens_in: Option<i64>,
    pub tokens_out: Option<i64>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewMessage {
    pub id: Option<String>,
    pub conversation_id: String,
    pub parent_id: String,
    pub role: String,
    pub content: String,
    pub attachments: Option<String>,
    pub reasoning: Option<String>,
    pub steps: Option<String>,
    pub status: Option<String>,
    pub model: Option<String>,
    pub created_at: Option<i64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessagePatch {
    pub content: Option<String>,
    pub reasoning: Option<String>,
    pub steps: Option<String>,
    pub attachments: Option<String>,
    pub status: Option<String>,
    pub error_message: Option<String>,
    pub model: Option<String>,
    pub thinking_ms: Option<i64>,
    pub ttft_ms: Option<i64>,
    pub tps: Option<f64>,
    pub tokens_in: Option<i64>,
    pub tokens_out: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Draft {
    pub conversation_id: String,
    pub text: String,
    pub updated_at: i64,
    pub title: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Preset {
    pub id: String,
    pub name: String,
    pub content: String,
    pub sort_order: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Compaction {
    pub id: String,
    pub conversation_id: String,
    pub through_message_id: String,
    pub summary: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub conversation_id: String,
    pub title: String,
    pub updated_at: i64,
    pub matched_title: bool,
    pub snippet: String,
    pub match_start: i64,
    pub match_len: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub conversations: i64,
    pub messages: i64,
    pub presets: i64,
    pub skipped: i64,
}

// ── agent tools ─────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolRequest {
    pub name: String,
    pub args: serde_json::Value,
    pub workspace: String,
    #[serde(default)]
    pub allow_shell: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolResponse {
    pub content: String,
    pub is_error: bool,
    pub data: Option<serde_json::Value>,
    pub duration_ms: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpResult {
    pub status: u16,
    pub body: String,
}
