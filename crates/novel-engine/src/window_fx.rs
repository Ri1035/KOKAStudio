//! 窗口体验兼容层、示例笔记库准备与 WebView2 加速键控制。
//!
//! 在 KOKAStudio 宿主架构中，主窗口底色与可见性由顶层外壳和全局主题系统统一管理，
//! 因此 `blur_supported` / `init_blur` / `update_blur_effect` 保持安全无副作用的兼容语义，
//! 避免在跨工作台切换时篡改主窗口底色或破坏非小说页渲染；`remember_theme` 仍安全记录
//! 小说工作台的亮暗偏好字节。

use std::path::Path;

/// 示例笔记库目录名。
pub const DEMO_VAULT_DIR_NAME: &str = "KOKAStudio 小说示例";

/// 小说工作台亮暗主题偏好文件（保存在 `app_config_dir()` 中）。
const THEME_FILE: &str = "novel-theme";

/// 查询窗口原生模糊能力。
///
/// KOKAStudio 主窗口底色由顶层外壳统一管理，返回 `false` 防止小说工作台启用透明
/// `tauri-mica` 类导致主窗口底色穿透或破坏其他工作台主题。
#[tauri::command]
pub fn blur_supported() -> bool {
    false
}

/// 窗口模糊初始化（安全无副作用兼容命令）。
#[tauri::command]
pub fn init_blur(_window: tauri::WebviewWindow, _enabled: bool, _is_dark: bool) -> bool {
    false
}

/// 更新窗口模糊效果（安全无副作用兼容命令）。
#[tauri::command]
pub fn update_blur_effect(_window: tauri::WebviewWindow, _enabled: bool, _is_dark: bool) -> bool {
    false
}

/// 记录小说工作台亮暗主题偏好，供兼容调用（不改写主窗口底色）。
#[tauri::command]
pub fn remember_theme(app: tauri::AppHandle, is_dark: bool) -> Result<(), String> {
    use std::fs;
    use tauri::Manager;

    let dir = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    fs::write(dir.join(THEME_FILE), [u8::from(is_dark)]).map_err(|error| error.to_string())
}

/// 读取已记录的小说工作台亮暗偏好。
pub fn remembered_dark_theme(app: &tauri::AppHandle) -> bool {
    use std::fs;
    use tauri::Manager;

    app.path()
        .app_config_dir()
        .ok()
        .and_then(|dir| fs::read(dir.join(THEME_FILE)).ok())
        .and_then(|bytes| bytes.first().copied())
        .map(|byte| byte == 1)
        .unwrap_or(false)
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct DemoVault {
    pub path: String,
    /// 空文件夹（或刚创建）：调用方需要往里装示例内容
    pub fresh: bool,
}

pub fn prepare_demo_vault(dir: &Path) -> Result<DemoVault, String> {
    match std::fs::read_dir(dir) {
        Ok(mut entries) => Ok(DemoVault {
            path: dir.to_string_lossy().to_string(),
            fresh: entries.next().is_none(),
        }),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            std::fs::create_dir_all(dir).map_err(|error| error.to_string())?;
            Ok(DemoVault {
                path: dir.to_string_lossy().to_string(),
                fresh: true,
            })
        }
        Err(error) => Err(error.to_string()),
    }
}

/// 优先创建在用户配置的小说创作默认存储目录（或 `<系统文档>\KOKAStudio\小说创作`）下的
/// `KOKAStudio 小说示例` 中，避免污染程序安装目录。已有内容就直接打开复用。
#[tauri::command]
pub fn create_demo_vault(app: tauri::AppHandle) -> Result<DemoVault, String> {
    use std::path::PathBuf;
    use tauri::Manager;

    let configured_novel_dir = app
        .path()
        .app_config_dir()
        .ok()
        .and_then(|cfg| std::fs::read_to_string(cfg.join("studio_settings.json")).ok())
        .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
        .and_then(|val| {
            let direct = val
                .get("novelStorageDir")
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(PathBuf::from);
            if direct.is_some() {
                return direct;
            }
            val.get("storageRootDir")
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(|root| PathBuf::from(root).join("小说创作"))
        });

    let base_dir = if let Some(dir) = configured_novel_dir {
        dir
    } else if let Ok(docs) = app.path().document_dir() {
        docs.join("KOKAStudio").join("小说创作")
    } else {
        app.path()
            .app_data_dir()
            .map_err(|error| error.to_string())?
            .join("小说创作")
    };

    let target_dir = base_dir.join(DEMO_VAULT_DIR_NAME);
    let prepared = prepare_demo_vault(&target_dir)?;
    let _ = app
        .asset_protocol_scope()
        .allow_directory(&target_dir, true);
    Ok(prepared)
}

/// 关闭 WebView2 的浏览器加速键（仅 Windows：禁用 F5 / Ctrl+R / Ctrl+P 等冗余快捷键）。
///
/// 通过官方 `ICoreWebView2Settings3::SetAreBrowserAcceleratorKeysEnabled(false)` 关闭，
/// 防止桌面端意外触发刷新、打印预览或浏览历史跳转，惠及全部工作台。
#[cfg(target_os = "windows")]
pub fn disable_browser_accelerator_keys(window: &tauri::WebviewWindow) {
    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings3;
    use windows_core::Interface;

    let _ = window.with_webview(|webview| {
        // SAFETY: WebView2 的 COM 方法需要 unsafe；此处仅修改设置项，不转移对象所有权。
        unsafe {
            let Ok(core) = webview.controller().CoreWebView2() else {
                return;
            };
            let Ok(settings) = core.Settings() else {
                return;
            };
            let Ok(settings3) = settings.cast::<ICoreWebView2Settings3>() else {
                return;
            };
            let _ = settings3.SetAreBrowserAcceleratorKeysEnabled(false);
        }
    });
}

/// 非 Windows 平台占位空操作，便于宿主跨平台无条件调用。
#[cfg(not(target_os = "windows"))]
pub fn disable_browser_accelerator_keys(_window: &tauri::WebviewWindow) {}

#[cfg(test)]
mod demo_vault_tests {
    use super::{prepare_demo_vault, DEMO_VAULT_DIR_NAME};

    fn temp_dir(name: &str) -> std::path::PathBuf {
        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .expect("系统时间异常")
            .as_nanos();
        std::env::temp_dir().join(format!("oc-studio-{name}-{}-{nonce}", std::process::id()))
    }

    #[test]
    fn prepares_fresh_directory_and_reuses_existing_content() {
        let root = temp_dir("demo");
        let dir = root.join(DEMO_VAULT_DIR_NAME);
        let first = prepare_demo_vault(&dir).expect("创建示例目录");
        assert!(first.fresh);
        assert!(dir.is_dir());

        std::fs::write(dir.join("小说.md"), "已有内容").expect("写入测试文件");
        let second = prepare_demo_vault(&dir).expect("复用示例目录");
        assert!(!second.fresh);
        assert_eq!(second.path, dir.to_string_lossy());
        std::fs::remove_dir_all(root).expect("清理测试目录");
    }

    #[test]
    fn reports_unusable_primary_path_for_fallback() {
        let root = temp_dir("demo-file");
        std::fs::create_dir_all(&root).expect("创建测试根目录");
        let file = root.join("not-a-directory");
        std::fs::write(&file, "blocked").expect("写入冲突文件");
        assert!(prepare_demo_vault(&file).is_err());
        std::fs::remove_dir_all(root).expect("清理测试目录");
    }
}
