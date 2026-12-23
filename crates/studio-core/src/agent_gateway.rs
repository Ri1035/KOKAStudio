//! KOKAStudio 统一本机外部 Agent HTTP 网关（纯 Rust，无 Tauri 运行时依赖）。
//!
//! 职责：
//! 1. 绑定 `127.0.0.1:0` 随机端口并在 `<config_dir>/studio-agent.json` 原子维护发现文件；
//! 2. 强制拦截跨站请求（`Origin`、`Sec-Fetch-Site != none`）、DNS 重绑定（非法 `Host`）与超大请求体（> 2 MiB）；
//! 3. 所有文件读写共享同一份 `Arc<AuthorizedDirs>` 白名单，并使用 `resolve_safe_relative` 与 `atomic_write_text`；
//! 4. 统一暴露游戏构建、文档批注与小说创作三合一工作台上下文及安全读写端点。

use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use studio_protocol::{AgentGatewayContextPatch, AgentGatewayInfo, WorkspaceId};
use tiny_http::{Header, Method, Request, Response, Server};

use crate::fs_guard::{atomic_write_text, resolve_safe_relative, unix_ms_now, AuthorizedDirs};

/// 统一网关对外协议版本号（两段式 `v1.3`）。
pub const GATEWAY_VERSION: &str = "v1.3";
/// 发现文件名（落盘于 `<config_dir>/studio-agent.json`）。
pub const DISCOVERY_FILE_NAME: &str = "studio-agent.json";
/// POST 请求体体积上限（2 MiB）。
pub const MAX_POST_BODY_BYTES: usize = 2 * 1024 * 1024;
/// 最大并发请求处理数，避免慢客户端拖垮主监听线程。
const MAX_CONCURRENT_REQUESTS: usize = 16;
/// 文档目录树扫描最大递归深度。
const MAX_DOC_TREE_DEPTH: usize = 32;

const SUPPORTED_DOC_EXTENSIONS: &[&str] = &["md", "markdown", "typ"];
const IGNORED_DOC_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    ".snapshots",
    "target",
    "dist",
    ".agent_bridge",
    "$recycle.bin",
    "system volume information",
];

/// 网关开放的全部 HTTP 端点清单。
pub const GATEWAY_ENDPOINTS: &[&str] = &[
    "GET /api/v1/status",
    "GET /api/v1/doc/tree",
    "GET /api/v1/doc/file",
    "POST /api/v1/doc/annotate",
    "POST /api/v1/doc/append-note",
    "GET /api/v1/game/state",
    "POST /api/v1/game/patch",
    "GET /api/v1/novel/status",
];

static GAME_PATCH_SEQ: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Clone)]
struct GatewaySharedState {
    running: bool,
    port: u16,
    base_url: String,
    discovery_path: Option<PathBuf>,
    active_workspace: WorkspaceId,
    game_dir: Option<String>,
    doc_dir: Option<String>,
    novel_dir: Option<String>,
    novel_agent_port: Option<u16>,
    writes_enabled: bool,
}

impl GatewaySharedState {
    fn to_info(&self) -> AgentGatewayInfo {
        AgentGatewayInfo {
            running: self.running,
            port: self.port,
            base_url: self.base_url.clone(),
            discovery_path: self
                .discovery_path
                .as_ref()
                .map(|p| p.to_string_lossy().to_string()),
            active_workspace: self.active_workspace,
            game_dir: self.game_dir.clone(),
            doc_dir: self.doc_dir.clone(),
            novel_dir: self.novel_dir.clone(),
            novel_agent_port: self.novel_agent_port,
            writes_enabled: self.writes_enabled,
        }
    }
}

/// 统一本机外部 Agent HTTP 网关实例。
pub struct StudioAgentGateway {
    state: Arc<Mutex<GatewaySharedState>>,
    auth: Arc<AuthorizedDirs>,
    discovery_write_lock: Mutex<()>,
    server: Option<Arc<Server>>,
    shutdown_flag: Arc<AtomicBool>,
    worker: Mutex<Option<JoinHandle<()>>>,
}

struct InFlightGuard {
    counter: Arc<AtomicUsize>,
}

impl Drop for InFlightGuard {
    fn drop(&mut self) {
        self.counter.fetch_sub(1, Ordering::AcqRel);
    }
}

fn try_acquire_slot(counter: &Arc<AtomicUsize>) -> Option<InFlightGuard> {
    let mut current = counter.load(Ordering::Acquire);
    loop {
        if current >= MAX_CONCURRENT_REQUESTS {
            return None;
        }
        match counter.compare_exchange_weak(
            current,
            current + 1,
            Ordering::AcqRel,
            Ordering::Acquire,
        ) {
            Ok(_) => {
                return Some(InFlightGuard {
                    counter: Arc::clone(counter),
                });
            }
            Err(observed) => current = observed,
        }
    }
}

/// 便捷入口：启动统一本机外部 Agent HTTP 网关。
pub fn start_gateway(
    config_dir: PathBuf,
    auth: Arc<AuthorizedDirs>,
) -> Result<StudioAgentGateway, String> {
    StudioAgentGateway::start(config_dir, auth)
}

impl StudioAgentGateway {
    /// 启动网关：监听 `127.0.0.1:0`，原子写入 `<config_dir>/studio-agent.json` 并启动后台独立线程。
    pub fn start(config_dir: PathBuf, auth: Arc<AuthorizedDirs>) -> Result<Self, String> {
        let server = Server::http(("127.0.0.1", 0))
            .map_err(|e| format!("绑定本机 Agent 网关监听端口失败: {e}"))?;
        let port = server
            .server_addr()
            .to_ip()
            .map(|addr| addr.port())
            .filter(|&p| p > 0)
            .ok_or_else(|| "无法获取本机 Agent 网关绑定端口".to_string())?;

        let base_url = format!("http://127.0.0.1:{port}");
        let discovery_path = config_dir.join(DISCOVERY_FILE_NAME);

        let shared_state = Arc::new(Mutex::new(GatewaySharedState {
            running: true,
            port,
            base_url,
            discovery_path: Some(discovery_path),
            active_workspace: WorkspaceId::Game,
            game_dir: None,
            doc_dir: None,
            novel_dir: None,
            novel_agent_port: None,
            writes_enabled: true,
        }));

        let server_arc = Arc::new(server);
        let shutdown_flag = Arc::new(AtomicBool::new(false));
        let in_flight = Arc::new(AtomicUsize::new(0));

        let thread_server = Arc::clone(&server_arc);
        let thread_state = Arc::clone(&shared_state);
        let thread_auth = Arc::clone(&auth);
        let thread_shutdown = Arc::clone(&shutdown_flag);
        let thread_in_flight = Arc::clone(&in_flight);

        let worker = thread::Builder::new()
            .name(format!("koka-studio-agent-gw-{port}"))
            .spawn(move || {
                while !thread_shutdown.load(Ordering::Acquire) {
                    match thread_server.recv_timeout(Duration::from_millis(200)) {
                        Ok(Some(request)) => {
                            let Some(slot_guard) = try_acquire_slot(&thread_in_flight) else {
                                reply_json(
                                    request,
                                    503,
                                    json!({
                                        "ok": false,
                                        "error": "本机 Agent 网关并发请求已满，请稍后重试",
                                        "code": "busy"
                                    }),
                                );
                                continue;
                            };
                            let req_state = Arc::clone(&thread_state);
                            let req_auth = Arc::clone(&thread_auth);
                            let _ = thread::Builder::new()
                                .name("koka-studio-agent-req".to_string())
                                .spawn(move || {
                                    let _guard = slot_guard;
                                    handle_request(request, &req_state, &req_auth);
                                });
                        }
                        Ok(None) => continue,
                        Err(_) => break,
                    }
                }
            })
            .map_err(|e| format!("启动本机 Agent 网关后台线程失败: {e}"))?;

        let gateway = Self {
            state: shared_state,
            auth,
            discovery_write_lock: Mutex::new(()),
            server: Some(server_arc),
            shutdown_flag,
            worker: Mutex::new(Some(worker)),
        };

        gateway.flush_discovery_file()?;
        log::info!(
            "studio agent gateway: 已监听 127.0.0.1:{port}（发现文件: {}）",
            gateway
                .info()
                .discovery_path
                .as_deref()
                .unwrap_or(DISCOVERY_FILE_NAME)
        );
        Ok(gateway)
    }

