mod doc_watcher;

use doc_engine::{
    compile_typst_file, create_doc_file, delete_doc_file, get_last_doc_root,
    get_recent_doc_roots, git_commit, git_log, git_restore_file, git_status, list_doc_tree,
    normalize_root_display_path, read_doc_file, record_doc_root, remove_recent_doc_root,
    rename_doc_file, restore_authorized_doc_roots, save_doc_asset, save_doc_file, TypstCache,
};
use doc_watcher::DocWatcherState;
use game_engine::{
    build_picked_engine_table_file, complete_agent_bridge_cmd, get_last_project_dir_in_dir,
    get_recent_projects_in_dir, init_agent_bridge_dir, list_snapshots_in_dir,
    load_custom_templates_from_dir, poll_agent_bridge_inbox_dir, read_project_from_dir,
    read_snapshot_in_dir, record_authorized_engine_file, record_recent_project_with_name,
    remove_recent_project_in_dir, resolve_asset_in_dir, restore_authorized_paths_from_settings,
    save_custom_templates_to_dir, save_last_dir, write_agent_bridge_state_file,
    write_asset_to_dir, write_engine_table_with_backup, write_exports_to_dir,
    write_project_with_backup, write_snapshot_to_dir,
};
use novel_engine::fast_index::NovelFtsIndex;
use std::collections::HashMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use studio_core::agent_gateway::StudioAgentGateway;
use studio_core::ai_stream::{
    chat_completion, execute_chat_completion_stream, list_models, AiRuntimeState,
};
use studio_core::fs_guard::{
    load_ai_settings_from_dir, load_studio_settings_from_dir, open_directory_in_explorer,
    save_ai_settings_to_dir, save_studio_settings_to_dir, AuthorizedDirs,
};
use studio_core::ip_workspace::{
    authorize_ip_workspace_dirs, load_saved_ip_workspace, normalize_workspace_display_path,
    open_or_init_ip_workspace, save_saved_ip_workspace,
};
use studio_core::maintenance::{
    clean_orphan_assets, create_studio_backup, list_studio_backups, restore_studio_backup,
    run_health_audit, DEFAULT_BACKUPS_SUBDIR,
};
use studio_license::{
    activate_license_in_dir, activate_online_in_dir, deactivate_license_in_dir,
    default_dev_license_status, get_or_create_machine_id_hash, load_license_status_from_dir,
    DEFAULT_PUBLIC_KEY_BYTES,
};
use studio_protocol::{
    AgentBridgeCommand, AgentGatewayContextPatch, AgentGatewayInfo, AiSettings,
    BackupCreateRequest, BackupEntryInfo, BackupRestoreRequest, BackupRestoreResult,
    BundledExamplesInfo, ChatMessage, CleanOrphansRequest, CleanOrphansResult, DocFileContent,
    DocGitCommitEntry, DocGitStatus, DocRootEntry, DocSaveAssetResult, DocSaveResult, DocTreeNode,
    DocTypstCompileResult, ExportResult, HealthAuditReport, HealthAuditRequest,
    ImportedMarkdownFile, InstalledExampleResult, IpWorkspaceBundle, LicenseStatus,
    NovelEntitySummary, NovelSearchHit, PickedEngineTableFile, RecentProjectEntry, SaveAssetResult,
    SnapshotEntry, StudioShellSettings, StudioStoragePathsInfo, WorkspaceId,
};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_dialog::DialogExt;

struct TrayRuntimeState {
    close_to_tray: AtomicBool,
    tray_toggle_item: Mutex<Option<CheckMenuItem<tauri::Wry>>>,
}

impl TrayRuntimeState {
    fn new() -> Self {
        Self {
            close_to_tray: AtomicBool::new(true),
            tray_toggle_item: Mutex::new(None),
        }
    }

    fn apply_close_to_tray(&self, enabled: bool) {
        self.close_to_tray.store(enabled, Ordering::Relaxed);
        if let Ok(guard) = self.tray_toggle_item.lock() {
            if let Some(item) = guard.as_ref() {
                let _ = item.set_checked(enabled);
            }
        }
    }
}

fn app_config_dir_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map_err(|e| format!("获取应用配置目录失败: {e}"))
}

fn allow_project_scope(app: &AppHandle, dir_path: &Path) -> Result<(), String> {
    app.asset_protocol_scope()
        .allow_directory(dir_path, true)
        .map_err(|e| format!("注册本地资源访问权限失败: {e}"))
}

fn allow_ip_workspace_scope(app: &AppHandle, bundle: &IpWorkspaceBundle) -> Result<(), String> {
    let root = Path::new(&bundle.root_dir);
    if root.is_dir() {
        allow_project_scope(app, root)?;
    }
    for sub in [&bundle.novel_dir, &bundle.game_dir, &bundle.doc_dir]
        .into_iter()
        .flatten()
    {
        let p = Path::new(sub);
        if p.is_dir() {
            allow_project_scope(app, p)?;
        }
    }
    Ok(())
}

/// 校验并解析小说只读索引目录：
/// 1. 若已在 `AuthorizedDirs` 白名单中，直接放行；
/// 2. 否则校验路径不含 `..` 且为已存在的本地合法目录后允许只读读取。
fn resolve_novel_vault_read_dir(
    auth: &AuthorizedDirs,
    vault_root: &str,
) -> Result<PathBuf, String> {
    let trimmed = vault_root.trim();
    if trimmed.is_empty() {
        return Err("小说 Vault 目录路径不能为空".to_string());
    }
    if let Ok(dir) = auth.ensure(trimmed) {
        if dir.is_dir() {
            return Ok(dir);
        }
    }
    let raw = PathBuf::from(trimmed);
    if raw
        .components()
        .any(|c| matches!(c, Component::ParentDir))
    {
        return Err(format!("非法小说 Vault 目录路径（禁止含 ..）: {vault_root}"));
    }
    if !raw.exists() || !raw.is_dir() {
        return Err(format!("小说 Vault 目录不存在或不可访问: {vault_root}"));
    }
    let canon = raw
        .canonicalize()
        .map_err(|e| format!("无法规范化小说 Vault 目录: {e}"))?;
    if !canon.is_dir() {
        return Err(format!("指定路径不是有效目录: {vault_root}"));
    }
    Ok(canon)
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// 通知前端先把未保存改动落盘再调用 `core_quit_app`；前端无响应时 4 秒后强制退出。
fn request_graceful_quit(app: &AppHandle) {
    if app.emit("app-quit-requested", ()).is_err() {
        app.exit(0);
        return;
    }
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(4));
        handle.exit(0);
    });
}

fn persist_close_to_tray_flag(app: &AppHandle, enabled: bool) -> Result<(), String> {
    let cfg_dir = app_config_dir_path(app)?;
    let mut studio_settings = load_studio_settings_from_dir(&cfg_dir);
    studio_settings.close_to_tray = enabled;
    save_studio_settings_to_dir(&cfg_dir, &studio_settings)
}

fn read_novel_http_port(
    app: &AppHandle,
    novel_http: State<'_, novel_engine::agent_http::AgentHttpState>,
) -> Option<u16> {
    let info = novel_engine::agent_http::agent_http_info(app.clone(), novel_http);
    info.get("port")
        .and_then(|v| v.as_u64())
        .and_then(|p| u16::try_from(p).ok())
        .filter(|&p| p > 0)
}

// ==================== core_* 共享宿主命令 ====================

#[tauri::command]
fn core_get_studio_settings(app: AppHandle) -> StudioShellSettings {
    let Ok(cfg_dir) = app_config_dir_path(&app) else {
        return StudioShellSettings::default();
    };
    load_studio_settings_from_dir(&cfg_dir)
}

#[tauri::command]
fn core_save_studio_settings(
    app: AppHandle,
    state: State<'_, TrayRuntimeState>,
    settings: StudioShellSettings,
) -> Result<(), String> {
    let cfg_dir = app_config_dir_path(&app)?;
    save_studio_settings_to_dir(&cfg_dir, &settings)?;
    state.apply_close_to_tray(settings.close_to_tray);
    let _ = app.emit("tray-settings-changed", settings.close_to_tray);
    Ok(())
}

#[tauri::command]
fn core_get_close_to_tray(state: State<'_, TrayRuntimeState>) -> bool {
    state.close_to_tray.load(Ordering::Relaxed)
}

#[tauri::command]
fn core_set_close_to_tray(
    app: AppHandle,
    state: State<'_, TrayRuntimeState>,
    enabled: bool,
) -> Result<bool, String> {
    state.apply_close_to_tray(enabled);
    persist_close_to_tray_flag(&app, enabled)?;
    let _ = app.emit("tray-settings-changed", enabled);
    Ok(enabled)
}

