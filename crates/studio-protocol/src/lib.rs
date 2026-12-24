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

fn default_backup_reminder_days() -> u32 {
    7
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
    /// 三工作台统一默认存储总根目录（空则使用系统「文档\KOKAStudio」）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub storage_root_dir: Option<String>,
    /// 「游戏构建」默认项目存储目录（空则落在 `<storage_root_dir>\游戏构建`）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub game_storage_dir: Option<String>,
    /// 「文档批注」默认文档存储目录（空则落在 `<storage_root_dir>\文档批注`）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub doc_storage_dir: Option<String>,
    /// 「小说创作」默认创作库存储目录（空则落在 `<storage_root_dir>\小说创作`）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub novel_storage_dir: Option<String>,
    /// 本地增量 ZIP 备份默认保存目录（空则落在 `<storage_root_dir>\.koka_backups`）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub backup_dir: Option<String>,
    /// 定期本地备份提醒周期（单位：天，默认 7 天，0 表示关闭提醒）。
    #[serde(default = "default_backup_reminder_days")]
    pub backup_reminder_days: u32,
    /// 最近一次成功创建本地备份的 Unix 毫秒时间戳。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_backup_at_ms: Option<u64>,
}

impl Default for StudioShellSettings {
    fn default() -> Self {
        Self {
            default_workspace: WorkspaceId::Game,
            theme_id: default_theme_id(),
            custom_themes_json: default_custom_themes_json(),
            close_to_tray: default_close_to_tray(),
            storage_root_dir: None,
            game_storage_dir: None,
            doc_storage_dir: None,
            novel_storage_dir: None,
            backup_dir: None,
            backup_reminder_days: default_backup_reminder_days(),
            last_backup_at_ms: None,
        }
    }
}

/// 解析后的三工作台默认与自选本地存储目录信息。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StudioStoragePathsInfo {
    pub default_root: String,
    pub storage_root_dir: String,
    pub game_dir: String,
    pub doc_dir: String,
    pub novel_dir: String,
    pub is_custom_root: bool,
    pub is_custom_game: bool,
    pub is_custom_doc: bool,
    pub is_custom_novel: bool,
}

/// 随软件安装包分发的内置全功能示例目录信息。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BundledExamplesInfo {
    pub examples_dir: String,
    pub game_dir: String,
    pub doc_dir: String,
    pub novel_dir: String,
    pub available: bool,
}

/// 将随包示例克隆/准备到本地可写工作目录后的回执。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct InstalledExampleResult {
    pub workspace_id: String,
    pub path: String,
    pub source_path: String,
    pub copied: bool,
}

/// 前端设置面板展示的离线买断授权状态。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LicenseStatus {
    pub edition: String,
    pub active: bool,
    pub summary: String,
    #[serde(default)]
    pub mode: String,
    #[serde(default)]
    pub machine_id_hash: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub license_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub email_masked: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub activated_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expires_at: Option<String>,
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

/// 外部发卡平台 / 商城支付完成回调请求体（Webhook）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OrderWebhookRequest {
    pub order_id: String,
    pub email: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edition: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_devices: Option<u32>,
}

/// 外部支付回调响应（按 `orderId` 幂等返回买断激活码）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct OrderWebhookResponse {
    pub order_id: String,
    pub activation_code: String,
    pub edition: String,
    pub max_devices: u32,
    pub already_existed: bool,
}

/// 桌面端使用激活码在线换取 Ed25519 离线买断证书的请求体。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ActivateLicenseRequest {
    pub activation_code: String,
    pub machine_id_hash: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub email: Option<String>,
}

/// 激活服务端签发 Ed25519 离线买断证书的响应体。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ActivateLicenseResponse {
    pub license_token: String,
    pub payload: LicensePayload,
    pub active_devices: u32,
    pub max_devices: u32,
}

/// 桌面端或用户解绑指定设备名额的请求体。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DeactivateLicenseRequest {
    pub activation_code: String,
    pub machine_id_hash: String,
}

/// 设备解绑响应体。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DeactivateLicenseResponse {
    pub deactivated: bool,
    pub remaining_devices: u32,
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

// ==================== 文档批注工作台协议结构 ====================