    /// 构造未运行占位态（当端口绑定失败时用于兜底，确保宿主应用正常启动且永不 panic）。
    pub fn disabled(auth: Arc<AuthorizedDirs>) -> Self {
        Self {
            state: Arc::new(Mutex::new(GatewaySharedState {
                running: false,
                port: 0,
                base_url: String::new(),
                discovery_path: None,
                active_workspace: WorkspaceId::Game,
                game_dir: None,
                doc_dir: None,
                novel_dir: None,
                novel_agent_port: None,
                writes_enabled: true,
            })),
            auth,
            discovery_write_lock: Mutex::new(()),
            server: None,
            shutdown_flag: Arc::new(AtomicBool::new(true)),
            worker: Mutex::new(None),
        }
    }

    /// 返回网关共享的目录白名单引用。
    pub fn authorized_dirs(&self) -> &Arc<AuthorizedDirs> {
        &self.auth
    }

    /// 读取当前网关运行态快照。
    pub fn info(&self) -> AgentGatewayInfo {
        let guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
        guard.to_info()
    }

    /// 增量更新上下文（空字符串 `""` 清空目录绑定）并同步原子刷新 `studio-agent.json`。
    pub fn update_context(&self, patch: AgentGatewayContextPatch) -> AgentGatewayInfo {
        let (info, changed, running, discovery_missing) = {
            let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
            let mut changed = false;

            if let Some(ws) = patch.active_workspace {
                if guard.active_workspace != ws {
                    guard.active_workspace = ws;
                    changed = true;
                }
            }
            if let Some(raw) = patch.game_dir {
                let next = normalize_dir_patch(raw);
                if guard.game_dir != next {
                    guard.game_dir = next;
                    changed = true;
                }
            }
            if let Some(raw) = patch.doc_dir {
                let next = normalize_dir_patch(raw);
                if guard.doc_dir != next {
                    guard.doc_dir = next;
                    changed = true;
                }
            }
            if let Some(raw) = patch.novel_dir {
                let next = normalize_dir_patch(raw);
                if guard.novel_dir != next {
                    guard.novel_dir = next;
                    changed = true;
                }
            }
            if let Some(enabled) = patch.writes_enabled {
                if guard.writes_enabled != enabled {
                    guard.writes_enabled = enabled;
                    changed = true;
                }
            }

            let missing = guard
                .discovery_path
                .as_ref()
                .is_some_and(|p| !p.exists());
            (guard.to_info(), changed, guard.running, missing)
        };

        if running && (changed || discovery_missing) {
            if let Err(err) = self.flush_discovery_file() {
                log::warn!("studio agent gateway: 刷新发现文件失败：{err}");
            }
        }

        info
    }

    /// 同步小说工作台独立 HTTP 网关端口，有变化时自动刷新发现文件。
    pub fn set_novel_agent_port(&self, port: Option<u16>) {
        let normalized = port.filter(|&p| p > 0);
        let (changed, running) = {
            let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
            let changed = guard.novel_agent_port != normalized;
            if changed {
                guard.novel_agent_port = normalized;
            }
            (changed, guard.running)
        };
        if running && changed {
            if let Err(err) = self.flush_discovery_file() {
                log::warn!("studio agent gateway: 更新小说网关端口到发现文件失败：{err}");
            }
        }
    }

    /// 优雅停止 HTTP 监听并等待后台线程退出（幂等，可重复调用）。
    pub fn shutdown(&self) {
        self.shutdown_flag.store(true, Ordering::Release);
        {
            let mut guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
            guard.running = false;
        }
        if let Some(ref server) = self.server {
            server.unblock();
        }
        if let Ok(mut guard) = self.worker.lock() {
            if let Some(handle) = guard.take() {
                let _ = handle.join();
            }
        }
    }

    fn flush_discovery_file(&self) -> Result<(), String> {
        let _write_guard = self
            .discovery_write_lock
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        let snapshot = {
            let guard = self.state.lock().unwrap_or_else(|e| e.into_inner());
            guard.clone()
        };
        let Some(ref path) = snapshot.discovery_path else {
            return Ok(());
        };
        if !snapshot.running || snapshot.port == 0 {
            return Ok(());
        }

        let payload = json!({
            "name": "KOKAStudio",
            "version": GATEWAY_VERSION,
            "pid": std::process::id(),
            "port": snapshot.port,
            "baseUrl": snapshot.base_url,
            "activeWorkspace": snapshot.active_workspace,
            "gameDir": snapshot.game_dir,
            "docDir": snapshot.doc_dir,
            "novelDir": snapshot.novel_dir,
            "novelAgentPort": snapshot.novel_agent_port,
            "writesEnabled": snapshot.writes_enabled,
            "updatedAt": unix_ms_now(),
            "endpoints": GATEWAY_ENDPOINTS,
        });
        let text = serde_json::to_string_pretty(&payload)
            .map_err(|e| format!("序列化 studio-agent.json 失败: {e}"))?;
        atomic_write_text(path, &text)
    }
}

impl Drop for StudioAgentGateway {
    fn drop(&mut self) {
        self.shutdown();
    }
}

fn normalize_dir_patch(raw: String) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

// ==================== 安全过滤与基础 HTTP 工具 ====================

fn is_allowed_host(host: &str, bound_port: u16) -> bool {
    let lower = host.trim().to_ascii_lowercase();
    if lower.is_empty() {
        return false;
    }
    lower == format!("127.0.0.1:{bound_port}")
        || lower == format!("localhost:{bound_port}")
        || lower == "127.0.0.1"
        || lower == "localhost"
}

fn security_gate_error(
    request: &Request,
    bound_port: u16,
) -> Option<(u16, &'static str, &'static str)> {
    let mut host_count = 0usize;
    let mut invalid_host = false;

    for header in request.headers() {
        if header.field.equiv("Origin") {
            return Some((403, "forbidden-origin", "拒绝携带 Origin 头的浏览器跨域请求"));
        }
        if header.field.equiv("Sec-Fetch-Site")
            && !header.value.as_str().trim().eq_ignore_ascii_case("none")
        {
            return Some((
                403,
                "forbidden-fetch-site",
                "拒绝非 none 的 Sec-Fetch-Site 浏览器请求",
            ));
        }
        if header.field.equiv("Host") {
            host_count += 1;
            if !is_allowed_host(header.value.as_str(), bound_port) {
                invalid_host = true;
            }
        }
    }

    if host_count > 1 || invalid_host {
        return Some((
            403,
            "invalid-host",
            "Host 请求头必须精确匹配本机回环地址与绑定端口",
        ));
    }

    None
}

fn reply_json(request: Request, status: u16, value: Value) {
    let body = value.to_string();
    let content_type =
        Header::from_bytes("Content-Type", "application/json; charset=utf-8").unwrap();
    let response = Response::from_string(body)
        .with_status_code(status)
        .with_header(content_type);
    let _ = request.respond(response);
}

fn reply_json_close(request: Request, status: u16, value: Value) {
    let body = value.to_string();
    let content_type =
        Header::from_bytes("Content-Type", "application/json; charset=utf-8").unwrap();
    let conn_close = Header::from_bytes("Connection", "close").unwrap();
    let response = Response::from_string(body)
        .with_status_code(status)
        .with_header(content_type)
        .with_header(conn_close);
    let _ = request.respond(response);
}

fn reply_error(request: Request, status: u16, code: &str, message: impl Into<String>) {
    reply_json(
        request,
        status,
        json!({
            "ok": false,
            "error": message.into(),
            "code": code,
        }),
    );
}

#[derive(Debug)]
enum BodyReadError {
    TooLarge,
    BadRequest(String),
}

fn read_bounded_json_request(request: &mut Request) -> Result<Value, BodyReadError> {
    if let Some(len) = request.body_length() {
        if len > MAX_POST_BODY_BYTES {
            return Err(BodyReadError::TooLarge);
        }
    }
    read_bounded_json(request.as_reader(), MAX_POST_BODY_BYTES)
}

fn read_bounded_json<R: Read>(reader: R, max_bytes: usize) -> Result<Value, BodyReadError> {
    let mut buf = Vec::new();
    reader
        .take((max_bytes + 1) as u64)
        .read_to_end(&mut buf)
        .map_err(|e| BodyReadError::BadRequest(format!("读取请求体失败: {e}")))?;
    if buf.len() > max_bytes {
        return Err(BodyReadError::TooLarge);
    }
    let text = String::from_utf8(buf)
        .map_err(|e| BodyReadError::BadRequest(format!("请求体不是有效 UTF-8: {e}")))?;
    if text.trim().is_empty() {
        return Err(BodyReadError::BadRequest("请求体不能为空".to_string()));
    }
    serde_json::from_str(&text)
        .map_err(|e| BodyReadError::BadRequest(format!("JSON 解析失败: {e}")))
}