fn resolve_storage_paths_with_default(
    default_root: PathBuf,
    settings: &StudioShellSettings,
) -> StudioStoragePathsInfo {
    let clean_opt = |opt: &Option<String>| -> Option<PathBuf> {
        opt.as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(PathBuf::from)
    };
    let custom_root = clean_opt(&settings.storage_root_dir);
    let effective_root = custom_root.clone().unwrap_or_else(|| default_root.clone());

    let custom_game = clean_opt(&settings.game_storage_dir);
    let custom_doc = clean_opt(&settings.doc_storage_dir);
    let custom_novel = clean_opt(&settings.novel_storage_dir);

    let game_dir = custom_game
        .clone()
        .unwrap_or_else(|| effective_root.join("游戏构建"));
    let doc_dir = custom_doc
        .clone()
        .unwrap_or_else(|| effective_root.join("文档批注"));
    let novel_dir = custom_novel
        .clone()
        .unwrap_or_else(|| effective_root.join("小说创作"));

    StudioStoragePathsInfo {
        default_root: normalize_workspace_display_path(&default_root),
        storage_root_dir: normalize_workspace_display_path(&effective_root),
        game_dir: normalize_workspace_display_path(&game_dir),
        doc_dir: normalize_workspace_display_path(&doc_dir),
        novel_dir: normalize_workspace_display_path(&novel_dir),
        is_custom_root: custom_root.is_some(),
        is_custom_game: custom_game.is_some(),
        is_custom_doc: custom_doc.is_some(),
        is_custom_novel: custom_novel.is_some(),
    }
}

fn resolve_studio_storage_paths(
    app: &AppHandle,
    settings: &StudioShellSettings,
) -> StudioStoragePathsInfo {
    let default_root = app
        .path()
        .document_dir()
        .or_else(|_| app.path().app_data_dir())
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("KOKAStudio");
    resolve_storage_paths_with_default(default_root, settings)
}

#[tauri::command]
fn core_get_storage_paths(app: AppHandle) -> StudioStoragePathsInfo {
    let settings = app_config_dir_path(&app)
        .map(|dir| load_studio_settings_from_dir(&dir))
        .unwrap_or_default();
    resolve_studio_storage_paths(&app, &settings)
}

#[tauri::command]
async fn core_pick_storage_dir(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    title: Option<String>,
    default_dir: Option<String>,
) -> Result<Option<String>, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    let mut dialog = app
        .dialog()
        .file()
        .set_title(title.as_deref().unwrap_or("选择本地存储目录"));
    if let Some(dir) = default_dir
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let p = PathBuf::from(dir);
        if p.is_dir() {
            dialog = dialog.set_directory(p);
        }
    }
    dialog.pick_folder(move |folder| {
        let _ = tx.send(folder.map(|f| f.to_string()));
    });
    let picked = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten())
        .await
        .map_err(|e| format!("打开存储目录选择框失败: {e}"))?;

    if let Some(dir) = picked {
        let raw_path = PathBuf::from(&dir);
        if raw_path.is_dir() {
            let normalized = normalize_workspace_display_path(&raw_path);
            auth.authorize(&raw_path);
            let _ = allow_project_scope(&app, &raw_path);
            return Ok(Some(normalized));
        }
    }
    Ok(None)
}

#[tauri::command]
fn core_ensure_and_open_storage_dir(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    target: String,
) -> Result<String, String> {
    let settings = app_config_dir_path(&app)
        .map(|dir| load_studio_settings_from_dir(&dir))
        .unwrap_or_default();
    let info = resolve_studio_storage_paths(&app, &settings);
    let selected = match target.as_str() {
        "root" => info.storage_root_dir,
        "game" => info.game_dir,
        "doc" => info.doc_dir,
        "novel" => info.novel_dir,
        _ => return Err("未知的存储目录标识，仅支持 root / game / doc / novel".to_string()),
    };
    let path = PathBuf::from(&selected);
    fs::create_dir_all(&path).map_err(|e| format!("创建默认存储目录失败: {e}"))?;
    auth.authorize(&path);
    let _ = allow_project_scope(&app, &path);
    open_directory_in_explorer(&path, None)?;
    Ok(normalize_workspace_display_path(&path))
}

const EXAMPLE_SUBDIR_GAME: &str = "游戏构建-全功能示例";
const EXAMPLE_SUBDIR_DOC: &str = "文档批注-全功能示例";
const EXAMPLE_SUBDIR_NOVEL: &str = "小说创作-全功能示例";

fn bundled_example_subdir(workspace_id: &str) -> Result<&'static str, String> {
    match workspace_id {
        "game" => Ok(EXAMPLE_SUBDIR_GAME),
        "doc" => Ok(EXAMPLE_SUBDIR_DOC),
        "novel" => Ok(EXAMPLE_SUBDIR_NOVEL),
        _ => Err(format!(
            "未知工作台标识：{workspace_id}（仅支持 game / doc / novel）"
        )),
    }
}

/// 定位随软件分发的 `examples/` 目录：
/// 1. 优先读取 Tauri 正式安装包释放的 `resource_dir()/examples`；
/// 2. 其次读取可执行程序同级 `examples`；
/// 3. 开发模式自动回退至仓库根目录 `examples`。
fn resolve_bundled_examples_dir(app: &AppHandle) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(res_dir) = app.path().resource_dir() {
        candidates.push(res_dir.join("examples"));
        candidates.push(res_dir.join("_up_").join("examples"));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            candidates.push(parent.join("examples"));
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("examples"));
        if let Some(parent) = cwd.parent() {
            candidates.push(parent.join("examples"));
        }
    }
    let manifest_examples = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .map(|p| p.join("examples"));
    if let Some(p) = manifest_examples {
        candidates.push(p);
    }

    candidates
        .into_iter()
        .find(|dir| dir.is_dir() && dir.join(EXAMPLE_SUBDIR_DOC).is_dir())
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("创建示例目标目录失败 {}: {e}", dst.display()))?;
    let entries =
        fs::read_dir(src).map_err(|e| format!("读取随包示例目录失败 {}: {e}", src.display()))?;
    for entry in entries {
        let entry = entry.map_err(|e| format!("枚举示例文件失败: {e}"))?;
        let file_type = entry
            .file_type()
            .map_err(|e| format!("读取示例文件类型失败: {e}"))?;
        if file_type.is_symlink() {
            continue;
        }
        let from = entry.path();
        let to = dst.join(entry.file_name());
        if file_type.is_dir() {
            copy_dir_recursive(&from, &to)?;
        } else if file_type.is_file() {
            fs::copy(&from, &to).map_err(|e| {
                format!(
                    "复制随包示例文件失败 {} -> {}: {e}",
                    from.display(),
                    to.display()
                )
            })?;
        }
    }
    Ok(())
}

fn dir_has_entries(dir: &Path) -> bool {
    fs::read_dir(dir)
        .ok()
        .and_then(|mut it| it.next())
        .is_some()
}

fn install_example_from_source(
    source_dir: &Path,
    dest_dir: &Path,
    force_reset: bool,
) -> Result<bool, String> {
    if !source_dir.is_dir() {
        return Err(format!("随包示例源目录不存在: {}", source_dir.display()));
    }
    if force_reset && dest_dir.exists() {
        fs::remove_dir_all(dest_dir)
            .map_err(|e| format!("重置示例副本前清理旧目录失败: {e}"))?;
    }
    if dest_dir.is_dir() && dir_has_entries(dest_dir) {
        return Ok(false);
    }
    copy_dir_recursive(source_dir, dest_dir)?;
    Ok(true)
}

#[tauri::command]
fn core_get_bundled_examples_info(app: AppHandle) -> BundledExamplesInfo {
    if let Some(root) = resolve_bundled_examples_dir(&app) {
        let _ = allow_project_scope(&app, &root);
        BundledExamplesInfo {
            examples_dir: normalize_workspace_display_path(&root),
            game_dir: normalize_workspace_display_path(&root.join(EXAMPLE_SUBDIR_GAME)),
            doc_dir: normalize_workspace_display_path(&root.join(EXAMPLE_SUBDIR_DOC)),
            novel_dir: normalize_workspace_display_path(&root.join(EXAMPLE_SUBDIR_NOVEL)),
            available: true,
        }
    } else {
        BundledExamplesInfo {
            examples_dir: String::new(),
            game_dir: String::new(),
            doc_dir: String::new(),
            novel_dir: String::new(),
            available: false,
        }
    }
}

#[tauri::command]
fn core_install_bundled_example(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    workspace_id: String,
    force_reset: Option<bool>,
) -> Result<InstalledExampleResult, String> {
    let subdir = bundled_example_subdir(&workspace_id)?;
    let bundled_root = resolve_bundled_examples_dir(&app)
        .ok_or_else(|| "未找到随软件分发的 examples/ 示例目录，请检查安装包完整性".to_string())?;
    let source_dir = bundled_root.join(subdir);

    let settings = app_config_dir_path(&app)
        .map(|dir| load_studio_settings_from_dir(&dir))
        .unwrap_or_default();
    let storage = resolve_studio_storage_paths(&app, &settings);
    let base_target = match workspace_id.as_str() {
        "game" => PathBuf::from(&storage.game_dir),
        "doc" => PathBuf::from(&storage.doc_dir),
        "novel" => PathBuf::from(&storage.novel_dir),
        _ => unreachable!(),
    };
    let dest_dir = base_target.join(subdir);

    let copied = install_example_from_source(&source_dir, &dest_dir, force_reset.unwrap_or(false))?;
    auth.authorize(&dest_dir);
    let _ = allow_project_scope(&app, &dest_dir);

    Ok(InstalledExampleResult {
        workspace_id,
        path: normalize_workspace_display_path(&dest_dir),
        source_path: normalize_workspace_display_path(&source_dir),
        copied,
    })
}

