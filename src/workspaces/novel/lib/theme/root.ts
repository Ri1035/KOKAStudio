/**
 * 小说工作台主题与外观变量作用域容器（`.ws-novel`）。
 *
 * 所有 `--oc-*` 变量、`data-palette`、`data-preset`、`data-theme`、背景图类与窗口失焦标记
 * 均落于 `.ws-novel` 节点，严禁覆盖全局 `<html>` 的主题类名或底色，防止切回游戏构建 / 文档批注时串色。
 * 在无 `.ws-novel` 挂载的纯单测环境下安全回退至 `document.documentElement`。
 */
export function getNovelThemeRoot(): HTMLElement | null {
  if (typeof document === 'undefined') return null
  return document.querySelector<HTMLElement>('.ws-novel') ?? document.documentElement
}

/** 读取小说工作台当前是否处于暗色模式（优先以 `.ws-novel` 状态为准）。 */
export function isNovelDarkActive(): boolean {
  if (typeof document === 'undefined') return false
  const novelRoot = document.querySelector<HTMLElement>('.ws-novel')
  if (novelRoot) {
    const themeAttr = novelRoot.getAttribute('data-theme')
    if (themeAttr === 'dark') return true
    if (themeAttr === 'light') return false
    if (novelRoot.classList.contains('dark')) return true
  }
  return document.documentElement.classList.contains('dark')
}