fn hex_nibble(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn percent_decode(input: &str) -> Result<String, String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b'%' => {
                if i + 2 >= bytes.len() {
                    return Err("URL 百分号编码不完整".to_string());
                }
                let hi = hex_nibble(bytes[i + 1])
                    .ok_or_else(|| "URL 百分号编码包含非法十六进制字符".to_string())?;
                let lo = hex_nibble(bytes[i + 2])
                    .ok_or_else(|| "URL 百分号编码包含非法十六进制字符".to_string())?;
                out.push((hi << 4) | lo);
                i += 3;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8(out).map_err(|e| format!("URL 参数不是有效 UTF-8: {e}"))
}

fn query_param(query: &str, target_key: &str) -> Result<Option<String>, String> {
    for pair in query.split('&') {
        if pair.is_empty() {
            continue;
        }
        let (raw_k, raw_v) = match pair.split_once('=') {
            Some((k, v)) => (k, v),
            None => (pair, ""),
        };
        let key = percent_decode(raw_k)?;
        if key == target_key {
            return Ok(Some(percent_decode(raw_v)?));
        }
    }
    Ok(None)
}

// ==================== 路由分发 ====================

fn handle_request(
    mut request: Request,
    state: &Arc<Mutex<GatewaySharedState>>,
    auth: &Arc<AuthorizedDirs>,
) {
    let snapshot = {
        let guard = state.lock().unwrap_or_else(|e| e.into_inner());
        guard.clone()
    };

    if let Some((status, code, message)) = security_gate_error(&request, snapshot.port) {
        reply_error(request, status, code, message);
        return;
    }

    if request.method() == &Method::Options {
        reply_error(
            request,
            405,
            "method-not-allowed",
            "本机 Agent 网关不支持浏览器 CORS 预检请求",
        );
        return;
    }

    let full_url = request.url().to_string();
    let (path, query) = match full_url.split_once('?') {
        Some((p, q)) => (p, Some(q)),
        None => (full_url.as_str(), None),
    };

    match (request.method(), path) {
        (&Method::Get, "/api/v1/status") => handle_status(request, &snapshot),
        (&Method::Get, "/api/v1/doc/tree") => handle_doc_tree(request, &snapshot, auth),
        (&Method::Get, "/api/v1/doc/file") => handle_doc_file(request, query, &snapshot, auth),
        (&Method::Post, "/api/v1/doc/annotate") => {
            match handle_doc_annotate(&mut request, &snapshot, auth) {
                Ok(v) => reply_json(request, 200, v),
                Err(err) => send_handler_error(request, err),
            }
        }
        (&Method::Post, "/api/v1/doc/append-note") => {
            match handle_doc_append_note(&mut request, &snapshot, auth) {
                Ok(v) => reply_json(request, 200, v),
                Err(err) => send_handler_error(request, err),
            }
        }
        (&Method::Get, "/api/v1/game/state") => handle_game_state(request, &snapshot, auth),
        (&Method::Post, "/api/v1/game/patch") => {
            match handle_game_patch(&mut request, &snapshot, auth) {
                Ok(v) => reply_json(request, 200, v),
                Err(err) => send_handler_error(request, err),
            }
        }
        (&Method::Get, "/api/v1/novel/status") => handle_novel_status(request, &snapshot),
        (_, "/api/v1/status"
            | "/api/v1/doc/tree"
            | "/api/v1/doc/file"
            | "/api/v1/doc/annotate"
            | "/api/v1/doc/append-note"
            | "/api/v1/game/state"
            | "/api/v1/game/patch"
            | "/api/v1/novel/status") => {
            reply_error(request, 405, "method-not-allowed", "不支持的 HTTP 请求方法");
        }
        _ => {
            reply_error(request, 404, "not-found", format!("未知接口路径: {path}"));
        }
    }
}

enum HandlerError {
    Status {
        status: u16,
        code: &'static str,
        message: String,
        close: bool,
    },
    Conflict {
        mtime_ms: u64,
        disk_content: String,
    },
}

fn send_handler_error(request: Request, err: HandlerError) {
    match err {
        HandlerError::Status {
            status,
            code,
            message,
            close,
        } => {
            let body = json!({
                "ok": false,
                "error": message,
                "code": code,
            });
            if close {
                reply_json_close(request, status, body);
            } else {
                reply_json(request, status, body);
            }
        }
        HandlerError::Conflict {
            mtime_ms,
            disk_content,
        } => {
            reply_json(
                request,
                409,
                json!({
                    "ok": false,
                    "saved": false,
                    "conflict": true,
                    "code": "mtime-conflict",
                    "error": "文档已被外部修改，expectedMtimeMs 与当前磁盘版本不一致",
                    "mtimeMs": mtime_ms,
                    "diskContent": disk_content,
                }),
            );
        }
    }
}

fn map_auth_error(err: String) -> (u16, &'static str, String) {
    if err.contains("未授权") {
        (403, "unauthorized-dir", err)
    } else {
        (400, "invalid-dir", err)
    }
}

fn map_body_error(err: BodyReadError) -> HandlerError {
    match err {
        BodyReadError::TooLarge => HandlerError::Status {
            status: 413,
            code: "payload-too-large",
            message: format!("请求体超过 {} 字节上限", MAX_POST_BODY_BYTES),
            close: true,
        },
        BodyReadError::BadRequest(message) => HandlerError::Status {
            status: 400,
            code: "bad-request",
            message,
            close: false,
        },
    }
}

// ==================== 端点处理器 ====================

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StatusResponse<'a> {
    ok: bool,
    version: &'static str,
    pid: u32,
    #[serde(flatten)]
    info: AgentGatewayInfo,
    endpoints: &'a [&'static str],
}

fn handle_status(request: Request, snapshot: &GatewaySharedState) {
    let payload = StatusResponse {
        ok: true,
        version: GATEWAY_VERSION,
        pid: std::process::id(),
        info: snapshot.to_info(),
        endpoints: GATEWAY_ENDPOINTS,
    };
    let val = serde_json::to_value(payload).unwrap_or_else(|_| json!({ "ok": true }));
    reply_json(request, 200, val);
}

fn handle_novel_status(request: Request, snapshot: &GatewaySharedState) {
    reply_json(
        request,
        200,
        json!({
            "ok": true,
            "novelDir": snapshot.novel_dir,
            "novelAgentPort": snapshot.novel_agent_port,
        }),
    );
}

// ---------- 文档工作台端点 ----------

fn metadata_mtime_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
        .unwrap_or(0)
}

fn is_supported_doc_ext(ext: &str) -> bool {
    let lower = ext.trim().trim_start_matches('.').to_ascii_lowercase();
    SUPPORTED_DOC_EXTENSIONS.contains(&lower.as_str())
}

fn should_ignore_doc_dir(name: &str) -> bool {
    if name.starts_with('.') {
        return true;
    }
    let lower = name.to_ascii_lowercase();
    IGNORED_DOC_DIRS.contains(&lower.as_str())
}

fn normalize_rel_path(rel_path: &str) -> Result<String, String> {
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

fn resolve_authorized_doc_root(
    snapshot: &GatewaySharedState,
    auth: &AuthorizedDirs,
) -> Result<PathBuf, HandlerError> {
    let Some(ref dir_str) = snapshot.doc_dir else {
        return Err(HandlerError::Status {
            status: 400,
            code: "doc-dir-unbound",
            message: "文档批注工作台尚未绑定根目录".to_string(),
            close: false,
        });
    };
    auth.ensure(dir_str).map_err(|err| {
        let (status, code, message) = map_auth_error(err);
        HandlerError::Status {
            status,
            code,
            message,
            close: false,
        }
    })
}

fn resolve_safe_doc_target(root: &Path, rel_path: &str) -> Result<(PathBuf, String), HandlerError> {
    let normalized = normalize_rel_path(rel_path).map_err(|message| HandlerError::Status {
        status: 400,
        code: "invalid-path",
        message,
        close: false,
    })?;
    let target = resolve_safe_relative(root, &normalized).map_err(|message| HandlerError::Status {
        status: 400,
        code: "invalid-path",
        message,
        close: false,
    })?;
    let allowed = target
        .extension()
        .and_then(|s| s.to_str())
        .is_some_and(is_supported_doc_ext);
    if !allowed {
        return Err(HandlerError::Status {
            status: 400,
            code: "unsupported-extension",
            message: format!("不支持的文档扩展名，仅允许 .md / .markdown / .typ: {rel_path}"),
            close: false,
        });
    }
    Ok((target, normalized))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DocTreeFileEntry {
    path: String,
    rel_path: String,
    name: String,
    ext: String,
    mtime_ms: u64,
    size_bytes: u64,
}

fn scan_doc_files_recursive(
    dir: &Path,
    prefix: &str,
    depth: usize,
    out: &mut Vec<DocTreeFileEntry>,
) -> Result<(), String> {
    if depth > MAX_DOC_TREE_DEPTH {
        return Ok(());
    }
    let entries =
        fs::read_dir(dir).map_err(|e| format!("读取文档目录失败 ({}): {e}", dir.display()))?;
    for entry_res in entries {
        let Ok(entry) = entry_res else {
            continue;
        };
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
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
            if should_ignore_doc_dir(&name) {
                continue;
            }
            scan_doc_files_recursive(&entry.path(), &rel_path, depth + 1, out)?;
        } else if file_type.is_file() {
            if name.starts_with('.') {
                continue;
            }
            let Some(ext) = entry
                .path()
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| s.to_ascii_lowercase())
                .filter(|e| is_supported_doc_ext(e))
            else {
                continue;
            };
            let meta = entry.metadata().ok();
            let mtime_ms = meta.as_ref().map(metadata_mtime_ms).unwrap_or(0);
            let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
            out.push(DocTreeFileEntry {
                path: rel_path.clone(),
                rel_path,
                name,
                ext,
                mtime_ms,
                size_bytes,
            });
        }
    }
    Ok(())
}

