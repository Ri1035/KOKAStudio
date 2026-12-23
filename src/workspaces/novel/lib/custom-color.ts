/**
 * 自定义颜色：HEX 归一化 + HSL 换算 + 最近使用。
 *
 * 颜色功能只有这一处底座：色卡（预设）在上层给，这里只管「任意颜色」。
 * 存盘统一用 `#RRGGBB` 大写 —— 预设的 CSS 变量（`var(--oc-accent-1)`）不经过这里。
 */

export interface HslColor {
  /** 0–360 */
  h: number
  /** 0–100 */
  s: number
  /** 0–100 */
  l: number
}

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i
const RECENT_KEY = 'woc-recent-colors'
const MAX_RECENT = 8

/** 收任意输入，返回 `#RRGGBB`；不是合法 HEX 返回 null。 */
export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const match = HEX_RE.exec(value.trim())
  if (!match) return null
  const raw = match[1]
  if (raw.length === 3) {
    return `#${raw
      .split('')
      .map((char) => char + char)
      .join('')
      .toUpperCase()}`
  }
  return `#${raw.toUpperCase()}`
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = normalizeHexColor(hex)
  if (!clean) return null
  const value = parseInt(clean.slice(1), 16)
  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  }
}

export function hexToHsl(hex: string): HslColor | null {
  const rgb = hexToRgb(hex)
  if (!rgb) return null
  const r = rgb.r / 255
  const g = rgb.g / 255
  const b = rgb.b / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1))
    if (max === r) h = ((g - b) / delta) % 6
    else if (max === g) h = (b - r) / delta + 2
    else h = (r - g) / delta + 4
    h *= 60
    if (h < 0) h += 360
  }
  return {
    h: Math.round(h),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  }
}

export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360
  const sat = Math.min(100, Math.max(0, s)) / 100
  const light = Math.min(100, Math.max(0, l)) / 100
  const chroma = (1 - Math.abs(2 * light - 1)) * sat
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = light - chroma / 2
  let r = 0
  let g = 0
  let b = 0
  if (hue < 60) [r, g, b] = [chroma, x, 0]
  else if (hue < 120) [r, g, b] = [x, chroma, 0]
  else if (hue < 180) [r, g, b] = [0, chroma, x]
  else if (hue < 240) [r, g, b] = [0, x, chroma]
  else if (hue < 300) [r, g, b] = [x, 0, chroma]
  else [r, g, b] = [chroma, 0, x]
  const toHex = (value: number) =>
    Math.round((value + m) * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase()
}

/** 自定义色是否够浅（决定色块上的字用墨还是纸）；只认 HEX。 */
export function isLightHexColor(hex: string): boolean {
  const rgb = hexToRgb(hex)
  if (!rgb) return true
  const channels = [rgb.r, rgb.g, rgb.b].map((raw) => {
    const value = raw / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
  return luminance > 0.179
}

export function readRecentColors(): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')
    if (!Array.isArray(raw)) return []
    const seen = new Set<string>()
    const out: string[] = []
    for (const item of raw) {
      const clean = normalizeHexColor(item)
      if (clean && !seen.has(clean)) {
        seen.add(clean)
        out.push(clean)
      }
      if (out.length >= MAX_RECENT) break
    }
    return out
  } catch {
    return []
  }
}

export function rememberRecentColor(hex: string): string[] {
  const clean = normalizeHexColor(hex)
  if (!clean) return readRecentColors()
  const next = [clean, ...readRecentColors().filter((item) => item !== clean)].slice(0, MAX_RECENT)
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(next))
    } catch {
      // 隐私模式 / 配额满：最近色只是便利，不阻断主流程
    }
  }
  return next
}