#[tauri::command]
fn core_open_bundled_examples_dir(app: AppHandle) -> Result<String, String> {
    let bundled_root = resolve_bundled_examples_dir(&app)
        .ok_or_else(|| "未找到随软件分发的 examples/ 示例目录".to_string())?;
    open_directory_in_explorer(&bundled_root, None)?;
    Ok(normalize_workspace_display_path(&bundled_root))
}

fn resolve_effective_backup_dir(app: &AppHandle, override_dir: Option<&str>) -> PathBuf {
    if let Some(custom) = override_dir.map(str::trim).filter(|s| !s.is_empty()) {
        return PathBuf::from(custom);
    }
    let settings = app_config_dir_path(app)
        .map(|dir| load_studio_settings_from_dir(&dir))
        .unwrap_or_default();
    if let Some(saved) = settings
        .backup_dir
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return PathBuf::from(saved);
    }
    let storage = resolve_studio_storage_paths(app, &settings);
    PathBuf::from(storage.storage_root_dir).join(DEFAULT_BACKUPS_SUBDIR)
}

#[tauri::command]
fn core_run_health_audit(
    app: AppHandle,
    gateway: State<'_, StudioAgentGateway>,
    request: Option<HealthAuditRequest>,
) -> Result<HealthAuditReport, String> {
    let settings = app_config_dir_path(&app)
        .map(|dir| load_studio_settings_from_dir(&dir))
        .unwrap_or_default();
    let storage = resolve_studio_storage_paths(&app, &settings);
    let gw = gateway.info();
    let raw = request.unwrap_or_default();

    let pick_dir = |explicit: Option<String>, active: Option<String>, default_path: String| {
        let chosen = explicit
            .filter(|s| !s.trim().is_empty())
            .or_else(|| active.filter(|s| !s.trim().is_empty()))
            .unwrap_or(default_path);
        if chosen.trim().is_empty() {
            None
        } else {
            Some(chosen)
        }
    };

    let effective = HealthAuditRequest {
        game_dir: pick_dir(raw.game_dir, gw.game_dir, storage.game_dir),
        doc_dir: pick_dir(raw.doc_dir, gw.doc_dir, storage.doc_dir),
        novel_dir: pick_dir(raw.novel_dir, gw.novel_dir, storage.novel_dir),
    };
    run_health_audit(&effective)
}

#[tauri::command]
fn core_clean_orphan_assets(request: CleanOrphansRequest) -> Result<CleanOrphansResult, String> {
    clean_orphan_assets(&request)
}

#[tauri::command]
fn core_create_studio_backup(
    app: AppHandle,
    request: BackupCreateRequest,
) -> Result<BackupEntryInfo, String> {
    let backup_dir = resolve_effective_backup_dir(
        &app,
        if request.backup_dir.trim().is_empty() {
            None
        } else {
            Some(request.backup_dir.as_str())
        },
    );
    let effective = BackupCreateRequest {
        workspace: request.workspace,
        source_dir: request.source_dir,
        backup_dir: normalize_workspace_display_path(&backup_dir),
        label: request.label,
    };
    let info = create_studio_backup(&effective)?;
    if let Ok(cfg_dir) = app_config_dir_path(&app) {
        let mut settings = load_studio_settings_from_dir(&cfg_dir);
        settings.last_backup_at_ms = Some(info.created_at_ms);
        let _ = save_studio_settings_to_dir(&cfg_dir, &settings);
    }
    Ok(info)
}

#[tauri::command]
fn core_list_studio_backups(
    app: AppHandle,
    backup_dir: Option<String>,
) -> Result<Vec<BackupEntryInfo>, String> {
    let dir = resolve_effective_backup_dir(&app, backup_dir.as_deref());
    list_studio_backups(&dir)
}

#[tauri::command]
fn core_restore_studio_backup(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    request: BackupRestoreRequest,
) -> Result<BackupRestoreResult, String> {
    let default_safety = resolve_effective_backup_dir(&app, request.safety_backup_dir.as_deref());
    let effective = BackupRestoreRequest {
        backup_file: request.backup_file,
        target_dir: request.target_dir,
        safety_backup_dir: Some(normalize_workspace_display_path(&default_safety)),
    };
    let res = restore_studio_backup(&effective)?;
    let target_path = PathBuf::from(&res.target_dir);
    if target_path.is_dir() {
        auth.authorize(&target_path);
        let _ = allow_project_scope(&app, &target_path);
    }
    Ok(res)
}

#[tauri::command]
fn core_open_backup_dir(app: AppHandle, backup_dir: Option<String>) -> Result<String, String> {
    let dir = resolve_effective_backup_dir(&app, backup_dir.as_deref());
    fs::create_dir_all(&dir).map_err(|e| format!("创建本地备份目录失败: {e}"))?;
    open_directory_in_explorer(&dir, None)?;
    Ok(normalize_workspace_display_path(&dir))
}

#[tauri::command]
fn core_open_in_explorer(
    auth: State<'_, Arc<AuthorizedDirs>>,
    dir_path: String,
    sub_dir: Option<String>,
) -> Result<String, String> {
    let base = auth.ensure(&dir_path)?;
    open_directory_in_explorer(&base, sub_dir.as_deref())
}

#[tauri::command]
fn core_agent_gateway_info(
    app: AppHandle,
    gateway: State<'_, StudioAgentGateway>,
    novel_http: State<'_, novel_engine::agent_http::AgentHttpState>,
) -> AgentGatewayInfo {
    let novel_port = read_novel_http_port(&app, novel_http);
    gateway.set_novel_agent_port(novel_port);
    gateway.info()
}

#[tauri::command]
fn core_agent_gateway_sync(
    app: AppHandle,
    gateway: State<'_, StudioAgentGateway>,
    novel_http: State<'_, novel_engine::agent_http::AgentHttpState>,
    patch: AgentGatewayContextPatch,
) -> AgentGatewayInfo {
    let novel_port = read_novel_http_port(&app, novel_http);
    gateway.set_novel_agent_port(novel_port);
    if let Some(enabled) = patch.writes_enabled {
        novel_engine::agent_http::agent_http_set_writes(
            app.state::<novel_engine::agent_http::AgentHttpState>(),
            enabled,
        );
    }
    gateway.update_context(patch)
}

#[tauri::command]
fn core_load_ai_settings(app: AppHandle) -> AiSettings {
    let Ok(cfg_dir) = app_config_dir_path(&app) else {
        return AiSettings::default();
    };
    load_ai_settings_from_dir(&cfg_dir)
}

#[tauri::command]
fn core_save_ai_settings(app: AppHandle, settings: AiSettings) -> Result<(), String> {
    let cfg_dir = app_config_dir_path(&app)?;
    save_ai_settings_to_dir(&cfg_dir, &settings)
}

#[tauri::command]
fn core_sync_ai_settings_to_all(app: AppHandle, settings: AiSettings) -> Result<(), String> {
    let cfg_dir = app_config_dir_path(&app)?;
    save_ai_settings_to_dir(&cfg_dir, &settings)?;
    if !settings.api_key.trim().is_empty() {
        if let Err(err) = novel_engine::agent::secrets::set_api_key(settings.api_key.trim()) {
            log::warn!(
                "同步 AI API Key 至小说助手系统钥匙串失败（已忽略，不影响主配置保存）：{err}"
            );
        }
    }
    Ok(())
}

#[tauri::command]
async fn core_ai_list_models(
    runtime: State<'_, AiRuntimeState>,
    base_url: String,
    api_key: String,
) -> Result<Vec<String>, String> {
    list_models(runtime.inner(), &base_url, &api_key).await
}

fn resolve_effective_ai_settings(
    settings: Option<AiSettings>,
    base_url: Option<String>,
    api_key: Option<String>,
    model: Option<String>,
    temperature: Option<f32>,
) -> AiSettings {
    let mut resolved = settings.unwrap_or_default();
    if let Some(url) = base_url.filter(|s| !s.trim().is_empty()) {
        resolved.base_url = url;
    }
    if let Some(key) = api_key {
        resolved.api_key = key;
    }
    if let Some(m) = model.filter(|s| !s.trim().is_empty()) {
        resolved.model = m;
    }
    if let Some(t) = temperature {
        resolved.temperature = t;
    }
    resolved
}

