import React, { useEffect, useMemo, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  Palette,
  RefreshCw,
  Save,
  Sparkles,
  Wand2
} from 'lucide-react';
import {
  applyThemeToDocument,
  validateThemeDefinition,
  type ColorSchemeMode,
  type KokaThemeDefinition,
  type KokaThemeTokens
} from '../theme/themeRegistry';
import {
  WORKSHOP_PRESET_PALETTES,
  createThemeDraftFromBase,
  deriveThemeTokensFromSeed,
  evaluateThemeReadability,
  normalizeHexColor,
  slugifyThemeId,
  type CorePaletteSeed
} from '../theme/themeWorkshop';

interface ThemeWorkshopPanelProps {
  currentTheme: KokaThemeDefinition;
  onSaveTheme: (theme: KokaThemeDefinition) => { ok: true; theme: KokaThemeDefinition } | { ok: false; error: string };
  onFeedback: (kind: 'ok' | 'err', text: string) => void;
}

const CORE_COLOR_FIELDS: { key: keyof CorePaletteSeed; label: string; hint: string }[] = [
  { key: 'bgCanvas', label: '画布底色', hint: '背景与编辑区底层' },
  { key: 'bgSurface', label: '表面卡片色', hint: '侧栏、顶栏与弹窗' },
  { key: 'textMain', label: '主文字色', hint: '正文与标题文字' },
  { key: 'accent', label: '品牌强调色', hint: '按钮、选中与高亮' },
  { key: 'border', label: '边框分割线', hint: '面板边框与分隔线' }
];

const ADVANCED_TOKEN_LABELS: { key: keyof KokaThemeTokens; label: string; isAlpha?: boolean }[] = [
  { key: 'bgElevated', label: '浮层高亮背景' },
  { key: 'bgMuted', label: '弱化底色' },
  { key: 'borderStrong', label: '强边框色' },
  { key: 'textMuted', label: '次级文字色' },
  { key: 'textFaint', label: '弱提示文字色' },
  { key: 'accentHover', label: '强调悬停色' },
  { key: 'accentSoft', label: '强调柔和背景', isAlpha: true },
  { key: 'accentText', label: '强调文字色' }
];

