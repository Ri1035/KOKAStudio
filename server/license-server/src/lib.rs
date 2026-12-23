use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use ed25519_dalek::SigningKey;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::Path;
use std::sync::{Arc, Mutex};
use studio_license::{
    current_unix_secs, format_unix_secs_rfc3339, mask_email, sign_license_payload,
};
use studio_protocol::{
    ActivateLicenseRequest, ActivateLicenseResponse, DeactivateLicenseRequest,
    DeactivateLicenseResponse, LicensePayload, OrderWebhookRequest, OrderWebhookResponse,
};
use uuid::Uuid;

/// 服务端启动配置。
#[derive(Clone)]
pub struct LicenseServerConfig {
    pub webhook_secret: String,
    pub signing_key: SigningKey,
    pub default_edition: String,
    pub default_max_devices: u32,
}

impl LicenseServerConfig {
    pub fn public_key_bytes(&self) -> [u8; 32] {
        self.signing_key.verifying_key().to_bytes()
    }

    pub fn public_key_hex(&self) -> String {
        encode_hex(&self.public_key_bytes())
    }
}

/// 共享服务端状态（单机 SQLite + Ed25519 签发私钥）。
pub struct LicenseServerState {
    pub config: LicenseServerConfig,
    conn: Mutex<Connection>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ErrorBody {
    error: String,
}

#[derive(Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HealthResponse {
    pub ok: bool,
    pub service: String,
    pub version: String,
    pub public_key_hex: String,
}

struct ApiError {
    status: StatusCode,
    message: String,
}

impl ApiError {
    fn new(status: StatusCode, message: impl Into<String>) -> Self {
        Self {
            status,
            message: message.into(),
        }
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (
            self.status,
            Json(ErrorBody {
                error: self.message,
            }),
        )
            .into_response()
    }
}

/// 将 64 位十六进制 Ed25519 私钥种子解析为 `SigningKey`。
pub fn parse_signing_key_hex(hex_str: &str) -> Result<SigningKey, String> {
    let clean = hex_str.trim();
    if clean.len() != 64 {
        return Err("Ed25519 私钥十六进制长度必须为 64 个字符（32 字节）".to_string());
    }
    let mut bytes = [0u8; 32];
    for (idx, chunk) in clean.as_bytes().as_chunks::<2>().0.iter().enumerate() {
        let pair = std::str::from_utf8(chunk).map_err(|_| "私钥包含非法字符".to_string())?;
        bytes[idx] = u8::from_str_radix(pair, 16)
            .map_err(|_| format!("私钥第 {idx} 字节不是合法十六进制"))?;
    }
    Ok(SigningKey::from_bytes(&bytes))
}

/// 将字节序列编码为小写十六进制字符串。
pub fn encode_hex(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        use std::fmt::Write;
        let _ = write!(&mut out, "{byte:02x}");
    }
    out
}

/// 初始化文件型 SQLite 数据库并创建表结构。
pub fn open_sqlite_file(db_path: &Path) -> Result<Connection, String> {
    if let Some(parent) = db_path.parent().filter(|p| !p.as_os_str().is_empty()) {
        std::fs::create_dir_all(parent).map_err(|e| format!("创建数据库目录失败: {e}"))?;
    }
    let conn = Connection::open(db_path).map_err(|e| format!("打开 SQLite 数据库失败: {e}"))?;
    init_schema(&conn)?;
    Ok(conn)
}

/// 初始化内存型 SQLite 数据库（供集成测试与沙箱使用）。
pub fn open_sqlite_in_memory() -> Result<Connection, String> {
    let conn =
        Connection::open_in_memory().map_err(|e| format!("打开内存 SQLite 失败: {e}"))?;
    init_schema(&conn)?;
    Ok(conn)
}

fn init_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        r#"
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS orders (
            order_id        TEXT PRIMARY KEY,
            activation_code TEXT NOT NULL UNIQUE,
            email           TEXT NOT NULL,
            edition         TEXT NOT NULL,
            max_devices     INTEGER NOT NULL,
            created_at      TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS device_bindings (
            activation_code TEXT NOT NULL,
            machine_id_hash TEXT NOT NULL,
            license_id      TEXT NOT NULL,
            bound_at        TEXT NOT NULL,
            PRIMARY KEY (activation_code, machine_id_hash),
            FOREIGN KEY (activation_code) REFERENCES orders(activation_code) ON DELETE CASCADE
        );
        "#,
    )
    .map_err(|e| format!("初始化授权数据库表结构失败: {e}"))?;
    Ok(())
}

