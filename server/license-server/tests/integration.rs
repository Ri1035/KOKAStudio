use axum::body::Body;
use axum::http::{Request, StatusCode};
use ed25519_dalek::SigningKey;
use http_body_util::BodyExt;
use koka_license_server::{
    build_router, open_sqlite_in_memory, parse_signing_key_hex, HealthResponse, LicenseServerConfig,
};
use studio_license::{
    activate_online_in_dir, deactivate_online, get_or_create_machine_id_hash,
    load_license_status_from_dir, verify_license_for_device, MODE_BUYOUT_ACTIVATED,
};
use studio_protocol::{
    ActivateLicenseRequest, ActivateLicenseResponse, DeactivateLicenseRequest,
    DeactivateLicenseResponse, OrderWebhookRequest, OrderWebhookResponse,
};
use tower::ServiceExt;

const TEST_SECRET_HEX: &str = "42197ac38e55109bdd2467fe0831a5bc91042e7d63b8c9125f803ae74d991b6e";
const TEST_WEBHOOK_SECRET: &str = "test-webhook-secret-9988";

fn build_test_app() -> (axum::Router, [u8; 32]) {
    let signing_key: SigningKey = parse_signing_key_hex(TEST_SECRET_HEX).unwrap();
    let pub_bytes = signing_key.verifying_key().to_bytes();
    let config = LicenseServerConfig {
        webhook_secret: TEST_WEBHOOK_SECRET.to_string(),
        signing_key,
        default_edition: "个人永久买断版".to_string(),
        default_max_devices: 2,
    };
    let conn = open_sqlite_in_memory().unwrap();
    (build_router(config, conn), pub_bytes)
}

async fn json_request(
    app: &axum::Router,
    method: &str,
    uri: &str,
    webhook_secret: Option<&str>,
    body: Option<String>,
) -> (StatusCode, String) {
    let mut builder = Request::builder().method(method).uri(uri);
    if body.is_some() {
        builder = builder.header("content-type", "application/json");
    }
    if let Some(secret) = webhook_secret {
        builder = builder.header("x-koka-webhook-secret", secret);
    }
    let req = builder
        .body(Body::from(body.unwrap_or_default()))
        .unwrap();
    let resp = app.clone().oneshot(req).await.unwrap();
    let status = resp.status();
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    (status, String::from_utf8(bytes.to_vec()).unwrap())
}

#[tokio::test]
async fn health_endpoint_exposes_service_info_and_public_key() {
    let (app, _) = build_test_app();
    let (status, text) = json_request(&app, "GET", "/health", None, None).await;
    assert_eq!(status, StatusCode::OK);
    let parsed: HealthResponse = serde_json::from_str(&text).unwrap();
    assert!(parsed.ok);
    assert_eq!(parsed.service, "koka-license-server");
    assert_eq!(parsed.version, "v1.5");
    assert_eq!(parsed.public_key_hex.len(), 64);
}

