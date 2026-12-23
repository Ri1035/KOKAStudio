import { tauriReadClipboard } from '@/lib/tauri-clipboard'

/** 读剪贴板：Tauri 桌面剪贴板 → Web Clipboard API → window.prompt 兜底 */
export async function readClipboardText(): Promise<string | null> {
  try {
    const value = await tauriReadClipboard()
    if (value) return value
  } catch { /* fallback below */ }

  try {
    const text = window.prompt('Paste text here')
    if (text != null) return text
  } catch { /* ignore */ }
  return null
}

/** 编辑器可能已被销毁，取 DOM 时兜底不抛 */
export function safeGetEditorDom(
  editor: { view?: { dom?: HTMLElement } | null; isDestroyed?: boolean } | null,
): HTMLElement | undefined {
  if (!editor) return undefined
  try {
    return editor.view?.dom ?? undefined
  } catch {
    return undefined
  }
}
