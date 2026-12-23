//! 本机 Agent 接入：HTTP 服务 + 前端桥。
//!
//! 设计：**HTTP 只是传输层**，真正的读库 / 权限判断在前端能力层。Rust 只负责：
//!
//! 1. 监听 `127.0.0.1` 随机端口，无需令牌，但静默拦截浏览器跨域与 DNS 重绑定；
//! 2. 并发把请求通过 Tauri 事件转给前端，等前端回包（30 秒超时）；
//! 3. 写发现文件 `<app_config_dir>/agent.json`。
//!
//! 不做的事：不直接读 Dexie、不直接写文件、不暴露 Shell / 任意文件写。

use std::{
    collections::HashMap,
    io::Read,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering},
        mpsc::Sender,
        Arc, Mutex,
    },
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State};
use tiny_http::{Header, Method, Response, Server};

const LEGACY_TOKEN_FILE: &str = "agent-token";
const DISCOVERY_FILE: &str = "agent.json";
const REQUEST_EVENT: &str = "woc-agent-request";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
/// 单次 RPC 请求体上限（8 MiB）：长篇章节绰绰有余，同时防止异常大包撑爆内存。
const MAX_BODY_BYTES: usize = 8 * 1024 * 1024;
/// 并发处理上限：防止一个 30 秒慢请求堵死后续 status / rpc，同时避免无限开线程。
const MAX_CONCURRENT_REQUESTS: usize = 16;

/// 用户可见版本只允许 MAJOR.MINOR；工具链 semver 的 x.y.0 在输出时归一。
fn display_version(app: &AppHandle) -> String {
    let raw = app.package_info().version.to_string();
    match raw.strip_suffix(".0") {
        Some(value) if value.matches('.').count() == 1 => value.to_string(),
        _ => raw,
    }
}

#[derive(Default)]
struct Inner {
    port: Mutex<u16>,
    vault: Mutex<Option<String>>,
    pending: Mutex<HashMap<String, Sender<Value>>>,
    requests: AtomicU64,
    last_seen: AtomicU64,
    in_flight: AtomicUsize,
    /// 外部写入开关的前端缓存（默认开启；由 `agent_http_set_writes` 同步）
    writes: AtomicBool,
}

/// 跨线程共享的服务状态；Tauri 管理的是这份，HTTP 线程拿 clone。
#[derive(Clone, Default)]
pub struct AgentHttpState {
    inner: Arc<Inner>,
}

struct InFlightGuard {
    state: AgentHttpState,
}

impl Drop for InFlightGuard {
    fn drop(&mut self) {
        self.state.inner.in_flight.fetch_sub(1, Ordering::AcqRel);
    }
}

fn try_acquire_slot(state: &AgentHttpState) -> Option<InFlightGuard> {
    let mut current = state.inner.in_flight.load(Ordering::Acquire);
    loop {
        if current >= MAX_CONCURRENT_REQUESTS {
            return None;
        }
        match state.inner.in_flight.compare_exchange_weak(
            current,
            current + 1,
            Ordering::AcqRel,
            Ordering::Acquire,
        ) {
            Ok(_) => {
                return Some(InFlightGuard {
                    state: state.clone(),
                })
            }
            Err(observed) => current = observed,
        }
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_millis() as u64)
        .unwrap_or(0)
}

fn new_request_id() -> String {
    uuid::Uuid::new_v4().simple().to_string()
}

fn config_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map_err(|error| error.to_string())
}

fn discovery_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(config_dir(app)?.join(DISCOVERY_FILE))
}

fn write_discovery(app: &AppHandle, state: &AgentHttpState) -> Result<(), String> {
    let path = discovery_path(app)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let port = *state.inner.port.lock().map_err(|error| error.to_string())?;
    let vault = state
        .inner
        .vault
        .lock()
        .map_err(|error| error.to_string())?
        .clone();
    let payload = json!({
        "name": "WOC Studio Ri",
        "version": display_version(app),
        "port": port,
        "vault": vault,
        "updatedAt": now_ms(),
    });
    let text = serde_json::to_string_pretty(&payload).map_err(|error| error.to_string())?;
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, &text).map_err(|error| error.to_string())?;
    if std::fs::rename(&tmp, &path).is_err() {
        // 某些杀软临时锁住目标文件时退回覆盖写，避免发现文件卡在旧端口。
        let _ = std::fs::remove_file(&tmp);
        std::fs::write(&path, text).map_err(|error| error.to_string())?;
    }
    Ok(())
}

