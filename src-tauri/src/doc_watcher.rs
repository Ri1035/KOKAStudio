use doc_engine::is_supported_doc_extension;
use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::collections::BTreeSet;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use studio_protocol::DocFsChangedEvent;
use tauri::{AppHandle, Emitter};

/// 文档根目录外部文件变更聚合事件名称。
pub const DOC_FS_CHANGED_EVENT: &str = "doc-fs-changed";
const DEBOUNCE_WINDOW: Duration = Duration::from_millis(150);
const MAX_DEBOUNCE_WAIT: Duration = Duration::from_millis(600);

const IGNORED_WATCH_SEGMENTS: &[&str] = &[
    ".git",
    "node_modules",
    ".snapshots",
    "target",
    "dist",
    ".agent_bridge",
];

struct ActiveDocWatcher {
    _watcher: RecommendedWatcher,
    cancelled: Arc<AtomicBool>,
}

impl Drop for ActiveDocWatcher {
    fn drop(&mut self) {
        self.cancelled.store(true, Ordering::Relaxed);
    }
}

/// 文档批注工作台实时目录监听托管状态。
#[derive(Default)]
pub struct DocWatcherState {
    active: Mutex<Option<ActiveDocWatcher>>,
}

fn strip_verbatim(path: &Path) -> PathBuf {
    let raw = path.to_string_lossy();
    if let Some(rest) = raw.strip_prefix(r"\\?\UNC\") {
        PathBuf::from(format!(r"\\{rest}"))
    } else if let Some(rest) = raw.strip_prefix(r"\\?\") {
        PathBuf::from(rest)
    } else {
        path.to_path_buf()
    }
}

