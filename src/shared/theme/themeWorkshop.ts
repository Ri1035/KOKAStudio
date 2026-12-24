import {
  type ColorSchemeMode,
  type KokaThemeDefinition,
  type KokaThemeTokens
} from './themeRegistry';

export interface CorePaletteSeed {
  bgCanvas: string;
  bgSurface: string;
  textMain: string;
  accent: string;
  border: string;
}

export interface WorkshopPresetPalette {
  id: string;
  name: string;
  description: string;
  mode: ColorSchemeMode;
  seed: CorePaletteSeed;
}

export interface ContrastCheckItem {
  id: string;
  label: string;
  foreground: string;
  background: string;
  ratio: number;
  grade: 'AAA' | 'AA' | 'AA-Large' | 'Low';
}

export const WORKSHOP_PRESET_PALETTES: WorkshopPresetPalette[] = [
  {
    id: 'emerald-forest',
    name: '翡翠森境',
    description: '深邃松绿底色搭配翡翠高光，长时间构图柔和护眼。',
    mode: 'dark',
    seed: {
      bgCanvas: '#091412',
      bgSurface: '#10201d',
      textMain: '#e8f5f1',
      accent: '#10b981',
      border: '#1d3933'
    }
  },
  {
    id: 'amber-dusk',
    name: '琥珀暮光',
    description: '暖褐炭黑工作台配合琥珀金强调色，适合夜间小说写作。',
    mode: 'dark',
    seed: {
      bgCanvas: '#14110f',
      bgSurface: '#1e1916',
      textMain: '#f5efe6',
      accent: '#f59e0b',
      border: '#342b24'
    }
  },
  {
    id: 'rose-quartz',
    name: '玫瑰石英',
    description: '清透柔和浅色纸面与绯玫强调，适合日间策划审阅。',
    mode: 'light',
    seed: {
      bgCanvas: '#fbf7f8',
      bgSurface: '#ffffff',
      textMain: '#2b1c22',
      accent: '#e11d48',
      border: '#eddce2'
    }
  },
  {
    id: 'midnight-violet',
    name: '午夜紫霓',
    description: '深靛夜幕配电光紫罗兰高光，突出节点连线与批注层次。',
    mode: 'dark',
    seed: {
      bgCanvas: '#0e0b1a',
      bgSurface: '#17122b',
      textMain: '#f2edff',
      accent: '#a855f7',
      border: '#2d234d'
    }
  }
];

export interface RgbTuple {
  r: number;
  g: number;
  b: number;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function parseHexColor(hex: string): RgbTuple | null {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0]! + clean[0]!, 16);
    const g = parseInt(clean[1]! + clean[1]!, 16);
    const b = parseInt(clean[2]! + clean[2]!, 16);
    return { r, g, b };
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return { r, g, b };
  }
  return null;
}

