export type ColorSchemeMode = 'dark' | 'light';

export interface KokaThemeTokens {
  bgCanvas: string;
  bgSurface: string;
  bgElevated: string;
  bgMuted: string;
  border: string;
  borderStrong: string;
  textMain: string;
  textMuted: string;
  textFaint: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentText: string;
}

export interface KokaThemeDefinition {
  id: string;
  name: string;
  description: string;
  mode: ColorSchemeMode;
  builtIn?: boolean;
  tokens: KokaThemeTokens;
}

export const DEFAULT_THEME_ID = 'gamec-dark';

export const BUILTIN_THEMES: KokaThemeDefinition[] = [
  {
    id: 'gamec-dark',
    name: '节点地图 · 深色工程（默认）',
    description: '沿用 game-canvas 经典深灰蓝工程台配色，适合长时间节点编排与夜间创作。',
    mode: 'dark',
    builtIn: true,
    tokens: {
      bgCanvas: '#0d1117',
      bgSurface: '#161b22',
      bgElevated: '#1c2330',
      bgMuted: '#090d13',
      border: '#1e293b',
      borderStrong: '#334155',
      textMain: '#f1f5f9',
      textMuted: '#94a3b8',
      textFaint: '#64748b',
      accent: '#6366f1',
      accentHover: '#818cf8',
      accentSoft: 'rgba(99, 102, 241, 0.16)',
      accentText: '#a5b4fc'
    }
  },
  {
    id: 'gamec-light',
    name: '节点地图 · 清爽浅色',
    description: '沿用 game-canvas 明亮白底与石板灰层次，适合日间高对比度审阅与制表。',
    mode: 'light',
    builtIn: true,
    tokens: {
      bgCanvas: '#f8fafc',
      bgSurface: '#ffffff',
      bgElevated: '#ffffff',
      bgMuted: '#f1f5f9',
      border: '#e2e8f0',
      borderStrong: '#cbd5e1',
      textMain: '#0f172a',
      textMuted: '#475569',
      textFaint: '#94a3b8',
      accent: '#4f46e5',
      accentHover: '#4338ca',
      accentSoft: 'rgba(79, 70, 229, 0.12)',
      accentText: '#4f46e5'
    }
  },
  {
    id: 'gamec-ocean',
    name: '深海青 · 极客暗夜',
    description: '冷调青蓝工程皮肤，强化数据流与代码结构层次。',
    mode: 'dark',
    builtIn: true,
    tokens: {
      bgCanvas: '#071118',
      bgSurface: '#0d1b24',
      bgElevated: '#132633',
      bgMuted: '#050c11',
      border: '#163244',
      borderStrong: '#214860',
      textMain: '#e2f1f8',
      textMuted: '#8ab0c4',
      textFaint: '#577d92',
      accent: '#06b6d4',
      accentHover: '#22d3ee',
      accentSoft: 'rgba(6, 182, 212, 0.16)',
      accentText: '#67e8f9'
    }
  },
  {
    id: 'gamec-warm',
    name: '暖岩纸感 · 护眼阅读',
    description: '低蓝光暖米灰纸面底色，适合长文档批注与小说章节审校。',
    mode: 'light',
    builtIn: true,
    tokens: {
      bgCanvas: '#f4f1ea',
      bgSurface: '#fbf9f4',
      bgElevated: '#ffffff',
      bgMuted: '#ebe6dc',
      border: '#ded8cc',
      borderStrong: '#c8c0b0',
      textMain: '#26231e',
      textMuted: '#5c564c',
      textFaint: '#8f877a',
      accent: '#4f46e5',
      accentHover: '#4338ca',
      accentSoft: 'rgba(79, 70, 229, 0.11)',
      accentText: '#4338ca'
    }
  }
];

const TOKEN_CSS_VAR_MAP: Record<keyof KokaThemeTokens, string> = {
  bgCanvas: '--koka-bg-canvas',
  bgSurface: '--koka-bg-surface',
  bgElevated: '--koka-bg-elevated',
  bgMuted: '--koka-bg-muted',
  border: '--koka-border',
  borderStrong: '--koka-border-strong',
  textMain: '--koka-text-main',
  textMuted: '--koka-text-muted',
  textFaint: '--koka-text-faint',
  accent: '--koka-accent',
  accentHover: '--koka-accent-hover',
  accentSoft: '--koka-accent-soft',
  accentText: '--koka-accent-text'
};