/// 启动本机服务。端口绑定失败只记日志，不影响应用启动。
pub fn start(app: AppHandle) {
    let state = app.state::<AgentHttpState>().inner().clone();
    // 清理旧版本留下的无用令牌文件，不再在磁盘保留死凭证
    if let Ok(dir) = config_dir(&app) {
        let _ = std::fs::remove_file(dir.join(LEGACY_TOKEN_FILE));
    }
    // 与前端 `externalWritesEnabled()` 的默认值一致；前端启动后会立刻再同步一次
    state.inner.writes.store(true, Ordering::SeqCst);

    let server = match Server::http(("127.0.0.1", 0)) {
        Ok(server) => server,
        Err(error) => {
            log::warn!("agent http: 监听失败：{error}");
            return;
        }
    };
    let port = server
        .server_addr()
        .to_ip()
        .map(|addr| addr.port())
        .unwrap_or(0);
    if let Ok(mut guard) = state.inner.port.lock() {
        *guard = port;
    }
    if let Err(error) = write_discovery(&app, &state) {
        log::warn!("agent http: 写发现文件失败：{error}");
    }
    log::info!("agent http: 已监听 127.0.0.1:{port}（本机免令牌，已启用跨域与 Host 校验）");

    thread::spawn(move || {
        for request in server.incoming_requests() {
            let Some(guard) = try_acquire_slot(&state) else {
                reply_json(
                    request,
                    503,
                    json!({ "ok": false, "error": "本机 Agent 请求过于密集，请稍后重试", "code": "busy" }),
                );
                continue;
            };
            let app_clone = app.clone();
            let state_clone = state.clone();
            thread::spawn(move || {
                let _guard = guard;
                handle_request(request, &app_clone, &state_clone);
            });
        }
    });
}

fn header_value(request: &tiny_http::Request, name: &'static str) -> Option<String> {
    request
        .headers()
        .iter()
        .find(|header| header.field.equiv(name))
        .map(|header| header.value.as_str().to_string())
}

/// 校验 Host 头必须是本机回环地址，防止外部网页利用 DNS 重绑定绕过同源策略。
fn validate_host_header(host: Option<&str>, bound_port: u16) -> bool {
    let Some(raw) = host else {
        return true;
    };
    let trimmed = raw.trim().to_ascii_lowercase();
    if trimmed.is_empty() {
        return false;
    }
    let (hostname, port_part) = if let Some(rest) = trimmed.strip_prefix('[') {
        let Some(end) = rest.find(']') else {
            return false;
        };
        let host_v6 = &rest[..end];
        let after = &rest[end + 1..];
        let port = if after.is_empty() {
            None
        } else if let Some(p) = after.strip_prefix(':') {
            Some(p)
        } else {
            return false;
        };
        (host_v6, port)
    } else if let Some((h, p)) = trimmed.rsplit_once(':') {
        (h, Some(p))
    } else {
        (trimmed.as_str(), None)
    };

    if hostname != "127.0.0.1" && hostname != "localhost" && hostname != "::1" {
        return false;
    }
    match port_part {
        None => true,
        Some(p) => p.parse::<u16>().ok() == Some(bound_port),
    }
}

/// 拒绝浏览器发来的跨站 / 网页请求：本机 Agent、MCP、curl、Python 都不会带这些头。
fn is_browser_web_request(origin: Option<&str>, sec_fetch_site: Option<&str>) -> bool {
    if origin.is_some_and(|v| !v.trim().is_empty()) {
        return true;
    }
    if sec_fetch_site.is_some_and(|v| !v.trim().is_empty()) {
        return true;
    }
    false
}

fn is_json_content_type(content_type: Option<&str>) -> bool {
    let Some(raw) = content_type else {
        return false;
    };
    let media = raw.split(';').next().unwrap_or("").trim();
    media.eq_ignore_ascii_case("application/json")
}

fn local_guard_error(
    request: &tiny_http::Request,
    bound_port: u16,
) -> Option<(u16, &'static str, &'static str)> {
    let origin = header_value(request, "Origin");
    let sec_fetch_site = header_value(request, "Sec-Fetch-Site");
    if is_browser_web_request(origin.as_deref(), sec_fetch_site.as_deref()) {
        return Some((403, "forbidden-origin", "拒绝浏览器网页跨域访问本机接口"));
    }
    let host = header_value(request, "Host");
    if !validate_host_header(host.as_deref(), bound_port) {
        return Some((403, "invalid-host", "Host 头必须指向本机回环地址"));
    }
    None
}

fn reply_json(request: tiny_http::Request, status: u16, value: Value) {
    let body = value.to_string();
    let content_type =
        Header::from_bytes("Content-Type", "application/json; charset=utf-8").unwrap();
    let response = Response::from_string(body)
        .with_status_code(status)
        .with_header(content_type);
    let _ = request.respond(response);
}

#[derive(Debug)]
enum BodyError {
    TooLarge,
    BadRequest(String),
}

