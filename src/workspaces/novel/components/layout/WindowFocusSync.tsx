'use client'

import { useEffect } from 'react'
import { isTauri } from '@/lib/env'
import { getNovelThemeRoot } from '@/lib/theme/root'

/**
 * 窗口焦点同步：将失焦状态写入 `.ws-novel[data-window-inactive]`，不污染全局 `<html>`。
 */
export function WindowFocusSync() {
  useEffect(() => {
    const setInactive = (inactive: boolean): void => {
      const target = getNovelThemeRoot()
      if (!target) return
      if (inactive) target.dataset.windowInactive = 'true'
      else delete target.dataset.windowInactive
    }

    if (isTauri()) {
      setInactive(!document.hasFocus())
      let unlisten: (() => void) | undefined
      let cancelled = false
      void import('@tauri-apps/api/window')
        .then(({ getCurrentWindow }) =>
          getCurrentWindow().onFocusChanged(({ payload }) => setInactive(!payload)),
        )
        .then((fn) => {
          if (cancelled) fn()
          else unlisten = fn
        })
        .catch(() => {})
      return () => {
        cancelled = true
        unlisten?.()
      }
    }

    const onFocus = (): void => setInactive(false)
    const onBlur = (): void => setInactive(true)
    setInactive(!document.hasFocus())
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  return null
}