/// 过滤监听事件路径：
/// - 剥离文档根目录前缀为正斜杠相对路径；
/// - 忽略 `.git/`、`node_modules/`、`.snapshots/`、`target/`、`dist/` 及隐藏文件/目录（含原子写入 `.tmp`）；
/// - 仅保留 `.md` / `.markdown` / `.typ` 文档变更。
pub fn filter_watched_doc_rel_path(
    root: &Path,
    canon_root: &Path,
    event_path: &Path,
) -> Option<String> {
    let clean_event = strip_verbatim(event_path);
    let clean_canon = strip_verbatim(canon_root);
    let clean_root = strip_verbatim(root);

    let rel = event_path
        .strip_prefix(canon_root)
        .or_else(|_| event_path.strip_prefix(root))
        .or_else(|_| clean_event.strip_prefix(&clean_canon))
        .or_else(|_| clean_event.strip_prefix(&clean_root))
        .ok()?;

    let mut segments: Vec<String> = Vec::new();
    for comp in rel.components() {
        match comp {
            Component::Normal(part) => {
                let s = part.to_str()?;
                if s.starts_with('.') {
                    return None;
                }
                let lower = s.to_ascii_lowercase();
                if IGNORED_WATCH_SEGMENTS.contains(&lower.as_str()) {
                    return None;
                }
                segments.push(s.to_string());
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => return None,
        }
    }

    if segments.is_empty() {
        return None;
    }

    let ext = Path::new(segments.last()?)
        .extension()
        .and_then(|s| s.to_str())?;
    if !is_supported_doc_extension(ext) {
        return None;
    }

    Some(segments.join("/"))
}

fn collect_watched_doc_paths(
    root: &Path,
    canon_root: &Path,
    paths: &[PathBuf],
    pending: &mut BTreeSet<String>,
) {
    for path in paths {
        if let Some(rel) = filter_watched_doc_rel_path(root, canon_root, path) {
            pending.insert(rel);
        }
    }
}

impl DocWatcherState {
    /// 启动或切换文档根目录监听（自动释放旧 watcher，带 150ms 去抖聚合）。
    pub fn watch(
        &self,
        app: AppHandle,
        root: PathBuf,
        root_dir_label: String,
    ) -> Result<(), String> {
        if !root.is_dir() {
            return Err(format!("文档根目录不存在: {}", root.display()));
        }
        let canon_root = root.canonicalize().unwrap_or_else(|_| root.clone());

        let mut guard = self
            .active
            .lock()
            .map_err(|_| "文档目录监听状态锁异常".to_string())?;
        // 切换或重绑目录前先释放旧 watcher
        *guard = None;

        let (event_tx, event_rx) = mpsc::channel::<Vec<PathBuf>>();
        let cancelled = Arc::new(AtomicBool::new(false));
        let worker_cancelled = Arc::clone(&cancelled);

        let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
            if let Ok(event) = res {
                if matches!(event.kind, EventKind::Access(_)) {
                    return;
                }
                if !event.paths.is_empty() {
                    let _ = event_tx.send(event.paths);
                }
            }
        })
        .map_err(|e| format!("初始化文档目录监听器失败: {e}"))?;

        watcher
            .watch(&canon_root, RecursiveMode::Recursive)
            .map_err(|e| format!("启动文档目录监听失败 ({}): {e}", root.display()))?;

        let worker_root = root;
        let worker_canon = canon_root;
        std::thread::Builder::new()
            .name("koka-doc-fs-watcher".to_string())
            .spawn(move || {
                let mut pending: BTreeSet<String> = BTreeSet::new();
                let mut batch_started_at: Option<Instant> = None;

                loop {
                    if worker_cancelled.load(Ordering::Relaxed) {
                        break;
                    }
                    if pending.is_empty() {
                        match event_rx.recv() {
                            Ok(paths) => {
                                collect_watched_doc_paths(
                                    &worker_root,
                                    &worker_canon,
                                    &paths,
                                    &mut pending,
                                );
                                if !pending.is_empty() {
                                    batch_started_at = Some(Instant::now());
                                }
                            }
                            Err(_) => break,
                        }
                    } else {
                        let should_flush_now = batch_started_at
                            .is_some_and(|started| started.elapsed() >= MAX_DEBOUNCE_WAIT);
                        if should_flush_now {
                            if !worker_cancelled.load(Ordering::Relaxed) {
                                let changed_paths: Vec<String> =
                                    std::mem::take(&mut pending).into_iter().collect();
                                batch_started_at = None;
                                let _ = app.emit(
                                    DOC_FS_CHANGED_EVENT,
                                    DocFsChangedEvent {
                                        root_dir: root_dir_label.clone(),
                                        changed_paths,
                                    },
                                );
                            }
                            continue;
                        }

                        match event_rx.recv_timeout(DEBOUNCE_WINDOW) {
                            Ok(paths) => {
                                collect_watched_doc_paths(
                                    &worker_root,
                                    &worker_canon,
                                    &paths,
                                    &mut pending,
                                );
                            }
                            Err(RecvTimeoutError::Timeout) => {
                                if !worker_cancelled.load(Ordering::Relaxed) && !pending.is_empty()
                                {
                                    let changed_paths: Vec<String> =
                                        std::mem::take(&mut pending).into_iter().collect();
                                    batch_started_at = None;
                                    let _ = app.emit(
                                        DOC_FS_CHANGED_EVENT,
                                        DocFsChangedEvent {
                                            root_dir: root_dir_label.clone(),
                                            changed_paths,
                                        },
                                    );
                                }
                            }
                            Err(RecvTimeoutError::Disconnected) => break,
                        }
                    }
                }
            })
            .map_err(|e| format!("启动文档监听去抖线程失败: {e}"))?;

        *guard = Some(ActiveDocWatcher {
            _watcher: watcher,
            cancelled,
        });
        Ok(())
    }

    /// 停止当前文档目录监听并释放系统监听句柄。
    pub fn unwatch(&self) -> Result<(), String> {
        let mut guard = self
            .active
            .lock()
            .map_err(|_| "文档目录监听状态锁异常".to_string())?;
        *guard = None;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filter_watched_doc_paths_excludes_git_hidden_and_non_doc_files() {
        let root = Path::new(r"C:\workspace\docs");
        let canon = Path::new(r"\\?\C:\workspace\docs");

        assert_eq!(
            filter_watched_doc_rel_path(root, canon, Path::new(r"\\?\C:\workspace\docs\ch1.md")),
            Some("ch1.md".to_string())
        );
        assert_eq!(
            filter_watched_doc_rel_path(
                root,
                canon,
                Path::new(r"C:\workspace\docs\nested\paper.typ")
            ),
            Some("nested/paper.typ".to_string())
        );
        assert_eq!(
            filter_watched_doc_rel_path(
                root,
                canon,
                Path::new(r"C:\workspace\docs\sub\guide.MARKDOWN")
            ),
            Some("sub/guide.MARKDOWN".to_string())
        );

        // .git、node_modules、隐藏临时文件与非文档后缀必须过滤
        assert_eq!(
            filter_watched_doc_rel_path(root, canon, Path::new(r"C:\workspace\docs\.git\HEAD.md")),
            None
        );
        assert_eq!(
            filter_watched_doc_rel_path(
                root,
                canon,
                Path::new(r"C:\workspace\docs\node_modules\a\README.md")
            ),
            None
        );
        assert_eq!(
            filter_watched_doc_rel_path(
                root,
                canon,
                Path::new(r"C:\workspace\docs\.ch1.md.17000.0.tmp")
            ),
            None
        );
        assert_eq!(
            filter_watched_doc_rel_path(
                root,
                canon,
                Path::new(r"C:\workspace\docs\assets\abc12345-pic.png")
            ),
            None
        );
    }
}