fn read_bounded_json<R: Read>(reader: R, max_bytes: usize) -> Result<Value, BodyError> {
    let mut buf = Vec::new();
    reader
        .take((max_bytes + 1) as u64)
        .read_to_end(&mut buf)
        .map_err(|error| BodyError::BadRequest(error.to_string()))?;
    if buf.len() > max_bytes {
        return Err(BodyError::TooLarge);
    }
    let body = String::from_utf8(buf)
        .map_err(|error| BodyError::BadRequest(format!("请求体不是有效 UTF-8：{error}")))?;
    if body.trim().is_empty() {
        return Ok(Value::Null);
    }
    serde_json::from_str(&body)
        .map_err(|error| BodyError::BadRequest(format!("JSON 解析失败：{error}")))
}

fn forward(
    app: &AppHandle,
    state: &AgentHttpState,
    method: &str,
    params: Value,
) -> Result<Value, String> {
    let id = new_request_id();
    let (sender, receiver) = std::sync::mpsc::channel();
    state
        .inner
        .pending
        .lock()
        .map_err(|error| error.to_string())?
        .insert(id.clone(), sender);
    state.inner.requests.fetch_add(1, Ordering::SeqCst);
    state.inner.last_seen.store(now_ms(), Ordering::SeqCst);

    if let Err(error) = app.emit(
        REQUEST_EVENT,
        json!({ "id": id, "method": method, "params": params }),
    ) {
        if let Ok(mut pending) = state.inner.pending.lock() {
            pending.remove(&id);
        }
        return Err(error.to_string());
    }

    match receiver.recv_timeout(REQUEST_TIMEOUT) {
        Ok(value) => Ok(value),
        Err(_) => {
            if let Ok(mut pending) = state.inner.pending.lock() {
                pending.remove(&id);
            }
            Err("应用没有响应（30 秒超时）".to_string())
        }
    }
}

fn handle_request(mut request: tiny_http::Request, app: &AppHandle, state: &AgentHttpState) {
    let path = request.url().split('?').next().unwrap_or("").to_string();
    let bound_port = *state
        .inner
        .port
        .lock()
        .unwrap_or_else(|error| error.into_inner());

    if let Some((status, code, message)) = local_guard_error(&request, bound_port) {
        reply_json(
            request,
            status,
            json!({ "ok": false, "error": message, "code": code }),
        );
        return;
    }

    if request.method() == &Method::Options {
        reply_json(
            request,
            405,
            json!({ "ok": false, "error": "本机接口不支持浏览器 CORS 预检", "code": "method-not-allowed" }),
        );
        return;
    }

    if request.method() == &Method::Get && path == "/api/woc/status" {
        let payload = json!({
            "ok": true,
            "name": "WOC Studio Ri",
            "version": display_version(app),
            "vault": state.inner.vault.lock().ok().and_then(|value| value.clone()),
            "port": bound_port,
            "requests": state.inner.requests.load(Ordering::SeqCst),
            "lastSeen": state.inner.last_seen.load(Ordering::SeqCst),
            "writes": state.inner.writes.load(Ordering::SeqCst),
        });
        reply_json(request, 200, payload);
        return;
    }

    if request.method() == &Method::Post && path == "/api/woc/rpc" {
        let content_type = header_value(&request, "Content-Type");
        if !is_json_content_type(content_type.as_deref()) {
            reply_json(
                request,
                415,
                json!({
                    "ok": false,
                    "error": "Content-Type 必须为 application/json",
                    "code": "unsupported-media-type",
                }),
            );
            return;
        }
        let body = match read_bounded_json(request.as_reader(), MAX_BODY_BYTES) {
            Ok(value) => value,
            Err(BodyError::TooLarge) => {
                reply_json(
                    request,
                    413,
                    json!({ "ok": false, "error": "请求体超过 8 MB 上限", "code": "payload-too-large" }),
                );
                return;
            }
            Err(BodyError::BadRequest(error)) => {
                reply_json(
                    request,
                    400,
                    json!({ "ok": false, "error": error, "code": "bad-request" }),
                );
                return;
            }
        };
        let method = body.get("method").and_then(Value::as_str).unwrap_or("");
        if method.is_empty() {
            reply_json(
                request,
                400,
                json!({ "ok": false, "error": "缺少 method", "code": "bad-request" }),
            );
            return;
        }
        let params = body.get("params").cloned().unwrap_or(Value::Null);
        match forward(app, state, method, params) {
            Ok(value) => reply_json(request, 200, value),
            Err(error) => reply_json(
                request,
                502,
                json!({ "ok": false, "error": error, "code": "timeout" }),
            ),
        }
        return;
    }

    reply_json(
        request,
        404,
        json!({ "ok": false, "error": "未知接口", "code": "not-found" }),
    );
}