#[tauri::command]
async fn core_ai_chat_completion(
    runtime: State<'_, AiRuntimeState>,
    settings: Option<AiSettings>,
    base_url: Option<String>,
    api_key: Option<String>,
    model: Option<String>,
    messages: Vec<ChatMessage>,
    temperature: Option<f32>,
) -> Result<String, String> {
    let effective = resolve_effective_ai_settings(settings, base_url, api_key, model, temperature);
    chat_completion(runtime.inner(), &effective, &messages, temperature).await
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn core_ai_chat_stream(
    app: AppHandle,
    runtime: State<'_, AiRuntimeState>,
    request_id: Option<String>,
    settings: Option<AiSettings>,
    base_url: Option<String>,
    api_key: Option<String>,
    model: Option<String>,
    messages: Vec<ChatMessage>,
    temperature: Option<f32>,
) -> Result<String, String> {
    let effective = resolve_effective_ai_settings(settings, base_url, api_key, model, temperature);
    let req_id = request_id.unwrap_or_default();
    execute_chat_completion_stream(
        runtime.inner(),
        &req_id,
        &effective,
        &messages,
        temperature,
        |payload| {
            let _ = app.emit("ai-stream-chunk", payload);
        },
    )
    .await
}

#[tauri::command]
fn core_ai_cancel_stream(runtime: State<'_, AiRuntimeState>, request_id: String) -> bool {
    runtime.cancel_stream(&request_id)
}

#[tauri::command]
fn core_request_quit(app: AppHandle) {
    request_graceful_quit(&app);
}

#[tauri::command]
fn core_quit_app(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
async fn core_pick_ip_workspace_dir(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
) -> Result<Option<String>, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_title("选择同 IP 项目包根目录")
        .pick_folder(move |folder| {
            let _ = tx.send(folder.map(|f| f.to_string()));
        });
    let picked = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten())
        .await
        .map_err(|e| format!("打开同 IP 项目包目录选择框失败: {e}"))?;

    if let Some(dir) = picked {
        let raw_path = PathBuf::from(&dir);
        if raw_path.is_dir() {
            let normalized = normalize_workspace_display_path(&raw_path);
            let norm_path = PathBuf::from(&normalized);
            auth.authorize(&norm_path);
            allow_project_scope(&app, &norm_path)?;
            return Ok(Some(normalized));
        }
    }
    Ok(None)
}

#[tauri::command]
fn core_open_ip_workspace(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    gateway: State<'_, StudioAgentGateway>,
    root_dir: String,
    project_name: Option<String>,
    create_subdirs: bool,
) -> Result<IpWorkspaceBundle, String> {
    let trimmed = root_dir.trim();
    if trimmed.is_empty() {
        return Err("同 IP 项目包根目录不能为空".to_string());
    }
    let bundle = open_or_init_ip_workspace(
        Path::new(trimmed),
        project_name.as_deref(),
        create_subdirs,
    )?;
    authorize_ip_workspace_dirs(auth.inner().as_ref(), &bundle);
    allow_ip_workspace_scope(&app, &bundle)?;

    let cfg_dir = app_config_dir_path(&app)?;
    save_saved_ip_workspace(&cfg_dir, Some(&bundle))?;

    gateway.update_context(AgentGatewayContextPatch {
        game_dir: bundle.game_dir.clone(),
        doc_dir: bundle.doc_dir.clone(),
        novel_dir: bundle.novel_dir.clone(),
        ..Default::default()
    });
    Ok(bundle)
}

#[tauri::command]
fn core_get_ip_workspace(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
) -> Option<IpWorkspaceBundle> {
    let cfg_dir = app_config_dir_path(&app).ok()?;
    let bundle = load_saved_ip_workspace(&cfg_dir)?;
    authorize_ip_workspace_dirs(auth.inner().as_ref(), &bundle);
    let _ = allow_ip_workspace_scope(&app, &bundle);
    Some(bundle)
}

#[tauri::command]
fn core_clear_ip_workspace(app: AppHandle) -> Result<(), String> {
    let cfg_dir = app_config_dir_path(&app)?;
    save_saved_ip_workspace(&cfg_dir, None)
}

#[tauri::command]
async fn novel_list_entities_summary(
    auth: State<'_, Arc<AuthorizedDirs>>,
    fts_index: State<'_, NovelFtsIndex>,
    vault_root: String,
    kind_filter: Option<String>,
) -> Result<Vec<NovelEntitySummary>, String> {
    let root = resolve_novel_vault_read_dir(auth.inner().as_ref(), &vault_root)?;
    let index = fts_index.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        index.list_entities_summary(&root, kind_filter.as_deref())
    })
    .await
    .map_err(|e| format!("读取小说实体摘要任务异常: {e}"))?
}

#[tauri::command]
async fn novel_fast_search(
    auth: State<'_, Arc<AuthorizedDirs>>,
    fts_index: State<'_, NovelFtsIndex>,
    vault_root: String,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<NovelSearchHit>, String> {
    let root = resolve_novel_vault_read_dir(auth.inner().as_ref(), &vault_root)?;
    let max_hits = match limit {
        Some(0) => return Ok(Vec::new()),
        Some(n) => n.min(500),
        None => 50,
    };
    let index = fts_index.inner().clone();
    tauri::async_runtime::spawn_blocking(move || index.fast_search(&root, &query, max_hits))
        .await
        .map_err(|e| format!("执行小说全文检索任务异常: {e}"))?
}

// ==================== license_* 离线买断授权命令 ====================

#[tauri::command]
fn license_get_status(app: AppHandle) -> LicenseStatus {
    let Ok(cfg_dir) = app_config_dir_path(&app) else {
        return default_dev_license_status();
    };
    load_license_status_from_dir(&cfg_dir, &DEFAULT_PUBLIC_KEY_BYTES)
}

#[tauri::command]
fn license_get_machine_id(app: AppHandle) -> Result<String, String> {
    let cfg_dir = app_config_dir_path(&app)?;
    Ok(get_or_create_machine_id_hash(&cfg_dir))
}

#[tauri::command]
fn license_activate(app: AppHandle, license_key: String) -> Result<LicenseStatus, String> {
    let cfg_dir = app_config_dir_path(&app)?;
    activate_license_in_dir(&cfg_dir, &license_key, &DEFAULT_PUBLIC_KEY_BYTES)
}

#[tauri::command]
async fn license_activate_online(
    app: AppHandle,
    server_url: String,
    activation_code: String,
    email: Option<String>,
) -> Result<LicenseStatus, String> {
    let cfg_dir = app_config_dir_path(&app)?;
    activate_online_in_dir(
        &cfg_dir,
        &server_url,
        &activation_code,
        email.as_deref(),
        &DEFAULT_PUBLIC_KEY_BYTES,
    )
    .await
}

#[tauri::command]
fn license_deactivate(app: AppHandle) -> Result<LicenseStatus, String> {
    let cfg_dir = app_config_dir_path(&app)?;
    deactivate_license_in_dir(&cfg_dir)
}

// ==================== game_* 游戏构建工作台命令 ====================

#[tauri::command]
async fn game_select_project_dir(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    gateway: State<'_, StudioAgentGateway>,
) -> Result<Option<String>, String> {
    let settings = app_config_dir_path(&app)
        .map(|dir| load_studio_settings_from_dir(&dir))
        .unwrap_or_default();
    let storage = resolve_studio_storage_paths(&app, &settings);
    let default_game_path = PathBuf::from(&storage.game_dir);
    let _ = fs::create_dir_all(&default_game_path);

    let (tx, rx) = std::sync::mpsc::channel();
    let mut dialog = app
        .dialog()
        .file()
        .set_title("选择游戏构建本地项目目录");
    if default_game_path.is_dir() {
        dialog = dialog.set_directory(default_game_path);
    }
    dialog.pick_folder(move |folder| {
        let _ = tx.send(folder.map(|f| f.to_string()));
    });
    let picked = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten())
        .await
        .map_err(|e| format!("打开目录选择框失败: {e}"))?;

    if let Some(ref dir) = picked {
        let path = PathBuf::from(dir);
        if path.exists() {
            auth.authorize(&path);
            allow_project_scope(&app, &path)?;
            if let Ok(cfg_dir) = app_config_dir_path(&app) {
                save_last_dir(&cfg_dir, dir);
            }
            gateway.update_context(AgentGatewayContextPatch {
                game_dir: Some(dir.clone()),
                ..Default::default()
            });
        }
    }
    Ok(picked)
}

#[tauri::command]
fn game_get_last_project_dir(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
) -> Option<String> {
    let cfg_dir = app_config_dir_path(&app).ok()?;
    let dir = get_last_project_dir_in_dir(&cfg_dir, auth.inner().as_ref())?;
    let _ = allow_project_scope(&app, Path::new(&dir));
    Some(dir)
}

#[tauri::command]
fn game_get_recent_projects(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
) -> Vec<RecentProjectEntry> {
    let Ok(cfg_dir) = app_config_dir_path(&app) else {
        return Vec::new();
    };
    get_recent_projects_in_dir(&cfg_dir, auth.inner().as_ref())
}

#[tauri::command]
fn game_remove_recent_project(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    dir_path: String,
) -> Result<Vec<RecentProjectEntry>, String> {
    let cfg_dir = app_config_dir_path(&app)?;
    remove_recent_project_in_dir(&cfg_dir, auth.inner().as_ref(), &dir_path)
}

#[tauri::command]
fn game_read_project(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    gateway: State<'_, StudioAgentGateway>,
    dir_path: String,
) -> Result<Option<String>, String> {
    let dir = auth.ensure(&dir_path)?;
    if !dir.is_dir() {
        return Ok(None);
    }
    allow_project_scope(&app, &dir)?;
    if let Ok(cfg_dir) = app_config_dir_path(&app) {
        save_last_dir(&cfg_dir, &dir_path);
    }
    gateway.update_context(AgentGatewayContextPatch {
        game_dir: Some(dir_path.clone()),
        ..Default::default()
    });
    read_project_from_dir(&dir)
}