/// 文档批注工作台最近打开根目录条目。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DocRootEntry {
    pub path: String,
    pub name: String,
    pub opened_at_ms: u128,
}

/// 文档批注工作台目录树节点（目录与 `.md` / `.markdown` / `.typ` 文件）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DocTreeNode {
    pub rel_path: String,
    pub name: String,
    pub is_dir: bool,
    pub ext: Option<String>,
    pub mtime_ms: u64,
    pub size_bytes: u64,
    pub children: Vec<DocTreeNode>,
}

/// 文档批注工作台单文件读取结果。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DocFileContent {
    pub rel_path: String,
    pub content: String,
    pub mtime_ms: u64,
    pub size_bytes: u64,
}

/// 文档原子保存结果（含乐观并发 mtime 冲突检测回执）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DocSaveResult {
    pub saved: bool,
    pub conflict: bool,
    pub mtime_ms: u64,
    pub disk_content: Option<String>,
}

/// 文档图片资源内容寻址落盘回执。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DocSaveAssetResult {
    pub asset_path: String,
    pub full_path: String,
    pub sha256_prefix: String,
}

/// 文档根目录 Git 仓库状态摘要。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DocGitStatus {
    pub git_available: bool,
    pub is_repo: bool,
    pub branch: Option<String>,
    pub dirty_count: usize,
    pub changed_files: Vec<String>,
}

/// 文档根目录 Git 提交记录条目。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DocGitCommitEntry {
    pub hash: String,
    pub short_hash: String,
    pub message: String,
    pub date: String,
    pub author: String,
}

/// Typst 文档按需编译与缓存结果。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DocTypstCompileResult {
    pub ok: bool,
    pub typst_available: bool,
    pub pdf_base64: Option<String>,
    pub error: Option<String>,
    pub cached: bool,
}

/// 文档根目录文件监听去抖聚合变更事件载荷（发射至 `"doc-fs-changed"`）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DocFsChangedEvent {
    pub root_dir: String,
    pub changed_paths: Vec<String>,
}

// ==================== 统一本机外部 Agent 网关协议结构 ====================

/// 统一本机外部 Agent HTTP 网关运行态信息。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AgentGatewayInfo {
    pub running: bool,
    pub port: u16,
    pub base_url: String,
    pub discovery_path: Option<String>,
    pub active_workspace: WorkspaceId,
    pub game_dir: Option<String>,
    pub doc_dir: Option<String>,
    pub novel_dir: Option<String>,
    pub novel_agent_port: Option<u16>,
    pub writes_enabled: bool,
}

/// 统一本机外部 Agent HTTP 网关上下文增量补丁。
///
/// `game_dir` / `doc_dir` / `novel_dir` 传入空字符串 `""` 时清空对应绑定（`None`），
/// 非空字符串则更新为 `Some(...)`，省略或 `null` 表示保持原值不变。
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AgentGatewayContextPatch {
    #[serde(default)]
    pub active_workspace: Option<WorkspaceId>,
    #[serde(default)]
    pub game_dir: Option<String>,
    #[serde(default)]
    pub doc_dir: Option<String>,
    #[serde(default)]
    pub novel_dir: Option<String>,
    #[serde(default)]
    pub writes_enabled: Option<bool>,
}

// ==================== 同 IP 项目包与小说实体索引协议结构 ====================

fn default_cross_ref_enabled() -> bool {
    true
}

/// 同 IP 三合一项目包绑定信息（对应根目录 `koka-workspace.json` 与本地持久化 `ip_workspace.json`）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct IpWorkspaceBundle {
    pub root_dir: String,
    pub project_name: String,
    #[serde(default)]
    pub novel_dir: Option<String>,
    #[serde(default)]
    pub game_dir: Option<String>,
    #[serde(default)]
    pub doc_dir: Option<String>,
    #[serde(default = "default_cross_ref_enabled")]
    pub cross_ref_enabled: bool,
    #[serde(default)]
    pub updated_at: String,
}

/// 小说设定集实体摘要条目（支持角色、事件、国家/势力、世界观、章节与其他）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NovelEntitySummary {
    pub id: String,
    pub kind: String,
    pub name: String,
    pub rel_path: String,
    pub summary: String,
    #[serde(default)]
    pub tags: Vec<String>,
    pub mtime_ms: u64,
}

