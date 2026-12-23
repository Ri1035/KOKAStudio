use ed25519_dalek::SigningKey;
use koka_license_server::{
    build_router, encode_hex, open_sqlite_file, parse_signing_key_hex, LicenseServerConfig,
};
use std::net::SocketAddr;
use std::path::PathBuf;
use uuid::Uuid;

#[tokio::main]
async fn main() {
    let bind_addr: SocketAddr = std::env::var("KOKA_BIND_ADDR")
        .unwrap_or_else(|_| "0.0.0.0:8787".to_string())
        .parse()
        .expect("KOKA_BIND_ADDR 必须是合法的 IP:PORT 地址，例如 0.0.0.0:8787");

    let db_path = PathBuf::from(
        std::env::var("KOKA_DB_PATH").unwrap_or_else(|_| "data/license_server.db".to_string()),
    );

    let webhook_secret = std::env::var("KOKA_WEBHOOK_SECRET")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            let generated = format!("dev-webhook-{}", Uuid::new_v4().simple());
            eprintln!(
                "[警告] 未设置 KOKA_WEBHOOK_SECRET，已生成临时开发密钥（生产部署请务必通过环境变量配置）: {generated}"
            );
            generated
        });

    let signing_key = match std::env::var("KOKA_SIGNING_KEY_HEX") {
        Ok(hex) if !hex.trim().is_empty() => {
            parse_signing_key_hex(&hex).expect("解析 KOKA_SIGNING_KEY_HEX 失败")
        }
        _ => {
            let mut seed = [0u8; 32];
            let a = Uuid::new_v4();
            let b = Uuid::new_v4();
            seed[..16].copy_from_slice(a.as_bytes());
            seed[16..].copy_from_slice(b.as_bytes());
            let key = SigningKey::from_bytes(&seed);
            eprintln!(
                "[警告] 未设置 KOKA_SIGNING_KEY_HEX，已生成临时开发签发私钥（重启后失效）。\n\
                 对应 Ed25519 公钥（HEX）: {}",
                encode_hex(&key.verifying_key().to_bytes())
            );
            key
        }
    };

    let default_max_devices: u32 = std::env::var("KOKA_DEFAULT_MAX_DEVICES")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(3)
        .clamp(1, 20);

    let default_edition = std::env::var("KOKA_DEFAULT_EDITION")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "个人永久买断版".to_string());

    let conn = open_sqlite_file(&db_path).expect("初始化授权 SQLite 数据库失败");
    let config = LicenseServerConfig {
        webhook_secret,
        signing_key,
        default_edition,
        default_max_devices,
    };

    println!(
        "KOKAStudio License Server v1.5 已就绪 -> http://{bind_addr}\n\
         数据库路径: {}\n\
         签发公钥 (HEX): {}",
        db_path.display(),
        config.public_key_hex()
    );

    let app = build_router(config, conn);
    let listener = tokio::net::TcpListener::bind(bind_addr)
        .await
        .expect("绑定监听端口失败");

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .expect("HTTP 服务运行异常");
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
    println!("收到退出信号，正在优雅关闭 KOKAStudio License Server...");
}