#[tauri::command]
fn game_write_project(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    gateway: State<'_, StudioAgentGateway>,
    dir_path: String,
    json_string: String,
) -> Result<String, String> {
    let dir = auth.ensure(&dir_path)?;
    let file = write_project_with_backup(&dir, &json_string)?;
    allow_project_scope(&app, &dir)?;
    let parsed_name = serde_json::from_str::<serde_json::Value>(&json_string)
        .ok()
        .and_then(|v| v.get("name").and_then(|n| n.as_str()).map(ToOwned::to_owned));
    if let Ok(cfg_dir) = app_config_dir_path(&app) {
        record_recent_project_with_name(&cfg_dir, &dir_path, parsed_name.as_deref());
    }
    gateway.update_context(AgentGatewayContextPatch {
        game_dir: Some(dir_path),
        ..Default::default()
    });
    Ok(file.to_string_lossy().to_string())
}

#[tauri::command]
fn game_save_asset(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    dir_path: String,
    filename: String,
    base64_data: String,
) -> Result<SaveAssetResult, String> {
    let dir = auth.ensure(&dir_path)?;
    let (asset_path, full_path) = write_asset_to_dir(&dir, &filename, &base64_data)?;
    allow_project_scope(&app, &dir)?;
    Ok(SaveAssetResult {
        asset_path,
        full_path: full_path.to_string_lossy().to_string(),
    })
}

#[tauri::command]
fn game_resolve_asset_path(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    dir_path: String,
    asset_path: String,
) -> Result<Option<String>, String> {
    let dir = auth.ensure(&dir_path)?;
    let Some(target) = resolve_asset_in_dir(&dir, &asset_path)? else {
        return Ok(None);
    };
    allow_project_scope(&app, &dir)?;
    Ok(Some(target.to_string_lossy().to_string()))
}

#[tauri::command]
fn game_export_files(
    auth: State<'_, Arc<AuthorizedDirs>>,
    dir_path: String,
    files_map: HashMap<String, String>,
) -> Result<ExportResult, String> {
    let dir = auth.ensure(&dir_path)?;
    write_exports_to_dir(&dir, &files_map)
}

#[tauri::command]
fn game_save_snapshot(
    auth: State<'_, Arc<AuthorizedDirs>>,
    dir_path: String,
    label: String,
    json_string: String,
) -> Result<SnapshotEntry, String> {
    let dir = auth.ensure(&dir_path)?;
    write_snapshot_to_dir(&dir, &label, &json_string)
}

#[tauri::command]
fn game_list_snapshots(
    auth: State<'_, Arc<AuthorizedDirs>>,
    dir_path: String,
) -> Result<Vec<SnapshotEntry>, String> {
    let dir = auth.ensure(&dir_path)?;
    list_snapshots_in_dir(&dir)
}

#[tauri::command]
fn game_read_snapshot(
    auth: State<'_, Arc<AuthorizedDirs>>,
    dir_path: String,
    file_name: String,
) -> Result<String, String> {
    let dir = auth.ensure(&dir_path)?;
    read_snapshot_in_dir(&dir, &file_name)
}

#[tauri::command]
async fn game_pick_markdown_files(app: AppHandle) -> Result<Vec<ImportedMarkdownFile>, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_title("选择要反向同步的 Markdown 文件")
        .add_filter("Markdown", &["md", "markdown"])
        .pick_files(move |files| {
            let paths: Vec<PathBuf> = files
                .unwrap_or_default()
                .into_iter()
                .filter_map(|f| f.into_path().ok())
                .collect();
            let _ = tx.send(paths);
        });

    let paths = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().unwrap_or_default())
        .await
        .map_err(|e| format!("打开文件选择器失败: {e}"))?;

    let mut result = Vec::with_capacity(paths.len());
    for path in paths {
        let file_name = path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("import.md")
            .to_string();
        let content =
            fs::read_to_string(&path).map_err(|e| format!("读取 {file_name} 失败: {e}"))?;
        result.push(ImportedMarkdownFile { file_name, content });
    }
    Ok(result)
}

#[tauri::command]
async fn game_pick_engine_table_file(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    project_dir: Option<String>,
) -> Result<Option<PickedEngineTableFile>, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    let mut picker = app
        .dialog()
        .file()
        .set_title("选择要绑定同步的游戏数据表 (.json / .csv)")
        .add_filter("游戏数据表 (JSON / CSV)", &["json", "csv"]);
    if let Some(ref dir) = project_dir {
        let p = PathBuf::from(dir);
        if p.is_dir() {
            picker = picker.set_directory(p);
        }
    }
    picker.pick_file(move |file| {
        let _ = tx.send(file.and_then(|f| f.into_path().ok()));
    });

    let picked = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten())
        .await
        .map_err(|e| format!("打开数据表文件选择器失败: {e}"))?;

    let Some(path) = picked else {
        return Ok(None);
    };
    auth.authorize_engine_file(&path)?;
    if let Ok(cfg_dir) = app_config_dir_path(&app) {
        record_authorized_engine_file(&cfg_dir, &path);
    }

    let picked_info = build_picked_engine_table_file(project_dir.as_deref(), &path)?;
    Ok(Some(picked_info))
}

#[tauri::command]
fn game_read_engine_table_file(
    auth: State<'_, Arc<AuthorizedDirs>>,
    project_dir: Option<String>,
    binding_path: String,
) -> Result<String, String> {
    let target = auth.resolve_engine_table_path(project_dir.as_deref(), &binding_path)?;
    fs::read_to_string(&target)
        .map_err(|e| format!("读取绑定数据表失败 ({}): {e}", target.display()))
}

#[tauri::command]
fn game_write_engine_table_file(
    auth: State<'_, Arc<AuthorizedDirs>>,
    project_dir: Option<String>,
    binding_path: String,
    content: String,
) -> Result<String, String> {
    let target = auth.resolve_engine_table_path(project_dir.as_deref(), &binding_path)?;
    let written = write_engine_table_with_backup(&target, &content)?;
    Ok(written.to_string_lossy().to_string())
}

#[tauri::command]
fn game_load_custom_templates(app: AppHandle) -> String {
    let Ok(cfg_dir) = app_config_dir_path(&app) else {
        return "[]".to_string();
    };
    load_custom_templates_from_dir(&cfg_dir)
}

#[tauri::command]
fn game_save_custom_templates(app: AppHandle, json_string: String) -> Result<(), String> {
    let cfg_dir = app_config_dir_path(&app)?;
    save_custom_templates_to_dir(&cfg_dir, &json_string)
}

#[tauri::command]
fn game_init_agent_bridge(
    auth: State<'_, Arc<AuthorizedDirs>>,
    dir_path: String,
    state_json: String,
    protocol_md: String,
) -> Result<String, String> {
    init_agent_bridge_dir(&auth.ensure(&dir_path)?, &state_json, &protocol_md)
}

#[tauri::command]
fn game_write_agent_bridge_state(
    auth: State<'_, Arc<AuthorizedDirs>>,
    dir_path: String,
    state_json: String,
) -> Result<(), String> {
    write_agent_bridge_state_file(&auth.ensure(&dir_path)?, &state_json)
}

#[tauri::command]
fn game_poll_agent_bridge_inbox(
    auth: State<'_, Arc<AuthorizedDirs>>,
    dir_path: String,
) -> Result<Vec<AgentBridgeCommand>, String> {
    poll_agent_bridge_inbox_dir(&auth.ensure(&dir_path)?)
}

#[tauri::command]
fn game_complete_agent_bridge_command(
    auth: State<'_, Arc<AuthorizedDirs>>,
    dir_path: String,
    file_name: String,
    result_json: String,
) -> Result<(), String> {
    complete_agent_bridge_cmd(&auth.ensure(&dir_path)?, &file_name, &result_json)
}

// ==================== doc_* 文档批注工作台命令 ====================

#[tauri::command]
async fn doc_select_root_dir(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    gateway: State<'_, StudioAgentGateway>,
) -> Result<Option<String>, String> {
    let settings = app_config_dir_path(&app)
        .map(|dir| load_studio_settings_from_dir(&dir))
        .unwrap_or_default();
    let storage = resolve_studio_storage_paths(&app, &settings);
    let default_doc_path = PathBuf::from(&storage.doc_dir);
    let _ = fs::create_dir_all(&default_doc_path);

    let (tx, rx) = std::sync::mpsc::channel();
    let mut dialog = app
        .dialog()
        .file()
        .set_title("选择文档批注本地存储目录");
    if default_doc_path.is_dir() {
        dialog = dialog.set_directory(default_doc_path);
    }
    dialog.pick_folder(move |folder| {
        let _ = tx.send(folder.map(|f| f.to_string()));
    });
    let picked = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten())
        .await
        .map_err(|e| format!("打开文档目录选择框失败: {e}"))?;

    if let Some(dir) = picked {
        let normalized = normalize_root_display_path(&dir);
        let path = PathBuf::from(&normalized);
        if path.is_dir() {
            auth.authorize(&path);
            allow_project_scope(&app, &path)?;
            if let Ok(cfg_dir) = app_config_dir_path(&app) {
                let _ = record_doc_root(&cfg_dir, &normalized);
            }
            gateway.update_context(AgentGatewayContextPatch {
                doc_dir: Some(normalized.clone()),
                ..Default::default()
            });
        }
        return Ok(Some(normalized));
    }
    Ok(None)
}

