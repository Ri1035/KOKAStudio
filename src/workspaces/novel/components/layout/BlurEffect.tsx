'use client'

import { useEffect } from 'react'
import { readBlurPreference } from '@/lib/blur-preference'
import { isNovelWorkspaceActive } from '@/lib/studio-bridge'
import { getNovelThemeRoot, isNovelDarkActive } from '@/lib/theme/root'

/**
 * 窗口模糊（仅在桌面端且当前激活工作台为小说时探测，状态仅写入 `.ws-novel`）。
 */
export function BlurEffect() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return
    const init = async () => {
      if (!isNovelWorkspaceActive()) return
      try {
        const { invoke } = await import('@tauri-apps/api/core')
        const supported = await invoke<boolean>('blur_supported').catch(() => false)
        if (!supported) return
        const root = getNovelThemeRoot()
        if (!root) return
        const enabled = readBlurPreference() && !root.classList.contains('oc-background')
        const isDark = isNovelDarkActive()
        invoke<boolean>('init_blur', { enabled, isDark })
          .then((applied) => {
            root.classList.toggle('tauri-mica', applied)
          })
          .catch(() => {})
      } catch { /* 非 Tauri 环境或宿主未注册模糊命令时静默跳过 */ }
    }
    const run = () => { void init() }
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(run)
    } else {
      window.setTimeout(run, 1)
    }
  }, [])

  return null
}
