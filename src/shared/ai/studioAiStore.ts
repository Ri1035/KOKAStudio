import { create } from 'zustand';
import { invoke, isTauri } from '@tauri-apps/api/core';
import type { WorkspaceId } from '../constants';

export interface StudioAiSettings {
  presetId: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
}

export interface StudioAiPreset {
  id: string;
  name: string;
  baseUrl: string;
  defaultModel: string;
  requiresKey: boolean;
  hint: string;
}

export interface AgentGatewayInfo {
  running: boolean;
  port: number;
  baseUrl: string;
  discoveryPath: string | null;
  activeWorkspace: WorkspaceId;
  gameDir: string | null;
  docDir: string | null;
  novelDir: string | null;
  novelAgentPort: number | null;
  writesEnabled: boolean;
}

export interface AgentGatewaySyncPatch {
  activeWorkspace?: WorkspaceId;
  gameDir?: string;
  docDir?: string;
  novelDir?: string;
  writesEnabled?: boolean;
}

export const STUDIO_AI_PRESETS: StudioAiPreset[] = [
  {
    id: 'ollama',
    name: 'Ollama (本地)',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: '',
    requiresKey: false,
    hint: '本地服务无需 API Key；启动 ollama serve 后点击「拉取模型列表」选择已安装的模型。'
  },
  {
    id: 'lm_studio',
    name: 'LM Studio (本地)',
    baseUrl: 'http://localhost:1234/v1',
    defaultModel: 'local-model',
    requiresKey: false,
    hint: '在 LM Studio Local Server 中开启服务后填入对应模型标识。'
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    requiresKey: true,
    hint: '填入 DeepSeek API Key 即可使用，密钥仅保存在本地独立配置中并同步至三工作台。'
  },
  {
    id: 'openai',
    name: 'OpenAI 兼容',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    requiresKey: true,
    hint: '支持任意兼容 /v1/chat/completions 协议的服务（如 OpenAI、DeepSeek、OneAPI、SiliconFlow 等）。'
  }
];

export const DEFAULT_STUDIO_AI_SETTINGS: StudioAiSettings = {
  presetId: 'ollama',
  baseUrl: 'http://localhost:11434/v1',
  apiKey: '',
  model: '',
  temperature: 0.4
};

export const STUDIO_AI_SETTINGS_STORAGE_KEY = 'koka_studio_ai_settings_v1';
export const LEGACY_GAME_AI_SETTINGS_KEY = 'game_canvas_ai_settings_v1';

export function normalizeStudioAiSettings(raw?: Partial<StudioAiSettings> | null): StudioAiSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_STUDIO_AI_SETTINGS };
  }
  const presetId =
    typeof raw.presetId === 'string' && raw.presetId.trim()
      ? raw.presetId.trim()
      : DEFAULT_STUDIO_AI_SETTINGS.presetId;
  const baseUrl =
    typeof raw.baseUrl === 'string' && raw.baseUrl.trim()
      ? raw.baseUrl.trim()
      : DEFAULT_STUDIO_AI_SETTINGS.baseUrl;
  const apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
  const model = typeof raw.model === 'string' ? raw.model.trim() : '';
  const rawTemp = typeof raw.temperature === 'number' ? raw.temperature : Number(raw.temperature);
  const temperature = Number.isFinite(rawTemp)
    ? Math.max(0, Math.min(2, Math.round(rawTemp * 100) / 100))
    : DEFAULT_STUDIO_AI_SETTINGS.temperature;

  return {
    presetId,
    baseUrl,
    apiKey,
    model,
    temperature
  };
}

export function loadLocalStudioAiSettings(): StudioAiSettings {
  try {
    const primary = localStorage.getItem(STUDIO_AI_SETTINGS_STORAGE_KEY);
    if (primary) {
      return normalizeStudioAiSettings(JSON.parse(primary) as Partial<StudioAiSettings>);
    }
    const legacy = localStorage.getItem(LEGACY_GAME_AI_SETTINGS_KEY);
    if (legacy) {
      return normalizeStudioAiSettings(JSON.parse(legacy) as Partial<StudioAiSettings>);
    }
  } catch {
    // 忽略本地存储读取或解析失败
  }
  return { ...DEFAULT_STUDIO_AI_SETTINGS };
}

export function saveLocalStudioAiSettings(settings: StudioAiSettings): void {
  const serialized = JSON.stringify(settings);
  try {
    localStorage.setItem(STUDIO_AI_SETTINGS_STORAGE_KEY, serialized);
  } catch {
    // 浏览器无痕或配额满时忽略
  }
  try {
    localStorage.setItem(LEGACY_GAME_AI_SETTINGS_KEY, serialized);
  } catch {
    // 兼容旧 key 写入失败时忽略
  }
}

interface StudioAiStoreState {
  settings: StudioAiSettings;
  hydrated: boolean;
  gatewayInfo: AgentGatewayInfo | null;