/// 构建完整 Axum 路由（含健康检查、Webhook 发码、激活签发、解绑释放名额 4 端点）。
pub fn build_router(config: LicenseServerConfig, conn: Connection) -> Router {
    let state = Arc::new(LicenseServerState {
        config,
        conn: Mutex::new(conn),
    });

    Router::new()
        .route("/health", get(handle_health))
        .route("/api/v1/orders/webhook", post(handle_order_webhook))
        .route("/api/v1/licenses/activate", post(handle_activate_license))
        .route(
            "/api/v1/licenses/deactivate",
            post(handle_deactivate_license),
        )
        .with_state(state)
}

async fn handle_health(State(state): State<Arc<LicenseServerState>>) -> Json<HealthResponse> {
    Json(HealthResponse {
        ok: true,
        service: "koka-license-server".to_string(),
        version: "v1.5".to_string(),
        public_key_hex: state.config.public_key_hex(),
    })
}

fn generate_activation_code(order_id: &str) -> String {
    const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let mut hasher = Sha256::new();
    hasher.update(order_id.as_bytes());
    hasher.update(Uuid::new_v4().as_bytes());
    let digest = hasher.finalize();

    let mut groups = [String::new(), String::new(), String::new()];
    for (g_idx, group) in groups.iter_mut().enumerate() {
        for offset in 0..4 {
            let b = digest[g_idx * 4 + offset] as usize;
            group.push(ALPHABET[b % ALPHABET.len()] as char);
        }
    }
    format!("KOKA-{}-{}-{}", groups[0], groups[1], groups[2])
}

fn generate_license_id() -> String {
    let raw = Uuid::new_v4().simple().to_string().to_uppercase();
    format!("KOKA-LIC-{}", &raw[..10])
}

async fn handle_order_webhook(
    State(state): State<Arc<LicenseServerState>>,
    headers: HeaderMap,
    Json(req): Json<OrderWebhookRequest>,
) -> Result<Json<OrderWebhookResponse>, ApiError> {
    let supplied_secret = headers
        .get("x-koka-webhook-secret")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .unwrap_or("");
    if state.config.webhook_secret.trim().is_empty()
        || supplied_secret != state.config.webhook_secret.trim()
    {
        return Err(ApiError::new(
            StatusCode::UNAUTHORIZED,
            "Webhook 密钥校验失败（缺少或错误 X-Koka-Webhook-Secret）",
        ));
    }

    let order_id = req.order_id.trim();
    let email = req.email.trim();
    if order_id.is_empty() || email.is_empty() {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "orderId 与 email 均不能为空",
        ));
    }

    let edition = req
        .edition
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&state.config.default_edition)
        .to_string();
    let max_devices = req
        .max_devices
        .unwrap_or(state.config.default_max_devices)
        .clamp(1, 20);

    let conn = state
        .conn
        .lock()
        .map_err(|_| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, "数据库锁异常"))?;

    // 按 order_id 幂等查询
    let existing: Option<(String, String, u32)> = conn
        .query_row(
            "SELECT activation_code, edition, max_devices FROM orders WHERE order_id = ?1",
            params![order_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .map_err(|e| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, format!("查询订单失败: {e}")))?;

    if let Some((activation_code, existing_edition, existing_max)) = existing {
        return Ok(Json(OrderWebhookResponse {
            order_id: order_id.to_string(),
            activation_code,
            edition: existing_edition,
            max_devices: existing_max,
            already_existed: true,
        }));
    }

    let activation_code = generate_activation_code(order_id);
    let now_rfc3339 = format_unix_secs_rfc3339(current_unix_secs());
    conn.execute(
        "INSERT INTO orders (order_id, activation_code, email, edition, max_devices, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            order_id,
            activation_code,
            email,
            edition,
            max_devices,
            now_rfc3339
        ],
    )
    .map_err(|e| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, format!("写入订单失败: {e}")))?;

    Ok(Json(OrderWebhookResponse {
        order_id: order_id.to_string(),
        activation_code,
        edition,
        max_devices,
        already_existed: false,
    }))
}

