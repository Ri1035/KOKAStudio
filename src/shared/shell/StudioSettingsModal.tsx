import React, { useEffect, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import {
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Minimize2,
  Palette,
  Power,
  Radio,
  RefreshCw,
  Save,
  Settings,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import {
  STUDIO_MAIN_ICON,
  STUDIO_NAME,
  STUDIO_VERSION,
  WORKSPACE_LIST,
  WORKSPACE_MAP
} from '../constants';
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
  type StudioSettingsSection
} from './studioStore';

interface LicenseStatusView {
  edition: string;
  active: boolean;
  summary: string;
}

export const StudioSettingsModal: React.FC = () => {
  const open = useStudioStore(s => s.studioSettingsOpen);
  const section = useStudioStore(s => s.studioSettingsSection);
  const activeWorkspace = useStudioStore(s => s.activeWorkspace);
  const defaultWorkspace = useStudioStore(s => s.defaultWorkspace);
  const themeId = useStudioStore(s => s.themeId);
  const customThemes = useStudioStore(s => s.customThemes);
  const closeToTray = useStudioStore(s => s.closeToTray);

  const closeStudioSettings = useStudioStore(s => s.closeStudioSettings);
  const openStudioSettings = useStudioStore(s => s.openStudioSettings);
  const switchWorkspace = useStudioStore(s => s.switchWorkspace);
  const setDefaultWorkspace = useStudioStore(s => s.setDefaultWorkspace);
  const setThemeId = useStudioStore(s => s.setThemeId);
  const importCustomThemeJson = useStudioStore(s => s.importCustomThemeJson);
  const removeCustomTheme = useStudioStore(s => s.removeCustomTheme);
  const setCloseToTray = useStudioStore(s => s.setCloseToTray);

  const [themeJsonInput, setThemeJsonInput] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatusView>({
    edition: '本地全功能开发版',
    active: true,
    summary: '当前处于单机全功能开放模式；Ed25519 离线买断验签引擎已就绪。'
  });
  const [licenseInput, setLicenseInput] = useState('');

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

  useEffect(() => {
    setAiDraft(aiSettings);
  }, [aiSettings]);

  useEffect(() => {
    if (!open) return;
    setNotice(null);
    setCopiedPrompt(false);
    void hydrateAiAndGateway();
    if (isTauri()) {
      void invoke<LicenseStatusView>('license_get_status')
        .then(res => {
          if (res && typeof res.summary === 'string') {
            setLicenseStatus(res);
          }
        })
        .catch(() => {});
    }
  }, [open, hydrateAiAndGateway]);

  useEffect(() => {
    if (!open || section !== 'ai') return;
    void refreshGatewayInfo();
  }, [open, section, refreshGatewayInfo]);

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

  const handleVerifyLicense = async () => {
    if (!licenseInput.trim()) {
      showFeedback('err', '请输入离线买断许可证密钥');
      return;
    }
    if (!isTauri()) {
      showFeedback('ok', '浏览器预览模式下无需激活，桌面端支持 Ed25519 离线买断证书校验。');
      return;
    }
    try {
      const status = await invoke<LicenseStatusView>('license_activate', {
        licenseKey: licenseInput.trim()
      });
      setLicenseStatus(status);
      setLicenseInput('');
      showFeedback('ok', status.summary);
    } catch (err) {
      showFeedback('err', err instanceof Error ? err.message : String(err));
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

  const navItems: { id: StudioSettingsSection; label: string; icon: React.ReactNode }[] = [
    { id: 'workspaces', label: '工作台与默认页', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'themes', label: 'UI 主题与换肤', icon: <Palette className="w-3.5 h-3.5" /> },
    { id: 'ai', label: 'AI 与外部 Agent', icon: <Bot className="w-3.5 h-3.5" /> },
    { id: 'tray_license', label: '托盘与授权关于', icon: <KeyRound className="w-3.5 h-3.5" /> }
  ];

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
            <h3 className="text-sm font-bold">{STUDIO_NAME} 全局设置</h3>
            <span
              className="text-[10px] font-mono px-1.5 py-0.5 rounded border"
              style={{
                backgroundColor: 'var(--koka-bg-elevated)',
                borderColor: 'var(--koka-border)',
                color: 'var(--koka-text-muted)'
              }}
            >
              {STUDIO_VERSION}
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

            {section === 'tray_license' && (
              <div className="space-y-4">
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

                {/* 买断授权状态与离线激活预留 */}
                <div
                  className="p-4 rounded-xl border space-y-3"
                  style={{
                    backgroundColor: 'var(--koka-bg-canvas)',
                    borderColor: 'var(--koka-border)'
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-sm">版本与离线买断授权（Ed25519 验签底座）</div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                      {licenseStatus.edition}
                    </span>
                  </div>
                  <p className="text-[11px]" style={{ color: 'var(--koka-text-muted)' }}>
                    {licenseStatus.summary}
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={licenseInput}
                      onChange={e => setLicenseInput(e.target.value)}
                      placeholder="预留离线买断激活码输入（KOKA-XXXX-...）"
                      className="flex-1 px-3 py-1.5 rounded-lg border font-mono text-[11px] focus:outline-none"
                      style={{
                        backgroundColor: 'var(--koka-bg-surface)',
                        borderColor: 'var(--koka-border-strong)',
                        color: 'var(--koka-text-main)'
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => void handleVerifyLicense()}
                      className="px-3 py-1.5 rounded-lg border text-xs font-semibold hover:bg-slate-500/10 cursor-pointer"
                      style={{ borderColor: 'var(--koka-border-strong)' }}
                    >
                      校验许可证
                    </button>
                  </div>
                </div>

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
