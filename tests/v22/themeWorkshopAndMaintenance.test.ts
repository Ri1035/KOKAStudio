import { describe, expect, it } from 'vitest';
import {
  WORKSHOP_PRESET_PALETTES,
  classifyContrastGrade,
  computeContrastRatio,
  createThemeDraftFromBase,
  deriveThemeTokensFromSeed,
  evaluateThemeReadability,
  mixHexColors,
  slugifyThemeId
} from '@studio/shared/theme/themeWorkshop';
import { BUILTIN_THEMES, validateThemeDefinition } from '@studio/shared/theme/themeRegistry';
import { useStudioStore } from '@studio/shared/shell/studioStore';
import {
  evaluateBackupReminder,
  formatBytesCompact
} from '@studio/shared/shell/MaintenancePanel';

describe('v2.2 可视化 UI 主题工坊算法与存储', () => {
  it('能从 5 个核心色智能派生合法 13 项令牌并通过主题校验', () => {
    for (const preset of WORKSHOP_PRESET_PALETTES) {
      const tokens = deriveThemeTokensFromSeed(preset.seed, preset.mode);
      const res = validateThemeDefinition({
        id: `custom-${preset.id}`,
        name: preset.name,
        description: preset.description,
        mode: preset.mode,
        tokens
      });
      expect(res.ok).toBe(true);
      const checks = evaluateThemeReadability(tokens);
      // 主文字与画布/表面对比度必须达到 AA 及以上（>= 4.5）
      expect(checks[0]!.ratio).toBeGreaterThanOrEqual(4.5);
      expect(checks[1]!.ratio).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('WCAG 2.1 对比度计算与色彩混合精确一致', () => {
    expect(computeContrastRatio('#ffffff', '#000000')).toBe(21);
    expect(computeContrastRatio('#000000', '#000000')).toBe(1);
    expect(classifyContrastGrade(7.5)).toBe('AAA');
    expect(classifyContrastGrade(4.8)).toBe('AA');
    expect(classifyContrastGrade(3.2)).toBe('AA-Large');
    expect(classifyContrastGrade(2.1)).toBe('Low');

    expect(mixHexColors('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(slugifyThemeId('My Emerald Studio')).toBe('custom-my-emerald-studio');
    expect(slugifyThemeId('翡翠森境')).toMatch(/^custom-theme-[a-z0-9]+$/);
  });

  it('createThemeDraftFromBase 与 store.upsertCustomTheme 可完整保存并切换主题', () => {
    const draft = createThemeDraftFromBase(BUILTIN_THEMES[0]!);
    expect(draft.id).toBe('custom-gamec-dark');
    const tokens = deriveThemeTokensFromSeed(WORKSHOP_PRESET_PALETTES[0]!.seed, 'dark');
    const saved = useStudioStore.getState().upsertCustomTheme({
      id: 'custom-v22-emerald',
      name: '测试翡翠主题',
      description: '单测定制',
      mode: 'dark',
      tokens
    });
    expect(saved.ok).toBe(true);
    expect(useStudioStore.getState().themeId).toBe('custom-v22-emerald');
    expect(useStudioStore.getState().customThemes.some(t => t.id === 'custom-v22-emerald')).toBe(true);

    // 清理恢复默认
    useStudioStore.getState().removeCustomTheme('custom-v22-emerald');
    expect(useStudioStore.getState().themeId).toBe(BUILTIN_THEMES[0]!.id);
  });
});

describe('v2.2 本地巡检维护与定期备份提醒逻辑', () => {
  it('formatBytesCompact 正确格式化不同量级字节数', () => {
    expect(formatBytesCompact(0)).toBe('0 B');
    expect(formatBytesCompact(512)).toBe('512 B');
    expect(formatBytesCompact(2048)).toBe('2.0 KB');
    expect(formatBytesCompact(5 * 1024 * 1024)).toBe('5.00 MB');
  });

  it('evaluateBackupReminder 按天数周期准确判定是否到期提醒', () => {
    const dayMs = 24 * 60 * 60 * 1000;
    const now = 1_800_000_000_000;

    expect(evaluateBackupReminder(undefined, 0, now).due).toBe(false);
    expect(evaluateBackupReminder(undefined, 7, now).due).toBe(true);
    expect(evaluateBackupReminder(now - 2 * dayMs, 7, now).due).toBe(false);
    expect(evaluateBackupReminder(now - 8 * dayMs, 7, now).due).toBe(true);
    expect(evaluateBackupReminder(now - 8 * dayMs, 7, now).daysSinceLast).toBe(8);
  });

  it('store 支持持久化备份周期设置并记录最近备份时间', () => {
    const store = useStudioStore.getState();
    store.setBackupReminderDays(14);
    expect(useStudioStore.getState().backupReminderDays).toBe(14);

    store.markBackupCompleted(1_760_000_000_000);
    expect(useStudioStore.getState().lastBackupAtMs).toBe(1_760_000_000_000);
  });
});