#[tauri::command]
fn doc_get_last_root_dir(app: AppHandle, auth: State<'_, Arc<AuthorizedDirs>>) -> Option<String> {
    let cfg_dir = app_config_dir_path(&app).ok()?;
    let dir = get_last_doc_root(&cfg_dir, auth.inner().as_ref())?;
    let _ = allow_project_scope(&app, Path::new(&dir));
    Some(dir)
}

#[tauri::command]
fn doc_get_recent_roots(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
) -> Vec<DocRootEntry> {
    let Ok(cfg_dir) = app_config_dir_path(&app) else {
        return Vec::new();
    };
    let entries = get_recent_doc_roots(&cfg_dir, auth.inner().as_ref());
    for entry in &entries {
        let _ = allow_project_scope(&app, Path::new(&entry.path));
    }
    entries
}

#[tauri::command]
fn doc_remove_recent_root(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    dir_path: String,
) -> Result<Vec<DocRootEntry>, String> {
    let cfg_dir = app_config_dir_path(&app)?;
    remove_recent_doc_root(&cfg_dir, auth.inner().as_ref(), &dir_path)
}

#[tauri::command]
fn doc_list_tree(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    gateway: State<'_, StudioAgentGateway>,
    root_dir: String,
) -> Result<Vec<DocTreeNode>, String> {
    let root = auth.ensure(&root_dir)?;
    allow_project_scope(&app, &root)?;
    let normalized = normalize_root_display_path(&root_dir);
    gateway.update_context(AgentGatewayContextPatch {
        doc_dir: Some(normalized),
        ..Default::default()
    });
    list_doc_tree(&root)
}

#[tauri::command]
fn doc_read_file(
    auth: State<'_, Arc<AuthorizedDirs>>,
    root_dir: String,
    rel_path: String,
) -> Result<DocFileContent, String> {
    let root = auth.ensure(&root_dir)?;
    read_doc_file(&root, &rel_path)
}

#[tauri::command]
fn doc_save_file(
    auth: State<'_, Arc<AuthorizedDirs>>,
    root_dir: String,
    rel_path: String,
    content: String,
    expected_mtime_ms: Option<u64>,
) -> Result<DocSaveResult, String> {
    let root = auth.ensure(&root_dir)?;
    save_doc_file(&root, &rel_path, &content, expected_mtime_ms)
}

#[tauri::command]
fn doc_create_file(
    auth: State<'_, Arc<AuthorizedDirs>>,
    root_dir: String,
    rel_path: String,
    initial_content: String,
) -> Result<DocFileContent, String> {
    let root = auth.ensure(&root_dir)?;
    create_doc_file(&root, &rel_path, &initial_content)
}

#[tauri::command]
fn doc_rename_file(
    auth: State<'_, Arc<AuthorizedDirs>>,
    root_dir: String,
    old_rel_path: String,
    new_rel_path: String,
) -> Result<String, String> {
    let root = auth.ensure(&root_dir)?;
    rename_doc_file(&root, &old_rel_path, &new_rel_path)
}

#[tauri::command]
fn doc_delete_file(
    auth: State<'_, Arc<AuthorizedDirs>>,
    root_dir: String,
    rel_path: String,
) -> Result<(), String> {
    let root = auth.ensure(&root_dir)?;
    delete_doc_file(&root, &rel_path)
}

#[tauri::command]
fn doc_save_asset(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    root_dir: String,
    filename: String,
    base64_data: String,
) -> Result<DocSaveAssetResult, String> {
    let root = auth.ensure(&root_dir)?;
    let res = save_doc_asset(&root, &filename, &base64_data)?;
    allow_project_scope(&app, &root)?;
    Ok(res)
}

#[tauri::command]
fn doc_watch_dir(
    app: AppHandle,
    auth: State<'_, Arc<AuthorizedDirs>>,
    watcher_state: State<'_, DocWatcherState>,
    gateway: State<'_, StudioAgentGateway>,
    root_dir: String,
) -> Result<(), String> {
    let root = auth.ensure(&root_dir)?;
    allow_project_scope(&app, &root)?;
    let normalized = normalize_root_display_path(&root_dir);
    if let Ok(cfg_dir) = app_config_dir_path(&app) {
        let _ = record_doc_root(&cfg_dir, &normalized);
    }
    gateway.update_context(AgentGatewayContextPatch {
        doc_dir: Some(normalized.clone()),
        ..Default::default()
    });
    watcher_state.watch(app, root, normalized)
}

#[tauri::command]
fn doc_unwatch_dir(watcher_state: State<'_, DocWatcherState>) -> Result<(), String> {
    watcher_state.unwatch()
}

#[tauri::command]
async fn doc_git_status(
    auth: State<'_, Arc<AuthorizedDirs>>,
    root_dir: String,
) -> Result<DocGitStatus, String> {
    let root = auth.ensure(&root_dir)?;
    tauri::async_runtime::spawn_blocking(move || git_status(&root))
        .await
        .map_err(|e| format!("查询 Git 状态任务异常: {e}"))?
}

#[tauri::command]
async fn doc_git_log(
    auth: State<'_, Arc<AuthorizedDirs>>,
    root_dir: String,
    rel_path: Option<String>,
    limit: Option<usize>,
) -> Result<Vec<DocGitCommitEntry>, String> {
    let root = auth.ensure(&root_dir)?;
    let max_entries = limit.unwrap_or(30);
    tauri::async_runtime::spawn_blocking(move || git_log(&root, rel_path.as_deref(), max_entries))
        .await
        .map_err(|e| format!("读取 Git 历史任务异常: {e}"))?
}

#[tauri::command]
async fn doc_git_commit(
    auth: State<'_, Arc<AuthorizedDirs>>,
    root_dir: String,
    message: String,
) -> Result<String, String> {
    let root = auth.ensure(&root_dir)?;
    tauri::async_runtime::spawn_blocking(move || git_commit(&root, &message))
        .await
        .map_err(|e| format!("执行 Git 提交任务异常: {e}"))?
}

#[tauri::command]
async fn doc_git_restore_file(
    auth: State<'_, Arc<AuthorizedDirs>>,
    root_dir: String,
    commit_hash: String,
    rel_path: String,
) -> Result<String, String> {
    let root = auth.ensure(&root_dir)?;
    tauri::async_runtime::spawn_blocking(move || git_restore_file(&root, &commit_hash, &rel_path))
        .await
        .map_err(|e| format!("读取 Git 历史版本任务异常: {e}"))?
}