/// 小说 FTS5 + 中文子串双路全文检索命中结果。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NovelSearchHit {
    pub id: String,
    pub kind: String,
    pub name: String,
    pub rel_path: String,
    pub snippet: String,
    pub score: f64,
}

// ==================== 本地数据健康巡检、回收与增量备份协议结构 ====================

/// 触发统一本地数据健康巡检的目录入参。
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HealthAuditRequest {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub game_dir: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub doc_dir: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub novel_dir: Option<String>,
}

/// 单条本地数据健康巡检问题记录。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HealthIssue {
    pub id: String,
    pub workspace: WorkspaceId,
    /// `broken_portal` | `missing_image` | `missing_table` | `orphan_asset` | `broken_wikilink` | `invalid_json`
    pub category: String,
    /// `error` | `warning` | `info`
    pub severity: String,
    pub title: String,
    pub detail: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rel_path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size_bytes: Option<u64>,
    #[serde(default)]
    pub reclaimable: bool,
}

/// 单个工作台的巡检概览统计。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceAuditSummary {
    pub workspace: WorkspaceId,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub root_dir: Option<String>,
    pub scanned: bool,
    pub file_count: usize,
    pub total_bytes: u64,
    pub issue_count: usize,
    pub reclaimable_count: usize,
    pub reclaimable_bytes: u64,
}

/// 三工作台聚合本地数据健康巡检报告。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HealthAuditReport {
    pub audited_at_ms: u64,
    pub summaries: Vec<WorkspaceAuditSummary>,
    pub issues: Vec<HealthIssue>,
    pub total_issues: usize,
    pub reclaimable_count: usize,
    pub reclaimable_bytes: u64,
}

/// 孤立附件安全回收请求（移入 `.koka_trash_audit/<时间戳>/`，绝不硬删除）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CleanOrphansRequest {
    pub workspace: WorkspaceId,
    pub root_dir: String,
    pub rel_paths: Vec<String>,
}

/// 孤立附件安全回收回执。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CleanOrphansResult {
    pub moved_count: usize,
    pub reclaimed_bytes: u64,
    pub trash_dir: String,
    #[serde(default)]
    pub skipped: Vec<String>,
}

/// 备份包内单文件 SHA-256 校验记录。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupFileDigest {
    pub rel_path: String,
    pub sha256: String,
    pub size_bytes: u64,
}

/// 相对同工作台上一次备份的增量文件变更统计。
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupDiffStats {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_backup_file: Option<String>,
    pub added: usize,
    pub modified: usize,
    pub removed: usize,
    pub unchanged: usize,
}

/// ZIP 备份包内置清单（`koka-backup-manifest.json`）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupManifest {
    pub format_version: u32,
    pub workspace: WorkspaceId,
    pub source_dir: String,
    pub label: String,
    pub created_at_ms: u64,
    pub file_count: usize,
    pub total_raw_bytes: u64,
    #[serde(default)]
    pub diff: BackupDiffStats,
    #[serde(default)]
    pub files: Vec<BackupFileDigest>,
}

/// 创建本地增量压缩 ZIP 备份的请求体。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupCreateRequest {
    pub workspace: WorkspaceId,
    pub source_dir: String,
    pub backup_dir: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
}

/// 历史备份清单列表条目。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupEntryInfo {
    pub file_name: String,
    pub file_path: String,
    pub archive_bytes: u64,
    pub workspace: WorkspaceId,
    pub source_dir: String,
    pub label: String,
    pub created_at_ms: u64,
    pub file_count: usize,
    pub total_raw_bytes: u64,
    #[serde(default)]
    pub diff: BackupDiffStats,
}

/// 从指定 ZIP 备份包一键安全回滚的请求体。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupRestoreRequest {
    pub backup_file: String,
    pub target_dir: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub safety_backup_dir: Option<String>,
}

