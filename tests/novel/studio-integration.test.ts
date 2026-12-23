import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useStudioStore } from '@studio/shared/shell/studioStore'
import clientDynamic from '@/lib/client-dynamic'
import { isNovelInteractionActive, isNovelWorkspaceActive } from '@/lib/studio-bridge'
import { applyThemePreset } from '@/lib/theme/apply'
import { applyAppBackground } from '@/lib/theme/background'
import { getNovelThemeRoot, isNovelDarkActive } from '@/lib/theme/root'
import { NativeMenuBlocker } from '@/components/shared/NativeMenuBlocker'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let container: HTMLDivElement | null = null

beforeEach(() => {
  useStudioStore.setState({
    activeWorkspace: 'game',
    switcherOpen: false,
    studioSettingsOpen: false,
  })
  document.documentElement.removeAttribute('data-palette')
  document.documentElement.removeAttribute('data-preset')
  document.documentElement.classList.remove('oc-background')
  document.documentElement.style.removeProperty('--oc-paper')
})

afterEach(async () => {
  if (root !== null) {
    await act(async () => {
      root?.unmount()
    })
  }
  root = null
  container?.remove()
  container = null
})

describe('KOKAStudio 小说工作台三合一集成保护', () => {
  it('clientDynamic 同时兼容 { default: Component } 与直接返回组件', async () => {
    function DirectComp({ label }: { label: string }) {
      return React.createElement('span', { 'data-testid': 'direct' }, label)
    }
    function DefaultComp({ count }: { count: number }) {
      return React.createElement('span', { 'data-testid': 'default' }, String(count))
    }

    const LazyDirect = clientDynamic(async () => DirectComp, { ssr: false })
    const LazyDefault = clientDynamic(async () => ({ default: DefaultComp }), { ssr: false })

    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)

    await act(async () => {
      root?.render(
        React.createElement(
          'div',
          null,
          React.createElement(LazyDirect, { label: '纸上港' }),
          React.createElement(LazyDefault, { count: 7 }),
        ),
      )
      await Promise.resolve()
    })

    expect(container.querySelector('[data-testid="direct"]')?.textContent).toBe('纸上港')
    expect(container.querySelector('[data-testid="default"]')?.textContent).toBe('7')
  })

  it('跨工作台交互门控仅在小说工作台激活且无外壳弹窗时放行', () => {
    useStudioStore.setState({ activeWorkspace: 'game', switcherOpen: false, studioSettingsOpen: false })
    expect(isNovelWorkspaceActive()).toBe(false)
    expect(isNovelInteractionActive()).toBe(false)

    useStudioStore.setState({ activeWorkspace: 'doc', switcherOpen: false, studioSettingsOpen: false })
    expect(isNovelWorkspaceActive()).toBe(false)
    expect(isNovelInteractionActive()).toBe(false)

    useStudioStore.setState({ activeWorkspace: 'novel', switcherOpen: false, studioSettingsOpen: false })
    expect(isNovelWorkspaceActive()).toBe(true)
    expect(isNovelInteractionActive()).toBe(true)

    useStudioStore.setState({ activeWorkspace: 'novel', switcherOpen: true, studioSettingsOpen: false })
    expect(isNovelInteractionActive()).toBe(false)

    useStudioStore.setState({ activeWorkspace: 'novel', switcherOpen: false, studioSettingsOpen: true })
    expect(isNovelInteractionActive()).toBe(false)
  })

  it('主题预设与背景图仅写入 .ws-novel 容器，不污染全局 html 根元素', () => {
    const ws = document.createElement('div')
    ws.className = 'ws-novel'
    document.body.append(ws)
    container = ws

    expect(getNovelThemeRoot()).toBe(ws)

    applyThemePreset('celadon', true)
    ws.setAttribute('data-theme', 'dark')
    applyAppBackground('data:image/png;base64,iVBORw0KGgo=', 'cover', 0.4, true)

    // .ws-novel 正确获得主题属性、变量与背景类
    expect(ws.getAttribute('data-palette')).toBe('celadon')
    expect(ws.getAttribute('data-preset')).toBe('celadon')
    expect(ws.style.getPropertyValue('--oc-paper')).toBe('#171B1F')
    expect(ws.classList.contains('oc-background')).toBe(true)
    expect(isNovelDarkActive()).toBe(true)

    // 全局 document.documentElement 保持 0 污染
    expect(document.documentElement.getAttribute('data-palette')).toBeNull()
    expect(document.documentElement.getAttribute('data-preset')).toBeNull()
    expect(document.documentElement.style.getPropertyValue('--oc-paper')).toBe('')
    expect(document.documentElement.classList.contains('oc-background')).toBe(false)
  })

  it('NativeMenuBlocker 在切到游戏构建/文档批注时不拦截右键菜单', async () => {
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)

    await act(async () => {
      root?.render(React.createElement(NativeMenuBlocker))
    })

    const target = document.createElement('div')
    document.body.append(target)
    try {
      // 处于游戏构建工作台：右键事件不被拦截
      useStudioStore.setState({ activeWorkspace: 'game', switcherOpen: false, studioSettingsOpen: false })
      const gameEvt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      target.dispatchEvent(gameEvt)
      expect(gameEvt.defaultPrevented).toBe(false)

      // 切到小说创作工作台且无外壳弹窗：非文本区右键被拦截
      useStudioStore.setState({ activeWorkspace: 'novel', switcherOpen: false, studioSettingsOpen: false })
      const novelEvt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      target.dispatchEvent(novelEvt)
      expect(novelEvt.defaultPrevented).toBe(true)

      // 打开工作台切换弹窗时：不再拦截
      useStudioStore.setState({ activeWorkspace: 'novel', switcherOpen: true, studioSettingsOpen: false })
      const modalEvt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      target.dispatchEvent(modalEvt)
      expect(modalEvt.defaultPrevented).toBe(false)
    } finally {
      target.remove()
    }
  })
})