#[tokio::test]
async fn webhook_rejects_missing_or_invalid_secret() {
    let (app, _) = build_test_app();
    let payload = serde_json::to_string(&OrderWebhookRequest {
        order_id: "ORD-UNAUTH-01".to_string(),
        email: "buyer@example.com".to_string(),
        edition: None,
        max_devices: None,
    })
    .unwrap();

    let (status_none, _) = json_request(
        &app,
        "POST",
        "/api/v1/orders/webhook",
        None,
        Some(payload.clone()),
    )
    .await;
    assert_eq!(status_none, StatusCode::UNAUTHORIZED);

    let (status_wrong, _) = json_request(
        &app,
        "POST",
        "/api/v1/orders/webhook",
        Some("wrong-secret"),
        Some(payload),
    )
    .await;
    assert_eq!(status_wrong, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn webhook_is_idempotent_per_order_id() {
    let (app, _) = build_test_app();
    let payload = serde_json::to_string(&OrderWebhookRequest {
        order_id: "ORD-IDEM-01".to_string(),
        email: "koka2996978242@outlook.com".to_string(),
        edition: Some("个人永久买断版".to_string()),
        max_devices: Some(3),
    })
    .unwrap();

    let (s1, t1) = json_request(
        &app,
        "POST",
        "/api/v1/orders/webhook",
        Some(TEST_WEBHOOK_SECRET),
        Some(payload.clone()),
    )
    .await;
    assert_eq!(s1, StatusCode::OK);
    let r1: OrderWebhookResponse = serde_json::from_str(&t1).unwrap();
    assert!(!r1.already_existed);
    assert!(r1.activation_code.starts_with("KOKA-"));
    assert_eq!(r1.max_devices, 3);

    let (s2, t2) = json_request(
        &app,
        "POST",
        "/api/v1/orders/webhook",
        Some(TEST_WEBHOOK_SECRET),
        Some(payload),
    )
    .await;
    assert_eq!(s2, StatusCode::OK);
    let r2: OrderWebhookResponse = serde_json::from_str(&t2).unwrap();
    assert!(r2.already_existed);
    assert_eq!(r2.activation_code, r1.activation_code);
}

#[tokio::test]
async fn full_lifecycle_activate_enforce_limit_and_deactivate_rebind() {
    let (app, pub_bytes) = build_test_app();

    // 1. 发码（上限 2 台设备）
    let order_body = serde_json::to_string(&OrderWebhookRequest {
        order_id: "ORD-LIFE-01".to_string(),
        email: "creator@studio.dev".to_string(),
        edition: Some("个人永久买断版".to_string()),
        max_devices: Some(2),
    })
    .unwrap();
    let (st, text) = json_request(
        &app,
        "POST",
        "/api/v1/orders/webhook",
        Some(TEST_WEBHOOK_SECRET),
        Some(order_body),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let order: OrderWebhookResponse = serde_json::from_str(&text).unwrap();

    // 2. 设备 1 激活并完成客户端 Ed25519 验签
    let act1_body = serde_json::to_string(&ActivateLicenseRequest {
        activation_code: order.activation_code.clone(),
        machine_id_hash: "sha256:1111111111111111".to_string(),
        email: Some("creator@studio.dev".to_string()),
    })
    .unwrap();
    let (s1, t1) = json_request(
        &app,
        "POST",
        "/api/v1/licenses/activate",
        None,
        Some(act1_body.clone()),
    )
    .await;
    assert_eq!(s1, StatusCode::OK);
    let act1: ActivateLicenseResponse = serde_json::from_str(&t1).unwrap();
    assert_eq!(act1.active_devices, 1);
    assert_eq!(act1.max_devices, 2);

    let verified =
        verify_license_for_device(&act1.license_token, &pub_bytes, "sha256:1111111111111111")
            .unwrap();
    assert_eq!(verified.license_id, act1.payload.license_id);
    assert_eq!(verified.email_masked, "c***r@studio.dev");
    assert!(verify_license_for_device(
        &act1.license_token,
        &pub_bytes,
        "sha256:9999999999999999"
    )
    .is_err());

    // 3. 同一设备重复激活幂等续签，不消耗额外名额
    let (s1_again, t1_again) = json_request(
        &app,
        "POST",
        "/api/v1/licenses/activate",
        None,
        Some(act1_body),
    )
    .await;
    assert_eq!(s1_again, StatusCode::OK);
    let act1_again: ActivateLicenseResponse = serde_json::from_str(&t1_again).unwrap();
    assert_eq!(act1_again.active_devices, 1);
    assert_eq!(act1_again.payload.license_id, act1.payload.license_id);

    // 4. 设备 2 激活成功
    let act2_body = serde_json::to_string(&ActivateLicenseRequest {
        activation_code: order.activation_code.clone(),
        machine_id_hash: "sha256:2222222222222222".to_string(),
        email: None,
    })
    .unwrap();
    let (s2, t2) = json_request(
        &app,
        "POST",
        "/api/v1/licenses/activate",
        None,
        Some(act2_body),
    )
    .await;
    assert_eq!(s2, StatusCode::OK);
    let act2: ActivateLicenseResponse = serde_json::from_str(&t2).unwrap();
    assert_eq!(act2.active_devices, 2);

    // 5. 设备 3 超限被拒绝 (409 Conflict)
    let act3_body = serde_json::to_string(&ActivateLicenseRequest {
        activation_code: order.activation_code.clone(),
        machine_id_hash: "sha256:3333333333333333".to_string(),
        email: None,
    })
    .unwrap();
    let (s3, t3) = json_request(
        &app,
        "POST",
        "/api/v1/licenses/activate",
        None,
        Some(act3_body.clone()),
    )
    .await;
    assert_eq!(s3, StatusCode::CONFLICT);
    assert!(t3.contains("最大设备绑定上限"));

    // 6. 解绑设备 1 释放名额
    let deact_body = serde_json::to_string(&DeactivateLicenseRequest {
        activation_code: order.activation_code.clone(),
        machine_id_hash: "sha256:1111111111111111".to_string(),
    })
    .unwrap();
    let (sd, td) = json_request(
        &app,
        "POST",
        "/api/v1/licenses/deactivate",
        None,
        Some(deact_body),
    )
    .await;
    assert_eq!(sd, StatusCode::OK);
    let deact: DeactivateLicenseResponse = serde_json::from_str(&td).unwrap();
    assert!(deact.deactivated);
    assert_eq!(deact.remaining_devices, 1);

    // 7. 设备 3 再次激活成功
    let (s3_ok, t3_ok) = json_request(
        &app,
        "POST",
        "/api/v1/licenses/activate",
        None,
        Some(act3_body),
    )
    .await;
    assert_eq!(s3_ok, StatusCode::OK);
    let act3: ActivateLicenseResponse = serde_json::from_str(&t3_ok).unwrap();
    assert_eq!(act3.active_devices, 2);
    assert!(verify_license_for_device(
        &act3.license_token,
        &pub_bytes,
        "sha256:3333333333333333"
    )
    .is_ok());
}

#[tokio::test]
async fn real_tcp_end_to_end_online_client_activation_and_offline_reload() {
    let (app, pub_bytes) = build_test_app();
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let server_url = format!("http://{addr}");

    let server_task = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });

    // 通过 HTTP Webhook 创建买断订单
    let order_body = serde_json::to_string(&OrderWebhookRequest {
        order_id: "ORD-TCP-E2E-01".to_string(),
        email: "koka2996978242@outlook.com".to_string(),
        edition: Some("个人永久买断版".to_string()),
        max_devices: Some(2),
    })
    .unwrap();

    // 用 studio-license 在线客户端对接真实 TCP 服务
    let temp_cfg = std::env::temp_dir().join(format!(
        "koka_e2e_license_client_{}",
        std::process::id()
    ));
    let _ = std::fs::remove_dir_all(&temp_cfg);
    std::fs::create_dir_all(&temp_cfg).unwrap();

    // 发码调用使用原生 tokio TcpStream 简化发请求，或直接使用 reqwest（来自 studio-license 间接，此处简单发 HTTP/1.1）
    let mut stream = tokio::net::TcpStream::connect(addr).await.unwrap();
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let raw_http = format!(
        "POST /api/v1/orders/webhook HTTP/1.1\r\n\
         Host: {addr}\r\n\
         Content-Type: application/json\r\n\
         X-Koka-Webhook-Secret: {TEST_WEBHOOK_SECRET}\r\n\
         Content-Length: {}\r\n\
         Connection: close\r\n\r\n\
         {order_body}",
        order_body.len()
    );
    stream.write_all(raw_http.as_bytes()).await.unwrap();
    let mut resp_buf = String::new();
    stream.read_to_string(&mut resp_buf).await.unwrap();
    let json_part = resp_buf.split("\r\n\r\n").nth(1).unwrap();
    let order: OrderWebhookResponse = serde_json::from_str(json_part).unwrap();

    // 客户端在线换取离线证书并本地 Ed25519 二次验签落盘
    let status = activate_online_in_dir(
        &temp_cfg,
        &server_url,
        &order.activation_code,
        Some("koka2996978242@outlook.com"),
        &pub_bytes,
    )
    .await
    .unwrap();
    assert!(status.active);
    assert_eq!(status.mode, MODE_BUYOUT_ACTIVATED);
    assert_eq!(status.edition, "个人永久买断版");

    // 停机前先测试在线解绑名额
    let machine_fp = get_or_create_machine_id_hash(&temp_cfg);
    let deact = deactivate_online(&server_url, &order.activation_code, &machine_fp)
        .await
        .unwrap();
    assert!(deact.deactivated);
    assert_eq!(deact.remaining_devices, 0);

    // 停掉服务端后，本地断网仍能直接加载并验签已保存的离线买断证书
    server_task.abort();
    let offline_reloaded = load_license_status_from_dir(&temp_cfg, &pub_bytes);
    assert!(offline_reloaded.active);
    assert_eq!(offline_reloaded.mode, MODE_BUYOUT_ACTIVATED);
    assert_eq!(offline_reloaded.license_id, status.license_id);

    let _ = std::fs::remove_dir_all(&temp_cfg);
}
