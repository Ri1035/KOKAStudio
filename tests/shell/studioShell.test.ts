import { beforeEach, describe, expect, it } from 'vitest';
import { STUDIO_VERSION, WORKSPACE_LIST } from '../../src/shared/constants';
import {
  BUILTIN_THEMES,
  exportThemeTemplateJson,
  resolveThemeById,
  validateThemeDefinition
} from '../../src/shared/theme/themeRegistry';
import { useStudioStore } from '../../src/shared/shell/studioStore';

describe('KOKAStudio 外壳状态、两段版本号与 UI 主题替换引擎', () => {
  beforeEach(() => {
    localStorage.clear();
    useStudioStore.setState({
      activeWorkspace: 'game',
      defaultWorkspace: 'game',
      visitedWorkspaces: { game: true, doc: false, novel: false },
      themeId: 'gamec-dark',
      colorMode: 'dark',
      customThemes: [],
      switcherOpen: false,
      studioSettingsOpen: false
    });
  });

  it('版本号严格遵守两段式（逢 10 进 1）且默认打开页面为 game（游戏构建）', () => {
    expect(STUDIO_VERSION).toMatch(/^v\d+\.[0-9]$/);
    expect(useStudioStore.getState().defaultWorkspace).toBe('game');
    expect(useStudioStore.getState().activeWorkspace).toBe('game');
    expect(WORKSPACE_LIST.map(w => w.id)).toEqual(['game', 'doc', 'novel']);
  });

  it('切换工作台时自动记录懒挂载保活状态并支持修改默认打开页面', () => {
    const store = useStudioStore.getState();
    expect(store.visitedWorkspaces.doc).toBe(false);

    store.switchWorkspace('doc');
    expect(useStudioStore.getState().activeWorkspace).toBe('doc');
    expect(useStudioStore.getState().visitedWorkspaces.doc).toBe(true);
    expect(useStudioStore.getState().visitedWorkspaces.game).toBe(true);

    store.setDefaultWorkspace('novel');
    expect(useStudioStore.getState().defaultWorkspace).toBe('novel');
    const saved = JSON.parse(localStorage.getItem('koka_studio_shell_settings_v1') || '{}');
    expect(saved.defaultWorkspace).toBe('novel');
  });

  it('支持切换内置主题及导入、持久化与删除自定义 JSON 主题包', () => {
    const store = useStudioStore.getState();
    store.setThemeId('gamec-light');
    expect(useStudioStore.getState().colorMode).toBe('light');
    expect(document.documentElement.getAttribute('data-koka-theme')).toBe('gamec-light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    const tplJson = exportThemeTemplateJson(BUILTIN_THEMES[0]);
    const tplObj = JSON.parse(tplJson);
    tplObj.id = 'cyber-violet';
    tplObj.name = '紫晶暗夜';
    tplObj.tokens.accent = '#a855f7';

    const importRes = store.importCustomThemeJson(JSON.stringify(tplObj));
    expect(importRes.ok).toBe(true);
    expect(useStudioStore.getState().themeId).toBe('cyber-violet');
    expect(resolveThemeById('cyber-violet', useStudioStore.getState().customThemes).name).toBe('紫晶暗夜');

    store.removeCustomTheme('cyber-violet');
    expect(useStudioStore.getState().themeId).toBe('gamec-dark');
    expect(useStudioStore.getState().customThemes).toHaveLength(0);
  });

  it('拒绝与内置主题重名或包含非法色值的主题配置', () => {
    const badDuplicate = validateThemeDefinition({
      ...BUILTIN_THEMES[0],
      id: 'gamec-dark'
    });
    expect(badDuplicate.ok).toBe(false);

    const badColor = validateThemeDefinition({
      ...BUILTIN_THEMES[0],
      id: 'bad-color-theme',
      tokens: {
        ...BUILTIN_THEMES[0].tokens,
        accent: 'javascript:alert(1)'
      }
    });
    expect(badColor.ok).toBe(false);
  });
});
