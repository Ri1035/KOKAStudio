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

export type StorageTargetId = 'root' | 'game' | 'doc' | 'novel';

export interface PersistedShellSettings {
  defaultWorkspace: WorkspaceId;
  themeId: string;
  customThemesJson: string;
  closeToTray: boolean;
  storageRootDir?: string;
  gameStorageDir?: string;
  docStorageDir?: string;
  novelStorageDir?: string;
  backupDir?: string;
  backupReminderDays: number;
  lastBackupAtMs?: number;
}

export interface StudioStoragePathsInfo {
  defaultRoot: string;
  storageRootDir: string;
  gameDir: string;
  docDir: string;
  novelDir: string;
  isCustomRoot: boolean;
  isCustomGame: boolean;
  isCustomDoc: boolean;
  isCustomNovel: boolean;
}

const DEFAULT_PERSISTED_SETTINGS: PersistedShellSettings = {
  defaultWorkspace: 'game',
  themeId: DEFAULT_THEME_ID,
  customThemesJson: '[]',
  closeToTray: true,
  backupReminderDays: 7
};

function cleanOptionalDir(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed ? trimmed : undefined;
}

function buildFallbackStoragePaths(settings: PersistedShellSettings): StudioStoragePathsInfo {
  const defaultRoot = '文档\\KOKAStudio';
  const effectiveRoot = settings.storageRootDir || defaultRoot;
  return {
    defaultRoot,
    storageRootDir: effectiveRoot,
    gameDir: settings.gameStorageDir || `${effectiveRoot}\\游戏构建`,
    docDir: settings.docStorageDir || `${effectiveRoot}\\文档批注`,
    novelDir: settings.novelStorageDir || `${effectiveRoot}\\小说创作`,
    isCustomRoot: Boolean(settings.storageRootDir),
    isCustomGame: Boolean(settings.gameStorageDir),
    isCustomDoc: Boolean(settings.docStorageDir),
    isCustomNovel: Boolean(settings.novelStorageDir)
  };
}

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
      closeToTray: typeof parsed.closeToTray === 'boolean' ? parsed.closeToTray : true,
      storageRootDir: cleanOptionalDir(parsed.storageRootDir),
      gameStorageDir: cleanOptionalDir(parsed.gameStorageDir),
      docStorageDir: cleanOptionalDir(parsed.docStorageDir),
      novelStorageDir: cleanOptionalDir(parsed.novelStorageDir),
      backupDir: cleanOptionalDir(parsed.backupDir),
      backupReminderDays:
        typeof parsed.backupReminderDays === 'number' && Number.isFinite(parsed.backupReminderDays)
          ? Math.max(0, Math.min(365, Math.round(parsed.backupReminderDays)))
          : 7,
      lastBackupAtMs:
        typeof parsed.lastBackupAtMs === 'number' && parsed.lastBackupAtMs > 0
          ? parsed.lastBackupAtMs
          : undefined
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

export type StudioSettingsSection =
  | 'workspaces'
  | 'themes'
  | 'ai'
  | 'storage'
  | 'maintenance'
  | 'tray_license';

interface StudioShellState {
  hydrated: boolean;
  userSwitchedWorkspace: boolean;
  /** 跨工作台联动机制总开关（按用户指令当前暂缓，保留底层代码待后续指令再开启） */
  ipLinkFeatureEnabled: boolean;
  activeWorkspace: WorkspaceId;
  defaultWorkspace: WorkspaceId;
  visitedWorkspaces: Record<WorkspaceId, boolean>;
  themeId: string;
  colorMode: ColorSchemeMode;
  customThemes: KokaThemeDefinition[];
  closeToTray: boolean;
  storageRootDir?: string;
  gameStorageDir?: string;
  docStorageDir?: string;
  novelStorageDir?: string;
  backupDir?: string;
  backupReminderDays: number;
  lastBackupAtMs?: number;
  storagePaths: StudioStoragePathsInfo;
  switcherOpen: boolean;
  studioSettingsOpen: boolean;
  studioSettingsSection: StudioSettingsSection;
  dirtyMap: Record<WorkspaceId, boolean>;