  hydrateAiAndGateway: () => Promise<StudioAiSettings>;
  updateAndSyncSettings: (
    next: Partial<StudioAiSettings>,
    desktopFallbackSave?: (cleaned: StudioAiSettings) => Promise<void>
  ) => Promise<StudioAiSettings>;
  syncSettingsFromExternal: (next: Partial<StudioAiSettings>) => StudioAiSettings;
  refreshGatewayInfo: () => Promise<AgentGatewayInfo | null>;
  setGatewayWritesEnabled: (enabled: boolean) => Promise<AgentGatewayInfo | null>;
  syncActiveWorkspaceToGateway: (ws: WorkspaceId) => Promise<AgentGatewayInfo | null>;
  syncGatewayPatch: (patch: AgentGatewaySyncPatch) => Promise<AgentGatewayInfo | null>;
}

export const useStudioAiStore = create<StudioAiStoreState>((set, get) => ({
  settings: loadLocalStudioAiSettings(),
  hydrated: false,
  gatewayInfo: null,

  hydrateAiAndGateway: async () => {
    const localSettings = loadLocalStudioAiSettings();

    if (!isTauri()) {
      set({
        settings: localSettings,
        hydrated: true
      });
      return localSettings;
    }

    let resolved = localSettings;
    try {
      const remote = await invoke<Partial<StudioAiSettings>>('core_load_ai_settings');
      if (remote && typeof remote === 'object') {
        resolved = normalizeStudioAiSettings({ ...localSettings, ...remote });
        saveLocalStudioAiSettings(resolved);
      }
    } catch {
      // 后端未就绪时保留本地缓存
    }

    set({
      settings: resolved,
      hydrated: true
    });

    await get().refreshGatewayInfo();
    return resolved;
  },

  updateAndSyncSettings: async (next, desktopFallbackSave) => {
    const merged = normalizeStudioAiSettings({
      ...get().settings,
      ...next
    });

    if (isTauri()) {
      try {
        await invoke('core_sync_ai_settings_to_all', { settings: merged });
      } catch {
        if (desktopFallbackSave) {
          await desktopFallbackSave(merged);
        } else {
          await invoke('core_save_ai_settings', { settings: merged });
        }
      }
    }

    saveLocalStudioAiSettings(merged);
    set({
      settings: merged,
      hydrated: true
    });
    return merged;
  },

  syncSettingsFromExternal: (next) => {
    const merged = normalizeStudioAiSettings({
      ...get().settings,
      ...next
    });
    saveLocalStudioAiSettings(merged);
    set({
      settings: merged,
      hydrated: true
    });
    return merged;
  },

  refreshGatewayInfo: async () => {
    if (!isTauri()) {
      return get().gatewayInfo;
    }
    try {
      const info = await invoke<AgentGatewayInfo>('core_agent_gateway_info');
      if (info && typeof info === 'object') {
        set({ gatewayInfo: info });
        return info;
      }
    } catch {
      // 网关尚未就绪时保持现有状态
    }
    return get().gatewayInfo;
  },

  setGatewayWritesEnabled: async (enabled) => {
    if (!isTauri()) {
      const current = get().gatewayInfo;
      if (!current) return null;
      const updated: AgentGatewayInfo = { ...current, writesEnabled: enabled };
      set({ gatewayInfo: updated });
      return updated;
    }
    const info = await invoke<AgentGatewayInfo>('core_agent_gateway_sync', {
      patch: { writesEnabled: enabled } satisfies AgentGatewaySyncPatch
    });
    set({ gatewayInfo: info });
    return info;
  },

  syncActiveWorkspaceToGateway: async (ws) => {
    if (!isTauri()) {
      const current = get().gatewayInfo;
      if (!current) return null;
      const updated: AgentGatewayInfo = { ...current, activeWorkspace: ws };
      set({ gatewayInfo: updated });
      return updated;
    }
    try {
      const info = await invoke<AgentGatewayInfo>('core_agent_gateway_sync', {
        patch: { activeWorkspace: ws } satisfies AgentGatewaySyncPatch
      });
      set({ gatewayInfo: info });
      return info;
    } catch {
      return get().gatewayInfo;
    }
  },

  syncGatewayPatch: async (patch) => {
    if (!isTauri()) {
      const current = get().gatewayInfo;
      if (!current) return null;
      const updated: AgentGatewayInfo = {
        ...current,
        ...(patch.activeWorkspace !== undefined ? { activeWorkspace: patch.activeWorkspace } : {}),
        ...(patch.gameDir !== undefined ? { gameDir: patch.gameDir } : {}),
        ...(patch.docDir !== undefined ? { docDir: patch.docDir } : {}),
        ...(patch.novelDir !== undefined ? { novelDir: patch.novelDir } : {}),
        ...(patch.writesEnabled !== undefined ? { writesEnabled: patch.writesEnabled } : {})
      };
      set({ gatewayInfo: updated });
      return updated;
    }
    try {
      const info = await invoke<AgentGatewayInfo>('core_agent_gateway_sync', { patch });
      set({ gatewayInfo: info });
      return info;
    } catch {
      return get().gatewayInfo;
    }
  }
}));