async fn handle_activate_license(
    State(state): State<Arc<LicenseServerState>>,
    Json(req): Json<ActivateLicenseRequest>,
) -> Result<Json<ActivateLicenseResponse>, ApiError> {
    let activation_code = req.activation_code.trim().to_uppercase();
    let machine_id_hash = req.machine_id_hash.trim().to_string();
    if activation_code.is_empty() || machine_id_hash.is_empty() {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "activationCode 与 machineIdHash 均不能为空",
        ));
    }

    let conn = state
        .conn
        .lock()
        .map_err(|_| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, "数据库锁异常"))?;

    let order_row: Option<(String, String, u32)> = conn
        .query_row(
            "SELECT email, edition, max_devices FROM orders WHERE activation_code = ?1",
            params![activation_code],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .map_err(|e| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, format!("查询激活码失败: {e}")))?;

    let Some((order_email, edition, max_devices)) = order_row else {
        return Err(ApiError::new(
            StatusCode::NOT_FOUND,
            "未找到对应的买断激活码，请核对是否输入有误",
        ));
    };

    // 若用户主动填写了邮箱，做轻量忽略大小写核对，防止错填
    if let Some(req_email) = req.email.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if !req_email.eq_ignore_ascii_case(&order_email) {
            return Err(ApiError::new(
                StatusCode::FORBIDDEN,
                "填写的购买邮箱与订单记录不一致",
            ));
        }
    }

    let existing_binding: Option<(String, String)> = conn
        .query_row(
            "SELECT license_id, bound_at FROM device_bindings
             WHERE activation_code = ?1 AND machine_id_hash = ?2",
            params![activation_code, machine_id_hash],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(|e| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, format!("查询设备绑定失败: {e}")))?;

    let current_count: u32 = conn
        .query_row(
            "SELECT COUNT(*) FROM device_bindings WHERE activation_code = ?1",
            params![activation_code],
            |row| row.get(0),
        )
        .map_err(|e| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, format!("统计设备名额失败: {e}")))?;

    let (license_id, issued_at, active_devices) = if let Some((lic_id, bound_at)) = existing_binding
    {
        (lic_id, bound_at, current_count)
    } else {
        if current_count >= max_devices {
            return Err(ApiError::new(
                StatusCode::CONFLICT,
                format!(
                    "该激活码已达到最大设备绑定上限（{current_count}/{max_devices}），请先在旧设备解绑后再激活新设备"
                ),
            ));
        }
        let lic_id = generate_license_id();
        let now_rfc3339 = format_unix_secs_rfc3339(current_unix_secs());
        conn.execute(
            "INSERT INTO device_bindings (activation_code, machine_id_hash, license_id, bound_at)
             VALUES (?1, ?2, ?3, ?4)",
            params![activation_code, machine_id_hash, lic_id, now_rfc3339],
        )
        .map_err(|e| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, format!("写入设备绑定失败: {e}")))?;
        (lic_id, now_rfc3339, current_count + 1)
    };

    let payload = LicensePayload {
        license_id,
        edition,
        email_masked: mask_email(&order_email),
        machine_id_hash: Some(machine_id_hash),
        issued_at,
        expires_at: None,
    };

    let license_token = sign_license_payload(&state.config.signing_key, &payload).map_err(|e| {
        ApiError::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            format!("Ed25519 签发离线证书失败: {e}"),
        )
    })?;

    Ok(Json(ActivateLicenseResponse {
        license_token,
        payload,
        active_devices,
        max_devices,
    }))
}

async fn handle_deactivate_license(
    State(state): State<Arc<LicenseServerState>>,
    Json(req): Json<DeactivateLicenseRequest>,
) -> Result<Json<DeactivateLicenseResponse>, ApiError> {
    let activation_code = req.activation_code.trim().to_uppercase();
    let machine_id_hash = req.machine_id_hash.trim();
    if activation_code.is_empty() || machine_id_hash.is_empty() {
        return Err(ApiError::new(
            StatusCode::BAD_REQUEST,
            "activationCode 与 machineIdHash 均不能为空",
        ));
    }

    let conn = state
        .conn
        .lock()
        .map_err(|_| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, "数据库锁异常"))?;

    let order_exists: bool = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM orders WHERE activation_code = ?1)",
            params![activation_code],
            |row| row.get(0),
        )
        .map_err(|e| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, format!("查询激活码失败: {e}")))?;

    if !order_exists {
        return Err(ApiError::new(
            StatusCode::NOT_FOUND,
            "未找到对应的买断激活码",
        ));
    }

    let affected = conn
        .execute(
            "DELETE FROM device_bindings WHERE activation_code = ?1 AND machine_id_hash = ?2",
            params![activation_code, machine_id_hash],
        )
        .map_err(|e| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, format!("解绑设备失败: {e}")))?;

    let remaining_devices: u32 = conn
        .query_row(
            "SELECT COUNT(*) FROM device_bindings WHERE activation_code = ?1",
            params![activation_code],
            |row| row.get(0),
        )
        .map_err(|e| ApiError::new(StatusCode::INTERNAL_SERVER_ERROR, format!("统计剩余设备失败: {e}")))?;

    Ok(Json(DeactivateLicenseResponse {
        deactivated: affected > 0,
        remaining_devices,
    }))
}
