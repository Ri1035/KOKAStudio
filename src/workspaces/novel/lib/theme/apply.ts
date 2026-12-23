import { getThemePreset, type ThemePresetId, type ThemeTokens } from './presets'
import { getNovelThemeRoot } from './root'

/** 主题字段 → CSS 变量。这是「主题数据」落到界面上的唯一映射。 */
export const THEME_CSS_VARS: Record<keyof ThemeTokens, string> = {
  paper: '--oc-paper',
  paperAlt: '--oc-paper-alt',
  paperCard: '--oc-paper-card',
  line: '--oc-line',
  lineHover: '--oc-line-hover',
  ink: '--oc-ink',
  inkMuted: '--oc-ink-muted',
  inkFaint: '--oc-ink-faint',
  hover: '--oc-hover',
  selection: '--oc-selection',
}

const TOKEN_KEYS = Object.keys(THEME_CSS_VARS) as (keyof ThemeTokens)[]

/**
 * 把官方主题落到小说工作台容器 `.ws-novel` 上（避免污染 KOKAStudio 全局 `<html>`）。
 */
export function applyThemePreset(id: ThemePresetId, isDark: boolean): void {
  const root = getNovelThemeRoot()
  if (!root) return
  const preset = getThemePreset(id)
  const tokens = isDark ? preset.tokens.dark : preset.tokens.light

  root.setAttribute('data-palette', preset.id)
  root.setAttribute('data-preset', preset.id)
  for (const key of TOKEN_KEYS) {
    const value = tokens[key]
    if (value === undefined) root.style.removeProperty(THEME_CSS_VARS[key])
    else root.style.setProperty(THEME_CSS_VARS[key], value)
  }
}
