import React, { useEffect, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import {
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  ExternalLink,
  FolderKanban,
  FolderOpen,
  Globe,
  HardDrive,
  KeyRound,
  Layers,
  Link2,
  Minimize2,
  Palette,
  Power,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Unlink,
  Upload,
  X
} from 'lucide-react';
import {
  STUDIO_MAIN_ICON,
  STUDIO_NAME,
  STUDIO_VERSION,
  WORKSPACE_ENGINE_VERSIONS,
  WORKSPACE_LIST,
  WORKSPACE_MAP
} from '../constants';
import {
  clearAllDocCrashDrafts,
  listDocCrashDrafts
} from '../../workspaces/doc/core/docCrashRecovery';
import {
  clearRecoveryDraft as clearGameRecoveryDraft,
  hasRecoveryDraft as hasGameRecoveryDraft
} from '../../workspaces/game/hooks/useAutoSave';
import {
  buildUnifiedAgentPrompt,
  listStudioAiModels
} from '../ai/studioAiClient';
import {
  STUDIO_AI_PRESETS,
  useStudioAiStore,
  type StudioAiSettings
} from '../ai/studioAiStore';
import {
  BUILTIN_THEMES,
  exportThemeTemplateJson,
  resolveThemeById
} from '../theme/themeRegistry';
import {
  useStudioStore,
  type StorageTargetId,
  type StudioSettingsSection
} from './studioStore';
import { ThemeWorkshopPanel } from './ThemeWorkshopPanel';
import { MaintenancePanel } from './MaintenancePanel';
import {
  getNovelEntityKindLabel,
  isDemoIpBundle,
  useIpWorkspaceStore
} from '../workspace-link/ipWorkspaceStore';
import {
  DEFAULT_BROWSER_LICENSE_STATUS,
  activateOfflineLicense,
  activateOnlineLicense,
  buildLicenseReceiptText,
  deactivateLicense,
  fetchLicenseStatus,
  getLicenseModeMeta,
  parseLicenseTokenPreview,
  type LicenseStatusView
} from '../license/licenseClient';

export const StudioSettingsModal: React.FC = () => {
  const open = useStudioStore(s => s.studioSettingsOpen);
  const section = useStudioStore(s => s.studioSettingsSection);
  const activeWorkspace = useStudioStore(s => s.activeWorkspace);
  const defaultWorkspace = useStudioStore(s => s.defaultWorkspace);
  const themeId = useStudioStore(s => s.themeId);
  const customThemes = useStudioStore(s => s.customThemes);
  const closeToTray = useStudioStore(s => s.closeToTray);
  const ipLinkFeatureEnabled = useStudioStore(s => s.ipLinkFeatureEnabled);
  const storagePaths = useStudioStore(s => s.storagePaths);

  const closeStudioSettings = useStudioStore(s => s.closeStudioSettings);
  const openStudioSettings = useStudioStore(s => s.openStudioSettings);
  const switchWorkspace = useStudioStore(s => s.switchWorkspace);
  const setDefaultWorkspace = useStudioStore(s => s.setDefaultWorkspace);
  const setThemeId = useStudioStore(s => s.setThemeId);
  const upsertCustomTheme = useStudioStore(s => s.upsertCustomTheme);
  const importCustomThemeJson = useStudioStore(s => s.importCustomThemeJson);
  const removeCustomTheme = useStudioStore(s => s.removeCustomTheme);
  const setCloseToTray = useStudioStore(s => s.setCloseToTray);
  const refreshStoragePaths = useStudioStore(s => s.refreshStoragePaths);
  const pickAndSetStorageDir = useStudioStore(s => s.pickAndSetStorageDir);
  const setStorageDirOverride = useStudioStore(s => s.setStorageDirOverride);
  const openStorageDir = useStudioStore(s => s.openStorageDir);

  const [storageBusyTarget, setStorageBusyTarget] = useState<StorageTargetId | null>(null);
  const [crashRefreshTick, setCrashRefreshTick] = useState(0);
  void crashRefreshTick;

  const [themeJsonInput, setThemeJsonInput] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatusView>(
    DEFAULT_BROWSER_LICENSE_STATUS
  );
  const [licenseActivateMode, setLicenseActivateMode] = useState<'offline' | 'online'>('offline');
  const [licenseInput, setLicenseInput] = useState('');
  const [onlineServerUrl, setOnlineServerUrl] = useState('http://127.0.0.1:8787');
  const [onlineActivationCode, setOnlineActivationCode] = useState('');
  const [onlineEmail, setOnlineEmail] = useState('');
  const [activatingLicense, setActivatingLicense] = useState(false);
  const [deactivatingLicense, setDeactivatingLicense] = useState(false);
  const [copiedMachineId, setCopiedMachineId] = useState(false);
  const [copiedReceipt, setCopiedReceipt] = useState(false);

  // 全局统一 AI 配置与外部 Agent HTTP 网关状态
  const aiSettings = useStudioAiStore(s => s.settings);
  const gatewayInfo = useStudioAiStore(s => s.gatewayInfo);
  const hydrateAiAndGateway = useStudioAiStore(s => s.hydrateAiAndGateway);
  const updateAndSyncSettings = useStudioAiStore(s => s.updateAndSyncSettings);
  const refreshGatewayInfo = useStudioAiStore(s => s.refreshGatewayInfo);
  const setGatewayWritesEnabled = useStudioAiStore(s => s.setGatewayWritesEnabled);

  const [aiDraft, setAiDraft] = useState<StudioAiSettings>(aiSettings);
  const [showApiKey, setShowApiKey] = useState(false);
  const [fetchedModels, setFetchedModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [savingAi, setSavingAi] = useState(false);
  const [refreshingGateway, setRefreshingGateway] = useState(false);
  const [togglingWrites, setTogglingWrites] = useState(false);
  const [promptPreviewOpen, setPromptPreviewOpen] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  // 同 IP 项目包（koka-workspace.json）跨页只读联动状态
  const ipBundle = useIpWorkspaceStore(s => s.bundle);
  const novelEntities = useIpWorkspaceStore(s => s.novelEntities);
  const loadingEntities = useIpWorkspaceStore(s => s.loadingEntities);
  const pickAndBindIpWorkspace = useIpWorkspaceStore(s => s.pickAndBindIpWorkspace);
  const enableDemoIpBundle = useIpWorkspaceStore(s => s.enableDemoIpBundle);
  const unbindIpWorkspace = useIpWorkspaceStore(s => s.unbindIpWorkspace);
  const refreshNovelEntities = useIpWorkspaceStore(s => s.refreshNovelEntities);
  const [bindingIpBundle, setBindingIpBundle] = useState(false);
  const [unbindingIpBundle, setUnbindingIpBundle] = useState(false);

  useEffect(() => {
    setAiDraft(aiSettings);
  }, [aiSettings]);

  useEffect(() => {
    if (!open) return;
    setNotice(null);
    setCopiedPrompt(false);
    setCopiedMachineId(false);
    setCopiedReceipt(false);
    void hydrateAiAndGateway();
    void fetchLicenseStatus()
      .then(res => setLicenseStatus(res))
      .catch(() => {});
  }, [open, hydrateAiAndGateway]);

  useEffect(() => {
    if (!open || section !== 'ai') return;
    void refreshGatewayInfo();
  }, [open, section, refreshGatewayInfo]);

  useEffect(() => {
    if (!open || section !== 'storage') return;
    void refreshStoragePaths();
  }, [open, section, refreshStoragePaths]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeStudioSettings();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, closeStudioSettings]);

  if (!open) return null;

  const allThemes = [...BUILTIN_THEMES, ...customThemes];
  const currentTheme = resolveThemeById(themeId, customThemes);

  const showFeedback = (kind: 'ok' | 'err', text: string) => {
    setNotice({ kind, text });
  };

  const handleFillTemplate = () => {
    const tpl = exportThemeTemplateJson(currentTheme);
    setThemeJsonInput(tpl);
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(tpl).catch(() => {});
    }
    showFeedback('ok', '已生成当前主题 JSON 模板并填入编辑框，修改色值与 id 后点击「导入并应用」即可生效。');
  };

  const handleImportTheme = () => {
    if (!themeJsonInput.trim()) {
      showFeedback('err', '请先粘贴主题 JSON 配置，或点击「生成当前主题模板」');
      return;
    }
    const res = importCustomThemeJson(themeJsonInput);
    if (!res.ok) {
      showFeedback('err', res.error);
      return;
    }
    setThemeJsonInput('');
    showFeedback('ok', `已导入并切换至自定义主题：「${res.theme.name}」`);
  };

  const handleQuitDesktop = () => {
    if (isTauri()) {
      void invoke('core_request_quit').catch(() => {
        void invoke('core_quit_app');
      });
    }
  };

  const copyPlainText = async (text: string): Promise<void> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return;
      }
    } catch {
      // 回退到临时 textarea 复制
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  };

  const handleCopyMachineId = async () => {
    const fp = licenseStatus.machineIdHash || '';
    if (!fp) return;
    await copyPlainText(fp);
    setCopiedMachineId(true);
    window.setTimeout(() => setCopiedMachineId(false), 1800);
    showFeedback('ok', `已复制本机设备指纹摘要：${fp}`);
  };

  const handleCopyLicenseReceipt = async () => {
    const receipt = buildLicenseReceiptText(licenseStatus);
    await copyPlainText(receipt);
    setCopiedReceipt(true);
    window.setTimeout(() => setCopiedReceipt(false), 1800);
    showFeedback('ok', '已复制当前授权信息回执至剪贴板，可用于留档或换机核对。');
  };

  const handleVerifyLicense = async () => {
    if (!licenseInput.trim()) {
      showFeedback('err', '请粘贴离线买断证书（格式：KOKA1.<载荷>.<签名>）');
      return;
    }
    setActivatingLicense(true);
    setNotice(null);
    try {
      const status = await activateOfflineLicense(licenseInput.trim());
      setLicenseStatus(status);
      setLicenseInput('');
      showFeedback('ok', status.summary);
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : String(err));
    } finally {
      setActivatingLicense(false);
    }
  };

  const handleActivateOnlineLicense = async () => {
    setActivatingLicense(true);
    setNotice(null);
    try {
      const status = await activateOnlineLicense({
        serverUrl: onlineServerUrl,
        activationCode: onlineActivationCode,
        email: onlineEmail
      });
      setLicenseStatus(status);
      setOnlineActivationCode('');
      showFeedback(
        'ok',
        `在线换证并通过本机 Ed25519 二次验签落盘：${status.summary}`
      );
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : String(err));
    } finally {
      setActivatingLicense(false);
    }
  };

  const handleDeactivateLicense = async () => {
    setDeactivatingLicense(true);
    setNotice(null);
    try {
      const status = await deactivateLicense();
      setLicenseStatus(status);
      showFeedback(
        'ok',
        '已移除本机离线买断证书并恢复默认单机开放状态（本地所有项目文件原样保留）。'
      );
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : String(err));
    } finally {
      setDeactivatingLicense(false);
    }
  };

  const handleApplyAiPreset = (presetId: string) => {
    const preset = STUDIO_AI_PRESETS.find(p => p.id === presetId);
    if (!preset) return;
    setAiDraft(prev => ({
      ...prev,
      presetId: preset.id,
      baseUrl: preset.baseUrl,
      model: preset.defaultModel
    }));
    setFetchedModels([]);
    showFeedback('ok', `已填入「${preset.name}」服务商默认地址，请补充密钥/模型后保存并同步。`);
  };

  const handleFetchAiModels = async () => {
    setLoadingModels(true);
    setNotice(null);
    try {
      const list = await listStudioAiModels(aiDraft.baseUrl, aiDraft.apiKey);
      setFetchedModels(list);
      if (list.length > 0 && !aiDraft.model.trim()) {
        setAiDraft(prev => ({ ...prev, model: list[0]! }));
      }
      showFeedback(
        'ok',
        list.length > 0
          ? `已拉取 ${list.length} 个可用模型，可从下拉框直接选择。`
          : '连接成功，但该服务端点未返回模型列表，请手动填写模型名。'
      );
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingModels(false);
    }
  };

  const handleSaveAiSettings = async () => {
    setSavingAi(true);
    setNotice(null);
    try {
      const saved = await updateAndSyncSettings({
        ...aiDraft,
        baseUrl: aiDraft.baseUrl.trim(),
        apiKey: aiDraft.apiKey.trim(),
        model: aiDraft.model.trim()
      });
      setAiDraft(saved);
      showFeedback(
        'ok',
        `已保存并同步 AI 配置至游戏构建、文档批注与小说创作全部工作台（模型：${saved.model || '未指定'}）。`
      );
    } catch (err) {
      showFeedback('err', `保存并同步失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSavingAi(false);
    }
  };

  const handleRefreshGateway = async () => {
    setRefreshingGateway(true);
    try {
      const info = await refreshGatewayInfo();
      if (!isTauri()) {
        showFeedback('ok', '当前为浏览器预览模式；启动桌面端应用后即可自动运行本机外部 Agent HTTP 网关。');
      } else if (info?.running) {
        showFeedback('ok', `外部 Agent 网关运行正常：${info.baseUrl || `http://127.0.0.1:${info.port}`}`);
      } else {
        showFeedback('err', '未检测到运行中的外部 Agent 网关，请稍后重试刷新。');
      }
    } finally {
      setRefreshingGateway(false);
    }
  };

  const handleToggleGatewayWrites = async () => {
    const nextEnabled = !Boolean(gatewayInfo?.writesEnabled);
    setTogglingWrites(true);
    try {
      const updated = await setGatewayWritesEnabled(nextEnabled);
      if (!isTauri() && !updated) {
        showFeedback('err', '浏览器预览模式下无本机网关进程，请在桌面端切换外部写入权限。');
        return;
      }
      showFeedback(
        'ok',
        nextEnabled
          ? '已开启外部 Agent 写入权限（允许通过本机 HTTP 网关写入批注与画布补丁）。'
          : '已切换为只读模式（外部 Agent 仅可读取状态与文档，无法写入）。'
      );
    } catch (err) {
      showFeedback('err', `更新写入开关失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setTogglingWrites(false);
    }
  };

  const handleCopyUnifiedAgentPrompt = async () => {
    const promptText = buildUnifiedAgentPrompt(gatewayInfo);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(promptText);
      } else {
        throw new Error('clipboard unavailable');
      }
    } catch {
      const ta = document.createElement('textarea');
      ta.value = promptText;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedPrompt(true);
    window.setTimeout(() => setCopiedPrompt(false), 1800);
    showFeedback('ok', '已复制三合一外部 Agent 接入提示词，可直接粘贴给外部 CLI / AI 助手连接本机网关。');
  };

  const handleBindIpWorkspace = async () => {
    setBindingIpBundle(true);
    setNotice(null);
    try {
      const bound = await pickAndBindIpWorkspace(true);
      if (!bound) {
        return;
      }
      if (!isTauri()) {
        showFeedback(
          'ok',
          '当前为浏览器预览模式，已自动开启《纸上港》跨页联动示范包并加载 6 条只读小说实体。'
        );
      } else {
        showFeedback(
          'ok',
          `已绑定同 IP 项目包「${bound.projectName}」，游戏画布 @novel:* 跨页引用与文档一键审稿已就绪。`
        );
      }
    } catch (err) {
      showFeedback('err', `绑定同 IP 项目包失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBindingIpBundle(false);
    }
  };

  const handleEnableDemoIpBundle = () => {
    const demo = enableDemoIpBundle();
    showFeedback(
      'ok',
      `已开启「${demo.projectName}」，已载入 ${useIpWorkspaceStore.getState().novelEntities.length} 条《纸上港》只读示范实体，可立即在游戏构建中测试 @novel:* 引用。`
    );
  };

  const handleRefreshNovelEntities = async () => {
    const list = await refreshNovelEntities();
    showFeedback('ok', `已刷新小说实体索引，当前可用只读设定共 ${list.length} 条。`);
  };

  const handleUnbindIpWorkspace = async () => {
    setUnbindingIpBundle(true);
    try {
      await unbindIpWorkspace();
      showFeedback('ok', '已解绑同 IP 项目包并恢复为独立目录模式（磁盘上的所有文件均原样保留）。');
    } catch (err) {
      showFeedback('err', `解绑失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setUnbindingIpBundle(false);
    }
  };

  const navItems: { id: StudioSettingsSection; label: string; icon: React.ReactNode }[] = [
    { id: 'workspaces', label: '工作台与启动', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'themes', label: '外观与换肤', icon: <Palette className="w-3.5 h-3.5" /> },
    { id: 'ai', label: '统一 AI 与 Agent', icon: <Bot className="w-3.5 h-3.5" /> },
    { id: 'storage', label: '存储与崩溃保护', icon: <HardDrive className="w-3.5 h-3.5" /> },
    { id: 'maintenance', label: '巡检与备份', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
    { id: 'tray_license', label: '托盘、授权与关于', icon: <KeyRound className="w-3.5 h-3.5" /> }
  ];

  const handlePickStorage = async (target: StorageTargetId, label: string) => {
    if (!isTauri()) {
      showFeedback('err', '浏览器预览模式暂不支持修改本地磁盘目录，请在桌面客户端中配置。');
      return;
    }
    setStorageBusyTarget(target);
    try {
      const picked = await pickAndSetStorageDir(target);
      if (picked) {
        showFeedback('ok', `已更新「${label}」默认存储路径：${picked}`);
      }
    } catch (err) {
      showFeedback('err', `选择存储目录失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setStorageBusyTarget(null);
    }
  };

  const handleResetStorage = async (target: StorageTargetId, label: string) => {
    setStorageBusyTarget(target);
    try {
      await setStorageDirOverride(target, undefined);
      showFeedback('ok', `已恢复「${label}」为系统默认存储路径。`);
    } catch (err) {
      showFeedback('err', `恢复默认路径失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setStorageBusyTarget(null);
    }
  };

  const handleOpenStorage = async (target: StorageTargetId, label: string) => {
    if (!isTauri()) {
      showFeedback('err', '浏览器预览模式无法调用系统资源管理器。');
      return;
    }
    try {
      const opened = await openStorageDir(target);
      if (opened) {
        showFeedback('ok', `已在系统文件夹中打开「${label}」：${opened}`);
      }
    } catch (err) {
      showFeedback('err', `打开存储目录失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const currentAiPreset = STUDIO_AI_PRESETS.find(p => p.id === aiDraft.presetId);
  const desktopRuntime = isTauri();
  const gatewayRunning = Boolean(desktopRuntime && gatewayInfo?.running);
  const gatewayEndpointText = gatewayRunning
    ? (gatewayInfo?.baseUrl || `http://127.0.0.1:${gatewayInfo?.port ?? 0}`)
    : '未启动';
  const unifiedAgentPrompt = buildUnifiedAgentPrompt(gatewayInfo);

  return (
    <div
      data-testid="studio-settings-modal"
      className="fixed inset-0 z-[130] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={closeStudioSettings}
    >
      <div
        className="w-full max-w-3xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[86vh]"
        style={{
          backgroundColor: 'var(--koka-bg-surface)',
          borderColor: 'var(--koka-border-strong)',
          color: 'var(--koka-text-main)'
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* 顶栏 */}
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: 'var(--koka-border)' }}
        >
          <div className="flex items-center gap-2.5">
            <img
              src={STUDIO_MAIN_ICON}
              alt={STUDIO_NAME}
              className="w-6 h-6 rounded-md bg-white p-0.5 border border-slate-300 dark:border-slate-600"
            />
            <Settings className="w-4 h-4" style={{ color: 'var(--koka-accent)' }} />
            <h3 className="text-sm font-bold">{STUDIO_NAME} 主设置</h3>
            <span
              className="text-[10px] font-mono px-1.5 py-0.5 rounded border font-semibold"
              style={{
                backgroundColor: 'var(--koka-accent-soft)',
                borderColor: 'var(--koka-accent)',
                color: 'var(--koka-accent-text)'
              }}
            >
              {STUDIO_VERSION}
            </span>
            <span
              className="text-[10px] px-1.5 py-0.5 rounded border"
              style={{
                backgroundColor: 'var(--koka-bg-elevated)',
                borderColor: 'var(--koka-border)',
                color: 'var(--koka-text-muted)'
              }}
            >
              全局 · 影响全部工作台
            </span>
          </div>
          <button
            type="button"
            onClick={closeStudioSettings}
            aria-label="关闭全局设置"
            className="p-1.5 rounded-lg hover:bg-slate-500/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-1 min-h-0">
          {/* 左侧导航 */}
          <nav
            className="w-44 shrink-0 border-r p-2.5 space-y-1"
            style={{
              backgroundColor: 'var(--koka-bg-canvas)',
              borderColor: 'var(--koka-border)'
            }}
          >
            {navItems.map(item => {
              const selected = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`studio-settings-tab-${item.id}`}
                  onClick={() => openStudioSettings(item.id)}
                  className="w-full px-3 py-2 rounded-lg text-xs flex items-center gap-2 transition-colors text-left border cursor-pointer"
                  style={{
                    backgroundColor: selected ? 'var(--koka-accent-soft)' : 'transparent',
                    borderColor: selected ? 'var(--koka-accent)' : 'transparent',
                    color: selected ? 'var(--koka-accent-text)' : 'var(--koka-text-muted)',
                    fontWeight: selected ? 600 : 500
                  }}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* 右侧内容 */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
            {notice && (
              <div
                className={`px-3 py-2 rounded-xl border text-xs ${
                  notice.kind === 'ok'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500 dark:text-emerald-300'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-500 dark:text-rose-300'
                }`}
              >
                {notice.text}
              </div>
            )}

            {section === 'workspaces' && (
              <div className="space-y-5">
                {/* 1. 启动时默认打开的工作台 */}
                <div
                  className="p-4 rounded-xl border space-y-3"
                  style={{
                    backgroundColor: 'var(--koka-bg-canvas)',
                    borderColor: 'var(--koka-border)'
                  }}
                >
                  <div>
                    <div className="font-bold text-sm flex items-center gap-1.5">
                      <Star className="w-4 h-4 text-amber-400" />
                      <span>启动时默认打开的页面</span>
                    </div>
                    <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                      首次打开应用时自动进入所选工作台（出厂默认：游戏构建）。
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {WORKSPACE_LIST.map(ws => {
                      const isDef = defaultWorkspace === ws.id;
                      return (
                        <button
                          key={ws.id}
                          type="button"
                          data-testid={`set-default-ws-${ws.id}`}
                          onClick={() => {
                            setDefaultWorkspace(ws.id);
                            showFeedback('ok', `已将启动默认打开页面设为：「${ws.title}」`);
                          }}
                          className="p-3 rounded-xl border text-left flex items-center gap-2.5 transition-all cursor-pointer"
                          style={{
                            backgroundColor: 'var(--koka-bg-surface)',
                            borderColor: isDef ? 'var(--koka-accent)' : 'var(--koka-border-strong)'
                          }}
                        >
                          <img
                            src={ws.icon}
                            alt={ws.title}
                            className="w-8 h-8 rounded-lg bg-white p-1 border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-bold flex items-center justify-between gap-1">
                              <span className="truncate">{ws.title}</span>
                              {isDef && <Check className="w-3.5 h-3.5 shrink-0 text-amber-400" />}
                            </div>
                            <div className="text-[10px] truncate" style={{ color: 'var(--koka-text-muted)' }}>
                              {isDef ? '当前默认启动页' : '点击设为默认'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. 在设置中直接切换当前工作台 */}
                <div
                  className="p-4 rounded-xl border space-y-3"
                  style={{
                    backgroundColor: 'var(--koka-bg-canvas)',
                    borderColor: 'var(--koka-border)'
                  }}
                >
                  <div>
                    <div className="font-bold text-sm flex items-center gap-1.5">
                      <Layers className="w-4 h-4" style={{ color: 'var(--koka-accent)' }} />
                      <span>立即切换当前打开页面</span>
                    </div>
                    <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                      除点击应用左上角主图标外，也可在此处直接切换到任一工作台页面。
                    </p>
                  </div>

                  <div className="space-y-2">
                    {WORKSPACE_LIST.map(ws => {
                      const isCur = activeWorkspace === ws.id;
                      return (
                        <div
                          key={ws.id}
                          className="p-3 rounded-xl border flex items-center justify-between gap-3"
                          style={{
                            backgroundColor: 'var(--koka-bg-surface)',
                            borderColor: isCur ? 'var(--koka-accent)' : 'var(--koka-border)'
                          }}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={ws.icon}
                              alt={ws.title}
                              className="w-8 h-8 rounded-lg bg-white p-1 border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-bold flex items-center gap-2">
                                <span>{ws.title}</span>
                                <span className="text-[10px] font-mono opacity-65">{ws.shortcutLabel}</span>
                              </div>
                              <div className="text-[11px] truncate" style={{ color: 'var(--koka-text-muted)' }}>
                                {ws.subtitle}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            data-testid={`settings-switch-ws-${ws.id}`}
                            onClick={() => {
                              switchWorkspace(ws.id);
                              closeStudioSettings();
                            }}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer transition-opacity hover:opacity-90"
                            style={{
                              backgroundColor: isCur ? 'var(--koka-accent-soft)' : 'var(--koka-accent)',
                              color: isCur ? 'var(--koka-accent-text)' : '#ffffff'
                            }}
                          >
                            {isCur ? '当前所在页' : '切换到此页'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 3. 设置分工与独立运行模式说明（跨工作台联动按设定暂缓） */}
                {!ipLinkFeatureEnabled ? (
                  <div
                    className="p-3.5 rounded-xl border text-[11px] leading-relaxed space-y-1"
                    style={{
                      backgroundColor: 'var(--koka-bg-canvas)',
                      borderColor: 'var(--koka-border)',
                      color: 'var(--koka-text-muted)'
                    }}
                  >
                    <div className="font-semibold text-xs" style={{ color: 'var(--koka-text-main)' }}>
                      主设置与各工作台专属设置分工
                    </div>
                    <div>
                      · <strong>KOKAStudio 主设置（当前窗口）</strong>：管理默认启动页、全局皮肤、统一 AI 模型、默认存储目录与系统托盘。
                    </div>
                    <div>
                      · <strong>各工作台专属设置</strong>：游戏画布设置（顶栏右侧）、文档批注偏好（顶栏右侧）、小说创作设置（左侧栏底部），仅作用于对应工作台。
                    </div>
                    <div>
                      · 当前为三工作台独立专注模式，跨工作台联动功能已按设定暂缓启用。
                    </div>
                  </div>
                ) : (
                <div
                  data-testid="ip-workspace-card"
                  className="p-4 rounded-xl border space-y-3.5"
                  style={{
                    backgroundColor: 'var(--koka-bg-canvas)',
                    borderColor: ipBundle ? 'rgba(16, 185, 129, 0.45)' : 'var(--koka-border)'
                  }}
                >
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div>
                      <div className="font-bold text-sm flex items-center gap-1.5">
                        <Link2
                          className="w-4 h-4 shrink-0"
                          style={{ color: ipBundle ? '#10b981' : 'var(--koka-accent)' }}
                        />
                        <span>同 IP 项目包（koka-workspace.json 跨页只读联动）</span>
                      </div>
                      <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                        按需将三工作台映射至同一项目根目录，为游戏画布提供只读 <code className="font-mono">@novel:*</code> 设定引用与文档一键审稿。
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                        ipBundle
                          ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-500 dark:text-emerald-300'
                          : 'border-slate-500/30 bg-slate-500/10'
                      }`}
                      style={!ipBundle ? { color: 'var(--koka-text-muted)' } : undefined}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          ipBundle ? 'bg-emerald-400' : 'bg-slate-400'
                        }`}
                      />
                      {ipBundle
                        ? isDemoIpBundle(ipBundle)
                          ? '示范联动包已启用'
                          : '同 IP 联动已启用'
                        : '独立目录模式（默认）'}
                    </span>
                  </div>

                  {!ipBundle ? (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div
                          className="p-3 rounded-xl border space-y-1"
                          style={{
                            backgroundColor: 'var(--koka-bg-surface)',
                            borderColor: 'var(--koka-border)'
                          }}
                        >
                          <div className="font-semibold text-[11.5px]">独立目录模式（默认）</div>
                          <p className="text-[11px] leading-relaxed" style={{ color: 'var(--koka-text-muted)' }}>
                            游戏构建、文档批注、小说创作各自维护独立工作目录，零耦合、不强制目录结构。
                          </p>
                        </div>
                        <div
                          className="p-3 rounded-xl border space-y-1"
                          style={{
                            backgroundColor: 'var(--koka-bg-surface)',
                            borderColor: 'var(--koka-border)'
                          }}
                        >
                          <div className="font-semibold text-[11.5px] flex items-center gap-1">
                            <span>同 IP 联动模式</span>
                            <span className="text-[10px] px-1.5 py-0 rounded bg-amber-500/15 text-amber-500 dark:text-amber-300 font-normal">
                              只读安全
                            </span>
                          </div>
                          <p className="text-[11px] leading-relaxed" style={{ color: 'var(--koka-text-muted)' }}>
                            以 <code className="font-mono">koka-workspace.json</code> 关联三个子目录，支持 <code className="font-mono">@novel:*</code> 自动补全、悬停摘要与一键跳页审稿。
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap pt-0.5">
                        <button
                          type="button"
                          data-testid="ip-workspace-bind-btn"
                          disabled={bindingIpBundle}
                          onClick={() => void handleBindIpWorkspace()}
                          className="px-3.5 py-2 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50"
                          style={{ backgroundColor: 'var(--koka-accent)' }}
                        >
                          <FolderKanban className="w-3.5 h-3.5" />
                          <span>
                            {bindingIpBundle
                              ? '正在初始化项目包...'
                              : desktopRuntime
                                ? '绑定 / 新建同 IP 项目包目录'
                                : '绑定 / 新建同 IP 项目包目录（桌面端）'}
                          </span>
                        </button>

                        <button
                          type="button"
                          data-testid="ip-workspace-demo-btn"
                          onClick={handleEnableDemoIpBundle}
                          className="px-3.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-amber-500/10 cursor-pointer transition-colors"
                          style={{
                            backgroundColor: 'var(--koka-bg-surface)',
                            borderColor: 'rgba(245, 158, 11, 0.45)',
                            color: '#f59e0b'
                          }}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>开启《纸上港》跨页联动示范包</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      {/* 项目包概览 */}
                      <div
                        className="p-3 rounded-xl border space-y-2.5"
                        style={{
                          backgroundColor: 'var(--koka-bg-surface)',
                          borderColor: 'var(--koka-border)'
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="min-w-0">
                            <div className="font-bold text-xs truncate">{ipBundle.projectName}</div>
                            <div
                              className="text-[10.5px] font-mono truncate mt-0.5"
                              style={{ color: 'var(--koka-text-muted)' }}
                              title={ipBundle.rootDir}
                            >
                              {ipBundle.rootDir}
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border border-amber-500/40 bg-amber-500/12 text-amber-600 dark:text-amber-300 shrink-0">
                            已索引小说实体：{novelEntities.length} 条
                          </span>
                        </div>

                        {/* 三子目录映射 */}
                        <div className="space-y-1.5 text-[11px]">
                          {[
                            {
                              dirKey: 'world-novel/',
                              role: '小说创作设定与章节库',
                              path: ipBundle.novelDir
                            },
                            {
                              dirKey: 'game-design/',
                              role: '游戏构建画布与导出稿',
                              path: ipBundle.gameDir
                            },
                            {
                              dirKey: 'docs-review/',
                              role: '文档批注审稿区',
                              path: ipBundle.docDir
                            }
                          ].map(item => (
                            <div
                              key={item.dirKey}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border"
                              style={{
                                backgroundColor: 'var(--koka-bg-canvas)',
                                borderColor: 'var(--koka-border)'
                              }}
                            >
                              <div className="flex items-center gap-2 shrink-0">
                                <code
                                  className="font-mono text-[10.5px] px-1.5 py-0.5 rounded"
                                  style={{
                                    backgroundColor: 'var(--koka-accent-soft)',
                                    color: 'var(--koka-accent-text)'
                                  }}
                                >
                                  {item.dirKey}
                                </code>
                                <span style={{ color: 'var(--koka-text-muted)' }}>{item.role}</span>
                              </div>
                              <span
                                className="font-mono text-[10.5px] truncate text-right"
                                style={{ color: item.path ? 'var(--koka-text-main)' : 'var(--koka-text-faint)' }}
                                title={item.path || '未映射'}
                              >
                                {item.path || '未映射'}
                              </span>
                            </div>
                          ))}
                        </div>

                        {/* 已索引实体预览胶囊 */}
                        {novelEntities.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap pt-1">
                            {novelEntities.slice(0, 6).map(entity => (
                              <span
                                key={entity.id}
                                title={`[${getNovelEntityKindLabel(entity.kind)}] ${entity.summary}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono border border-amber-500/35 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                              >
                                @novel:{entity.name}
                              </span>
                            ))}
                            {novelEntities.length > 6 && (
                              <span className="text-[10px]" style={{ color: 'var(--koka-text-muted)' }}>
                                等 {novelEntities.length} 条
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[11px]" style={{ color: 'var(--koka-text-muted)' }}>
                          只读索引模式；解绑仅恢复独立目录模式，绝不删除磁盘上的任何文件。
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            data-testid="ip-workspace-refresh-btn"
                            disabled={loadingEntities}
                            onClick={() => void handleRefreshNovelEntities()}
                            className="px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer disabled:opacity-50"
                            style={{
                              backgroundColor: 'var(--koka-bg-surface)',
                              borderColor: 'var(--koka-border-strong)',
                              color: 'var(--koka-text-main)'
                            }}
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${loadingEntities ? 'animate-spin' : ''}`} />
                            <span>{loadingEntities ? '刷新中...' : '刷新索引'}</span>
                          </button>

                          <button
                            type="button"
                            data-testid="ip-workspace-unbind-btn"
                            disabled={unbindingIpBundle}
                            onClick={() => void handleUnbindIpWorkspace()}
                            className="px-3 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-500 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
                          >
                            <Unlink className="w-3.5 h-3.5" />
                            <span>解绑回独立模式</span>
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
                )}
              </div>
            )}

            {section === 'themes' && (
              <div className="space-y-5">
                <div
                  className="p-4 rounded-xl border space-y-3"
                  style={{
                    backgroundColor: 'var(--koka-bg-canvas)',
                    borderColor: 'var(--koka-border)'
                  }}
                >
                  <div>
                    <div className="font-bold text-sm">内置与已安装 UI 主题</div>
                    <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                      默认采用节点地图（game-canvas）工程视觉风格，点击任意主题即时全局生效。
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {allThemes.map(t => {
                      const active = themeId === t.id;
                      return (
                        <div
                          key={t.id}
                          data-testid={`theme-option-${t.id}`}
                          onClick={() => {
                            setThemeId(t.id);
                            showFeedback('ok', `已应用主题：「${t.name}」`);
                          }}
                          className="p-3 rounded-xl border flex flex-col justify-between gap-2.5 cursor-pointer transition-all"
                          style={{
                            backgroundColor: 'var(--koka-bg-surface)',
                            borderColor: active ? 'var(--koka-accent)' : 'var(--koka-border-strong)'
                          }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-bold flex items-center gap-1.5">
                                <span>{t.name}</span>
                                {active && <Check className="w-3.5 h-3.5" style={{ color: 'var(--koka-accent)' }} />}
                              </div>
                              <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                                {t.description}
                              </p>
                            </div>
                            {!t.builtIn && (
                              <button
                                type="button"
                                title="移除该自定义主题"
                                onClick={e => {
                                  e.stopPropagation();
                                  removeCustomTheme(t.id);
                                  showFeedback('ok', `已移除自定义主题：「${t.name}」`);
                                }}
                                className="p-1 rounded hover:bg-rose-500/15 text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {/* 色板预览条 */}
                          <div className="flex items-center justify-between pt-1">
                            <div className="flex items-center gap-1.5">
                              {[
                                t.tokens.bgCanvas,
                                t.tokens.bgSurface,
                                t.tokens.borderStrong,
                                t.tokens.accent,
                                t.tokens.textMain
                              ].map((c, idx) => (
                                <span
                                  key={idx}
                                  className="w-4 h-4 rounded-full border border-black/20"
                                  style={{ backgroundColor: c }}
                                />
                              ))}
                            </div>
                            <span className="text-[10px] font-mono opacity-70">
                              {t.mode === 'dark' ? '深色模式' : '浅色模式'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 可视化 UI 主题工坊 */}
                <ThemeWorkshopPanel
                  currentTheme={currentTheme}
                  onSaveTheme={upsertCustomTheme}
                  onFeedback={showFeedback}
                />

                {/* 自定义主题替换 / 导入接口 */}
                <div
                  className="p-4 rounded-xl border space-y-3"
                  style={{
                    backgroundColor: 'var(--koka-bg-canvas)',
                    borderColor: 'var(--koka-border)'
                  }}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <div className="font-bold text-sm">自定义 UI 主题替换（JSON 主题包）</div>
                      <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                        支持生成当前主题模板、定制 <code className="font-mono px-1 py-0.5 rounded bg-slate-500/15">--koka-*</code> 颜色令牌并一键导入替换。
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleFillTemplate}
                      className="px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 hover:bg-slate-500/10 cursor-pointer"
                      style={{ borderColor: 'var(--koka-border-strong)' }}
                    >
                      <Copy className="w-3 h-3" />
                      <span>生成当前主题模板</span>
                    </button>
                  </div>

                  <textarea
                    rows={6}
                    value={themeJsonInput}
                    onChange={e => setThemeJsonInput(e.target.value)}
                    placeholder='粘贴自定义主题 JSON（可先点击右上角「生成当前主题模板」）...'
                    className="w-full rounded-xl border p-2.5 font-mono text-[11px] focus:outline-none"
                    style={{
                      backgroundColor: 'var(--koka-bg-surface)',
                      borderColor: 'var(--koka-border-strong)',
                      color: 'var(--koka-text-main)'
                    }}
                  />

                  <div className="flex justify-end">
                    <button
                      type="button"
                      data-testid="import-custom-theme-btn"
                      onClick={handleImportTheme}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
                      style={{ backgroundColor: 'var(--koka-accent)' }}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>导入并应用自定义主题</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {section === 'ai' && (
              <div className="space-y-5">
                {/* 卡片 1：全局 AI 模型服务配置 */}
                <div
                  className="p-4 rounded-xl border space-y-4"
                  style={{
                    backgroundColor: 'var(--koka-bg-canvas)',
                    borderColor: 'var(--koka-border)'
                  }}
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <div className="font-bold text-sm flex items-center gap-1.5">
                        <Bot className="w-4 h-4" style={{ color: 'var(--koka-accent)' }} />
                        <span>全局 AI 模型服务（三工作台统一同步）</span>
                      </div>
                      <p className="text-[11px] mt-0.5 flex items-center gap-1" style={{ color: 'var(--koka-text-muted)' }}>
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>密钥仅保存在本机应用配置，保存后实时同步至游戏构建、文档批注审稿与小说创作。</span>
                      </p>
                    </div>
                  </div>

                  {/* 4 档服务商快捷预设 */}
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-medium" style={{ color: 'var(--koka-text-muted)' }}>
                      服务商快捷预设
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {STUDIO_AI_PRESETS.map(preset => {
                        const selected = aiDraft.presetId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            data-testid={`studio-ai-preset-${preset.id}`}
                            onClick={() => handleApplyAiPreset(preset.id)}
                            className="px-2.5 py-2 rounded-lg border text-left text-[11px] transition-colors cursor-pointer"
                            style={{
                              backgroundColor: selected ? 'var(--koka-accent-soft)' : 'var(--koka-bg-surface)',
                              borderColor: selected ? 'var(--koka-accent)' : 'var(--koka-border-strong)',
                              color: selected ? 'var(--koka-accent-text)' : 'var(--koka-text-main)',
                              fontWeight: selected ? 600 : 500
                            }}
                          >
                            {preset.name}
                          </button>
                        );
                      })}
                    </div>
                    {currentAiPreset && (
                      <p className="text-[11px]" style={{ color: 'var(--koka-text-muted)' }}>
                        {currentAiPreset.hint}
                      </p>
                    )}
                  </div>

                  {/* Base URL */}
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium" style={{ color: 'var(--koka-text-muted)' }}>
                      Base URL（OpenAI 兼容接口地址）
                    </label>
                    <input
                      type="text"
                      value={aiDraft.baseUrl}
                      onChange={e => setAiDraft(prev => ({ ...prev, baseUrl: e.target.value }))}
                      placeholder="http://localhost:11434/v1"
                      className="w-full px-3 py-2 rounded-lg border font-mono text-[11.5px] focus:outline-none"
                      style={{
                        backgroundColor: 'var(--koka-bg-surface)',
                        borderColor: 'var(--koka-border-strong)',
                        color: 'var(--koka-text-main)'
                      }}
                    />
                  </div>

                  {/* API Key + 眼睛显隐切换 */}
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium" style={{ color: 'var(--koka-text-muted)' }}>
                      API Key（本地 Ollama / LM Studio 可留空）
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type={showApiKey ? 'text' : 'password'}
                        value={aiDraft.apiKey}
                        onChange={e => setAiDraft(prev => ({ ...prev, apiKey: e.target.value }))}
                        placeholder="sk-..."
                        className="flex-1 px-3 py-2 rounded-lg border font-mono text-[11.5px] focus:outline-none"
                        style={{
                          backgroundColor: 'var(--koka-bg-surface)',
                          borderColor: 'var(--koka-border-strong)',
                          color: 'var(--koka-text-main)'
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiKey(prev => !prev)}
                        aria-label={showApiKey ? '隐藏 API Key' : '显示 API Key'}
                        title={showApiKey ? '隐藏密钥' : '显示密钥'}
                        className="px-2.5 py-2 rounded-lg border hover:opacity-90 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--koka-bg-surface)',
                          borderColor: 'var(--koka-border-strong)',
                          color: 'var(--koka-text-muted)'
                        }}
                      >
                        {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {/* 模型名称 + 拉取模型列表 + 下拉选择 */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-medium" style={{ color: 'var(--koka-text-muted)' }}>
                        模型名称 (Model)
                      </label>
                      <button
                        type="button"
                        disabled={loadingModels}
                        onClick={() => void handleFetchAiModels()}
                        className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline disabled:opacity-50 cursor-pointer"
                        style={{ color: 'var(--koka-accent-text)' }}
                      >
                        <RefreshCw className={`w-3 h-3 ${loadingModels ? 'animate-spin' : ''}`} />
                        <span>{loadingModels ? '拉取中...' : '拉取模型列表'}</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={aiDraft.model}
                      onChange={e => setAiDraft(prev => ({ ...prev, model: e.target.value }))}
                      placeholder="输入模型标识（如 deepseek-chat / gpt-4o-mini / qwen2.5:14b）"
                      className="w-full px-3 py-2 rounded-lg border font-mono text-[11.5px] focus:outline-none"
                      style={{
                        backgroundColor: 'var(--koka-bg-surface)',
                        borderColor: 'var(--koka-border-strong)',
                        color: 'var(--koka-text-main)'
                      }}
                    />
                    {fetchedModels.length > 0 && (
                      <div className="flex items-center gap-2 pt-0.5">
                        <span className="text-[11px] shrink-0" style={{ color: 'var(--koka-text-muted)' }}>
                          快速选择：
                        </span>
                        <select
                          aria-label="从已拉取模型列表选择"
                          value={fetchedModels.includes(aiDraft.model) ? aiDraft.model : ''}
                          onChange={e => {
                            if (e.target.value) {
                              setAiDraft(prev => ({ ...prev, model: e.target.value }));
                            }
                          }}
                          className="flex-1 px-2.5 py-1.5 rounded-lg border font-mono text-[11px] focus:outline-none cursor-pointer"
                          style={{
                            backgroundColor: 'var(--koka-bg-surface)',
                            borderColor: 'var(--koka-border-strong)',
                            color: 'var(--koka-text-main)'
                          }}
                        >
                          <option value="">-- 选择已拉取的 {fetchedModels.length} 个模型 --</option>
                          {fetchedModels.map(m => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Temperature 调节 */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-medium" style={{ color: 'var(--koka-text-muted)' }}>
                        采样温度 (Temperature)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={2}
                          step={0.1}
                          value={aiDraft.temperature}
                          onChange={e => {
                            const val = parseFloat(e.target.value);
                            if (Number.isFinite(val)) {
                              setAiDraft(prev => ({
                                ...prev,
                                temperature: Math.max(0, Math.min(2, val))
                              }));
                            }
                          }}
                          className="w-16 px-2 py-0.5 rounded border font-mono text-[11px] text-right focus:outline-none"
                          style={{
                            backgroundColor: 'var(--koka-bg-surface)',
                            borderColor: 'var(--koka-border-strong)',
                            color: 'var(--koka-text-main)'
                          }}
                        />
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.1}
                      value={Math.min(1.5, aiDraft.temperature)}
                      onChange={e =>
                        setAiDraft(prev => ({
                          ...prev,
                          temperature: parseFloat(e.target.value)
                        }))
                      }
                      className="w-full cursor-pointer"
                      style={{ accentColor: 'var(--koka-accent)' }}
                    />
                  </div>

                  {/* 保存并同步主按钮 */}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px]" style={{ color: 'var(--koka-text-muted)' }}>
                      当前生效模型：<code className="font-mono">{aiSettings.model || '未配置'}</code>
                    </span>
                    <button
                      type="button"
                      data-testid="studio-ai-save-btn"
                      disabled={savingAi}
                      onClick={() => void handleSaveAiSettings()}
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50"
                      style={{ backgroundColor: 'var(--koka-accent)' }}
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingAi ? '保存同步中...' : '保存并同步至全部工作台'}</span>
                    </button>
                  </div>
                </div>

                {/* 卡片 2：本机外部 Agent HTTP 网关 */}
                <div
                  className="p-4 rounded-xl border space-y-3.5"
                  style={{
                    backgroundColor: 'var(--koka-bg-canvas)',
                    borderColor: 'var(--koka-border)'
                  }}
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <div className="font-bold text-sm flex items-center gap-2">
                        <Radio className="w-4 h-4" style={{ color: 'var(--koka-accent)' }} />
                        <span>本机外部 Agent HTTP 网关</span>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            gatewayRunning
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                              : 'border-amber-500/35 bg-amber-500/12 text-amber-400'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              gatewayRunning ? 'bg-emerald-400' : 'bg-amber-400'
                            }`}
                          />
                          {gatewayRunning ? '运行中' : desktopRuntime ? '未就绪' : '仅桌面端可用'}
                        </span>
                      </div>
                      <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                        统一提供游戏画布、文档批注与小说设定库回环 HTTP 协议，供外部 CLI / 编程 Agent 免插件直接接入。
                      </p>
                    </div>
                  </div>

                  {/* 桌面端端点信息 vs 浏览器预览提示 */}
                  {desktopRuntime ? (
                    <div
                      className="p-3 rounded-xl border space-y-2 text-[11px]"
                      style={{
                        backgroundColor: 'var(--koka-bg-surface)',
                        borderColor: 'var(--koka-border)'
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span style={{ color: 'var(--koka-text-muted)' }}>回环监听地址</span>
                        <code className="font-mono font-semibold select-all" style={{ color: 'var(--koka-accent-text)' }}>
                          {gatewayEndpointText}
                        </code>
                      </div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="shrink-0" style={{ color: 'var(--koka-text-muted)' }}>
                          发现文件 (studio-agent.json)
                        </span>
                        <code
                          className="font-mono text-[10.5px] text-right break-all select-all"
                          style={{ color: 'var(--koka-text-main)' }}
                        >
                          {gatewayInfo?.discoveryPath || '暂未生成'}
                        </code>
                      </div>
                    </div>
                  ) : (
                    <div
                      className="p-3 rounded-xl border text-[11px] leading-relaxed"
                      style={{
                        backgroundColor: 'var(--koka-bg-surface)',
                        borderColor: 'var(--koka-border)',
                        color: 'var(--koka-text-muted)'
                      }}
                    >
                      当前正处于浏览器预览模式；启动 {STUDIO_NAME} {STUDIO_VERSION} 桌面端后，将在 <code className="font-mono">127.0.0.1</code> 自动启动三合一外部 Agent HTTP 网关，并在应用配置目录写入 <code className="font-mono">studio-agent.json</code> 发现文件。
                    </div>
                  )}

                  {/* 允许外部 Agent 写入开关 */}
                  <div
                    className="p-3 rounded-xl border flex items-center justify-between gap-3"
                    style={{
                      backgroundColor: 'var(--koka-bg-surface)',
                      borderColor: 'var(--koka-border)'
                    }}
                  >
                    <div>
                      <div className="font-semibold text-xs">允许外部 Agent 写入（POST 变更接口）</div>
                      <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                        关闭时网关仅响应只读查询；开启后外部 Agent 可向文档写入批注或向游戏画布提交增量补丁。
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="studio-gateway-writes-toggle"
                      disabled={togglingWrites || (!desktopRuntime && !gatewayInfo)}
                      onClick={() => void handleToggleGatewayWrites()}
                      className="px-3 py-1 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer disabled:opacity-45"
                      style={{
                        backgroundColor: gatewayInfo?.writesEnabled ? 'var(--koka-accent)' : 'var(--koka-bg-elevated)',
                        color: gatewayInfo?.writesEnabled ? '#ffffff' : 'var(--koka-text-muted)',
                        border: '1px solid var(--koka-border-strong)'
                      }}
                    >
                      {gatewayInfo?.writesEnabled ? '允许写入' : '仅只读'}
                    </button>
                  </div>

                  {/* 三工作台绑定目录状态 */}
                  <div
                    className="p-3 rounded-xl border space-y-2"
                    style={{
                      backgroundColor: 'var(--koka-bg-surface)',
                      borderColor: 'var(--koka-border)'
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold">当前三工作台绑定目录状态</span>
                      <span style={{ color: 'var(--koka-text-muted)' }}>
                        当前激活：
                        <strong style={{ color: 'var(--koka-accent-text)' }}>
                          {WORKSPACE_MAP[gatewayInfo?.activeWorkspace ?? activeWorkspace].title}
                        </strong>
                      </span>
                    </div>
                    <div className="space-y-1.5 text-[11px]">
                      {[
                        {
                          id: 'game' as const,
                          label: '游戏构建',
                          dir: gatewayInfo?.gameDir,
                          emptyText: '未绑定本地项目目录'
                        },
                        {
                          id: 'doc' as const,
                          label: '文档批注',
                          dir: gatewayInfo?.docDir,
                          emptyText: '使用内置示范库（未绑定本地目录）'
                        },
                        {
                          id: 'novel' as const,
                          label: '小说创作',
                          dir: gatewayInfo?.novelDir,
                          emptyText: '未绑定本地设定库',
                          extra: gatewayInfo?.novelAgentPort ? `内嵌端口 :${gatewayInfo.novelAgentPort}` : null
                        }
                      ].map(row => (
                        <div
                          key={row.id}
                          className="flex items-start justify-between gap-2 px-2.5 py-1.5 rounded-lg border"
                          style={{
                            backgroundColor: 'var(--koka-bg-canvas)',
                            borderColor:
                              (gatewayInfo?.activeWorkspace ?? activeWorkspace) === row.id
                                ? 'var(--koka-accent)'
                                : 'var(--koka-border)'
                          }}
                        >
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-semibold">{row.label}</span>
                            {row.extra && (
                              <span
                                className="px-1.5 py-0.2 rounded font-mono text-[10px]"
                                style={{
                                  backgroundColor: 'var(--koka-accent-soft)',
                                  color: 'var(--koka-accent-text)'
                                }}
                              >
                                {row.extra}
                              </span>
                            )}
                          </div>
                          <span
                            className="font-mono text-[10.5px] text-right break-all"
                            style={{ color: row.dir ? 'var(--koka-text-main)' : 'var(--koka-text-faint)' }}
                          >
                            {row.dir || row.emptyText}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 操作按钮行：刷新状态 + 一键复制三合一接入提示词 */}
                  <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                    <button
                      type="button"
                      onClick={() => setPromptPreviewOpen(prev => !prev)}
                      className="text-[11px] inline-flex items-center gap-1 hover:underline cursor-pointer"
                      style={{ color: 'var(--koka-text-muted)' }}
                    >
                      {promptPreviewOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      <span>{promptPreviewOpen ? '收起接入提示词预览' : '预览三合一接入提示词'}</span>
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-testid="studio-gateway-refresh-btn"
                        disabled={refreshingGateway}
                        onClick={() => void handleRefreshGateway()}
                        className="px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer disabled:opacity-50"
                        style={{
                          backgroundColor: 'var(--koka-bg-surface)',
                          borderColor: 'var(--koka-border-strong)',
                          color: 'var(--koka-text-main)'
                        }}
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${refreshingGateway ? 'animate-spin' : ''}`} />
                        <span>刷新状态</span>
                      </button>

                      <button
                        type="button"
                        data-testid="copy-unified-agent-prompt-btn"
                        onClick={() => void handleCopyUnifiedAgentPrompt()}
                        className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
                        style={{ backgroundColor: 'var(--koka-accent)' }}
                      >
                        {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedPrompt ? '已复制提示词' : '一键复制三合一接入提示词'}</span>
                      </button>
                    </div>
                  </div>

                  {promptPreviewOpen && (
                    <pre
                      className="p-3 rounded-xl border font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap break-words max-h-56 overflow-y-auto"
                      style={{
                        backgroundColor: 'var(--koka-bg-surface)',
                        borderColor: 'var(--koka-border-strong)',
                        color: 'var(--koka-text-muted)'
                      }}
                    >
                      {unifiedAgentPrompt}
                    </pre>
                  )}
                </div>
              </div>
            )}

            {section === 'storage' && (() => {
              const docDrafts = listDocCrashDrafts();
              const gameHasDraft = hasGameRecoveryDraft();
              const storageRows: Array<{
                id: StorageTargetId;
                label: string;
                desc: string;
                value: string;
                isCustom: boolean;
              }> = [
                {
                  id: 'root',
                  label: '全局默认总根目录',
                  desc: `默认落在 ${storagePaths.defaultRoot}，未单独覆盖的工作台会自动按子目录归档。`,
                  value: storagePaths.storageRootDir,
                  isCustom: storagePaths.isCustomRoot
                },
                {
                  id: 'game',
                  label: '游戏构建 · 默认存储目录',
                  desc: '选择或绑定游戏项目文件夹时自动预定位至此目录（随时可自选任意磁盘路径）。',
                  value: storagePaths.gameDir,
                  isCustom: storagePaths.isCustomGame
                },
                {
                  id: 'doc',
                  label: '文档批注 · 默认存储目录',
                  desc: '打开 Markdown / Typst 文档目录时自动预定位至此目录（随时可自选任意磁盘路径）。',
                  value: storagePaths.docDir,
                  isCustom: storagePaths.isCustomDoc
                },
                {
                  id: 'novel',
                  label: '小说创作 · 默认存储目录',
                  desc: '打开/新建小说创作库及一键载入《纸上港》示例库时默认存放在此目录下，绝不污染安装目录。',
                  value: storagePaths.novelDir,
                  isCustom: storagePaths.isCustomNovel
                }
              ];

              return (
                <div data-testid="studio-storage-section" className="space-y-4">
                  <div
                    className="p-4 rounded-xl border space-y-3"
                    style={{
                      backgroundColor: 'var(--koka-bg-canvas)',
                      borderColor: 'var(--koka-border)'
                    }}
                  >
                    <div>
                      <div className="font-bold text-sm flex items-center gap-1.5">
                        <HardDrive className="w-4 h-4" style={{ color: 'var(--koka-accent)' }} />
                        <span>本地默认存储路径与自选目录</span>
                      </div>
                      <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                        所有创作数据 100% 本地明文保存。你可以在此自定义总根目录或各工作台的默认目录；新建与打开文件夹时仍可随时自由切换至任意路径。
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      {storageRows.map(row => (
                        <div
                          key={row.id}
                          data-testid={`storage-row-${row.id}`}
                          className="p-3 rounded-xl border space-y-2"
                          style={{
                            backgroundColor: 'var(--koka-bg-surface)',
                            borderColor: 'var(--koka-border)'
                          }}
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div>
                              <div className="font-semibold text-xs flex items-center gap-1.5">
                                <span>{row.label}</span>
                                <span
                                  className="text-[10px] px-1.5 py-0.5 rounded border"
                                  style={{
                                    backgroundColor: row.isCustom ? 'var(--koka-accent-soft)' : 'var(--koka-bg-elevated)',
                                    borderColor: row.isCustom ? 'var(--koka-accent)' : 'var(--koka-border)',
                                    color: row.isCustom ? 'var(--koka-accent-text)' : 'var(--koka-text-muted)'
                                  }}
                                >
                                  {row.isCustom ? '已自定义' : '系统默认'}
                                </span>
                              </div>
                              <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                                {row.desc}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            <code
                              className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border text-[11px] font-mono truncate select-all"
                              style={{
                                backgroundColor: 'var(--koka-bg-canvas)',
                                borderColor: 'var(--koka-border)',
                                color: 'var(--koka-text-main)'
                              }}
                              title={row.value}
                            >
                              {row.value}
                            </code>
                            <button
                              type="button"
                              disabled={storageBusyTarget === row.id}
                              onClick={() => void handlePickStorage(row.id, row.label)}
                              className="px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer hover:brightness-110 disabled:opacity-50"
                              style={{
                                backgroundColor: 'var(--koka-bg-elevated)',
                                borderColor: 'var(--koka-border-strong)'
                              }}
                            >
                              <FolderOpen className="w-3 h-3" style={{ color: 'var(--koka-accent)' }} />
                              <span>自选目录</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleOpenStorage(row.id, row.label)}
                              className="px-2.5 py-1.5 rounded-lg border text-[11px] inline-flex items-center gap-1 cursor-pointer hover:brightness-110"
                              style={{
                                backgroundColor: 'var(--koka-bg-elevated)',
                                borderColor: 'var(--koka-border)'
                              }}
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>打开</span>
                            </button>
                            {row.isCustom && (
                              <button
                                type="button"
                                disabled={storageBusyTarget === row.id}
                                onClick={() => void handleResetStorage(row.id, row.label)}
                                className="px-2.5 py-1.5 rounded-lg border text-[11px] inline-flex items-center gap-1 cursor-pointer hover:brightness-110"
                                style={{
                                  borderColor: 'var(--koka-border)',
                                  color: 'var(--koka-text-muted)'
                                }}
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>恢复默认</span>
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* 三工作台崩溃保护与恢复草稿总览 */}
                  <div
                    className="p-4 rounded-xl border space-y-3"
                    style={{
                      backgroundColor: 'var(--koka-bg-canvas)',
                      borderColor: 'var(--koka-border)'
                    }}
                  >
                    <div>
                      <div className="font-bold text-sm flex items-center gap-1.5">
                        <ShieldAlert className="w-4 h-4 text-emerald-400" />
                        <span>崩溃保护与历史恢复总览</span>
                      </div>
                      <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                        三个工作台彼此运行在独立错误边界内，单页异常绝不波及另外两个工作台；关闭窗口或退出前均由统一落盘屏障并行保存。
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      <div
                        className="p-3 rounded-xl border space-y-1.5"
                        style={{ backgroundColor: 'var(--koka-bg-surface)', borderColor: 'var(--koka-border)' }}
                      >
                        <div className="font-semibold text-xs">游戏构建</div>
                        <div className="text-[11px]" style={{ color: 'var(--koka-text-muted)' }}>
                          1.5s 原子写盘 + `.snapshots/` 历史快照 + 离线恢复草稿（{gameHasDraft ? '存在 1 份待恢复草稿' : '无残留草稿'}）。
                        </div>
                        {gameHasDraft && (
                          <button
                            type="button"
                            onClick={() => {
                              clearGameRecoveryDraft();
                              setCrashRefreshTick(v => v + 1);
                              showFeedback('ok', '已清理游戏构建未绑定目录的恢复草稿。');
                            }}
                            className="text-[11px] text-rose-400 hover:underline cursor-pointer"
                          >
                            清除待恢复草稿
                          </button>
                        )}
                      </div>

                      <div
                        className="p-3 rounded-xl border space-y-1.5"
                        style={{ backgroundColor: 'var(--koka-bg-surface)', borderColor: 'var(--koka-border)' }}
                      >
                        <div className="font-semibold text-xs">文档批注</div>
                        <div className="text-[11px]" style={{ color: 'var(--koka-text-muted)' }}>
                          2s 自动落盘 + 外部修改 `mtime` 冲突保护 + 本地崩溃草稿（当前暂存 {docDrafts.length} 篇）。
                        </div>
                        {docDrafts.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              clearAllDocCrashDrafts();
                              setCrashRefreshTick(v => v + 1);
                              showFeedback('ok', '已清空文档批注的本地崩溃恢复草稿缓存。');
                            }}
                            className="text-[11px] text-rose-400 hover:underline cursor-pointer"
                          >
                            清空文档草稿缓存
                          </button>
                        )}
                      </div>

                      <div
                        className="p-3 rounded-xl border space-y-1.5"
                        style={{ backgroundColor: 'var(--koka-bg-surface)', borderColor: 'var(--koka-border)' }}
                      >
                        <div className="font-semibold text-xs">小说创作</div>
                        <div className="text-[11px]" style={{ color: 'var(--koka-text-muted)' }}>
                          防冲突写入队列 + `.ocstudio/journal.jsonl` 创作时间线 + 回收站可恢复 + 退出落盘屏障。
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 随软件分发的内置全功能示例包（examples/） */}
                  <div
                    data-testid="studio-bundled-examples-card"
                    className="p-4 rounded-xl border space-y-2.5"
                    style={{
                      backgroundColor: 'var(--koka-bg-canvas)',
                      borderColor: 'var(--koka-border)'
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <div className="font-bold text-sm flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4" style={{ color: 'var(--koka-accent)' }} />
                          <span>随软件分发的全功能示例包（examples/）</span>
                        </div>
                        <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                          安装包自带独立的 <code>examples/</code> 文件夹，内含「游戏构建」「文档批注」「小说创作」三套覆盖各自全部核心功能的只读母版示例；在各工作台「指南」中可一键克隆到您的本地存储目录编辑或重置。
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid="studio-open-bundled-examples-btn"
                        onClick={() => {
                          if (!isTauri()) {
                            showFeedback('ok', '桌面端安装目录内置 examples/ 文件夹（游戏构建 / 文档批注 / 小说创作三套全功能示例）。');
                            return;
                          }
                          void invoke<string>('core_open_bundled_examples_dir')
                            .then(dir => showFeedback('ok', `已打开随软件分发的示例目录：${dir}`))
                            .catch(err => showFeedback('err', `打开随包示例目录失败：${String(err)}`));
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer hover:bg-slate-500/10 shrink-0"
                        style={{
                          backgroundColor: 'var(--koka-bg-surface)',
                          borderColor: 'var(--koka-border-strong)'
                        }}
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>查看随包示例目录</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

            {section === 'maintenance' && (
              <MaintenancePanel onFeedback={showFeedback} />
            )}

            {section === 'tray_license' && (
              <div className="space-y-4">
                {/* 版本构成明确标注 */}
                <div
                  data-testid="studio-version-card"
                  className="p-4 rounded-xl border space-y-2.5"
                  style={{
                    backgroundColor: 'var(--koka-bg-canvas)',
                    borderColor: 'var(--koka-border)'
                  }}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <img
                        src={STUDIO_MAIN_ICON}
                        alt={STUDIO_NAME}
                        className="w-6 h-6 rounded-md bg-white p-0.5 border border-slate-300 dark:border-slate-600"
                      />
                      <span className="font-bold text-sm">{STUDIO_NAME}</span>
                      <span
                        className="text-[11px] font-mono px-2 py-0.5 rounded border font-semibold"
                        style={{
                          backgroundColor: 'var(--koka-accent-soft)',
                          borderColor: 'var(--koka-accent)',
                          color: 'var(--koka-accent-text)'
                        }}
                      >
                        {STUDIO_VERSION}
                      </span>
                    </div>
                    <span className="text-[11px]" style={{ color: 'var(--koka-text-muted)' }}>
                      两段式版本号（逢 10 进 1） · 本地优先桌面工作台
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
                    {WORKSPACE_LIST.map(ws => (
                      <div
                        key={ws.id}
                        className="px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2"
                        style={{
                          backgroundColor: 'var(--koka-bg-surface)',
                          borderColor: 'var(--koka-border)'
                        }}
                      >
                        <span className="font-medium truncate">{ws.title}</span>
                        <span className="font-mono text-[10px] shrink-0" style={{ color: 'var(--koka-text-muted)' }}>
                          基线 {WORKSPACE_ENGINE_VERSIONS[ws.id]}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div
                  className="p-4 rounded-xl border flex items-center justify-between gap-4"
                  style={{
                    backgroundColor: 'var(--koka-bg-canvas)',
                    borderColor: 'var(--koka-border)'
                  }}
                >
                  <div>
                    <div className="font-bold flex items-center gap-1.5">
                      <Minimize2 className="w-3.5 h-3.5" style={{ color: 'var(--koka-accent)' }} />
                      <span>关闭窗口时最小化到系统托盘</span>
                    </div>
                    <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                      开启后点击右上角关闭按钮将驻留系统托盘，右键托盘图标可秒切三个工作台或完全退出。
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setCloseToTray(!closeToTray)}
                      className="px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer"
                      style={{
                        backgroundColor: closeToTray ? 'var(--koka-accent)' : 'var(--koka-bg-elevated)',
                        color: closeToTray ? '#ffffff' : 'var(--koka-text-muted)'
                      }}
                    >
                      {closeToTray ? '已开启' : '已关闭'}
                    </button>
                    {isTauri() && (
                      <button
                        type="button"
                        onClick={handleQuitDesktop}
                        className="px-2.5 py-1 rounded-full border border-rose-500/40 bg-rose-500/10 text-rose-400 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Power className="w-3 h-3" />
                        <span>完全退出</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* 离线买断授权完整闭环面板 */}
                {(() => {
                  const modeMeta = getLicenseModeMeta(licenseStatus.mode);
                  const tokenPreview = licenseInput.trim()
                    ? parseLicenseTokenPreview(licenseInput)
                    : null;
                  const badgeToneClass =
                    modeMeta.tone === 'emerald'
                      ? 'bg-emerald-500/15 text-emerald-500 dark:text-emerald-300 border-emerald-500/35'
                      : modeMeta.tone === 'sky'
                        ? 'bg-sky-500/15 text-sky-500 dark:text-sky-300 border-sky-500/35'
                        : 'bg-amber-500/15 text-amber-500 dark:text-amber-300 border-amber-500/35';

                  return (
                    <div
                      data-testid="license-panel"
                      className="p-4 rounded-xl border space-y-4"
                      style={{
                        backgroundColor: 'var(--koka-bg-canvas)',
                        borderColor: 'var(--koka-border)'
                      }}
                    >
                      {/* 顶部状态头 */}
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div>
                          <div className="font-bold text-sm flex items-center gap-1.5">
                            <KeyRound className="w-4 h-4" style={{ color: 'var(--koka-accent)' }} />
                            <span>Ed25519 离线买断授权</span>
                          </div>
                          <p className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                            {licenseStatus.summary}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            data-testid="license-mode-badge"
                            className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold border ${badgeToneClass}`}
                          >
                            {modeMeta.label}
                          </span>
                          <span
                            className="px-2 py-0.5 rounded-full text-[10.5px] font-medium border"
                            style={{
                              backgroundColor: 'var(--koka-bg-surface)',
                              borderColor: 'var(--koka-border)',
                              color: 'var(--koka-text-main)'
                            }}
                          >
                            {licenseStatus.edition}
                          </span>
                        </div>
                      </div>

                      {/* 本机设备指纹与证书详情 */}
                      <div
                        className="p-3 rounded-xl border space-y-2 text-[11px]"
                        style={{
                          backgroundColor: 'var(--koka-bg-surface)',
                          borderColor: 'var(--koka-border)'
                        }}
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5" style={{ color: 'var(--koka-text-muted)' }}>
                            <Cpu className="w-3.5 h-3.5 shrink-0" />
                            <span>本机设备指纹摘要（SHA-256，仅本地单向脱敏）</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <code
                              data-testid="license-machine-id"
                              className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded border select-all"
                              style={{
                                backgroundColor: 'var(--koka-bg-canvas)',
                                borderColor: 'var(--koka-border)',
                                color: 'var(--koka-accent-text)'
                              }}
                            >
                              {licenseStatus.machineIdHash || 'sha256:pending'}
                            </code>
                            <button
                              type="button"
                              data-testid="license-copy-machine-id"
                              onClick={() => void handleCopyMachineId()}
                              className="px-2 py-0.5 rounded border text-[10.5px] inline-flex items-center gap-1 hover:bg-slate-500/10 cursor-pointer"
                              style={{
                                borderColor: 'var(--koka-border-strong)',
                                color: 'var(--koka-text-main)'
                              }}
                            >
                              {copiedMachineId ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedMachineId ? '已复制' : '复制指纹'}</span>
                            </button>
                          </div>
                        </div>

                        {(licenseStatus.licenseId ||
                          licenseStatus.emailMasked ||
                          licenseStatus.activatedAt ||
                          licenseStatus.expiresAt) && (
                          <div
                            className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-2 border-t"
                            style={{ borderColor: 'var(--koka-border)' }}
                          >
                            {licenseStatus.licenseId && (
                              <div>
                                <span style={{ color: 'var(--koka-text-muted)' }}>证书编号：</span>
                                <code className="font-mono font-semibold">{licenseStatus.licenseId}</code>
                              </div>
                            )}
                            {licenseStatus.emailMasked && (
                              <div>
                                <span style={{ color: 'var(--koka-text-muted)' }}>购买邮箱：</span>
                                <code className="font-mono">{licenseStatus.emailMasked}</code>
                              </div>
                            )}
                            {licenseStatus.activatedAt && (
                              <div>
                                <span style={{ color: 'var(--koka-text-muted)' }}>签发时间：</span>
                                <code className="font-mono">{licenseStatus.activatedAt}</code>
                              </div>
                            )}
                            <div>
                              <span style={{ color: 'var(--koka-text-muted)' }}>有效期限：</span>
                              <code className="font-mono">
                                {licenseStatus.expiresAt || '永久有效（买断制）'}
                              </code>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* 双激活模式切换 */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div
                            className="inline-flex rounded-lg border p-0.5"
                            style={{
                              backgroundColor: 'var(--koka-bg-surface)',
                              borderColor: 'var(--koka-border)'
                            }}
                          >
                            <button
                              type="button"
                              data-testid="license-mode-offline"
                              onClick={() => setLicenseActivateMode('offline')}
                              className="px-3 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                              style={{
                                backgroundColor:
                                  licenseActivateMode === 'offline'
                                    ? 'var(--koka-accent)'
                                    : 'transparent',
                                color:
                                  licenseActivateMode === 'offline'
                                    ? '#ffffff'
                                    : 'var(--koka-text-muted)'
                              }}
                            >
                              <KeyRound className="w-3 h-3" />
                              <span>离线证书验签</span>
                            </button>
                            <button
                              type="button"
                              data-testid="license-mode-online"
                              onClick={() => setLicenseActivateMode('online')}
                              className="px-3 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                              style={{
                                backgroundColor:
                                  licenseActivateMode === 'online'
                                    ? 'var(--koka-accent)'
                                    : 'transparent',
                                color:
                                  licenseActivateMode === 'online'
                                    ? '#ffffff'
                                    : 'var(--koka-text-muted)'
                              }}
                            >
                              <Globe className="w-3 h-3" />
                              <span>激活码在线换证</span>
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              data-testid="license-copy-receipt-btn"
                              onClick={() => void handleCopyLicenseReceipt()}
                              className="px-2.5 py-1 rounded-lg border text-[11px] inline-flex items-center gap-1 hover:bg-slate-500/10 cursor-pointer"
                              style={{
                                borderColor: 'var(--koka-border-strong)',
                                color: 'var(--koka-text-main)'
                              }}
                            >
                              {copiedReceipt ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedReceipt ? '已复制回执' : '复制授权回执'}</span>
                            </button>

                            {licenseStatus.mode !== 'dev_unlocked' && (
                              <button
                                type="button"
                                data-testid="license-deactivate-btn"
                                disabled={deactivatingLicense}
                                onClick={() => void handleDeactivateLicense()}
                                className="px-2.5 py-1 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-500 dark:text-rose-300 text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{deactivatingLicense ? '解绑中...' : '移除本机证书'}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {licenseActivateMode === 'offline' ? (
                          <div className="space-y-2">
                            <textarea
                              data-testid="license-offline-input"
                              rows={3}
                              value={licenseInput}
                              onChange={e => setLicenseInput(e.target.value)}
                              placeholder="粘贴完整 Ed25519 离线买断证书（KOKA1.<base64url_payload>.<base64url_signature>）"
                              className="w-full px-3 py-2 rounded-lg border font-mono text-[11px] focus:outline-none resize-y"
                              style={{
                                backgroundColor: 'var(--koka-bg-surface)',
                                borderColor: 'var(--koka-border-strong)',
                                color: 'var(--koka-text-main)'
                              }}
                            />

                            {tokenPreview && (
                              <div
                                className={`px-3 py-2 rounded-lg border text-[11px] ${
                                  tokenPreview.validFormat
                                    ? 'border-sky-500/35 bg-sky-500/10 text-sky-600 dark:text-sky-300'
                                    : 'border-rose-500/35 bg-rose-500/10 text-rose-500 dark:text-rose-300'
                                }`}
                              >
                                {tokenPreview.validFormat ? (
                                  <span>
                                    结构预检通过：版本「{tokenPreview.edition}」 · 编号{' '}
                                    <code className="font-mono">{tokenPreview.licenseId}</code>
                                    {tokenPreview.emailMasked ? ` · ${tokenPreview.emailMasked}` : ''}
                                    （点击右侧按钮完成本机 Ed25519 密码学验签）
                                  </span>
                                ) : (
                                  <span>{tokenPreview.error}</span>
                                )}
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10.5px]" style={{ color: 'var(--koka-text-muted)' }}>
                                全程断网本地验证，无需连接任何云端服务器。
                              </span>
                              <button
                                type="button"
                                data-testid="license-offline-submit-btn"
                                disabled={activatingLicense}
                                onClick={() => void handleVerifyLicense()}
                                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer hover:opacity-90 disabled:opacity-50"
                                style={{ backgroundColor: 'var(--koka-accent)' }}
                              >
                                {activatingLicense ? '验签中...' : '离线验签并激活'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div className="space-y-1">
                                <label className="text-[11px] font-medium" style={{ color: 'var(--koka-text-muted)' }}>
                                  激活服务端地址（自托管 Axum 服务）
                                </label>
                                <input
                                  type="text"
                                  data-testid="license-online-server-input"
                                  value={onlineServerUrl}
                                  onChange={e => setOnlineServerUrl(e.target.value)}
                                  placeholder="http://127.0.0.1:8787"
                                  className="w-full px-3 py-1.5 rounded-lg border font-mono text-[11px] focus:outline-none"
                                  style={{
                                    backgroundColor: 'var(--koka-bg-surface)',
                                    borderColor: 'var(--koka-border-strong)',
                                    color: 'var(--koka-text-main)'
                                  }}
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[11px] font-medium" style={{ color: 'var(--koka-text-muted)' }}>
                                  购买邮箱（可选核对）
                                </label>
                                <input
                                  type="email"
                                  data-testid="license-online-email-input"
                                  value={onlineEmail}
                                  onChange={e => setOnlineEmail(e.target.value)}
                                  placeholder="例如 koka2996978242@outlook.com"
                                  className="w-full px-3 py-1.5 rounded-lg border text-[11px] focus:outline-none"
                                  style={{
                                    backgroundColor: 'var(--koka-bg-surface)',
                                    borderColor: 'var(--koka-border-strong)',
                                    color: 'var(--koka-text-main)'
                                  }}
                                />
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                data-testid="license-online-code-input"
                                value={onlineActivationCode}
                                onChange={e => setOnlineActivationCode(e.target.value)}
                                placeholder="输入买断激活码（如 KOKA-XXXX-XXXX-XXXX）"
                                className="flex-1 px-3 py-1.5 rounded-lg border font-mono text-[11px] focus:outline-none"
                                style={{
                                  backgroundColor: 'var(--koka-bg-surface)',
                                  borderColor: 'var(--koka-border-strong)',
                                  color: 'var(--koka-text-main)'
                                }}
                              />
                              <button
                                type="button"
                                data-testid="license-online-submit-btn"
                                disabled={activatingLicense}
                                onClick={() => void handleActivateOnlineLicense()}
                                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white shrink-0 cursor-pointer hover:opacity-90 disabled:opacity-50"
                                style={{ backgroundColor: 'var(--koka-accent)' }}
                              >
                                {activatingLicense ? '换证验签中...' : '在线换取离线证书'}
                              </button>
                            </div>
                            <p className="text-[10.5px]" style={{ color: 'var(--koka-text-muted)' }}>
                              仅在首次换证时连接激活服务端，签发后的证书会在本机通过内置 Ed25519 公钥二次验签并落盘，此后完全离线运行。
                            </p>
                          </div>
                        )}
                      </div>

                      {/* 本地优先不锁文件承诺 */}
                      <div
                        className="p-3 rounded-xl border flex items-start gap-2.5 text-[11px]"
                        style={{
                          backgroundColor: 'var(--koka-bg-surface)',
                          borderColor: 'rgba(16, 185, 129, 0.35)'
                        }}
                      >
                        <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                        <div className="space-y-0.5 leading-relaxed">
                          <div className="font-semibold" style={{ color: 'var(--koka-text-main)' }}>
                            本地优先、绝不锁文件承诺
                          </div>
                          <p style={{ color: 'var(--koka-text-muted)' }}>
                            游戏构建画布 JSON、文档批注 Markdown/Typst 与小说设定库全部以开放明文存储在您的本地磁盘。无论处于单机开放、试用、买断或到期状态，您始终拥有对本地文件的完整读取、备份与导出主权。
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* 版本与基线信息 */}
                <div
                  className="p-4 rounded-xl border space-y-1.5 text-[11px]"
                  style={{
                    backgroundColor: 'var(--koka-bg-canvas)',
                    borderColor: 'var(--koka-border)',
                    color: 'var(--koka-text-muted)'
                  }}
                >
                  <div className="font-bold" style={{ color: 'var(--koka-text-main)' }}>
                    {STUDIO_NAME} {STUDIO_VERSION}
                  </div>
                  <div>集成工作台基线：游戏构建 (game-canvas v3.0) · 文档批注 (KOKA-MKEditor v6.8) · 小说创作 (WOC-Studio-Ri v6.2)</div>
                  <div>第三方开源许可：包含基于 MIT 协议的 OC Studio (Copyright Pokanshuu) 及 Tauri / React / Tiptap / React Flow 等宽松许可组件，详见仓库 LICENSE-THIRD-PARTY.md。</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