export const ThemeWorkshopPanel: React.FC<ThemeWorkshopPanelProps> = ({
  currentTheme,
  onSaveTheme,
  onFeedback
}) => {
  const initialDraft = useMemo(() => createThemeDraftFromBase(currentTheme), [currentTheme]);

  const [draftId, setDraftId] = useState(initialDraft.id);
  const [draftName, setDraftName] = useState(initialDraft.name);
  const [draftDesc, setDraftDesc] = useState(initialDraft.description);
  const [mode, setMode] = useState<ColorSchemeMode>(initialDraft.mode);
  const [seed, setSeed] = useState<CorePaletteSeed>(initialDraft.seed);
  const [tokens, setTokens] = useState<KokaThemeTokens>(initialDraft.tokens);
  const [livePreview, setLivePreview] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const readability = useMemo(() => evaluateThemeReadability(tokens), [tokens]);

  const draftDefinition: KokaThemeDefinition = useMemo(
    () => ({
      id: draftId.trim(),
      name: draftName.trim(),
      description: draftDesc.trim() || '可视化主题工坊定制配色',
      mode,
      builtIn: false,
      tokens
    }),
    [draftId, draftName, draftDesc, mode, tokens]
  );

  // 开启全局实时试看时应用草稿，关闭或卸载时恢复当前真实主题
  useEffect(() => {
    if (livePreview) {
      applyThemeToDocument(draftDefinition);
      return () => {
        applyThemeToDocument(currentTheme);
      };
    }
    applyThemeToDocument(currentTheme);
    return undefined;
  }, [livePreview, draftDefinition, currentTheme]);

  const handleLoadFromCurrent = () => {
    const next = createThemeDraftFromBase(currentTheme);
    setDraftId(next.id);
    setDraftName(next.name);
    setDraftDesc(next.description);
    setMode(next.mode);
    setSeed(next.seed);
    setTokens(next.tokens);
    onFeedback('ok', `已载入「${currentTheme.name}」色板作为主题工坊起稿基线。`);
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = WORKSHOP_PRESET_PALETTES.find(p => p.id === presetId);
    if (!preset) return;
    setDraftId(`custom-${preset.id}`);
    setDraftName(preset.name);
    setDraftDesc(preset.description);
    setMode(preset.mode);
    setSeed(preset.seed);
    setTokens(deriveThemeTokensFromSeed(preset.seed, preset.mode));
    onFeedback('ok', `已套用灵感调色盘「${preset.name}」，可继续微调任意色块后保存。`);
  };

  const handleSeedColorChange = (key: keyof CorePaletteSeed, value: string) => {
    const nextSeed = { ...seed, [key]: value };
    setSeed(nextSeed);
    setTokens(deriveThemeTokensFromSeed(nextSeed, mode));
  };

  const handleModeChange = (nextMode: ColorSchemeMode) => {
    setMode(nextMode);
    setTokens(deriveThemeTokensFromSeed(seed, nextMode));
  };

  const handleSave = () => {
    const safeId = draftId.trim() || slugifyThemeId(draftName || 'custom-theme');
    const candidate: KokaThemeDefinition = {
      ...draftDefinition,
      id: safeId
    };
    const check = validateThemeDefinition(candidate);
    if (!check.ok) {
      onFeedback('err', check.error);
      return;
    }
    setLivePreview(false);
    const res = onSaveTheme(check.theme);
    if (!res.ok) {
      onFeedback('err', res.error);
      return;
    }
    setDraftId(res.theme.id);
    onFeedback('ok', `已保存并全局应用自定义主题：「${res.theme.name}」`);
  };

  const buildExportJson = (): string => {
    const clean: KokaThemeDefinition = {
      id: draftId.trim() || slugifyThemeId(draftName || 'custom-theme'),
      name: draftName.trim() || '自定义主题',
      description: draftDesc.trim() || 'KOKAStudio 可视化主题工坊导出配色',
      mode,
      tokens
    };
    return JSON.stringify(clean, null, 2);
  };

  const handleExportJsonFile = async () => {
    const json = buildExportJson();
    const safeName = `${(draftId.trim() || 'koka-theme').replace(/[^a-zA-Z0-9-_]/g, '_')}.json`;
    if (isTauri()) {
      try {
        const picked = await save({
          title: '导出 KOKAStudio UI 主题 JSON',
          defaultPath: safeName,
          filters: [{ name: 'KOKA 主题包', extensions: ['json'] }]
        });
        if (!picked) return;
        await invoke('save_text', { path: picked, content: json });
        onFeedback('ok', `已将自定义主题包导出至：${picked}`);
        return;
      } catch (err) {
        onFeedback('err', `导出主题文件失败：${err instanceof Error ? err.message : String(err)}`);
        return;
      }
    }
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    a.click();
    URL.revokeObjectURL(url);
    onFeedback('ok', `已下载主题 JSON 文件：${safeName}`);
  };

  const handleCopyJson = async () => {
    const json = buildExportJson();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(json);
      }
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1800);
      onFeedback('ok', '已复制当前主题工坊 JSON 配置至剪贴板，可直接分享或备份。');
    } catch {
      onFeedback('err', '剪贴板不可用，请点击「导出 JSON 文件」保存。');
    }
  };

  return (
    <div
      data-testid="theme-workshop-panel"
      className="p-4 rounded-xl border space-y-4"
      style={{
        backgroundColor: 'var(--koka-bg-canvas)',
        borderColor: 'var(--koka-border)'
      }}
    >
      {/* 标题与快捷动作 */}
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <div className="font-bold text-sm flex items-center gap-1.5">
            <Wand2 className="w-4 h-4" style={{ color: 'var(--koka-accent)' }} />
            <span>可视化 UI 主题工坊</span>
            <span
              className="text-[10px] px-1.5 py-0.5 rounded font-semibold"
              style={{
                backgroundColor: 'var(--koka-accent-soft)',
                color: 'var(--koka-accent-text)'
              }}
            >
              智能派生 13 项色板
            </span>
          </div>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
            挑选 5 个核心色自动推导完整全局配色、WCAG 对比度自检与三合一工作台实时预览，无需手写 JSON。
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={handleLoadFromCurrent}
            className="px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 hover:bg-slate-500/10 cursor-pointer"
            style={{ borderColor: 'var(--koka-border-strong)' }}
          >
            <RefreshCw className="w-3 h-3" />
            <span>从当前主题起稿</span>
          </button>

          <button
            type="button"
            data-testid="theme-workshop-live-preview-btn"
            onClick={() => setLivePreview(v => !v)}
            className="px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
            style={{
              backgroundColor: livePreview ? 'var(--koka-accent-soft)' : 'var(--koka-bg-surface)',
              borderColor: livePreview ? 'var(--koka-accent)' : 'var(--koka-border-strong)',
              color: livePreview ? 'var(--koka-accent-text)' : 'var(--koka-text-main)'
            }}
          >
            {livePreview ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
            <span>{livePreview ? '全局试看中' : '实时全窗试看'}</span>
          </button>
        </div>
      </div>

      {/* 一键灵感调色盘 */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold flex items-center gap-1" style={{ color: 'var(--koka-text-muted)' }}>
          <Sparkles className="w-3 h-3" style={{ color: 'var(--koka-accent)' }} />
          <span>一键调色盘灵感</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {WORKSHOP_PRESET_PALETTES.map(preset => (
            <button
              key={preset.id}
              type="button"
              data-testid={`workshop-preset-${preset.id}`}
              onClick={() => handleApplyPreset(preset.id)}
              className="p-2 rounded-lg border text-left hover:opacity-90 cursor-pointer transition-all space-y-1.5"
              style={{
                backgroundColor: 'var(--koka-bg-surface)',
                borderColor: 'var(--koka-border-strong)'
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-semibold text-[11px] truncate">{preset.name}</span>
                <span className="text-[9.5px] opacity-65">{preset.mode === 'dark' ? '深色' : '浅色'}</span>
              </div>
              <div className="flex items-center gap-1">
                {[
                  preset.seed.bgCanvas,
                  preset.seed.bgSurface,
                  preset.seed.border,
                  preset.seed.accent,
                  preset.seed.textMain
                ].map((c, idx) => (
                  <span
                    key={idx}
                    className="w-3.5 h-3.5 rounded-full border border-black/20"
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* 主题元数据与明暗切换 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="space-y-1">
          <label className="text-[11px] font-medium" style={{ color: 'var(--koka-text-muted)' }}>
            主题名称
          </label>
          <input
            type="text"
            data-testid="workshop-theme-name-input"
            value={draftName}
            onChange={e => setDraftName(e.target.value)}
            placeholder="例如：深夜翡翠工作台"
            className="w-full px-2.5 py-1.5 rounded-lg border text-[11.5px] focus:outline-none"
            style={{
              backgroundColor: 'var(--koka-bg-surface)',
              borderColor: 'var(--koka-border-strong)',
              color: 'var(--koka-text-main)'
            }}
          />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium" style={{ color: 'var(--koka-text-muted)' }}>
            唯一标识 ID（字母/数字/-/_）
          </label>
          <input
            type="text"
            data-testid="workshop-theme-id-input"
            value={draftId}
            onChange={e => setDraftId(e.target.value)}
            placeholder="custom-my-theme"
            className="w-full px-2.5 py-1.5 rounded-lg border font-mono text-[11px] focus:outline-none"
            style={{
              backgroundColor: 'var(--koka-bg-surface)',
              borderColor: 'var(--koka-border-strong)',
              color: 'var(--koka-text-main)'
            }}
          />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium" style={{ color: 'var(--koka-text-muted)' }}>
            色彩基调
          </label>
          <div
            className="grid grid-cols-2 rounded-lg border p-0.5"
            style={{
              backgroundColor: 'var(--koka-bg-surface)',
              borderColor: 'var(--koka-border-strong)'
            }}
          >
            {(['dark', 'light'] as const).map(m => (
              <button
                key={m}
                type="button"
                onClick={() => handleModeChange(m)}
                className="py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors"
                style={{
                  backgroundColor: mode === m ? 'var(--koka-accent)' : 'transparent',
                  color: mode === m ? '#ffffff' : 'var(--koka-text-muted)'
                }}
              >
                {m === 'dark' ? '深色模式' : '浅色模式'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 5 个核心拾色器 */}
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
        {CORE_COLOR_FIELDS.map(field => {
          const hexVal = normalizeHexColor(seed[field.key], '#6366f1');
          return (
            <div
              key={field.key}
              className="p-2.5 rounded-xl border space-y-1.5"
              style={{
                backgroundColor: 'var(--koka-bg-surface)',
                borderColor: 'var(--koka-border)'
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-semibold text-[11px]">{field.label}</span>
                <input
                  type="color"
                  aria-label={field.label}
                  value={hexVal}
                  onChange={e => handleSeedColorChange(field.key, e.target.value)}
                  className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
                />
              </div>
              <input
                type="text"
                value={seed[field.key]}
                onChange={e => handleSeedColorChange(field.key, e.target.value)}
                className="w-full px-1.5 py-1 rounded border font-mono text-[10.5px] focus:outline-none"
                style={{
                  backgroundColor: 'var(--koka-bg-canvas)',
                  borderColor: 'var(--koka-border-strong)',
                  color: 'var(--koka-text-main)'
                }}
              />
              <div className="text-[9.5px] truncate" style={{ color: 'var(--koka-text-faint)' }}>
                {field.hint}
              </div>
            </div>
          );
        })}
      </div>

      {/* 高级 8 项派生令牌展开微调 */}
      <div>
        <button
          type="button"
          onClick={() => setShowAdvanced(v => !v)}
          className="text-[11px] font-medium inline-flex items-center gap-1 hover:underline cursor-pointer"
          style={{ color: 'var(--koka-accent-text)' }}
        >
          {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{showAdvanced ? '收起其余 8 项自动派生令牌' : '展开微调其余 8 项派生令牌'}</span>
        </button>

        {showAdvanced && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2.5">
            {ADVANCED_TOKEN_LABELS.map(item => (
              <div
                key={item.key}
                className="p-2 rounded-lg border space-y-1"
                style={{
                  backgroundColor: 'var(--koka-bg-surface)',
                  borderColor: 'var(--koka-border)'
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10.5px] font-medium truncate">{item.label}</span>
                  {!item.isAlpha && (
                    <input
                      type="color"
                      aria-label={item.label}
                      value={normalizeHexColor(tokens[item.key], '#6366f1')}
                      onChange={e =>
                        setTokens(prev => ({
                          ...prev,
                          [item.key]: e.target.value
                        }))
                      }
                      className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                    />
                  )}
                </div>
                <input
                  type="text"
                  value={tokens[item.key]}
                  onChange={e =>
                    setTokens(prev => ({
                      ...prev,
                      [item.key]: e.target.value
                    }))
                  }
                  className="w-full px-1.5 py-0.5 rounded border font-mono text-[10px] focus:outline-none"
                  style={{
                    backgroundColor: 'var(--koka-bg-canvas)',
                    borderColor: 'var(--koka-border-strong)',
                    color: 'var(--koka-text-main)'
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 三合一实时微缩预览 + WCAG 可读性徽章 */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-3">
        <div
          className="lg:col-span-3 rounded-xl border overflow-hidden shadow-sm"
          style={{
            backgroundColor: tokens.bgCanvas,
            borderColor: tokens.borderStrong,
            color: tokens.textMain
          }}
        >
          {/* 微缩顶栏 */}
          <div
            className="px-3 py-2 border-b flex items-center justify-between text-[10.5px]"
            style={{
              backgroundColor: tokens.bgSurface,
              borderColor: tokens.border
            }}
          >
            <div className="flex items-center gap-2 font-bold">
              <span
                className="w-4 h-4 rounded flex items-center justify-center text-[9px] text-white"
                style={{ backgroundColor: tokens.accent }}
              >
                K
              </span>
              <span>KOKAStudio 三合一预览</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span
                className="px-2 py-0.5 rounded-full text-[9.5px] font-semibold"
                style={{ backgroundColor: tokens.accentSoft, color: tokens.accentText }}
              >
                游戏构建
              </span>
              <span className="px-1.5 py-0.5 rounded text-[9.5px]" style={{ color: tokens.textMuted }}>
                文档批注
              </span>
              <span className="px-1.5 py-0.5 rounded text-[9.5px]" style={{ color: tokens.textMuted }}>
                小说创作
              </span>
            </div>
          </div>

          {/* 微缩主体：侧栏 + 节点/批注/正文卡 */}
          <div className="grid grid-cols-4 min-h-[116px]">
            <div
              className="col-span-1 border-r p-2 space-y-1.5 text-[10px]"
              style={{
                backgroundColor: tokens.bgSurface,
                borderColor: tokens.border
              }}
            >
              <div
                className="px-1.5 py-1 rounded font-semibold truncate"
                style={{ backgroundColor: tokens.accentSoft, color: tokens.accentText }}
              >
                主画布节点
              </div>
              <div className="px-1.5 py-0.5 truncate" style={{ color: tokens.textMuted }}>
                批注审稿稿
              </div>
              <div className="px-1.5 py-0.5 truncate" style={{ color: tokens.textFaint }}>
                第 01 章手稿
              </div>
            </div>

            <div className="col-span-3 p-2.5 grid grid-cols-2 gap-2">
              <div
                className="p-2 rounded-lg border space-y-1"
                style={{
                  backgroundColor: tokens.bgElevated,
                  borderColor: tokens.borderStrong
                }}
              >
                <div className="font-bold text-[10.5px] flex items-center justify-between">
                  <span>核心战斗循环</span>
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: tokens.accent }}
                  />
                </div>
                <div className="text-[9.5px] leading-snug" style={{ color: tokens.textMuted }}>
                  节点卡片、边界层次与连接指示效果预览。
                </div>
              </div>

              <div
                className="p-2 rounded-lg border space-y-1.5"
                style={{
                  backgroundColor: tokens.bgSurface,
                  borderColor: tokens.border
                }}
              >
                <div className="font-bold text-[10.5px]">批注与章节排版</div>
                <div className="text-[9.5px] leading-snug" style={{ color: tokens.textMuted }}>
                  高亮选中文本与次级辅助说明可读性检查。
                </div>
                <div className="flex items-center gap-1.5 pt-0.5">
                  <span
                    className="px-2 py-0.5 rounded text-[9.5px] font-semibold text-white"
                    style={{ backgroundColor: tokens.accent }}
                  >
                    主操作按钮
                  </span>
                  <span
                    className="px-1.5 py-0.5 rounded text-[9.5px] border"
                    style={{ borderColor: tokens.borderStrong, color: tokens.textMuted }}
                  >
                    次按钮
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* WCAG 可读性对比度检查 */}
        <div
          className="lg:col-span-2 p-3 rounded-xl border space-y-2"
          style={{
            backgroundColor: 'var(--koka-bg-surface)',
            borderColor: 'var(--koka-border)'
          }}
        >
          <div className="font-semibold text-[11.5px] flex items-center gap-1.5">
            <Palette className="w-3.5 h-3.5" style={{ color: 'var(--koka-accent)' }} />
            <span>WCAG 2.1 可读性自检</span>
          </div>
          <div className="space-y-1.5">
            {readability.map(item => {
              const tone =
                item.grade === 'AAA' || item.grade === 'AA'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-500 dark:text-emerald-300'
                  : item.grade === 'AA-Large'
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-500 dark:text-amber-300'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-500 dark:text-rose-300';
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 text-[10.5px]"
                >
                  <span className="truncate" style={{ color: 'var(--koka-text-muted)' }}>
                    {item.label}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono font-semibold">{item.ratio.toFixed(1)}:1</span>
                    <span className={`px-1.5 py-0 rounded border text-[9.5px] font-bold ${tone}`}>
                      {item.grade === 'Low' ? '偏低' : item.grade}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 底部操作栏 */}
      <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleExportJsonFile()}
            className="px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 hover:bg-slate-500/10 cursor-pointer"
            style={{ borderColor: 'var(--koka-border-strong)' }}
          >
            <Download className="w-3.5 h-3.5" />
            <span>导出主题 JSON</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyJson()}
            className="px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 hover:bg-slate-500/10 cursor-pointer"
            style={{ borderColor: 'var(--koka-border-strong)' }}
          >
            {copiedJson ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedJson ? '已复制 JSON' : '复制 JSON'}</span>
          </button>
        </div>

        <button
          type="button"
          data-testid="theme-workshop-save-btn"
          onClick={handleSave}
          className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
          style={{ backgroundColor: 'var(--koka-accent)' }}
        >
          <Save className="w-3.5 h-3.5" />
          <span>保存并应用此主题</span>
        </button>
      </div>
    </div>
  );
};
