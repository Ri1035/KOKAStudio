use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use std::collections::HashMap;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use studio_core::fs_guard::{resolve_safe_relative, unix_ms_now};
use studio_protocol::DocTypstCompileResult;

use crate::fs_ops::{metadata_mtime_ms, normalize_rel_path};
use crate::new_hidden_command;

const MAX_TYPST_CACHE_ENTRIES: usize = 32;
static TYPST_TMP_SEQ: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Clone)]
struct TypstCacheEntry {
    mtime_ms: u64,
    size_bytes: u64,
    pdf_base64: String,
}

/// 基于文件路径与 `(mtime_ms, size_bytes)` 的 Typst PDF 编译内存缓存。
#[derive(Debug, Clone, Default)]
pub struct TypstCache {
    entries: Arc<Mutex<HashMap<PathBuf, TypstCacheEntry>>>,
}

impl TypstCache {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn get(&self, key: &Path, mtime_ms: u64, size_bytes: u64) -> Option<String> {
        let guard = self.entries.lock().ok()?;
        let entry = guard.get(key)?;
        if entry.mtime_ms == mtime_ms && entry.size_bytes == size_bytes {
            Some(entry.pdf_base64.clone())
        } else {
            None
        }
    }

    pub fn insert(&self, key: PathBuf, mtime_ms: u64, size_bytes: u64, pdf_base64: String) {
        if let Ok(mut guard) = self.entries.lock() {
            if guard.len() >= MAX_TYPST_CACHE_ENTRIES && !guard.contains_key(&key) {
                guard.clear();
            }
            guard.insert(
                key,
                TypstCacheEntry {
                    mtime_ms,
                    size_bytes,
                    pdf_base64,
                },
            );
        }
    }

    pub fn invalidate(&self, key: &Path) {
        if let Ok(mut guard) = self.entries.lock() {
            guard.remove(key);
        }
    }

    pub fn clear(&self) {
        if let Ok(mut guard) = self.entries.lock() {
            guard.clear();
        }
    }
}

struct TempPdfCleanup(PathBuf);

impl Drop for TempPdfCleanup {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

/// 按需编译 `.typ` 文件为 PDF（Base64），优先命中 `TypstCache` 的精确 `mtime` 缓存。
pub fn compile_typst_file(
    root: &Path,
    rel_path: &str,
    cache: &TypstCache,
) -> DocTypstCompileResult {
    let normalized = match normalize_rel_path(rel_path) {
        Ok(v) => v,
        Err(e) => {
            return DocTypstCompileResult {
                ok: false,
                typst_available: true,
                pdf_base64: None,
                error: Some(e),
                cached: false,
            };
        }
    };

    let target = match resolve_safe_relative(root, &normalized) {
        Ok(p) => p,
        Err(e) => {
            return DocTypstCompileResult {
                ok: false,
                typst_available: true,
                pdf_base64: None,
                error: Some(e),
                cached: false,
            };
        }
    };

    let is_typ = target
        .extension()
        .and_then(|s| s.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("typ"));
    if !is_typ {
        return DocTypstCompileResult {
            ok: false,
            typst_available: true,
            pdf_base64: None,
            error: Some(format!("仅支持编译 .typ 文档: {normalized}")),
            cached: false,
        };
    }

    let meta = match fs::metadata(&target) {
        Ok(m) if m.is_file() => m,
        Ok(_) => {
            return DocTypstCompileResult {
                ok: false,
                typst_available: true,
                pdf_base64: None,
                error: Some(format!("目标路径不是有效文件: {normalized}")),
                cached: false,
            };
        }
        Err(e) => {
            return DocTypstCompileResult {
                ok: false,
                typst_available: true,
                pdf_base64: None,
                error: Some(format!("无法访问 Typst 文件 ({normalized}): {e}")),
                cached: false,
            };
        }
    };

    let mtime_ms = metadata_mtime_ms(&meta);
    let size_bytes = meta.len();
    let cache_key = target.canonicalize().unwrap_or_else(|_| target.clone());

    if let Some(pdf_base64) = cache.get(&cache_key, mtime_ms, size_bytes) {
        return DocTypstCompileResult {
            ok: true,
            typst_available: true,
            pdf_base64: Some(pdf_base64),
            error: None,
            cached: true,
        };
    }

    let tmp_pdf = std::env::temp_dir().join(format!(
        "koka_doc_typst_{}_{}_{}.pdf",
        std::process::id(),
        unix_ms_now(),
        TYPST_TMP_SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    let _cleanup = TempPdfCleanup(tmp_pdf.clone());

    let output = match new_hidden_command("typst")
        .arg("compile")
        .arg("--root")
        .arg(root)
        .arg(&target)
        .arg(&tmp_pdf)
        .current_dir(root)
        .output()
    {
        Ok(out) => out,
        Err(e) if e.kind() == ErrorKind::NotFound => {
            return DocTypstCompileResult {
                ok: false,
                typst_available: false,
                pdf_base64: None,
                error: Some(
                    "未检测到 Typst CLI。请先安装 Typst 后重试（Windows 可执行 `winget install --id Typst.Typst` 或 `cargo install typst-cli`，安装完成后重启 KOKAStudio）。"
                        .to_string(),
                ),
                cached: false,
            };
        }
        Err(e) => {
            return DocTypstCompileResult {
                ok: false,
                typst_available: false,
                pdf_base64: None,
                error: Some(format!("启动 Typst 编译器失败: {e}")),
                cached: false,
            };
        }
    };

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let detail = if !stderr.is_empty() {
            stderr
        } else if !stdout.is_empty() {
            stdout
        } else {
            "Typst 编译失败（未返回具体错误输出）".to_string()
        };
        return DocTypstCompileResult {
            ok: false,
            typst_available: true,
            pdf_base64: None,
            error: Some(detail),
            cached: false,
        };
    }

    let pdf_bytes = match fs::read(&tmp_pdf) {
        Ok(bytes) => bytes,
        Err(e) => {
            return DocTypstCompileResult {
                ok: false,
                typst_available: true,
                pdf_base64: None,
                error: Some(format!("读取编译生成的 PDF 失败: {e}")),
                cached: false,
            };
        }
    };

    let pdf_base64 = BASE64_STANDARD.encode(&pdf_bytes);
    cache.insert(cache_key, mtime_ms, size_bytes, pdf_base64.clone());

    DocTypstCompileResult {
        ok: true,
        typst_available: true,
        pdf_base64: Some(pdf_base64),
        error: None,
        cached: false,
    }
}
