import { create } from 'zustand';
import { invoke, isTauri } from '@tauri-apps/api/core';
import {
  isValidWorkspaceId,
  type WorkspaceId
} from '../constants';
import {
  applyThemeToDocument,
  BUILTIN_THEMES,
  DEFAULT_THEME_ID,
  parseStoredCustomThemes,
  resolveThemeById,
  validateThemeDefinition,
  type ColorSchemeMode,
  type KokaThemeDefinition
} from '../theme/themeRegistry';

const LOCAL_SHELL_STORAGE_KEY = 'koka_studio_shell_settings_v1';

export interface PersistedShellSettings {
  defaultWorkspace: WorkspaceId;
  themeId: string;
  customThemesJson: string;
  closeToTray: boolean;
}

const DEFAULT_PERSISTED_SETTINGS: PersistedShellSettings = {
  defaultWorkspace: 'game',
  themeId: DEFAULT_THEME_ID,
  customThemesJson: '[]',
  closeToTray: true
};

function loadLocalShellSettings(): PersistedShellSettings {
  try {
    const raw = localStorage.getItem(LOCAL_SHELL_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PERSISTED_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<PersistedShellSettings>;
    return {
      defaultWorkspace: isValidWorkspaceId(parsed.defaultWorkspace)
        ? parsed.defaultWorkspace
        : 'game',
      themeId: typeof parsed.themeId === 'string' && parsed.themeId.trim()
        ? parsed.themeId.trim()
        : DEFAULT_THEME_ID,
      customThemesJson: typeof parsed.customThemesJson === 'string'
        ? parsed.customThemesJson
        : '[]',
      closeToTray: typeof parsed.closeToTray === 'boolean' ? parsed.closeToTray : true
    };
  } catch {
    return { ...DEFAULT_PERSISTED_SETTINGS };
  }
}

function saveLocalShellSettings(settings: PersistedShellSettings): void {
  try {
    localStorage.setItem(LOCAL_SHELL_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // 浏览器无痕或配额满时忽略
  }
}

async function persistToDesktopIfAvailable(settings: PersistedShellSettings): Promise<void> {
  saveLocalShellSettings(settings);
  if (!isTauri()) return;
  try {
    await invoke('core_save_studio_settings', { settings });
  } catch {
    // 后端未就绪时保留本地缓存兜底
  }
}

export type StudioSettingsSection = 'workspaces' | 'themes' | 'ai' | 'tray_license';

interface StudioShellState {
  hydrated: boolean;
  userSwitchedWorkspace: boolean;
  activeWorkspace: WorkspaceId;
  defaultWorkspace: WorkspaceId;
  visitedWorkspaces: Record<WorkspaceId, boolean>;
  themeId: string;
  colorMode: ColorSchemeMode;
  customThemes: KokaThemeDefinition[];
  closeToTray: boolean;
  switcherOpen: boolean;
  studioSettingsOpen: boolean;
  studioSettingsSection: StudioSettingsSection;
  dirtyMap: Record<WorkspaceId, boolean>;

  hydrateFromBackend: () => Promise<void>;
  switchWorkspace: (id: WorkspaceId) => void;
  setDefaultWorkspace: (id: WorkspaceId) => void;
  setThemeId: (themeId: string) => void;
  toggleLightDarkMode: () => void;
  importCustomThemeJson: (jsonText: string) => { ok: true; theme: KokaThemeDefinition } | { ok: false; error: string };
  removeCustomTheme: (themeId: string) => void;
  setCloseToTray: (enabled: boolean) => void;
  setSwitcherOpen: (open: boolean) => void;
  openStudioSettings: (section?: StudioSettingsSection) => void;
  closeStudioSettings: () => void;
  setWorkspaceDirty: (id: WorkspaceId, dirty: boolean) => void;
}

const initialLocal = loadLocalShellSettings();
const initialCustomThemes = parseStoredCustomThemes(initialLocal.customThemesJson);
const initialResolvedTheme = resolveThemeById(initialLocal.themeId, initialCustomThemes);
applyThemeToDocument(initialResolvedTheme);

export const useStudioStore = create<StudioShellState>((set, get) => ({
  hydrated: false,
  userSwitchedWorkspace: false,
  activeWorkspace: initialLocal.defaultWorkspace,
  defaultWorkspace: initialLocal.defaultWorkspace,
  visitedWorkspaces: {
    game: initialLocal.defaultWorkspace === 'game',
    doc: initialLocal.defaultWorkspace === 'doc',
    novel: initialLocal.defaultWorkspace === 'novel'
  },
  themeId: initialResolvedTheme.id,
  colorMode: initialResolvedTheme.mode,
  customThemes: initialCustomThemes,
  closeToTray: initialLocal.closeToTray,
  switcherOpen: false,
  studioSettingsOpen: false,
  studioSettingsSection: 'workspaces',
  dirtyMap: {
    game: false,
    doc: false,
    novel: false
  },

  hydrateFromBackend: async () => {
    if (!isTauri()) {
      set({ hydrated: true });
      return;
    }
    try {
      const remote = await invoke<Partial<PersistedShellSettings>>('core_get_studio_settings');
      if (remote && typeof remote === 'object') {
        const defWs = isValidWorkspaceId(remote.defaultWorkspace)
          ? remote.defaultWorkspace
          : get().defaultWorkspace;
        const customJson = typeof remote.customThemesJson === 'string'
          ? remote.customThemesJson
          : JSON.stringify(get().customThemes);
        const customList = parseStoredCustomThemes(customJson);
        const resolved = resolveThemeById(remote.themeId ?? get().themeId, customList);
        const closeToTray = typeof remote.closeToTray === 'boolean'
          ? remote.closeToTray
          : get().closeToTray;

        applyThemeToDocument(resolved);
        saveLocalShellSettings({
          defaultWorkspace: defWs,
          themeId: resolved.id,
          customThemesJson: JSON.stringify(customList),
          closeToTray
        });

        set(state => {
          // 若用户在启动异步回水前已经主动切换过工作台，绝不强行拉回默认启动页
          const nextActive = state.userSwitchedWorkspace ? state.activeWorkspace : defWs;
          return {
            hydrated: true,
            activeWorkspace: nextActive,
            defaultWorkspace: defWs,
            visitedWorkspaces: {
              ...state.visitedWorkspaces,
              [nextActive]: true
            },
            themeId: resolved.id,
            colorMode: resolved.mode,
            customThemes: customList,
            closeToTray
          };
        });
        return;
      }
    } catch {
      // 使用本地初始配置
    }
    set({ hydrated: true });
  },

  switchWorkspace: (id) => {
    if (!isValidWorkspaceId(id)) return;
    set(state => ({
      userSwitchedWorkspace: true,
      activeWorkspace: id,
      visitedWorkspaces: {
        ...state.visitedWorkspaces,
        [id]: true
      },
      switcherOpen: false
    }));
  },

  setDefaultWorkspace: (id) => {
    if (!isValidWorkspaceId(id)) return;
    const state = get();
    const nextPersisted: PersistedShellSettings = {
      defaultWorkspace: id,
      themeId: state.themeId,
      customThemesJson: JSON.stringify(state.customThemes),
      closeToTray: state.closeToTray
    };
    set({ defaultWorkspace: id });
    void persistToDesktopIfAvailable(nextPersisted);
  },

  setThemeId: (themeId) => {
    const state = get();
    const resolved = resolveThemeById(themeId, state.customThemes);
    applyThemeToDocument(resolved);
    const nextPersisted: PersistedShellSettings = {
      defaultWorkspace: state.defaultWorkspace,
      themeId: resolved.id,
      customThemesJson: JSON.stringify(state.customThemes),
      closeToTray: state.closeToTray
    };
    set({
      themeId: resolved.id,
      colorMode: resolved.mode
    });
    void persistToDesktopIfAvailable(nextPersisted);
  },

  toggleLightDarkMode: () => {
    const state = get();
    const nextId = state.colorMode === 'dark' ? 'gamec-light' : 'gamec-dark';
    get().setThemeId(nextId);
  },

  importCustomThemeJson: (jsonText) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch (err) {
      return {
        ok: false,
        error: `JSON 语法解析失败：${err instanceof Error ? err.message : String(err)}`
      };
    }
    const check = validateThemeDefinition(parsed);
    if (!check.ok) {
      return check;
    }
    const state = get();
    const filtered = state.customThemes.filter(t => t.id !== check.theme.id);
    const nextCustom = [...filtered, check.theme];
    applyThemeToDocument(check.theme);

    const nextPersisted: PersistedShellSettings = {
      defaultWorkspace: state.defaultWorkspace,
      themeId: check.theme.id,
      customThemesJson: JSON.stringify(nextCustom),
      closeToTray: state.closeToTray
    };
    set({
      customThemes: nextCustom,
      themeId: check.theme.id,
      colorMode: check.theme.mode
    });
    void persistToDesktopIfAvailable(nextPersisted);
    return { ok: true, theme: check.theme };
  },

  removeCustomTheme: (themeId) => {
    const state = get();
    if (BUILTIN_THEMES.some(t => t.id === themeId)) return;
    const nextCustom = state.customThemes.filter(t => t.id !== themeId);
    const fallbackTheme = state.themeId === themeId
      ? BUILTIN_THEMES[0]
      : resolveThemeById(state.themeId, nextCustom);
    applyThemeToDocument(fallbackTheme);

    const nextPersisted: PersistedShellSettings = {
      defaultWorkspace: state.defaultWorkspace,
      themeId: fallbackTheme.id,
      customThemesJson: JSON.stringify(nextCustom),
      closeToTray: state.closeToTray
    };
    set({
      customThemes: nextCustom,
      themeId: fallbackTheme.id,
      colorMode: fallbackTheme.mode
    });
    void persistToDesktopIfAvailable(nextPersisted);
  },

  setCloseToTray: (enabled) => {
    const state = get();
    const nextPersisted: PersistedShellSettings = {
      defaultWorkspace: state.defaultWorkspace,
      themeId: state.themeId,
      customThemesJson: JSON.stringify(state.customThemes),
      closeToTray: enabled
    };
    set({ closeToTray: enabled });
    void persistToDesktopIfAvailable(nextPersisted);
    if (isTauri()) {
      void invoke('core_set_close_to_tray', { enabled }).catch(() => {});
    }
  },

  setSwitcherOpen: (open) => set({ switcherOpen: open }),

  openStudioSettings: (section = 'workspaces') =>
    set({
      studioSettingsOpen: true,
      studioSettingsSection: section,
      switcherOpen: false
    }),

  closeStudioSettings: () => set({ studioSettingsOpen: false }),

  setWorkspaceDirty: (id, dirty) =>
    set(state => ({
      dirtyMap: {
        ...state.dirtyMap,
        [id]: dirty
      }
    }))
}));