  hydrateFromBackend: () => Promise<void>;
  refreshStoragePaths: () => Promise<StudioStoragePathsInfo>;
  setStorageDirOverride: (target: StorageTargetId, dirPath?: string) => Promise<StudioStoragePathsInfo>;
  pickAndSetStorageDir: (target: StorageTargetId) => Promise<string | null>;
  openStorageDir: (target: StorageTargetId) => Promise<string | null>;
  switchWorkspace: (id: WorkspaceId) => void;
  setDefaultWorkspace: (id: WorkspaceId) => void;
  setThemeId: (themeId: string) => void;
  toggleLightDarkMode: () => void;
  upsertCustomTheme: (theme: KokaThemeDefinition) => { ok: true; theme: KokaThemeDefinition } | { ok: false; error: string };
  importCustomThemeJson: (jsonText: string) => { ok: true; theme: KokaThemeDefinition } | { ok: false; error: string };
  removeCustomTheme: (themeId: string) => void;
  setBackupDir: (dirPath?: string) => Promise<void>;
  pickAndSetBackupDir: () => Promise<string | null>;
  setBackupReminderDays: (days: number) => void;
  markBackupCompleted: (timestampMs: number) => void;
  setCloseToTray: (enabled: boolean) => void;
  setSwitcherOpen: (open: boolean) => void;
  openStudioSettings: (section?: StudioSettingsSection) => void;
  closeStudioSettings: () => void;
  setWorkspaceDirty: (id: WorkspaceId, dirty: boolean) => void;
}

function buildPersistedFromState(state: StudioShellState): PersistedShellSettings {
  return {
    defaultWorkspace: state.defaultWorkspace,
    themeId: state.themeId,
    customThemesJson: JSON.stringify(state.customThemes),
    closeToTray: state.closeToTray,
    storageRootDir: state.storageRootDir,
    gameStorageDir: state.gameStorageDir,
    docStorageDir: state.docStorageDir,
    novelStorageDir: state.novelStorageDir,
    backupDir: state.backupDir,
    backupReminderDays: state.backupReminderDays,
    lastBackupAtMs: state.lastBackupAtMs
  };
}

const initialLocal = loadLocalShellSettings();
const initialCustomThemes = parseStoredCustomThemes(initialLocal.customThemesJson);
const initialResolvedTheme = resolveThemeById(initialLocal.themeId, initialCustomThemes);
applyThemeToDocument(initialResolvedTheme);

