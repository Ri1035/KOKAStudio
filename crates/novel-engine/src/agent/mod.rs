//! 助手插件的后端。
//!
//! 存储为应用数据目录下的独立 SQLite 数据库，与宿主笔记库（`.ocstudio/`）隔离；
//! 同时提供加密凭据存储（OS Keyring）、SSE 流式网络出口与沙箱化工作区工具。

pub mod commands;
pub mod db;
pub mod docx;
pub mod models;
pub mod net;
pub mod secrets;
pub mod tools;

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

pub struct AppState {
    pub db: db::Db,
    pub streams: net::StreamRegistry,
    pub client: reqwest::Client,
    pub data_dir: PathBuf,
}

/// 初始化助手数据库与网络客户端。在宿主 `setup` 里调用一次。
pub fn init(app: &tauri::AppHandle) -> Result<AppState, Box<dyn std::error::Error>> {
    use tauri::Manager;

    let data_dir = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."));
    std::fs::create_dir_all(&data_dir)?;

    let db = db::Db::open(&db::db_path(&data_dir))?;
    // 进程被半路杀掉会留下永远 STREAMING 的行。
    let repaired = db::resolve_dangling_streams(&db).unwrap_or(0);
    if repaired > 0 {
        log::info!("[agent] repaired {repaired} dangling streaming message(s)");
    }

    Ok(AppState {
        db,
        streams: Arc::new(Mutex::new(HashMap::new())),
        client: net::build_client(),
        data_dir,
    })
}

/// 当磁盘数据目录不可用时的内存数据库兜底初始化，避免宿主启动失败或状态缺失。
pub fn init_in_memory_fallback() -> Result<AppState, Box<dyn std::error::Error>> {
    let db = db::Db::open_in_memory()?;
    Ok(AppState {
        db,
        streams: Arc::new(Mutex::new(HashMap::new())),
        client: net::build_client(),
        data_dir: PathBuf::from("."),
    })
}
