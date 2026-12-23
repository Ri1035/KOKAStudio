/**
 * 写作进度的落盘。
 *
 * - 桌面 / Tauri：`.ocstudio/writing-progress.json`（随库走）
 * - 浏览器预览：localStorage（只让界面可演示，不参与桌面备份）
 */
import { isVaultSupported, vaultFs } from '@/lib/vault/vault-fs'
import { getVaultSession } from '@/lib/vault/vault-session'
import {
  EMPTY_WRITING_PROGRESS,
  normalizeProgress,
  type WritingProgressData,
} from './progress'

export const WRITING_PROGRESS_REL_PATH = '.ocstudio/writing-progress.json'
const LS_KEY = 'oc-writing-progress-v1'

/**
 * 「进度文件被别处整体替换」的通知（导入备份时）。
 * 小说页的进度 hook 常驻挂载，手里握着替换前的内存数据；不通知它重读，
 * 下一次观察就会把刚恢复的进度用旧数据覆盖回去。
 */
let replacedRevision = 0
const replacedListeners = new Set<() => void>()

export function notifyWritingProgressReplaced(): void {
  replacedRevision += 1
  for (const listener of replacedListeners) listener()
}

export function subscribeWritingProgressReplaced(listener: () => void): () => void {
  replacedListeners.add(listener)
  return () => {
    replacedListeners.delete(listener)
  }
}

export function writingProgressRevision(): number {
  return replacedRevision
}

function serialize(data: WritingProgressData): string {
  return `${JSON.stringify(data, null, 2)}\n`
}

function root(): string | null {
  return getVaultSession()?.root ?? null
}

export async function loadWritingProgress(): Promise<WritingProgressData> {
  const path = root()
  try {
    if (path) {
      if (!(await vaultFs.exists(path, WRITING_PROGRESS_REL_PATH))) {
        return EMPTY_WRITING_PROGRESS
      }
      const bytes = await vaultFs.readBytes(path, WRITING_PROGRESS_REL_PATH)
      const raw = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes))) as unknown
      return normalizeProgress(raw)
    }
    if (isVaultSupported()) {
      // 桌面版会话还没就绪：不要退回 localStorage，否则两套数据会混在一起。
      return EMPTY_WRITING_PROGRESS
    }
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem(LS_KEY)
      if (raw === null) return EMPTY_WRITING_PROGRESS
      return normalizeProgress(JSON.parse(raw) as unknown)
    }
  } catch (error) {
    console.warn('[writing-progress] 读取失败，按空进度处理', error)
  }
  return EMPTY_WRITING_PROGRESS
}

export async function saveWritingProgress(data: WritingProgressData): Promise<void> {
  const path = root()
  if (path) {
    try {
      await vaultFs.mkdir(path, '.ocstudio')
    } catch {
      // 目录已存在
    }
    const results = await vaultFs.writeTexts(path, [
      { relPath: WRITING_PROGRESS_REL_PATH, content: serialize(data) },
    ])
    const failed = results.find((result) => !result.ok)
    if (failed !== undefined) throw new Error(failed.error ?? '写入写作进度失败')
    return
  }
  if (isVaultSupported()) throw new Error('笔记库还没准备好，稍后再试')
  if (typeof window !== 'undefined') localStorage.setItem(LS_KEY, serialize(data))
}