const REQUIRED_TOKEN_KEYS = Object.keys(TOKEN_CSS_VAR_MAP) as (keyof KokaThemeTokens)[];

const SAFE_CSS_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+)?\s*\)|hsla?\([^)]+\))$/;

export function validateThemeDefinition(raw: unknown): { ok: true; theme: KokaThemeDefinition } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: '主题配置必须是 JSON 对象' };
  }
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  if (!/^[a-z0-9][a-z0-9-_]{1,39}$/i.test(id)) {
    return { ok: false, error: '主题 id 需为 2~40 位字母、数字、短横线或下划线' };
  }
  if (BUILTIN_THEMES.some(t => t.id === id)) {
    return { ok: false, error: `主题 id "${id}" 与内置主题重名，请更换其他标识` };
  }
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name || name.length > 40) {
    return { ok: false, error: '主题名称 (name) 不能为空且不超过 40 字' };
  }
  const mode: ColorSchemeMode = obj.mode === 'light' ? 'light' : obj.mode === 'dark' ? 'dark' : 'dark';
  if (obj.mode !== 'dark' && obj.mode !== 'light') {
    return { ok: false, error: '主题 mode 必须是 "dark" 或 "light"' };
  }
  const tokensObj = obj.tokens as Record<string, unknown> | undefined;
  if (!tokensObj || typeof tokensObj !== 'object') {
    return { ok: false, error: '缺少 tokens 颜色令牌对象' };
  }
  const cleanTokens = {} as KokaThemeTokens;
  for (const key of REQUIRED_TOKEN_KEYS) {
    const val = typeof tokensObj[key] === 'string' ? (tokensObj[key] as string).trim() : '';
    if (!val || !SAFE_CSS_COLOR_RE.test(val)) {
      return { ok: false, error: `颜色令牌 tokens.${key} 格式无效（支持 #HEX 或 rgb/rgba/hsl）` };
    }
    cleanTokens[key] = val;
  }
  return {
    ok: true,
    theme: {
      id,
      name,
      description: typeof obj.description === 'string' ? obj.description.trim().slice(0, 120) : '用户自定义 UI 主题',
      mode,
      builtIn: false,
      tokens: cleanTokens
    }
  };
}

export function parseStoredCustomThemes(jsonStr: string | null | undefined): KokaThemeDefinition[] {
  if (!jsonStr) return [];
  try {
    const arr = JSON.parse(jsonStr);
    if (!Array.isArray(arr)) return [];
    const valid: KokaThemeDefinition[] = [];
    const seen = new Set<string>();
    for (const item of arr) {
      const res = validateThemeDefinition(item);
      if (res.ok && !seen.has(res.theme.id)) {
        seen.add(res.theme.id);
        valid.push(res.theme);
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function resolveThemeById(
  themeId: string,
  customThemes: KokaThemeDefinition[] = []
): KokaThemeDefinition {
  const all = [...BUILTIN_THEMES, ...customThemes];
  return all.find(t => t.id === themeId) ?? BUILTIN_THEMES[0];
}

export function applyThemeToDocument(theme: KokaThemeDefinition): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-koka-theme', theme.id);
  root.classList.toggle('dark', theme.mode === 'dark');
  root.style.colorScheme = theme.mode;
  for (const key of REQUIRED_TOKEN_KEYS) {
    root.style.setProperty(TOKEN_CSS_VAR_MAP[key], theme.tokens[key]);
  }
}

export function exportThemeTemplateJson(baseTheme: KokaThemeDefinition): string {
  const template: KokaThemeDefinition = {
    id: baseTheme.builtIn ? `${baseTheme.id}-custom` : baseTheme.id,
    name: baseTheme.builtIn ? `${baseTheme.name.replace(/（默认）/, '')} · 自定义` : baseTheme.name,
    description: '基于 KOKAStudio 主题引擎定制的界面配色方案',
    mode: baseTheme.mode,
    tokens: { ...baseTheme.tokens }
  };
  return JSON.stringify(template, null, 2);
}
