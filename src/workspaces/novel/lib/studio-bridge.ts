import { useStudioStore } from '@studio/shared/shell/studioStore'

/**
 * 当前是否处于「小说创作」工作台激活态且未被三合一外壳弹窗遮挡。
 * 仅在返回 true 时放行 WOC 全局快捷键与右键拦截，避免串键或误拦其他工作台。
 */
export function isNovelInteractionActive(): boolean {
  const state = useStudioStore.getState()
  return (
    state.activeWorkspace === 'novel' &&
    !state.switcherOpen &&
    !state.studioSettingsOpen
  )
}

export function isNovelWorkspaceActive(): boolean {
  return useStudioStore.getState().activeWorkspace === 'novel'
}