/// 回滚完成回执（含回滚前自动保护快照文件路径）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupRestoreResult {
    pub restored_files: usize,
    pub target_dir: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub safety_backup_file: Option<String>,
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

    #[test]
    fn doc_protocol_structs_serialize_to_camel_case() {
        let root = DocRootEntry {
            path: "C:/docs".to_string(),
            name: "docs".to_string(),
            opened_at_ms: 1700000000,
        };
        let root_val = serde_json::to_value(&root).unwrap();
        assert_eq!(root_val["openedAtMs"], 1700000000);

        let node = DocTreeNode {
            rel_path: "notes/ch1.md".to_string(),
            name: "ch1.md".to_string(),
            is_dir: false,
            ext: Some("md".to_string()),
            mtime_ms: 123456,
            size_bytes: 42,
            children: Vec::new(),
        };
        let node_val = serde_json::to_value(&node).unwrap();
        assert_eq!(node_val["relPath"], "notes/ch1.md");
        assert_eq!(node_val["isDir"], false);
        assert_eq!(node_val["mtimeMs"], 123456);
        assert_eq!(node_val["sizeBytes"], 42);

        let save = DocSaveResult {
            saved: false,
            conflict: true,
            mtime_ms: 999,
            disk_content: Some("disk".to_string()),
        };
        let save_val = serde_json::to_value(&save).unwrap();
        assert_eq!(save_val["diskContent"], "disk");
        assert_eq!(save_val["mtimeMs"], 999);

        let asset = DocSaveAssetResult {
            asset_path: "assets/12345678-pic.png".to_string(),
            full_path: "C:/docs/assets/12345678-pic.png".to_string(),
            sha256_prefix: "12345678".to_string(),
        };
        let asset_val = serde_json::to_value(&asset).unwrap();
        assert_eq!(asset_val["assetPath"], "assets/12345678-pic.png");
        assert_eq!(asset_val["fullPath"], "C:/docs/assets/12345678-pic.png");
        assert_eq!(asset_val["sha256Prefix"], "12345678");

        let git = DocGitStatus {
            git_available: true,
            is_repo: true,
            branch: Some("main".to_string()),
            dirty_count: 1,
            changed_files: vec!["notes/ch1.md".to_string()],
        };
        let git_val = serde_json::to_value(&git).unwrap();
        assert_eq!(git_val["gitAvailable"], true);
        assert_eq!(git_val["isRepo"], true);
        assert_eq!(git_val["dirtyCount"], 1);
        assert_eq!(git_val["changedFiles"][0], "notes/ch1.md");

        let commit = DocGitCommitEntry {
            hash: "abcdef123456".to_string(),
            short_hash: "abcdef1".to_string(),
            message: "init".to_string(),
            date: "2026-01-01T00:00:00Z".to_string(),
            author: "KOKA".to_string(),
        };
        let commit_val = serde_json::to_value(&commit).unwrap();
        assert_eq!(commit_val["shortHash"], "abcdef1");

        let typst = DocTypstCompileResult {
            ok: true,
            typst_available: true,
            pdf_base64: Some("JVBERi0=".to_string()),
            error: None,
            cached: true,
        };
        let typst_val = serde_json::to_value(&typst).unwrap();
        assert_eq!(typst_val["typstAvailable"], true);
        assert_eq!(typst_val["pdfBase64"], "JVBERi0=");
        assert_eq!(typst_val["cached"], true);

        let evt = DocFsChangedEvent {
            root_dir: "C:/docs".to_string(),
            changed_paths: vec!["notes/ch1.md".to_string()],
        };
        let evt_val = serde_json::to_value(&evt).unwrap();
        assert_eq!(evt_val["rootDir"], "C:/docs");
        assert_eq!(evt_val["changedPaths"][0], "notes/ch1.md");
    }

    #[test]
    fn agent_gateway_protocol_structs_camel_case_roundtrip() {
        let info = AgentGatewayInfo {
            running: true,
            port: 43123,
            base_url: "http://127.0.0.1:43123".to_string(),
            discovery_path: Some("C:/cfg/studio-agent.json".to_string()),
            active_workspace: WorkspaceId::Doc,
            game_dir: Some("C:/proj/game".to_string()),
            doc_dir: Some("C:/proj/doc".to_string()),
            novel_dir: None,
            novel_agent_port: Some(43999),
            writes_enabled: true,
        };
        let val = serde_json::to_value(&info).unwrap();
        assert_eq!(val["running"], true);
        assert_eq!(val["port"], 43123);
        assert_eq!(val["baseUrl"], "http://127.0.0.1:43123");
        assert_eq!(val["discoveryPath"], "C:/cfg/studio-agent.json");
        assert_eq!(val["activeWorkspace"], "doc");
        assert_eq!(val["gameDir"], "C:/proj/game");
        assert_eq!(val["docDir"], "C:/proj/doc");
        assert!(val["novelDir"].is_null());
        assert_eq!(val["novelAgentPort"], 43999);
        assert_eq!(val["writesEnabled"], true);

        let parsed: AgentGatewayInfo = serde_json::from_value(val).unwrap();
        assert_eq!(parsed, info);

        let patch: AgentGatewayContextPatch = serde_json::from_str(
            r#"{"activeWorkspace":"novel","gameDir":"","writesEnabled":false}"#,
        )
        .unwrap();
        assert_eq!(patch.active_workspace, Some(WorkspaceId::Novel));
        assert_eq!(patch.game_dir.as_deref(), Some(""));
        assert_eq!(patch.doc_dir, None);
        assert_eq!(patch.novel_dir, None);
        assert_eq!(patch.writes_enabled, Some(false));
    }

    #[test]
    fn ip_workspace_and_novel_index_protocol_camel_case_roundtrip() {
        let bundle = IpWorkspaceBundle {
            root_dir: "C:/IP/StarChronicle".to_string(),
            project_name: "星海编年史".to_string(),
            novel_dir: Some("C:/IP/StarChronicle/world-novel".to_string()),
            game_dir: Some("C:/IP/StarChronicle/game-design".to_string()),
            doc_dir: Some("C:/IP/StarChronicle/docs-review".to_string()),
            cross_ref_enabled: true,
            updated_at: "2026-06-01T12:00:00Z".to_string(),
        };
        let b_val = serde_json::to_value(&bundle).unwrap();
        assert_eq!(b_val["rootDir"], "C:/IP/StarChronicle");
        assert_eq!(b_val["projectName"], "星海编年史");
        assert_eq!(b_val["novelDir"], "C:/IP/StarChronicle/world-novel");
        assert_eq!(b_val["gameDir"], "C:/IP/StarChronicle/game-design");
        assert_eq!(b_val["docDir"], "C:/IP/StarChronicle/docs-review");
        assert_eq!(b_val["crossRefEnabled"], true);
        assert_eq!(b_val["updatedAt"], "2026-06-01T12:00:00Z");
        let b_parsed: IpWorkspaceBundle = serde_json::from_value(b_val).unwrap();
        assert_eq!(b_parsed, bundle);

        let entity = NovelEntitySummary {
            id: "char-001".to_string(),
            kind: "character".to_string(),
            name: "艾莉丝".to_string(),
            rel_path: "characters/alice.md".to_string(),
            summary: "星辉议会首席法师".to_string(),
            tags: vec!["主角".to_string(), "法师".to_string()],
            mtime_ms: 1700000001,
        };
        let e_val = serde_json::to_value(&entity).unwrap();
        assert_eq!(e_val["relPath"], "characters/alice.md");
        assert_eq!(e_val["mtimeMs"], 1700000001);
        let e_parsed: NovelEntitySummary = serde_json::from_value(e_val).unwrap();
        assert_eq!(e_parsed, entity);

        let hit = NovelSearchHit {
            id: "char-001".to_string(),
            kind: "character".to_string(),
            name: "艾莉丝".to_string(),
            rel_path: "characters/alice.md".to_string(),
            snippet: "...星辉议会首席法师...".to_string(),
            score: 1025.5,
        };
        let h_val = serde_json::to_value(&hit).unwrap();
        assert_eq!(h_val["relPath"], "characters/alice.md");
        assert_eq!(h_val["score"], 1025.5);
        let h_parsed: NovelSearchHit = serde_json::from_value(h_val).unwrap();
        assert_eq!(h_parsed, hit);
    }

    #[test]
    fn license_status_backward_compat_and_server_dto_camel_case_roundtrip() {
        // 向下兼容旧版 3 字段 LicenseStatus JSON
        let legacy: LicenseStatus = serde_json::from_str(
            r#"{"edition":"本地全功能开放版","active":true,"summary":"ok"}"#,
        )
        .unwrap();
        assert_eq!(legacy.edition, "本地全功能开放版");
        assert!(legacy.active);
        assert_eq!(legacy.summary, "ok");
        assert_eq!(legacy.mode, "");
        assert_eq!(legacy.machine_id_hash, "");
        assert_eq!(legacy.license_id, None);
        assert_eq!(legacy.email_masked, None);
        assert_eq!(legacy.activated_at, None);
        assert_eq!(legacy.expires_at, None);

        let full_status = LicenseStatus {
            edition: "个人永久买断版".to_string(),
            active: true,
            summary: "已激活永久买断授权".to_string(),
            mode: "buyout_activated".to_string(),
            machine_id_hash: "sha256:0123456789abcdef".to_string(),
            license_id: Some("KOKA-LIC-001".to_string()),
            email_masked: Some("k***a@outlook.com".to_string()),
            activated_at: Some("2026-12-23T00:00:00Z".to_string()),
            expires_at: None,
        };
        let status_val = serde_json::to_value(&full_status).unwrap();
        assert_eq!(status_val["mode"], "buyout_activated");
        assert_eq!(status_val["machineIdHash"], "sha256:0123456789abcdef");
        assert_eq!(status_val["licenseId"], "KOKA-LIC-001");
        assert_eq!(status_val["emailMasked"], "k***a@outlook.com");
        assert_eq!(status_val["activatedAt"], "2026-12-23T00:00:00Z");
        assert!(status_val.get("expiresAt").is_none());

        let webhook_req = OrderWebhookRequest {
            order_id: "ORD-20261223-01".to_string(),
            email: "buyer@example.com".to_string(),
            edition: Some("个人永久买断版".to_string()),
            max_devices: Some(3),
        };
        let req_val = serde_json::to_value(&webhook_req).unwrap();
        assert_eq!(req_val["orderId"], "ORD-20261223-01");
        assert_eq!(req_val["maxDevices"], 3);
        assert_eq!(
            serde_json::from_value::<OrderWebhookRequest>(req_val).unwrap(),
            webhook_req
        );

        let webhook_res = OrderWebhookResponse {
            order_id: "ORD-20261223-01".to_string(),
            activation_code: "KOKA-ABCD-EFGH-2345".to_string(),
            edition: "个人永久买断版".to_string(),
            max_devices: 3,
            already_existed: false,
        };
        let res_val = serde_json::to_value(&webhook_res).unwrap();
        assert_eq!(res_val["activationCode"], "KOKA-ABCD-EFGH-2345");
        assert_eq!(res_val["alreadyExisted"], false);
        assert_eq!(
            serde_json::from_value::<OrderWebhookResponse>(res_val).unwrap(),
            webhook_res
        );

        let act_req = ActivateLicenseRequest {
            activation_code: "KOKA-ABCD-EFGH-2345".to_string(),
            machine_id_hash: "sha256:0123456789abcdef".to_string(),
            email: Some("buyer@example.com".to_string()),
        };
        let act_req_val = serde_json::to_value(&act_req).unwrap();
        assert_eq!(act_req_val["activationCode"], "KOKA-ABCD-EFGH-2345");
        assert_eq!(act_req_val["machineIdHash"], "sha256:0123456789abcdef");

        let act_res = ActivateLicenseResponse {
            license_token: "KOKA1.abc.def".to_string(),
            payload: LicensePayload {
                license_id: "KOKA-LIC-001".to_string(),
                edition: "个人永久买断版".to_string(),
                email_masked: "b***r@example.com".to_string(),
                machine_id_hash: Some("sha256:0123456789abcdef".to_string()),
                issued_at: "2026-12-23T00:00:00Z".to_string(),
                expires_at: None,
            },
            active_devices: 1,
            max_devices: 3,
        };
        let act_res_val = serde_json::to_value(&act_res).unwrap();
        assert_eq!(act_res_val["licenseToken"], "KOKA1.abc.def");
        assert_eq!(act_res_val["activeDevices"], 1);
        assert_eq!(act_res_val["maxDevices"], 3);
        assert_eq!(
            serde_json::from_value::<ActivateLicenseResponse>(act_res_val).unwrap(),
            act_res
        );

        let deact_req = DeactivateLicenseRequest {
            activation_code: "KOKA-ABCD-EFGH-2345".to_string(),
            machine_id_hash: "sha256:0123456789abcdef".to_string(),
        };
        let deact_req_val = serde_json::to_value(&deact_req).unwrap();
        assert_eq!(deact_req_val["activationCode"], "KOKA-ABCD-EFGH-2345");
        assert_eq!(deact_req_val["machineIdHash"], "sha256:0123456789abcdef");

        let deact_res = DeactivateLicenseResponse {
            deactivated: true,
            remaining_devices: 0,
        };
        let deact_res_val = serde_json::to_value(&deact_res).unwrap();
        assert_eq!(deact_res_val["deactivated"], true);
        assert_eq!(deact_res_val["remainingDevices"], 0);
        assert_eq!(
            serde_json::from_value::<DeactivateLicenseResponse>(deact_res_val).unwrap(),
            deact_res
        );
    }

    #[test]
    fn studio_storage_paths_backward_compat_and_camel_case() {
        let legacy: StudioShellSettings =
            serde_json::from_str(r#"{"defaultWorkspace":"doc","themeId":"gamec-warm"}"#).unwrap();
        assert_eq!(legacy.default_workspace, WorkspaceId::Doc);
        assert!(legacy.storage_root_dir.is_none());
        assert!(legacy.game_storage_dir.is_none());
        assert!(legacy.doc_storage_dir.is_none());
        assert!(legacy.novel_storage_dir.is_none());

        let info = StudioStoragePathsInfo {
            default_root: "C:\\Users\\demo\\Documents\\KOKAStudio".to_string(),
            storage_root_dir: "D:\\MyKOKA".to_string(),
            game_dir: "D:\\MyKOKA\\游戏构建".to_string(),
            doc_dir: "D:\\MyKOKA\\文档批注".to_string(),
            novel_dir: "D:\\MyKOKA\\小说创作".to_string(),
            is_custom_root: true,
            is_custom_game: false,
            is_custom_doc: false,
            is_custom_novel: false,
        };
        let val = serde_json::to_value(&info).unwrap();
        assert_eq!(val["defaultRoot"], "C:\\Users\\demo\\Documents\\KOKAStudio");
        assert_eq!(val["storageRootDir"], "D:\\MyKOKA");
        assert_eq!(val["isCustomRoot"], true);
        assert_eq!(
            serde_json::from_value::<StudioStoragePathsInfo>(val).unwrap(),
            info
        );
    }

    #[test]
    fn maintenance_and_backup_protocol_camel_case_roundtrip() {
        let issue = HealthIssue {
            id: "game:orphan:assets/old.png".to_string(),
            workspace: WorkspaceId::Game,
            category: "orphan_asset".to_string(),
            severity: "info".to_string(),
            title: "未引用的本地附件".to_string(),
            detail: "assets/old.png 未被任何节点引用".to_string(),
            rel_path: Some("assets/old.png".to_string()),
            source_path: None,
            size_bytes: Some(2048),
            reclaimable: true,
        };
        let issue_val = serde_json::to_value(&issue).unwrap();
        assert_eq!(issue_val["relPath"], "assets/old.png");
        assert_eq!(issue_val["sizeBytes"], 2048);
        assert_eq!(issue_val["reclaimable"], true);
        assert_eq!(
            serde_json::from_value::<HealthIssue>(issue_val).unwrap(),
            issue
        );

        let entry = BackupEntryInfo {
            file_name: "kokastudio-game-1700000000000.zip".to_string(),
            file_path: "D:/Backups/kokastudio-game-1700000000000.zip".to_string(),
            archive_bytes: 1024,
            workspace: WorkspaceId::Game,
            source_dir: "D:/GameProj".to_string(),
            label: "日常备份".to_string(),
            created_at_ms: 1700000000000,
            file_count: 5,
            total_raw_bytes: 4096,
            diff: BackupDiffStats {
                base_backup_file: Some("kokastudio-game-1699999999999.zip".to_string()),
                added: 1,
                modified: 2,
                removed: 0,
                unchanged: 2,
            },
        };
        let entry_val = serde_json::to_value(&entry).unwrap();
        assert_eq!(entry_val["fileName"], "kokastudio-game-1700000000000.zip");
        assert_eq!(entry_val["archiveBytes"], 1024);
        assert_eq!(
            entry_val["diff"]["baseBackupFile"],
            "kokastudio-game-1699999999999.zip"
        );
        assert_eq!(
            serde_json::from_value::<BackupEntryInfo>(entry_val).unwrap(),
            entry
        );
    }
}
