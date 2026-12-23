'use client'

import { useSyncExternalStore } from 'react'
import { getNovelThemeRoot, isNovelDarkActive } from './theme/root'

/**
 * 当前小说工作台是否暗色主题。
 * 优先监听 `.ws-novel` 容器的 `class` / `data-theme`，同时兼容全局 `<html>` 变化。
 */
function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange)
  const novelRoot = getNovelThemeRoot()
  if (novelRoot) {
    observer.observe(novelRoot, { attributes: true, attributeFilter: ['class', 'data-theme'] })
  }
  if (novelRoot !== document.documentElement) {
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] })
  }
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  media.addEventListener('change', onChange)
  return () => {
    observer.disconnect()
    media.removeEventListener('change', onChange)
  }
}

function getSnapshot(): boolean {
  return isNovelDarkActive()
}

function getServerSnapshot(): boolean {
  return false
}

export function useIsDarkTheme(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
