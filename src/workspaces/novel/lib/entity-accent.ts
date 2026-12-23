import { RELATION_COLORS } from './relation-colors'

/**
 * 实体强调色 —— 唯一源。
 *
 * 色值不在这里：复用关系色板 `--oc-accent-1..12`（亮暗两套都验过对比度）。
 * 组件只拿 `var(--oc-accent-N)` 或 `color-mix()`，不写裸十六进制。
 *
 * 同一个名字必须永远得到同一个颜色；空名字回中性线色，不随机。
 */

const NEUTRAL_ACCENT = 'var(--oc-line-hover)'
const NEUTRAL_TOKEN = '--oc-line-hover'

function hash(value: string): number {
  let result = 0
  for (let i = 0; i < value.length; i++) {
    result = (result * 31 + value.charCodeAt(i)) >>> 0
  }
  return result
}

/** 画布 / canvas 取色需要 token 名（`readTokenColor` 只认 `--oc-*`）。 */
export function accentToken(seed = ''): string {
  const key = seed.trim()
  if (!key) return NEUTRAL_TOKEN
  return RELATION_COLORS[hash(key) % RELATION_COLORS.length].token
}

/** CSS 用的强调色值；空 seed 不猜色。 */
export function accentColorOf(seed = ''): string {
  const key = seed.trim()
  if (!key) return NEUTRAL_ACCENT
  return `var(${accentToken(key)})`
}

export interface AccentTint {
  /** 主强调色，用于描边 / 小面积文字 */
  accent: string
  /** 浅混背景，用于头像 / 空封面 */
  background: string
  /** 更实的描边 */
  border: string
}

/** 浅混色：在纸色上混 14%，暗色主题会自然跟着纸色走。 */
export function accentTintOf(seed = ''): AccentTint {
  const accent = accentColorOf(seed)
  return {
    accent,
    background: `color-mix(in srgb, ${accent} 14%, var(--oc-paper-card))`,
    border: `color-mix(in srgb, ${accent} 42%, var(--oc-line))`,
  }
}

/** 兼容旧调用：原先返回十六进制，现在返回语义色值。 */
export function pickAccentColor(seed = ''): string {
  return accentColorOf(seed)
}

export function resolveAccentColor(value: string | undefined, seed: string): string {
  return value || accentColorOf(seed)
}

export function accentGradient(color: string): string {
  return `linear-gradient(135deg, color-mix(in srgb, ${color} 18%, transparent) 0%, transparent 72%)`
}

export function accentBorder(color: string): string {
  return `color-mix(in srgb, ${color} 42%, var(--oc-line))`
}

export function accentText(color: string): string {
  return color
}

/**
 * 类型色是显式映射，不参与哈希。角色 / 事件 / 国家 / 地点各占一个稳定色相，
 * 画布扫一眼就能分清类型；哈希只用于“同名同色”的实体头像 / 封面。
 */
const TYPE_ACCENTS: Record<string, string> = {
  character: 'var(--oc-accent-5)',
  event: 'var(--oc-accent-2)',
  country: 'var(--oc-accent-3)',
  world: 'var(--oc-accent-4)',
  location: 'var(--oc-accent-4)',
  note: 'var(--oc-accent-9)',
  view: 'var(--oc-accent-10)',
  chapter: 'var(--oc-accent-11)',
  timeline: 'var(--oc-accent-6)',
}

export function entityTypeAccent(type: string | undefined): string {
  if (!type) return NEUTRAL_ACCENT
  return TYPE_ACCENTS[type] ?? NEUTRAL_ACCENT
}