export const useStudioStore = create<StudioShellState>((set, get) => ({
  hydrated: false,
  userSwitchedWorkspace: false,
  ipLinkFeatureEnabled: false,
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
  storageRootDir: initialLocal.storageRootDir,
  gameStorageDir: initialLocal.gameStorageDir,
  docStorageDir: initialLocal.docStorageDir,
  novelStorageDir: initialLocal.novelStorageDir,
  backupDir: initialLocal.backupDir,
  backupReminderDays: initialLocal.backupReminderDays,
  lastBackupAtMs: initialLocal.lastBackupAtMs,
  storagePaths: buildFallbackStoragePaths(initialLocal),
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
        const storageRootDir = cleanOptionalDir(remote.storageRootDir);
        const gameStorageDir = cleanOptionalDir(remote.gameStorageDir);
        const docStorageDir = cleanOptionalDir(remote.docStorageDir);
        const novelStorageDir = cleanOptionalDir(remote.novelStorageDir);
        const backupDir = cleanOptionalDir(remote.backupDir);
        const backupReminderDays =
          typeof remote.backupReminderDays === 'number' && Number.isFinite(remote.backupReminderDays)
            ? Math.max(0, Math.min(365, Math.round(remote.backupReminderDays)))
            : get().backupReminderDays;
        const lastBackupAtMs =
          typeof remote.lastBackupAtMs === 'number' && remote.lastBackupAtMs > 0
            ? remote.lastBackupAtMs
            : get().lastBackupAtMs;

        const nextPersisted: PersistedShellSettings = {
          defaultWorkspace: defWs,
          themeId: resolved.id,
          customThemesJson: JSON.stringify(customList),
          closeToTray,
          storageRootDir,
          gameStorageDir,
          docStorageDir,
          novelStorageDir,
          backupDir,
          backupReminderDays,
          lastBackupAtMs
        };

        applyThemeToDocument(resolved);
        saveLocalShellSettings(nextPersisted);

        let remotePaths: StudioStoragePathsInfo = buildFallbackStoragePaths(nextPersisted);
        try {
          const fetched = await invoke<StudioStoragePathsInfo>('core_get_storage_paths');
          if (fetched && typeof fetched.storageRootDir === 'string') {
            remotePaths = fetched;
          }
        } catch {
          // 回退至前端构造的路径摘要
        }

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
            closeToTray,
            storageRootDir,
            gameStorageDir,
            docStorageDir,
            novelStorageDir,
            backupDir,
            backupReminderDays,
            lastBackupAtMs,
            storagePaths: remotePaths
          };
        });
        return;
      }
    } catch {
      // 使用本地初始配置
    }
    set({ hydrated: true });
  },

  refreshStoragePaths: async () => {
    const fallback = buildFallbackStoragePaths(buildPersistedFromState(get()));
    if (!isTauri()) {
      set({ storagePaths: fallback });
      return fallback;
    }
    try {
      const remote = await invoke<StudioStoragePathsInfo>('core_get_storage_paths');
      if (remote && typeof remote.storageRootDir === 'string') {
        set({ storagePaths: remote });
        return remote;
      }
    } catch {
      // 忽略异常回退本地计算值
    }
    set({ storagePaths: fallback });
    return fallback;
  },

  setStorageDirOverride: async (target, dirPath) => {
    const cleaned = cleanOptionalDir(dirPath);
    const patch: Partial<StudioShellState> =
      target === 'root'
        ? { storageRootDir: cleaned }
        : target === 'game'
          ? { gameStorageDir: cleaned }
          : target === 'doc'
            ? { docStorageDir: cleaned }
            : { novelStorageDir: cleaned };

    set(patch);
    const persisted = buildPersistedFromState(get());
    await persistToDesktopIfAvailable(persisted);
    return get().refreshStoragePaths();
  },

  pickAndSetStorageDir: async (target) => {
    if (!isTauri()) return null;
    const paths = get().storagePaths;
    const titleMap: Record<StorageTargetId, string> = {
      root: '选择 KOKAStudio 默认存储总根目录',
      game: '选择「游戏构建」默认存储目录',
      doc: '选择「文档批注」默认存储目录',
      novel: '选择「小说创作」默认存储目录'
    };
    const defaultDir =
      target === 'root'
        ? paths.storageRootDir
        : target === 'game'
          ? paths.gameDir
          : target === 'doc'
            ? paths.docDir
            : paths.novelDir;
    const picked = await invoke<string | null>('core_pick_storage_dir', {
      title: titleMap[target],
      defaultDir
    });
    if (!picked) return null;
    await get().setStorageDirOverride(target, picked);
    return picked;
  },

  openStorageDir: async (target) => {
    if (!isTauri()) return null;
    return invoke<string>('core_ensure_and_open_storage_dir', { target });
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
    set({ defaultWorkspace: id });
    void persistToDesktopIfAvailable(buildPersistedFromState(get()));
  },

  setThemeId: (themeId) => {
    const state = get();
    const resolved = resolveThemeById(themeId, state.customThemes);
    applyThemeToDocument(resolved);
    set({
      themeId: resolved.id,
      colorMode: resolved.mode
    });
    void persistToDesktopIfAvailable(buildPersistedFromState(get()));
  },

  toggleLightDarkMode: () => {
    const state = get();
    const nextId = state.colorMode === 'dark' ? 'gamec-light' : 'gamec-dark';
    get().setThemeId(nextId);
  },

  upsertCustomTheme: (theme) => {
    const check = validateThemeDefinition(theme);
    if (!check.ok) {
      return check;
    }
    const state = get();
    const filtered = state.customThemes.filter(t => t.id !== check.theme.id);
    const nextCustom = [...filtered, check.theme];
    applyThemeToDocument(check.theme);

    set({
      customThemes: nextCustom,
      themeId: check.theme.id,
      colorMode: check.theme.mode
    });
    void persistToDesktopIfAvailable(buildPersistedFromState(get()));
    return { ok: true, theme: check.theme };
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
    return get().upsertCustomTheme(parsed as KokaThemeDefinition);
  },

  setBackupDir: async (dirPath) => {
    set({ backupDir: cleanOptionalDir(dirPath) });
    await persistToDesktopIfAvailable(buildPersistedFromState(get()));
  },

  pickAndSetBackupDir: async () => {
    if (!isTauri()) return null;
    const defaultDir = get().backupDir || get().storagePaths.storageRootDir;
    const picked = await invoke<string | null>('core_pick_storage_dir', {
      title: '选择 KOKAStudio 本地增量备份目录',
      defaultDir
    });
    if (!picked) return null;
    await get().setBackupDir(picked);
    return picked;
  },

  setBackupReminderDays: (days) => {
    const safeDays = Number.isFinite(days) ? Math.max(0, Math.min(365, Math.round(days))) : 7;
    set({ backupReminderDays: safeDays });
    void persistToDesktopIfAvailable(buildPersistedFromState(get()));
  },

  markBackupCompleted: (timestampMs) => {
    if (!Number.isFinite(timestampMs) || timestampMs <= 0) return;
    set({ lastBackupAtMs: timestampMs });
    void persistToDesktopIfAvailable(buildPersistedFromState(get()));
  },

  removeCustomTheme: (themeId) => {
    const state = get();
    if (BUILTIN_THEMES.some(t => t.id === themeId)) return;
    const nextCustom = state.customThemes.filter(t => t.id !== themeId);
    const fallbackTheme = state.themeId === themeId
      ? BUILTIN_THEMES[0]
      : resolveThemeById(state.themeId, nextCustom);
    applyThemeToDocument(fallbackTheme);

    set({
      customThemes: nextCustom,
      themeId: fallbackTheme.id,
      colorMode: fallbackTheme.mode
    });
    void persistToDesktopIfAvailable(buildPersistedFromState(get()));
  },

  setCloseToTray: (enabled) => {
    set({ closeToTray: enabled });
    void persistToDesktopIfAvailable(buildPersistedFromState(get()));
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