export function rgbToHex({ r, g, b }: RgbTuple): string {
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function normalizeHexColor(input: string, fallback: string): string {
  const parsed = parseHexColor(input);
  return parsed ? rgbToHex(parsed) : fallback;
}

/** 按比例混合两个 HEX 颜色（weight = 0 返回 a，weight = 1 返回 b）。 */
export function mixHexColors(hexA: string, hexB: string, weight: number): string {
  const a = parseHexColor(hexA);
  const b = parseHexColor(hexB);
  if (!a || !b) return hexA;
  const t = Math.max(0, Math.min(1, weight));
  return rgbToHex({
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t
  });
}

export function hexToRgba(hex: string, alpha: number): string {
  const rgb = parseHexColor(hex) ?? { r: 99, g: 102, b: 241 };
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Number(clamped.toFixed(2))})`;
}

function relativeLuminance(rgb: RgbTuple): number {
  const linear = [rgb.r, rgb.g, rgb.b].map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

/** 计算两个 HEX 颜色的 WCAG 2.1 对比度（1.0 ~ 21.0）。 */
export function computeContrastRatio(fgHex: string, bgHex: string): number {
  const fg = parseHexColor(fgHex);
  const bg = parseHexColor(bgHex);
  if (!fg || !bg) return 1;
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
}

export function classifyContrastGrade(ratio: number): 'AAA' | 'AA' | 'AA-Large' | 'Low' {
  if (ratio >= 7) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  if (ratio >= 3) return 'AA-Large';
  return 'Low';
}

/** 基于 5 个核心色与明暗模式，智能派生完整 13 项 KokaThemeTokens。 */
export function deriveThemeTokensFromSeed(
  seed: CorePaletteSeed,
  mode: ColorSchemeMode
): KokaThemeTokens {
  const isDark = mode === 'dark';
  const bgCanvas = normalizeHexColor(seed.bgCanvas, isDark ? '#0d1117' : '#f8fafc');
  const bgSurface = normalizeHexColor(seed.bgSurface, isDark ? '#161b22' : '#ffffff');
  const textMain = normalizeHexColor(seed.textMain, isDark ? '#f1f5f9' : '#0f172a');
  const accent = normalizeHexColor(seed.accent, isDark ? '#6366f1' : '#4f46e5');
  const border = normalizeHexColor(seed.border, isDark ? '#1e293b' : '#e2e8f0');

  const bgElevated = isDark
    ? mixHexColors(bgSurface, '#ffffff', 0.06)
    : mixHexColors(bgSurface, '#ffffff', 0.5);
  const bgMuted = isDark
    ? mixHexColors(bgCanvas, '#000000', 0.25)
    : mixHexColors(bgCanvas, border, 0.38);
  const borderStrong = isDark
    ? mixHexColors(border, textMain, 0.2)
    : mixHexColors(border, textMain, 0.16);
  const textMuted = mixHexColors(textMain, bgSurface, isDark ? 0.36 : 0.38);
  const textFaint = mixHexColors(textMain, bgSurface, isDark ? 0.56 : 0.58);
  const accentHover = isDark
    ? mixHexColors(accent, '#ffffff', 0.16)
    : mixHexColors(accent, '#000000', 0.14);
  const accentSoft = hexToRgba(accent, isDark ? 0.16 : 0.12);
  let accentText = isDark
    ? mixHexColors(accent, '#ffffff', 0.34)
    : mixHexColors(accent, '#000000', 0.12);

  // 确保 accentText 在表面底色上满足良好可读性
  if (computeContrastRatio(accentText, bgSurface) < 4.5) {
    accentText = isDark
      ? mixHexColors(accent, '#ffffff', 0.55)
      : mixHexColors(accent, '#000000', 0.32);
  }

  return {
    bgCanvas,
    bgSurface,
    bgElevated,
    bgMuted,
    border,
    borderStrong,
    textMain,
    textMuted,
    textFaint,
    accent,
    accentHover,
    accentSoft,
    accentText
  };
}

export function extractSeedFromTokens(tokens: KokaThemeTokens): CorePaletteSeed {
  return {
    bgCanvas: normalizeHexColor(tokens.bgCanvas, '#0d1117'),
    bgSurface: normalizeHexColor(tokens.bgSurface, '#161b22'),
    textMain: normalizeHexColor(tokens.textMain, '#f1f5f9'),
    accent: normalizeHexColor(tokens.accent, '#6366f1'),
    border: normalizeHexColor(tokens.border, '#1e293b')
  };
}

export function evaluateThemeReadability(tokens: KokaThemeTokens): ContrastCheckItem[] {
  const checks: { id: string; label: string; fg: string; bg: string }[] = [
    { id: 'main-canvas', label: '主文字 / 画布底色', fg: tokens.textMain, bg: tokens.bgCanvas },
    { id: 'main-surface', label: '主文字 / 面板表面', fg: tokens.textMain, bg: tokens.bgSurface },
    { id: 'muted-surface', label: '次级文字 / 面板表面', fg: tokens.textMuted, bg: tokens.bgSurface },
    { id: 'accent-surface', label: '强调文字 / 面板表面', fg: tokens.accentText, bg: tokens.bgSurface }
  ];
  return checks.map(item => {
    const ratio = computeContrastRatio(item.fg, item.bg);
    return {
      id: item.id,
      label: item.label,
      foreground: item.fg,
      background: item.bg,
      ratio,
      grade: classifyContrastGrade(ratio)
    };
  });
}

export function slugifyThemeId(rawName: string): string {
  const ascii = rawName
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  if (ascii.length >= 2 && /^[a-z0-9]/.test(ascii)) {
    return ascii.startsWith('custom-') ? ascii : `custom-${ascii}`;
  }
  return `custom-theme-${Date.now().toString(36).slice(-5)}`;
}

export function createThemeDraftFromBase(base: KokaThemeDefinition): {
  id: string;
  name: string;
  description: string;
  mode: ColorSchemeMode;
  seed: CorePaletteSeed;
  tokens: KokaThemeTokens;
} {
  const cleanName = base.builtIn
    ? `${base.name.replace(/（默认）/, '').trim()} · 定制`
    : base.name;
  return {
    id: base.builtIn ? `custom-${base.id}` : base.id,
    name: cleanName.slice(0, 40),
    description: base.builtIn ? '在可视化主题工坊中定制的专属配色方案' : base.description,
    mode: base.mode,
    seed: extractSeedFromTokens(base.tokens),
    tokens: { ...base.tokens }
  };
}