fn handle_doc_tree(request: Request, snapshot: &GatewaySharedState, auth: &AuthorizedDirs) {
    let root = match resolve_authorized_doc_root(snapshot, auth) {
        Ok(root) => root,
        Err(err) => {
            send_handler_error(request, err);
            return;
        }
    };
    let mut files = Vec::new();
    if let Err(err) = scan_doc_files_recursive(&root, "", 0, &mut files) {
        reply_error(request, 500, "scan-failed", err);
        return;
    }
    files.sort_by(|a, b| {
        a.path
            .to_lowercase()
            .cmp(&b.path.to_lowercase())
            .then_with(|| a.path.cmp(&b.path))
    });
    reply_json(
        request,
        200,
        json!({
            "ok": true,
            "rootDir": snapshot.doc_dir,
            "files": files,
        }),
    );
}

fn handle_doc_file(
    request: Request,
    query: Option<&str>,
    snapshot: &GatewaySharedState,
    auth: &AuthorizedDirs,
) {
    let root = match resolve_authorized_doc_root(snapshot, auth) {
        Ok(root) => root,
        Err(err) => {
            send_handler_error(request, err);
            return;
        }
    };
    let rel_path = match query.map(|q| query_param(q, "path")).transpose() {
        Ok(Some(Some(p))) if !p.trim().is_empty() => p,
        Ok(_) => {
            reply_error(request, 400, "missing-path", "缺少必需的查询参数 path");
            return;
        }
        Err(err) => {
            reply_error(request, 400, "invalid-query", err);
            return;
        }
    };

    let (target, normalized_rel) = match resolve_safe_doc_target(&root, &rel_path) {
        Ok(pair) => pair,
        Err(err) => {
            send_handler_error(request, err);
            return;
        }
    };

    if !target.exists() {
        reply_error(
            request,
            404,
            "not-found",
            format!("文档文件不存在: {normalized_rel}"),
        );
        return;
    }
    let meta = match fs::metadata(&target) {
        Ok(m) if m.is_file() => m,
        Ok(_) => {
            reply_error(
                request,
                400,
                "invalid-path",
                format!("目标路径不是常规文件: {normalized_rel}"),
            );
            return;
        }
        Err(err) => {
            reply_error(request, 500, "io-error", format!("读取文档元数据失败: {err}"));
            return;
        }
    };
    let content = match fs::read_to_string(&target) {
        Ok(text) => text,
        Err(err) => {
            reply_error(
                request,
                500,
                "io-error",
                format!("读取文档 UTF-8 正文失败: {err}"),
            );
            return;
        }
    };

    reply_json(
        request,
        200,
        json!({
            "ok": true,
            "path": normalized_rel,
            "relPath": normalized_rel,
            "content": content,
            "mtimeMs": metadata_mtime_ms(&meta),
            "sizeBytes": meta.len(),
        }),
    );
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DocAnnotateRequest {
    path: String,
    content: String,
    #[serde(default)]
    expected_mtime_ms: Option<u64>,
}

fn require_writes_enabled(snapshot: &GatewaySharedState) -> Result<(), HandlerError> {
    if !snapshot.writes_enabled {
        return Err(HandlerError::Status {
            status: 403,
            code: "writes-disabled",
            message: "外部 Agent 写入开关已关闭，已拒绝本次写盘操作".to_string(),
            close: false,
        });
    }
    Ok(())
}

fn handle_doc_annotate(
    request: &mut Request,
    snapshot: &GatewaySharedState,
    auth: &AuthorizedDirs,
) -> Result<Value, HandlerError> {
    require_writes_enabled(snapshot)?;
    let raw_json = read_bounded_json_request(request).map_err(map_body_error)?;
    let body: DocAnnotateRequest =
        serde_json::from_value(raw_json).map_err(|e| HandlerError::Status {
            status: 400,
            code: "bad-request",
            message: format!("请求体字段无效，需要 {{ path, content, expectedMtimeMs? }}: {e}"),
            close: false,
        })?;

    let root = resolve_authorized_doc_root(snapshot, auth)?;
    let (target, normalized_rel) = resolve_safe_doc_target(&root, &body.path)?;

    if target.exists() {
        let meta = fs::metadata(&target).map_err(|e| HandlerError::Status {
            status: 500,
            code: "io-error",
            message: format!("检查目标文档失败: {e}"),
            close: false,
        })?;
        if !meta.is_file() {
            return Err(HandlerError::Status {
                status: 400,
                code: "invalid-path",
                message: format!("目标路径是目录而非文件: {normalized_rel}"),
                close: false,
            });
        }
        if let Some(expected) = body.expected_mtime_ms {
            let current_mtime = metadata_mtime_ms(&meta);
            if current_mtime != expected {
                let disk_content = fs::read_to_string(&target).map_err(|e| HandlerError::Status {
                    status: 500,
                    code: "io-error",
                    message: format!("读取磁盘最新内容失败: {e}"),
                    close: false,
                })?;
                return Err(HandlerError::Conflict {
                    mtime_ms: current_mtime,
                    disk_content,
                });
            }
        }
    }

    atomic_write_text(&target, &body.content).map_err(|message| HandlerError::Status {
        status: 500,
        code: "io-error",
        message,
        close: false,
    })?;
    let new_mtime = fs::metadata(&target)
        .map(|m| metadata_mtime_ms(&m))
        .unwrap_or(0);

    Ok(json!({
        "ok": true,
        "saved": true,
        "path": normalized_rel,
        "mtimeMs": new_mtime,
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DocAppendNoteRequest {
    path: String,
    kind: String,
    text: String,
    #[serde(default)]
    quote: Option<String>,
    #[serde(default)]
    author: Option<String>,
    #[serde(default)]
    expected_mtime_ms: Option<u64>,
}

fn has_author_prefix(text: &str, author: &str) -> bool {
    let trimmed = text.trim_start();
    let author_len = author.len();
    if trimmed.len() < author_len || !trimmed.is_char_boundary(author_len) {
        return false;
    }
    let (head, rest) = trimmed.split_at(author_len);
    if !head.eq_ignore_ascii_case(author) {
        return false;
    }
    let after_spaces = rest.trim_start_matches([' ', '\t']);
    after_spaces.starts_with(':') || after_spaces.starts_with('：')
}

/// 按 `KOKA-MKEditor` 标准引用块批注语法格式化单条批注。
fn format_mkeditor_note_block(
    kind: &str,
    text: &str,
    quote: Option<&str>,
    author: Option<&str>,
) -> Result<String, String> {
    let normalized_kind = kind.trim().to_ascii_lowercase();
    let marker = match normalized_kind.as_str() {
        "question" => Some("❓ "),
        "disagreement" => Some("⁉️ "),
        "answer" => Some("💬 "),
        "annotation" => Some("🖍️ "),
        "tip" => None,
        _ => {
            return Err(format!(
                "不支持的批注类型 '{kind}'，仅支持 question / disagreement / answer / tip / annotation"
            ));
        }
    };

    let clean_text = text.replace("\r\n", "\n").replace('\r', "\n");
    let clean_text = clean_text.trim();
    if clean_text.is_empty() {
        return Err("批注正文 text 不能为空".to_string());
    }

    let resolved_author = match author {
        Some(raw) => raw.trim(),
        None => "Agent",
    };

    let full_text = if !resolved_author.is_empty() && !has_author_prefix(clean_text, resolved_author)
    {
        format!("{resolved_author}: {clean_text}")
    } else {
        clean_text.to_string()
    };

    let body_lines: Vec<&str> = full_text.split('\n').collect();
    let mut out: Vec<String> = Vec::new();

    if let Some(glyph) = marker {
        out.push(format!("> {glyph}{}", body_lines[0]).trim_end().to_string());
        for line in &body_lines[1..] {
            if line.is_empty() {
                out.push(">".to_string());
            } else {
                out.push(format!("> {line}").trim_end().to_string());
            }
        }
    } else {
        out.push("> [!TIP]".to_string());
        for line in &body_lines {
            if line.is_empty() {
                out.push(">".to_string());
            } else {
                out.push(format!("> {line}").trim_end().to_string());
            }
        }
    }

    if let Some(raw_quote) = quote {
        let clean_quote = raw_quote.replace("\r\n", "\n").replace('\r', "\n");
        let clean_quote = clean_quote.trim();
        if !clean_quote.is_empty() {
            let quote_lines: Vec<&str> = clean_quote.split('\n').collect();
            out.push(">".to_string());
            out.push(format!("> 原文：{}", quote_lines[0]).trim_end().to_string());
            for line in &quote_lines[1..] {
                if line.is_empty() {
                    out.push(">".to_string());
                } else {
                    out.push(format!("> {line}").trim_end().to_string());
                }
            }
        }
    }

    Ok(out.join("\n"))
}

fn append_note_block_to_markdown(existing: &str, block: &str) -> String {
    if existing.trim().is_empty() {
        format!("{block}\n")
    } else {
        let trimmed_tail = existing.trim_end_matches(['\r', '\n']);
        format!("{trimmed_tail}\n\n{block}\n")
    }
}

fn handle_doc_append_note(
    request: &mut Request,
    snapshot: &GatewaySharedState,
    auth: &AuthorizedDirs,
) -> Result<Value, HandlerError> {
    require_writes_enabled(snapshot)?;
    let raw_json = read_bounded_json_request(request).map_err(map_body_error)?;
    let body: DocAppendNoteRequest =
        serde_json::from_value(raw_json).map_err(|e| HandlerError::Status {
            status: 400,
            code: "bad-request",
            message: format!(
                "请求体字段无效，需要 {{ path, kind, text, quote?, author?, expectedMtimeMs? }}: {e}"
            ),
            close: false,
        })?;

    let note_block = format_mkeditor_note_block(
        &body.kind,
        &body.text,
        body.quote.as_deref(),
        body.author.as_deref(),
    )
    .map_err(|message| HandlerError::Status {
        status: 400,
        code: "bad-request",
        message,
        close: false,
    })?;

    let root = resolve_authorized_doc_root(snapshot, auth)?;
    let (target, normalized_rel) = resolve_safe_doc_target(&root, &body.path)?;

    if !target.exists() {
        return Err(HandlerError::Status {
            status: 404,
            code: "not-found",
            message: format!("目标文档不存在: {normalized_rel}"),
            close: false,
        });
    }
    let meta = fs::metadata(&target).map_err(|e| HandlerError::Status {
        status: 500,
        code: "io-error",
        message: format!("检查目标文档状态失败: {e}"),
        close: false,
    })?;
    if !meta.is_file() {
        return Err(HandlerError::Status {
            status: 400,
            code: "invalid-path",
            message: format!("目标路径不是常规文件: {normalized_rel}"),
            close: false,
        });
    }

    let current_mtime = metadata_mtime_ms(&meta);
    let existing = fs::read_to_string(&target).map_err(|e| HandlerError::Status {
        status: 500,
        code: "io-error",
        message: format!("读取文档内容失败: {e}"),
        close: false,
    })?;

    if let Some(expected) = body.expected_mtime_ms {
        if current_mtime != expected {
            return Err(HandlerError::Conflict {
                mtime_ms: current_mtime,
                disk_content: existing,
            });
        }
    }

    let updated = append_note_block_to_markdown(&existing, &note_block);
    atomic_write_text(&target, &updated).map_err(|message| HandlerError::Status {
        status: 500,
        code: "io-error",
        message,
        close: false,
    })?;

    let new_mtime = fs::metadata(&target)
        .map(|m| metadata_mtime_ms(&m))
        .unwrap_or(0);

    Ok(json!({
        "ok": true,
        "saved": true,
        "path": normalized_rel,
        "mtimeMs": new_mtime,
    }))
}

// ---------- 游戏工作台端点 ----------

fn resolve_authorized_game_root(
    snapshot: &GatewaySharedState,
    auth: &AuthorizedDirs,
) -> Result<PathBuf, HandlerError> {
    let Some(ref dir_str) = snapshot.game_dir else {
        return Err(HandlerError::Status {
            status: 400,
            code: "game-dir-unbound",
            message: "游戏构建工作台尚未绑定项目目录".to_string(),
            close: false,
        });
    };
    auth.ensure(dir_str).map_err(|err| {
        let (status, code, message) = map_auth_error(err);
        HandlerError::Status {
            status,
            code,
            message,
            close: false,
        }
    })
}

fn summarize_game_project_json(val: &Value, dir: &Path) -> Value {
    let fallback_name = dir
        .file_name()
        .and_then(|s| s.to_str())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("未命名项目");
    let project_name = val
        .get("name")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(fallback_name);
    let active_canvas_id = val.get("activeCanvasId").and_then(Value::as_str);

    let mut canvas_summaries = Vec::new();
    let mut total_nodes = 0usize;
    let mut total_edges = 0usize;
    let mut total_locked = 0usize;

    if let Some(canvases) = val.get("canvases").and_then(Value::as_array) {
        for canvas in canvases {
            let id = canvas.get("id").and_then(Value::as_str).unwrap_or("");
            let name = canvas.get("name").and_then(Value::as_str).unwrap_or("");
            let nodes = canvas
                .get("nodes")
                .and_then(Value::as_array)
                .map(Vec::as_slice)
                .unwrap_or(&[]);
            let edges = canvas
                .get("edges")
                .and_then(Value::as_array)
                .map(Vec::as_slice)
                .unwrap_or(&[]);
            let locked_in_canvas = nodes
                .iter()
                .filter(|n| {
                    n.get("data")
                        .and_then(|d| d.get("locked"))
                        .and_then(Value::as_bool)
                        .or_else(|| n.get("locked").and_then(Value::as_bool))
                        .unwrap_or(false)
                })
                .count();
            total_nodes += nodes.len();
            total_edges += edges.len();
            total_locked += locked_in_canvas;
            canvas_summaries.push(json!({
                "id": id,
                "name": name,
                "nodeCount": nodes.len(),
                "edgeCount": edges.len(),
                "lockedNodeCount": locked_in_canvas,
            }));
        }
    }

    json!({
        "projectName": project_name,
        "activeCanvasId": active_canvas_id,
        "canvasCount": canvas_summaries.len(),
        "nodeCount": total_nodes,
        "edgeCount": total_edges,
        "lockedNodeCount": total_locked,
        "canvases": canvas_summaries,
    })
}

fn handle_game_state(request: Request, snapshot: &GatewaySharedState, auth: &AuthorizedDirs) {
    let root = match resolve_authorized_game_root(snapshot, auth) {
        Ok(root) => root,
        Err(err) => {
            send_handler_error(request, err);
            return;
        }
    };

    let bridge_state = root.join(".agent_bridge").join("state.json");
    if bridge_state.is_file() {
        match fs::read_to_string(&bridge_state)
            .map_err(|e| format!("读取 .agent_bridge/state.json 失败: {e}"))
            .and_then(|raw| {
                serde_json::from_str::<Value>(&raw)
                    .map_err(|e| format!("解析 .agent_bridge/state.json 失败: {e}"))
            }) {
            Ok(state_val) => {
                let summary = summarize_game_project_json(&state_val, &root);
                reply_json(
                    request,
                    200,
                    json!({
                        "ok": true,
                        "source": "agent_bridge",
                        "gameDir": snapshot.game_dir,
                        "projectName": summary["projectName"],
                        "canvasCount": summary["canvasCount"],
                        "nodeCount": summary["nodeCount"],
                        "edgeCount": summary["edgeCount"],
                        "lockedNodeCount": summary["lockedNodeCount"],
                        "canvases": summary["canvases"],
                        "state": state_val,
                    }),
                );
            }
            Err(err) => reply_error(request, 500, "state-read-error", err),
        }
        return;
    }

    let project_file = root.join("project.json");
    if project_file.is_file() {
        match fs::read_to_string(&project_file)
            .map_err(|e| format!("读取 project.json 失败: {e}"))
            .and_then(|raw| {
                serde_json::from_str::<Value>(&raw)
                    .map_err(|e| format!("解析 project.json 失败: {e}"))
            }) {
            Ok(proj_val) => {
                let summary = summarize_game_project_json(&proj_val, &root);
                reply_json(
                    request,
                    200,
                    json!({
                        "ok": true,
                        "source": "project.json",
                        "gameDir": snapshot.game_dir,
                        "projectName": summary["projectName"],
                        "activeCanvasId": summary["activeCanvasId"],
                        "canvasCount": summary["canvasCount"],
                        "nodeCount": summary["nodeCount"],
                        "edgeCount": summary["edgeCount"],
                        "lockedNodeCount": summary["lockedNodeCount"],
                        "canvases": summary["canvases"],
                    }),
                );
            }
            Err(err) => reply_error(request, 500, "project-read-error", err),
        }
        return;
    }

    reply_error(
        request,
        404,
        "not-found",
        "项目目录中未找到 .agent_bridge/state.json 或 project.json",
    );
}

fn handle_game_patch(
    request: &mut Request,
    snapshot: &GatewaySharedState,
    auth: &AuthorizedDirs,
) -> Result<Value, HandlerError> {
    require_writes_enabled(snapshot)?;
    let payload = read_bounded_json_request(request).map_err(map_body_error)?;
    let Some(obj) = payload.as_object() else {
        return Err(HandlerError::Status {
            status: 400,
            code: "bad-request",
            message: "补丁请求体必须是 JSON 对象".to_string(),
            close: false,
        });
    };
    if let Some(ops) = obj.get("ops") {
        if !ops.is_array() {
            return Err(HandlerError::Status {
                status: 400,
                code: "bad-request",
                message: "ops 字段必须为 JSON 数组".to_string(),
                close: false,
            });
        }
    }

    let root = resolve_authorized_game_root(snapshot, auth)?;
    let inbox_dir = root.join(".agent_bridge").join("inbox");
    fs::create_dir_all(&inbox_dir).map_err(|e| HandlerError::Status {
        status: 500,
        code: "io-error",
        message: format!("创建 .agent_bridge/inbox 目录失败: {e}"),
        close: false,
    })?;

    let seq = GAME_PATCH_SEQ.fetch_add(1, Ordering::Relaxed);
    let file_name = format!(
        "{}-{:04x}{:06x}.json",
        unix_ms_now(),
        std::process::id() & 0xffff,
        seq & 0x00ff_ffff
    );
    let target = resolve_safe_relative(&inbox_dir, &file_name).map_err(|message| {
        HandlerError::Status {
            status: 500,
            code: "io-error",
            message,
            close: false,
        }
    })?;

    let serialized = serde_json::to_string_pretty(&payload).map_err(|e| HandlerError::Status {
        status: 500,
        code: "serialize-error",
        message: format!("序列化补丁 JSON 失败: {e}"),
        close: false,
    })?;
    atomic_write_text(&target, &serialized).map_err(|message| HandlerError::Status {
        status: 500,
        code: "io-error",
        message,
        close: false,
    })?;

    Ok(json!({
        "ok": true,
        "queued": true,
        "fileName": file_name,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpStream;

    static TEST_DIR_SEQ: AtomicU64 = AtomicU64::new(0);

    fn temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "koka_agent_gw_test_{tag}_{}_{}_{}",
            std::process::id(),
            unix_ms_now(),
            TEST_DIR_SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    struct RawHttpResponse {
        status: u16,
        headers: String,
        body: String,
    }

    impl RawHttpResponse {
        fn json(&self) -> Value {
            serde_json::from_str(&self.body)
                .unwrap_or_else(|e| panic!("响应体不是有效 JSON ({e}): {}", self.body))
        }
    }

    fn send_raw_http(
        port: u16,
        method: &str,
        target: &str,
        headers: &[(&str, &str)],
        body: Option<&str>,
    ) -> RawHttpResponse {
        let mut stream = TcpStream::connect(("127.0.0.1", port))
            .unwrap_or_else(|e| panic!("连接 127.0.0.1:{port} 失败: {e}"));
        stream
            .set_read_timeout(Some(Duration::from_secs(5)))
            .unwrap();
        stream
            .set_write_timeout(Some(Duration::from_secs(5)))
            .unwrap();

        let has_host = headers
            .iter()
            .any(|(k, _)| k.eq_ignore_ascii_case("Host"));
        let mut req = format!("{method} {target} HTTP/1.1\r\n");
        if !has_host {
            req.push_str(&format!("Host: 127.0.0.1:{port}\r\n"));
        }
        req.push_str("Connection: close\r\n");
        for (k, v) in headers {
            req.push_str(&format!("{k}: {v}\r\n"));
        }
        let body_bytes = body.map(str::as_bytes).unwrap_or(&[]);
        if body.is_some() {
            req.push_str(&format!("Content-Length: {}\r\n", body_bytes.len()));
        }
        req.push_str("\r\n");

        stream.write_all(req.as_bytes()).unwrap();
        if !body_bytes.is_empty() {
            let _ = stream.write_all(body_bytes);
        }
        let _ = stream.flush();

        let mut raw = Vec::new();
        let _ = stream.read_to_end(&mut raw);
        let text = String::from_utf8_lossy(&raw).to_string();
        let (head, body_part) = text
            .split_once("\r\n\r\n")
            .unwrap_or_else(|| panic!("HTTP 响应缺少头部边界: {text:?}"));
        let status_line = head.lines().next().unwrap_or("");
        let status = status_line
            .split_whitespace()
            .nth(1)
            .and_then(|s| s.parse::<u16>().ok())
            .unwrap_or_else(|| panic!("无法解析 HTTP 状态行: {status_line:?}"));

        RawHttpResponse {
            status,
            headers: head.to_string(),
            body: body_part.to_string(),
        }
    }

    #[test]
    fn status_endpoint_and_discovery_file_match_runtime() {
        let cfg = temp_dir("status");
        let auth = Arc::new(AuthorizedDirs::default());
        let gw = start_gateway(cfg.clone(), Arc::clone(&auth)).unwrap();
        let info = gw.info();
        assert!(info.running);
        assert!(info.port > 0);
        assert_eq!(info.base_url, format!("http://127.0.0.1:{}", info.port));

        // 切换工作台并核验 studio-agent.json 实时刷新
        let updated = gw.update_context(AgentGatewayContextPatch {
            active_workspace: Some(WorkspaceId::Doc),
            ..Default::default()
        });
        assert_eq!(updated.active_workspace, WorkspaceId::Doc);

        let discovery_file = cfg.join(DISCOVERY_FILE_NAME);
        assert!(discovery_file.is_file());
        let disc_json: Value =
            serde_json::from_str(&fs::read_to_string(&discovery_file).unwrap()).unwrap();
        assert_eq!(disc_json["version"], "v1.3");
        assert_eq!(disc_json["port"], info.port);
        assert_eq!(disc_json["baseUrl"], info.base_url);
        assert_eq!(disc_json["activeWorkspace"], "doc");
        assert_eq!(disc_json["pid"], std::process::id());
        assert!(disc_json["endpoints"].as_array().unwrap().len() >= 8);

        let resp = send_raw_http(info.port, "GET", "/api/v1/status", &[], None);
        assert_eq!(resp.status, 200);
        assert!(resp
            .headers
            .to_ascii_lowercase()
            .contains("application/json; charset=utf-8"));
        let json = resp.json();
        assert_eq!(json["ok"], true);
        assert_eq!(json["running"], true);
        assert_eq!(json["version"], "v1.3");
        assert_eq!(json["port"], info.port);
        assert_eq!(json["activeWorkspace"], "doc");
        assert_eq!(json["writesEnabled"], true);
        assert!(json["endpoints"].as_array().unwrap().len() >= 8);

        gw.shutdown();
        let _ = fs::remove_dir_all(&cfg);
    }

    #[test]
    fn origin_header_is_blocked_with_403() {
        let cfg = temp_dir("origin");
        let auth = Arc::new(AuthorizedDirs::default());
        let gw = start_gateway(cfg.clone(), auth).unwrap();
        let port = gw.info().port;

        let resp = send_raw_http(
            port,
            "GET",
            "/api/v1/status",
            &[("Origin", "https://evil.example")],
            None,
        );
        assert_eq!(resp.status, 403);
        assert_eq!(resp.json()["code"], "forbidden-origin");

        // 非 none 的 Sec-Fetch-Site 也返回 403，而 none 放行
        let cross = send_raw_http(
            port,
            "GET",
            "/api/v1/status",
            &[("Sec-Fetch-Site", "cross-site")],
            None,
        );
        assert_eq!(cross.status, 403);
        assert_eq!(cross.json()["code"], "forbidden-fetch-site");

        let ok_none = send_raw_http(
            port,
            "GET",
            "/api/v1/status",
            &[("Sec-Fetch-Site", "NONE")],
            None,
        );
        assert_eq!(ok_none.status, 200);

        gw.shutdown();
        let _ = fs::remove_dir_all(&cfg);
    }

    #[test]
    fn invalid_host_header_blocks_dns_rebinding_with_403() {
        let cfg = temp_dir("host");
        let auth = Arc::new(AuthorizedDirs::default());
        let gw = start_gateway(cfg.clone(), auth).unwrap();
        let port = gw.info().port;

        let bad_host = send_raw_http(
            port,
            "GET",
            "/api/v1/status",
            &[("Host", "evil.local:1234")],
            None,
        );
        assert_eq!(bad_host.status, 403);
        assert_eq!(bad_host.json()["code"], "invalid-host");

        let wrong_port = send_raw_http(
            port,
            "GET",
            "/api/v1/status",
            &[("Host", "127.0.0.1:1")],
            None,
        );
        assert_eq!(wrong_port.status, 403);

        let localhost_ok = send_raw_http(
            port,
            "GET",
            "/api/v1/status",
            &[("Host", &format!("localhost:{port}"))],
            None,
        );
        assert_eq!(localhost_ok.status, 200);

        let bare_localhost_ok = send_raw_http(
            port,
            "GET",
            "/api/v1/status",
            &[("Host", "localhost")],
            None,
        );
        assert_eq!(bare_localhost_ok.status, 200);

        gw.shutdown();
        let _ = fs::remove_dir_all(&cfg);
    }

    #[test]
    fn doc_tree_file_append_note_and_conflict_409() {
        let cfg = temp_dir("doc_cfg");
        let docs = temp_dir("doc_root");
        fs::create_dir_all(docs.join("notes")).unwrap();
        fs::create_dir_all(docs.join(".git")).unwrap();
        fs::create_dir_all(docs.join("node_modules/pkg")).unwrap();
        fs::create_dir_all(docs.join(".snapshots")).unwrap();
        fs::write(docs.join(".git/ignored.md"), "ignore").unwrap();
        fs::write(docs.join("node_modules/pkg/README.md"), "ignore").unwrap();
        fs::write(docs.join(".snapshots/snap.md"), "ignore").unwrap();
        fs::write(docs.join("notes/第一章.md"), "# 第一章\n\n基础伤害 120 点。").unwrap();
        fs::write(docs.join("spec.typ"), "= Spec").unwrap();
        fs::write(docs.join("ignored.txt"), "plain").unwrap();

        let auth = Arc::new(AuthorizedDirs::default());
        auth.authorize(&docs);

        let gw = start_gateway(cfg.clone(), Arc::clone(&auth)).unwrap();
        let port = gw.info().port;

        // 未绑定 docDir 时返回 400
        let unbound = send_raw_http(port, "GET", "/api/v1/doc/tree", &[], None);
        assert_eq!(unbound.status, 400);

        gw.update_context(AgentGatewayContextPatch {
            doc_dir: Some(docs.to_string_lossy().to_string()),
            ..Default::default()
        });

        // 1. GET /api/v1/doc/tree
        let tree_resp = send_raw_http(port, "GET", "/api/v1/doc/tree", &[], None);
        assert_eq!(tree_resp.status, 200);
        let files = tree_resp.json()["files"].as_array().unwrap().clone();
        let rels: Vec<&str> = files.iter().map(|f| f["path"].as_str().unwrap()).collect();
        assert_eq!(rels, vec!["notes/第一章.md", "spec.typ"]);

        // 2. GET /api/v1/doc/file（中文路径 URL 编码 + 路径穿越拦截）
        let encoded = "notes%2F%E7%AC%AC%E4%B8%80%E7%AB%A0.md";
        let file_resp = send_raw_http(
            port,
            "GET",
            &format!("/api/v1/doc/file?path={encoded}"),
            &[],
            None,
        );
        assert_eq!(file_resp.status, 200);
        let file_json = file_resp.json();
        assert_eq!(file_json["content"], "# 第一章\n\n基础伤害 120 点。");
        let mtime = file_json["mtimeMs"].as_u64().unwrap();
        assert!(mtime > 0);

        let escape_resp = send_raw_http(
            port,
            "GET",
            "/api/v1/doc/file?path=..%2Fsecret.md",
            &[],
            None,
        );
        assert_eq!(escape_resp.status, 400);

        // 3. POST /api/v1/doc/append-note 使用正确 expectedMtimeMs 写入标准批注
        let append_body = json!({
            "path": "notes/第一章.md",
            "kind": "question",
            "text": "该数值在前期关卡是否偏高？",
            "quote": "基础伤害 120 点",
            "expectedMtimeMs": mtime
        })
        .to_string();
        let append_resp = send_raw_http(
            port,
            "POST",
            "/api/v1/doc/append-note",
            &[("Content-Type", "application/json")],
            Some(&append_body),
        );
        assert_eq!(append_resp.status, 200);
        let append_json = append_resp.json();
        assert_eq!(append_json["saved"], true);
        let new_mtime = append_json["mtimeMs"].as_u64().unwrap();

        let written = fs::read_to_string(docs.join("notes/第一章.md")).unwrap();
        assert!(written.contains("> ❓ Agent: 该数值在前期关卡是否偏高？"));
        assert!(written.contains("> 原文：基础伤害 120 点"));

        // 4. 传入过期 expectedMtimeMs 返回 409 Conflict 并携带磁盘最新内容
        let stale_body = json!({
            "path": "notes/第一章.md",
            "kind": "tip",
            "text": "冲突测试",
            "expectedMtimeMs": new_mtime.saturating_sub(1)
        })
        .to_string();
        let conflict_resp = send_raw_http(
            port,
            "POST",
            "/api/v1/doc/append-note",
            &[("Content-Type", "application/json")],
            Some(&stale_body),
        );
        assert_eq!(conflict_resp.status, 409);
        let conflict_json = conflict_resp.json();
        assert_eq!(conflict_json["mtimeMs"], new_mtime);
        assert_eq!(conflict_json["diskContent"], written);

        // 5. POST /api/v1/doc/annotate 覆盖保存与冲突检测
        let annotate_conflict = send_raw_http(
            port,
            "POST",
            "/api/v1/doc/annotate",
            &[("Content-Type", "application/json")],
            Some(
                &json!({
                    "path": "notes/第一章.md",
                    "content": "stale overwrite",
                    "expectedMtimeMs": new_mtime.saturating_sub(1)
                })
                .to_string(),
            ),
        );
        assert_eq!(annotate_conflict.status, 409);

        let annotate_ok = send_raw_http(
            port,
            "POST",
            "/api/v1/doc/annotate",
            &[("Content-Type", "application/json")],
            Some(
                &json!({
                    "path": "notes/第一章.md",
                    "content": "# 第一章（已校对）\n",
                    "expectedMtimeMs": new_mtime
                })
                .to_string(),
            ),
        );
        assert_eq!(annotate_ok.status, 200);
        assert_eq!(annotate_ok.json()["saved"], true);
        assert_eq!(
            fs::read_to_string(docs.join("notes/第一章.md")).unwrap(),
            "# 第一章（已校对）\n"
        );

        gw.shutdown();
        let _ = fs::remove_dir_all(&cfg);
        let _ = fs::remove_dir_all(&docs);
    }

    #[test]
    fn game_patch_queues_file_in_agent_bridge_inbox_and_game_state_reads_summary() {
        let cfg = temp_dir("game_cfg");
        let game = temp_dir("game_proj");
        fs::write(
            game.join("project.json"),
            json!({
                "name": "星陨远征",
                "activeCanvasId": "c1",
                "canvases": [
                    {
                        "id": "c1",
                        "name": "主玩法",
                        "nodes": [
                            { "id": "n1", "data": { "locked": true } },
                            { "id": "n2", "data": { "locked": false } }
                        ],
                        "edges": [{ "id": "e1" }]
                    }
                ]
            })
            .to_string(),
        )
        .unwrap();

        let auth = Arc::new(AuthorizedDirs::default());
        auth.authorize(&game);
        let gw = start_gateway(cfg.clone(), auth).unwrap();
        let port = gw.info().port;

        gw.update_context(AgentGatewayContextPatch {
            game_dir: Some(game.to_string_lossy().to_string()),
            ..Default::default()
        });

        // 未生成 .agent_bridge/state.json 时回退读取 project.json 摘要
        let state_resp = send_raw_http(port, "GET", "/api/v1/game/state", &[], None);
        assert_eq!(state_resp.status, 200);
        let state_json = state_resp.json();
        assert_eq!(state_json["source"], "project.json");
        assert_eq!(state_json["projectName"], "星陨远征");
        assert_eq!(state_json["canvasCount"], 1);
        assert_eq!(state_json["nodeCount"], 2);
        assert_eq!(state_json["edgeCount"], 1);
        assert_eq!(state_json["lockedNodeCount"], 1);

        // 非 JSON 对象应返回 400
        let bad_patch = send_raw_http(
            port,
            "POST",
            "/api/v1/game/patch",
            &[("Content-Type", "application/json")],
            Some("[1, 2, 3]"),
        );
        assert_eq!(bad_patch.status, 400);

        // 合法补丁对象应原子写入 .agent_bridge/inbox/<unix_ms>-<id>.json
        let patch_payload = json!({
            "ops": [
                { "op": "create_node", "title": "商店界面", "category": "ui" }
            ]
        });
        let patch_resp = send_raw_http(
            port,
            "POST",
            "/api/v1/game/patch",
            &[("Content-Type", "application/json")],
            Some(&patch_payload.to_string()),
        );
        assert_eq!(patch_resp.status, 200);
        let patch_json = patch_resp.json();
        assert_eq!(patch_json["queued"], true);
        let file_name = patch_json["fileName"].as_str().unwrap();
        assert!(file_name.ends_with(".json"));

        let queued_file = game.join(".agent_bridge").join("inbox").join(file_name);
        assert!(queued_file.is_file());
        let saved_patch: Value =
            serde_json::from_str(&fs::read_to_string(&queued_file).unwrap()).unwrap();
        assert_eq!(saved_patch, patch_payload);

        // 存在 .agent_bridge/state.json 时优先返回 state.json
        fs::write(
            game.join(".agent_bridge").join("state.json"),
            json!({
                "name": "星陨远征·实时",
                "canvases": [{ "id": "c1", "name": "主玩法", "nodes": [{ "id": "n1" }], "edges": [] }]
            })
            .to_string(),
        )
        .unwrap();
        let bridge_resp = send_raw_http(port, "GET", "/api/v1/game/state", &[], None);
        assert_eq!(bridge_resp.status, 200);
        let bridge_json = bridge_resp.json();
        assert_eq!(bridge_json["source"], "agent_bridge");
        assert_eq!(bridge_json["projectName"], "星陨远征·实时");
        assert_eq!(bridge_json["nodeCount"], 1);

        gw.shutdown();
        let _ = fs::remove_dir_all(&cfg);
        let _ = fs::remove_dir_all(&game);
    }

    #[test]
    fn writes_disabled_rejects_doc_append_note_and_game_patch_with_403() {
        let cfg = temp_dir("ro_cfg");
        let docs = temp_dir("ro_docs");
        let game = temp_dir("ro_game");
        fs::write(docs.join("note.md"), "# 初始内容\n").unwrap();

        let auth = Arc::new(AuthorizedDirs::default());
        auth.authorize(&docs);
        auth.authorize(&game);

        let gw = start_gateway(cfg.clone(), auth).unwrap();
        let port = gw.info().port;

        gw.update_context(AgentGatewayContextPatch {
            doc_dir: Some(docs.to_string_lossy().to_string()),
            game_dir: Some(game.to_string_lossy().to_string()),
            writes_enabled: Some(false),
            ..Default::default()
        });

        let append_resp = send_raw_http(
            port,
            "POST",
            "/api/v1/doc/append-note",
            &[("Content-Type", "application/json")],
            Some(
                &json!({
                    "path": "note.md",
                    "kind": "question",
                    "text": "不应写入"
                })
                .to_string(),
            ),
        );
        assert_eq!(append_resp.status, 403);
        assert_eq!(append_resp.json()["code"], "writes-disabled");

        let annotate_resp = send_raw_http(
            port,
            "POST",
            "/api/v1/doc/annotate",
            &[("Content-Type", "application/json")],
            Some(
                &json!({
                    "path": "note.md",
                    "content": "不应覆盖"
                })
                .to_string(),
            ),
        );
        assert_eq!(annotate_resp.status, 403);

        let patch_resp = send_raw_http(
            port,
            "POST",
            "/api/v1/game/patch",
            &[("Content-Type", "application/json")],
            Some(&json!({ "ops": [] }).to_string()),
        );
        assert_eq!(patch_resp.status, 403);
        assert_eq!(patch_resp.json()["code"], "writes-disabled");

        // 确认文件与信箱目录未被改动
        assert_eq!(
            fs::read_to_string(docs.join("note.md")).unwrap(),
            "# 初始内容\n"
        );
        assert!(!game.join(".agent_bridge").join("inbox").exists());

        gw.shutdown();
        let _ = fs::remove_dir_all(&cfg);
        let _ = fs::remove_dir_all(&docs);
        let _ = fs::remove_dir_all(&game);
    }

    #[test]
    fn oversized_post_returns_413_and_novel_status_and_clear_patch_work() {
        let cfg = temp_dir("extra_cfg");
        let auth = Arc::new(AuthorizedDirs::default());
        let gw = start_gateway(cfg.clone(), auth).unwrap();
        let port = gw.info().port;

        // 超过 2 MiB 请求体返回 413 Payload Too Large
        let big_body = format!(r#"{{"ops":["{}"]}}"#, "x".repeat(MAX_POST_BODY_BYTES + 128));
        let too_large = send_raw_http(
            port,
            "POST",
            "/api/v1/game/patch",
            &[("Content-Type", "application/json")],
            Some(&big_body),
        );
        assert_eq!(too_large.status, 413);
        assert_eq!(too_large.json()["code"], "payload-too-large");

        // 小说状态与空字符串清空目录绑定测试
        gw.set_novel_agent_port(Some(49123));
        gw.update_context(AgentGatewayContextPatch {
            novel_dir: Some("C:/novels/my_vault".to_string()),
            ..Default::default()
        });
        let novel_resp = send_raw_http(port, "GET", "/api/v1/novel/status", &[], None);
        assert_eq!(novel_resp.status, 200);
        let novel_json = novel_resp.json();
        assert_eq!(novel_json["novelDir"], "C:/novels/my_vault");
        assert_eq!(novel_json["novelAgentPort"], 49123);

        // 传入空字符串清空 novelDir
        let cleared = gw.update_context(AgentGatewayContextPatch {
            novel_dir: Some(String::new()),
            ..Default::default()
        });
        assert_eq!(cleared.novel_dir, None);
        let novel_after = send_raw_http(port, "GET", "/api/v1/novel/status", &[], None);
        assert_eq!(novel_after.status, 200);
        assert!(novel_after.json()["novelDir"].is_null());

        gw.shutdown();
        let _ = fs::remove_dir_all(&cfg);
    }

    #[test]
    fn shared_authorized_dirs_enforces_whitelist_in_real_time() {
        let cfg = temp_dir("auth_sync_cfg");
        let docs = temp_dir("auth_sync_docs");
        fs::write(docs.join("readme.md"), "# 权限同步测试").unwrap();

        let auth = Arc::new(AuthorizedDirs::default());
        let gw = start_gateway(cfg.clone(), Arc::clone(&auth)).unwrap();
        let port = gw.info().port;

        // 绑定尚未加入白名单的目录 -> 403
        gw.update_context(AgentGatewayContextPatch {
            doc_dir: Some(docs.to_string_lossy().to_string()),
            ..Default::default()
        });
        let denied = send_raw_http(port, "GET", "/api/v1/doc/tree", &[], None);
        assert_eq!(denied.status, 403);
        assert_eq!(denied.json()["code"], "unauthorized-dir");

        // 通过共享 Arc<AuthorizedDirs> 实时授权后立即放行 -> 200
        gw.authorized_dirs().authorize(&docs);
        let allowed = send_raw_http(port, "GET", "/api/v1/doc/tree", &[], None);
        assert_eq!(allowed.status, 200);
        assert_eq!(allowed.json()["files"][0]["path"], "readme.md");

        gw.shutdown();
        let _ = fs::remove_dir_all(&cfg);
        let _ = fs::remove_dir_all(&docs);
    }

    #[test]
    fn mkeditor_note_block_formatter_supports_all_five_kinds_and_authors() {
        let q = format_mkeditor_note_block("question", "待确认", Some("原文段落"), None).unwrap();
        assert_eq!(q, "> ❓ Agent: 待确认\n>\n> 原文：原文段落");

        let d = format_mkeditor_note_block("disagreement", "存在分歧", None, Some("审稿人")).unwrap();
        assert_eq!(d, "> ⁉️ 审稿人: 存在分歧");

        let a = format_mkeditor_note_block("answer", "Agent: 已修复", None, None).unwrap();
        assert_eq!(a, "> 💬 Agent: 已修复");

        let t = format_mkeditor_note_block("tip", "建议补充边界说明", Some("边界"), Some("")).unwrap();
        assert_eq!(t, "> [!TIP]\n> 建议补充边界说明\n>\n> 原文：边界");

        let n = format_mkeditor_note_block("annotation", "历史批注", None, Some("")).unwrap();
        assert_eq!(n, "> 🖍️ 历史批注");

        assert!(format_mkeditor_note_block("unknown", "x", None, None).is_err());
        assert!(format_mkeditor_note_block("question", "   ", None, None).is_err());
    }
}