#[tauri::command]
async fn doc_typst_compile(
    auth: State<'_, Arc<AuthorizedDirs>>,
    typst_cache: State<'_, TypstCache>,
    root_dir: String,
    rel_path: String,
) -> Result<DocTypstCompileResult, String> {
    let root = auth.ensure(&root_dir)?;
    let cache = typst_cache.inner().clone();
    tauri::async_runtime::spawn_blocking(move || compile_typst_file(&root, &rel_path, &cache))
        .await
        .map_err(|e| format!("执行 Typst 编译任务异常: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _ = (
        doc_engine::engine_descriptor(),
        novel_engine::engine_descriptor(),
    );
    let runtime_state = AiRuntimeState::new().expect("failed to initialize HTTP runtime state");
    let tray_state = TrayRuntimeState::new();

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .manage(runtime_state)
        .manage(tray_state)
        .manage(Arc::new(AuthorizedDirs::default()))
        .manage(DocWatcherState::default())
        .manage(TypstCache::default())
        .manage(NovelFtsIndex::default())
        .setup(|app| {
            // 开发期仅输出至 stdout，避免 Windows 未签名二进制写入 %LOCALAPPDATA% 被拦截；
            // 发布版保持默认落盘与轮转；若沙箱或杀软拦截则静默降级不阻断启动。
            if cfg!(debug_assertions) {
                let _ = app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .clear_targets()
                        .target(tauri_plugin_log::Target::new(
                            tauri_plugin_log::TargetKind::Stdout,
                        ))
                        .build(),
                );
            } else {
                let _ = app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                );
            }

            // Windows 上关闭 WebView2 浏览器冗余快捷键（F5 / Ctrl+R / Ctrl+P 等），惠及全部工作台。
            if let Some(window) = app.get_webview_window("main") {
                novel_engine::disable_browser_accelerator_keys(&window);
            }

            // 初始化并托管小说工作台 SQLite 助手数据库与网络客户端；异常时降级至内存库，绝不中断宿主启动。
            match novel_engine::agent::init(app.handle()) {
                Ok(agent_state) => {
                    app.manage(agent_state);
                }
                Err(error) => {
                    log::error!("novel agent 初始化失败，已降级至内存库模式：{error}");
                    if let Ok(fallback_state) = novel_engine::agent::init_in_memory_fallback() {
                        app.manage(fallback_state);
                    }
                }
            }

            // 本机 Agent HTTP 网关（小说工作台桥接）：监听 127.0.0.1 随机端口，端口绑定失败仅记录日志。
            app.manage(novel_engine::agent_http::AgentHttpState::default());
            novel_engine::agent_http::start(app.handle().clone());

            let auth_arc = Arc::clone(app.state::<Arc<AuthorizedDirs>>().inner());
            let (
                initial_close_to_tray,
                initial_workspace,
                initial_game_dir,
                initial_doc_dir,
                initial_novel_dir,
                studio_gateway,
            ) = if let Ok(cfg_dir) = app_config_dir_path(app.handle()) {
                restore_authorized_paths_from_settings(&cfg_dir, auth_arc.as_ref());
                restore_authorized_doc_roots(&cfg_dir, auth_arc.as_ref());
                let saved_ip_workspace = load_saved_ip_workspace(&cfg_dir);
                if let Some(ref bundle) = saved_ip_workspace {
                    authorize_ip_workspace_dirs(auth_arc.as_ref(), bundle);
                    let _ = allow_ip_workspace_scope(app.handle(), bundle);
                }
                let shell_settings = load_studio_settings_from_dir(&cfg_dir);
                let last_game_dir = get_last_project_dir_in_dir(&cfg_dir, auth_arc.as_ref());
                let last_doc_dir = get_last_doc_root(&cfg_dir, auth_arc.as_ref());
                let effective_game_dir = saved_ip_workspace
                    .as_ref()
                    .and_then(|b| b.game_dir.clone())
                    .or(last_game_dir);
                let effective_doc_dir = saved_ip_workspace
                    .as_ref()
                    .and_then(|b| b.doc_dir.clone())
                    .or(last_doc_dir);
                let effective_novel_dir = saved_ip_workspace
                    .as_ref()
                    .and_then(|b| b.novel_dir.clone());
                let gw = match StudioAgentGateway::start(cfg_dir.clone(), Arc::clone(&auth_arc)) {
                    Ok(gw) => gw,
                    Err(err) => {
                        log::error!(
                            "studio agent gateway 启动失败，已降级为未运行占位态：{err}"
                        );
                        StudioAgentGateway::disabled(Arc::clone(&auth_arc))
                    }
                };
                (
                    shell_settings.close_to_tray,
                    shell_settings.default_workspace,
                    effective_game_dir,
                    effective_doc_dir,
                    effective_novel_dir,
                    gw,
                )
            } else {
                (
                    true,
                    WorkspaceId::Game,
                    None,
                    None,
                    None,
                    StudioAgentGateway::disabled(Arc::clone(&auth_arc)),
                )
            };

            let novel_port = read_novel_http_port(
                app.handle(),
                app.state::<novel_engine::agent_http::AgentHttpState>(),
            );
            studio_gateway.set_novel_agent_port(novel_port);
            studio_gateway.update_context(AgentGatewayContextPatch {
                active_workspace: Some(initial_workspace),
                game_dir: initial_game_dir,
                doc_dir: initial_doc_dir,
                novel_dir: initial_novel_dir,
                writes_enabled: None,
            });
            app.manage(studio_gateway);

            // 启动时放行应用数据目录与随包 examples/ 资源目录，确保桌面端媒体图片可直读
            if let Ok(data_dir) = app.path().app_data_dir() {
                let _ = fs::create_dir_all(&data_dir);
                let _ = allow_project_scope(app.handle(), &data_dir);
            }
            if let Some(examples_dir) = resolve_bundled_examples_dir(app.handle()) {
                let _ = allow_project_scope(app.handle(), &examples_dir);
            }

            let state = app.state::<TrayRuntimeState>();
            state
                .close_to_tray
                .store(initial_close_to_tray, Ordering::Relaxed);

            let ws_game_item =
                MenuItem::with_id(app, "tray_ws_game", "切换至：游戏构建", true, None::<&str>)?;
            let ws_doc_item =
                MenuItem::with_id(app, "tray_ws_doc", "切换至：文档批注", true, None::<&str>)?;
            let ws_novel_item =
                MenuItem::with_id(app, "tray_ws_novel", "切换至：小说创作", true, None::<&str>)?;
            let sep_ws = PredefinedMenuItem::separator(app)?;
            let show_item = MenuItem::with_id(app, "tray_show", "显示主窗口", true, None::<&str>)?;
            let hide_item = MenuItem::with_id(app, "tray_hide", "隐藏到托盘", true, None::<&str>)?;
            let close_to_tray_item = CheckMenuItem::with_id(
                app,
                "tray_toggle_close_to_tray",
                "关闭窗口时最小化到托盘",
                true,
                initial_close_to_tray,
                None::<&str>,
            )?;
            let sep_quit = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "tray_quit", "完全退出", true, None::<&str>)?;

            let tray_menu = Menu::with_items(
                app,
                &[
                    &ws_game_item,
                    &ws_doc_item,
                    &ws_novel_item,
                    &sep_ws,
                    &show_item,
                    &hide_item,
                    &close_to_tray_item,
                    &sep_quit,
                    &quit_item,
                ],
            )?;

            if let Ok(mut guard) = state.tray_toggle_item.lock() {
                *guard = Some(close_to_tray_item);
            }

            let mut tray_builder = TrayIconBuilder::with_id("koka-studio-main-tray")
                .tooltip(concat!(
                    "KOKAStudio v",
                    env!("CARGO_PKG_VERSION_MAJOR"),
                    ".",
                    env!("CARGO_PKG_VERSION_MINOR"),
                    "（点击打开主窗口）"
                ))
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| match event {
                    TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    }
                    | TrayIconEvent::DoubleClick {
                        button: MouseButton::Left,
                        ..
                    } => {
                        show_main_window(tray.app_handle());
                    }
                    _ => {}
                })
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "tray_ws_game" => {
                        show_main_window(app);
                        app.state::<StudioAgentGateway>()
                            .update_context(AgentGatewayContextPatch {
                                active_workspace: Some(WorkspaceId::Game),
                                ..Default::default()
                            });
                        let _ = app.emit("studio-switch-workspace", "game");
                    }
                    "tray_ws_doc" => {
                        show_main_window(app);
                        app.state::<StudioAgentGateway>()
                            .update_context(AgentGatewayContextPatch {
                                active_workspace: Some(WorkspaceId::Doc),
                                ..Default::default()
                            });
                        let _ = app.emit("studio-switch-workspace", "doc");
                    }
                    "tray_ws_novel" => {
                        show_main_window(app);
                        app.state::<StudioAgentGateway>()
                            .update_context(AgentGatewayContextPatch {
                                active_workspace: Some(WorkspaceId::Novel),
                                ..Default::default()
                            });
                        let _ = app.emit("studio-switch-workspace", "novel");
                    }
                    "tray_show" => show_main_window(app),
                    "tray_hide" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.hide();
                            let _ = window.emit("window-hidden-to-tray", ());
                        }
                    }
                    "tray_toggle_close_to_tray" => {
                        let tray_state = app.state::<TrayRuntimeState>();
                        let next = !tray_state.close_to_tray.load(Ordering::Relaxed);
                        tray_state.apply_close_to_tray(next);
                        let _ = persist_close_to_tray_flag(app, next);
                        let _ = app.emit("tray-settings-changed", next);
                    }
                    "tray_quit" => {
                        request_graceful_quit(app);
                    }
                    _ => {}
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _tray = tray_builder.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    let tray_state = window.state::<TrayRuntimeState>();
                    api.prevent_close();
                    if tray_state.close_to_tray.load(Ordering::Relaxed) {
                        let _ = window.hide();
                        let _ = window.emit("window-hidden-to-tray", ());
                    } else {
                        request_graceful_quit(window.app_handle());
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            core_get_studio_settings,
            core_save_studio_settings,
            core_get_storage_paths,
            core_pick_storage_dir,
            core_ensure_and_open_storage_dir,
            core_get_bundled_examples_info,
            core_install_bundled_example,
            core_open_bundled_examples_dir,
            core_run_health_audit,
            core_clean_orphan_assets,
            core_create_studio_backup,
            core_list_studio_backups,
            core_restore_studio_backup,
            core_open_backup_dir,
            core_get_close_to_tray,
            core_set_close_to_tray,
            core_open_in_explorer,
            core_agent_gateway_info,
            core_agent_gateway_sync,
            core_load_ai_settings,
            core_save_ai_settings,
            core_sync_ai_settings_to_all,
            core_ai_list_models,
            core_ai_chat_completion,
            core_ai_chat_stream,
            core_ai_cancel_stream,
            core_request_quit,
            core_quit_app,
            core_pick_ip_workspace_dir,
            core_open_ip_workspace,
            core_get_ip_workspace,
            core_clear_ip_workspace,
            license_get_status,
            license_get_machine_id,
            license_activate,
            license_activate_online,
            license_deactivate,
            game_select_project_dir,
            game_get_last_project_dir,
            game_get_recent_projects,
            game_remove_recent_project,
            game_read_project,
            game_write_project,
            game_save_asset,
            game_resolve_asset_path,
            game_export_files,
            game_save_snapshot,
            game_list_snapshots,
            game_read_snapshot,
            game_pick_markdown_files,
            game_pick_engine_table_file,
            game_read_engine_table_file,
            game_write_engine_table_file,
            game_load_custom_templates,
            game_save_custom_templates,
            game_init_agent_bridge,
            game_write_agent_bridge_state,
            game_poll_agent_bridge_inbox,
            game_complete_agent_bridge_command,
            doc_select_root_dir,
            doc_get_last_root_dir,
            doc_get_recent_roots,
            doc_remove_recent_root,
            doc_list_tree,
            doc_read_file,
            doc_save_file,
            doc_create_file,
            doc_rename_file,
            doc_delete_file,
            doc_save_asset,
            doc_watch_dir,
            doc_unwatch_dir,
            doc_git_status,
            doc_git_log,
            doc_git_commit,
            doc_git_restore_file,
            doc_typst_compile,
            // ── 小说创作工作台（WOC 引擎）────────────────────────────────
            novel_list_entities_summary,
            novel_fast_search,
            novel_engine::update_blur_effect,
            novel_engine::init_blur,
            novel_engine::blur_supported,
            novel_engine::remember_theme,
            novel_engine::create_demo_vault,
            novel_engine::update::latest_release,
            novel_engine::open::open_external,
            novel_engine::vault::vault_probe,
            novel_engine::vault::vault_scan,
            novel_engine::vault::vault_write_texts,
            novel_engine::vault::vault_write_bytes,
            novel_engine::vault::vault_download_image,
            novel_engine::vault::vault_import_file,
            novel_engine::vault::vault_read_bytes,
            novel_engine::vault::vault_move,
            novel_engine::vault::vault_remove,
            novel_engine::vault::vault_mkdir,
            novel_engine::vault::vault_exists,
            novel_engine::vault::vault_trash_batches,
            novel_engine::vault::vault_trash_purge,
            novel_engine::vault::vault_list_assets,
            novel_engine::journal::journal_append,
            novel_engine::journal::journal_tail,
            novel_engine::files::save_text,
            novel_engine::files::save_bytes,
            // ── 本机 Agent HTTP 网关 ──────────────────────────────────────
            novel_engine::agent_http::agent_http_info,
            novel_engine::agent_http::agent_http_respond,
            novel_engine::agent_http::agent_http_set_vault,
            novel_engine::agent_http::agent_http_set_writes,
            // ── 小说助手（SQLite / Keyring / SSE / 沙箱工具）──────────────
            novel_engine::agent::commands::list_conversations,
            novel_engine::agent::commands::find_conversation,
            novel_engine::agent::commands::create_conversation,
            novel_engine::agent::commands::update_conversation,
            novel_engine::agent::commands::delete_conversation,
            novel_engine::agent::commands::touch_conversation,
            novel_engine::agent::commands::fork_conversation,
            novel_engine::agent::commands::load_messages,
            novel_engine::agent::commands::append_message,
            novel_engine::agent::commands::update_message,
            novel_engine::agent::commands::set_active_variant,
            novel_engine::agent::commands::delete_subtree,
            novel_engine::agent::commands::get_draft,
            novel_engine::agent::commands::save_draft,
            novel_engine::agent::commands::clear_draft_title,
            novel_engine::agent::commands::list_drafts,
            novel_engine::agent::commands::list_presets,
            novel_engine::agent::commands::save_preset,
            novel_engine::agent::commands::delete_preset,
            novel_engine::agent::commands::get_conversation_presets,
            novel_engine::agent::commands::set_conversation_presets,
            novel_engine::agent::commands::get_compaction,
            novel_engine::agent::commands::save_compaction,
            novel_engine::agent::commands::delete_compaction,
            novel_engine::agent::commands::get_settings,
            novel_engine::agent::commands::save_settings,
            novel_engine::agent::commands::search_conversations,
            novel_engine::agent::commands::export_backup_to,
            novel_engine::agent::commands::import_backup_from,
            novel_engine::agent::commands::import_chatbox_from,
            novel_engine::agent::commands::run_tool,
            novel_engine::agent::commands::audit_tool_call,
            novel_engine::agent::tools::workspace_info,
            novel_engine::agent::commands::read_text_file,
            novel_engine::agent::commands::read_image_file,
            novel_engine::agent::commands::write_text_file,
            novel_engine::agent::commands::app_info,
            novel_engine::agent::net::chat_stream,
            novel_engine::agent::net::cancel_stream,
            novel_engine::agent::net::http_get,
            novel_engine::agent::secrets::save_api_key,
            novel_engine::agent::secrets::load_api_key,
            novel_engine::agent::secrets::clear_api_key,
            novel_engine::agent::secrets::api_key_hint
        ])
        .run(tauri::generate_context!())
        .expect("error while running KOKAStudio application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolve_effective_ai_settings_supports_nested_and_flat_payloads() {
        let nested = AiSettings {
            preset_id: "deepseek".to_string(),
            base_url: "https://api.deepseek.com/v1".to_string(),
            api_key: "sk-1".to_string(),
            model: "deepseek-chat".to_string(),
            temperature: 0.5,
        };
        let r1 = resolve_effective_ai_settings(Some(nested.clone()), None, None, None, None);
        assert_eq!(r1, nested);

        let r2 = resolve_effective_ai_settings(
            None,
            Some("http://127.0.0.1:11434/v1".to_string()),
            Some(String::new()),
            Some("qwen2.5:14b".to_string()),
            Some(0.2),
        );
        assert_eq!(r2.base_url, "http://127.0.0.1:11434/v1");
        assert_eq!(r2.model, "qwen2.5:14b");
        assert!((r2.temperature - 0.2).abs() < f32::EPSILON);
    }

    #[test]
    fn resolve_novel_vault_read_dir_allows_authorized_and_existing_local_dirs() {
        let dir = std::env::temp_dir().join(format!(
            "koka_tauri_novel_read_test_{}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        let auth = AuthorizedDirs::default();

        // 未登记到 AuthorizedDirs 但本地合法存在的目录可只读访问
        let local_ok = resolve_novel_vault_read_dir(&auth, dir.to_str().unwrap()).unwrap();
        assert!(local_ok.is_dir());

        // 已登记到 AuthorizedDirs 的目录直接放行
        auth.authorize(&dir);
        let auth_ok = resolve_novel_vault_read_dir(&auth, dir.to_str().unwrap()).unwrap();
        assert!(auth_ok.is_dir());

        // 含 .. 路径组件应被拒绝
        let bad_rel = format!("{}/../escape", dir.display());
        assert!(resolve_novel_vault_read_dir(&auth, &bad_rel).is_err());

        // 空路径或不存在目录应被拒绝
        assert!(resolve_novel_vault_read_dir(&auth, "   ").is_err());
        assert!(resolve_novel_vault_read_dir(
            &auth,
            dir.join("not_exists_dir").to_str().unwrap()
        )
        .is_err());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn install_example_from_source_copies_reuses_and_resets_cleanly() {
        let base = std::env::temp_dir().join(format!(
            "koka_tauri_bundled_example_test_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&base);
        let src = base.join("src_example");
        let dst = base.join("dst_example");
        fs::create_dir_all(src.join(".ocstudio")).unwrap();
        fs::write(src.join("guide.md"), "origin").unwrap();
        fs::write(src.join(".ocstudio").join("tags.json"), "{\"version\":1}").unwrap();

        let first = install_example_from_source(&src, &dst, false).unwrap();
        assert!(first);
        assert_eq!(fs::read_to_string(dst.join("guide.md")).unwrap(), "origin");
        assert!(dst.join(".ocstudio").join("tags.json").is_file());

        // 用户修改本地副本后，非重置加载应完整保留修改
        fs::write(dst.join("guide.md"), "user-edited").unwrap();
        let second = install_example_from_source(&src, &dst, false).unwrap();
        assert!(!second);
        assert_eq!(
            fs::read_to_string(dst.join("guide.md")).unwrap(),
            "user-edited"
        );

        // 显式强制重置时恢复为随包母版内容
        let reset = install_example_from_source(&src, &dst, true).unwrap();
        assert!(reset);
        assert_eq!(fs::read_to_string(dst.join("guide.md")).unwrap(), "origin");

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn resolve_storage_paths_supports_default_root_and_per_workspace_overrides() {
        let default_root = PathBuf::from("C:\\Users\\koka\\Documents\\KOKAStudio");
        let defaults =
            resolve_storage_paths_with_default(default_root.clone(), &StudioShellSettings::default());
        assert!(!defaults.is_custom_root);
        assert!(!defaults.is_custom_game);
        assert!(!defaults.is_custom_doc);
        assert!(!defaults.is_custom_novel);
        assert!(defaults.game_dir.ends_with("游戏构建"));
        assert!(defaults.doc_dir.ends_with("文档批注"));
        assert!(defaults.novel_dir.ends_with("小说创作"));

        let custom = StudioShellSettings {
            storage_root_dir: Some("D:\\MyWorkspace".to_string()),
            doc_storage_dir: Some("E:\\DocsOnly".to_string()),
            ..Default::default()
        };
        let resolved = resolve_storage_paths_with_default(default_root, &custom);
        assert!(resolved.is_custom_root);
        assert!(!resolved.is_custom_game);
        assert!(resolved.is_custom_doc);
        assert!(!resolved.is_custom_novel);
        assert!(resolved.storage_root_dir.contains("MyWorkspace"));
        assert!(resolved.game_dir.contains("MyWorkspace"));
        assert!(resolved.doc_dir.contains("DocsOnly"));
        assert!(resolved.novel_dir.contains("MyWorkspace"));
    }
}