#[tauri::command]
pub fn agent_http_info(app: AppHandle, state: State<'_, AgentHttpState>) -> Value {
    let port = state.inner.port.lock().map(|value| *value).unwrap_or(0);
    let mcp_script = app
        .path()
        .resource_dir()
        .ok()
        .map(|dir| dir.join("resources").join("woc-agent-mcp.mjs"))
        .filter(|path| path.exists())
        .map(|path| path.to_string_lossy().to_string())
        .unwrap_or_default();
    json!({
        "running": port != 0,
        "port": port,
        "discovery": discovery_path(&app).map(|path| path.to_string_lossy().to_string()).unwrap_or_default(),
        "mcpScript": mcp_script,
        "vault": state.inner.vault.lock().ok().and_then(|value| value.clone()),
        "requests": state.inner.requests.load(Ordering::SeqCst),
        "lastSeen": state.inner.last_seen.load(Ordering::SeqCst),
    })
}

#[tauri::command]
pub fn agent_http_respond(state: State<'_, AgentHttpState>, id: String, payload: Value) -> bool {
    let sender = state
        .inner
        .pending
        .lock()
        .ok()
        .and_then(|mut pending| pending.remove(&id));
    match sender {
        Some(sender) => sender.send(payload).is_ok(),
        None => false,
    }
}

#[tauri::command]
pub fn agent_http_set_vault(
    app: AppHandle,
    state: State<'_, AgentHttpState>,
    path: Option<String>,
) {
    if let Ok(mut guard) = state.inner.vault.lock() {
        *guard = path.filter(|value| !value.trim().is_empty());
    }
    if let Err(error) = write_discovery(&app, &state) {
        log::warn!("agent http: 更新发现文件失败：{error}");
    }
}

/// 前端「外部写入」开关变化时同步给 Rust；GET /api/woc/status 用它回包。
#[tauri::command]
pub fn agent_http_set_writes(state: State<'_, AgentHttpState>, enabled: bool) {
    state.inner.writes.store(enabled, Ordering::SeqCst);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn host_header_only_allows_loopback_on_bound_port() {
        assert!(validate_host_header(Some("127.0.0.1:43210"), 43210));
        assert!(validate_host_header(Some("localhost:43210"), 43210));
        assert!(validate_host_header(Some("[::1]:43210"), 43210));
        assert!(validate_host_header(Some("127.0.0.1"), 43210));
        assert!(validate_host_header(None, 43210));

        assert!(!validate_host_header(Some("evil.example:43210"), 43210));
        assert!(!validate_host_header(
            Some("127.0.0.1.evil.com:43210"),
            43210
        ));
        assert!(!validate_host_header(Some("127.0.0.1:11111"), 43210));
        assert!(!validate_host_header(Some(""), 43210));
    }

    #[test]
    fn browser_origin_and_fetch_metadata_are_blocked() {
        assert!(!is_browser_web_request(None, None));
        assert!(is_browser_web_request(Some("https://evil.example"), None));
        assert!(is_browser_web_request(Some("null"), None));
        assert!(is_browser_web_request(None, Some("cross-site")));
        assert!(is_browser_web_request(None, Some("same-origin")));
    }

    #[test]
    fn rpc_requires_json_content_type() {
        assert!(is_json_content_type(Some("application/json")));
        assert!(is_json_content_type(Some("application/json; charset=utf-8")));
        assert!(is_json_content_type(Some("APPLICATION/JSON")));
        assert!(!is_json_content_type(Some("text/plain")));
        assert!(!is_json_content_type(Some(
            "application/x-www-form-urlencoded"
        )));
        assert!(!is_json_content_type(None));
    }

    #[test]
    fn bounded_json_reader_rejects_oversized_payloads() {
        let ok = read_bounded_json(r#"{"method":"status"}"#.as_bytes(), 64).unwrap();
        assert_eq!(ok["method"], "status");

        let oversized = vec![b'a'; 128];
        assert!(matches!(
            read_bounded_json(oversized.as_slice(), 64),
            Err(BodyError::TooLarge)
        ));
    }

    #[test]
    fn concurrency_slots_cap_and_release_cleanly() {
        let state = AgentHttpState::default();
        let mut guards = Vec::new();
        for _ in 0..MAX_CONCURRENT_REQUESTS {
            guards.push(try_acquire_slot(&state).expect("应拿到槽位"));
        }
        assert!(try_acquire_slot(&state).is_none(), "满额后必须拒绝");
        guards.pop();
        assert!(try_acquire_slot(&state).is_some(), "释放后应可再次获取");
    }
}
