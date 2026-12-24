import React, { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  ExternalLink,
  History,
  Lock,
  RotateCcw,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Wand2,
  X
} from 'lucide-react';
import {
  STUDIO_NAME,
  STUDIO_VERSION,
  WORKSPACE_ENGINE_VERSIONS
} from '@studio/shared/constants';
import { useStudioStore } from '@studio/shared/shell/studioStore';
import type { AppPreferences } from '../hooks/useAppSettings';
import type { AiSettings } from '../services/aiClient';
import { buildAgentConnectPrompt } from '../services/agentBridge';
import { clearRuntimeErrors, getRuntimeErrors } from '../utils/errorLog';
import { clearRecoveryDraft, hasRecoveryDraft } from '../hooks/useAutoSave';

export type SettingsTab = 'general' | 'agent' | 'ai' | 'safety';

interface SettingsModalProps {
  initialTab?: SettingsTab;
  theme: 'dark' | 'light';
  autoSaveEnabled: boolean;
  prefs: AppPreferences;
  projectDir: string | null;
  bridgeActive: boolean;
  lastAgentSyncAt: string | null;
  aiSettings: AiSettings;
  onChangeTheme: (t: 'dark' | 'light') => void;
  onToggleAutoSave: () => void;
  onUpdatePrefs: (patch: Partial<AppPreferences>) => void;
  onOpenAiSettings: () => void;
  onOpenSnapshots: () => void;
  onReinitBridge: () => void;
  onQuitApp?: () => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

const SHORTCUTS = [
  ['Delete / Backspace', '删除选中节点或连线（遵守红线锁开关）'],
  ['右键画布 / 节点 / 连线', '打开自定义上下文菜单'],
  ['Ctrl+B / Ctrl+\\', '收起或展开左侧栏 / 右侧属性检查器'],
  ['Ctrl+K', '打开命令面板与跨画布搜索（输入 > 仅筛命令）'],
  ['Ctrl+S', '立即保存当前游戏项目'],
  ['Ctrl+Z / Ctrl+Y', '单步撤销 / 重做'],
  ['T', '追踪选中节点的上下游影响链 Trace'],
  ['Esc', '关闭菜单、弹窗或清除 Trace']
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  initialTab = 'general',
  autoSaveEnabled,
  prefs,
  projectDir,
  bridgeActive,
  lastAgentSyncAt,
  aiSettings,
  onToggleAutoSave,
  onUpdatePrefs,
  onOpenSnapshots,
  onReinitBridge,
  onNotify,
  onClose
}) => {
  const storagePaths = useStudioStore(s => s.storagePaths);
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [promptCopied, setPromptCopied] = useState(false);
  const [errorVersion, setErrorVersion] = useState(0);
  const [draftExists, setDraftExists] = useState(hasRecoveryDraft);
  const errors = getRuntimeErrors();
  void errorVersion;

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const bridgePath = projectDir ? `${projectDir}\\.agent_bridge` : null;
  const connectPrompt = buildAgentConnectPrompt(projectDir);

  const handleCopyPrompt = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(connectPrompt);
      } else {
        throw new Error('clipboard api unavailable');
      }
    } catch {
      const ta = document.createElement('textarea');
      ta.value = connectPrompt;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setPromptCopied(true);
    window.setTimeout(() => setPromptCopied(false), 1800);
    onNotify('已复制外部 Agent 接入提示词');
  };

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'general', label: '画布与侧栏', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
    { id: 'agent', label: '项目信箱桥接', icon: <Bot className="w-3.5 h-3.5" /> },
    { id: 'ai', label: '智能助手来源', icon: <Wand2 className="w-3.5 h-3.5" /> },
    { id: 'safety', label: '崩溃与快捷键', icon: <ShieldAlert className="w-3.5 h-3.5" /> }
  ];

  return (
    <div
      data-testid="game-settings-modal"
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        style={{
          backgroundColor: 'var(--koka-bg-surface)',
          borderColor: 'var(--koka-border-strong)',
          color: 'var(--koka-text-main)'
        }}
        onClick={e => e.stopPropagation()}
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between shrink-0 gap-2"
          style={{ borderColor: 'var(--koka-border)' }}
        >
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <img
              src="./icons/game-canvas.svg"
              alt="游戏构建"
              className="w-5 h-5 rounded bg-white p-0.5 border border-slate-300 dark:border-slate-600 shrink-0"
            />
            <Settings className="w-4 h-4 text-indigo-400 shrink-0" />
            <h3 className="text-sm font-bold">游戏画布设置</h3>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-500 dark:text-indigo-300 border border-indigo-500/30 font-medium">
              仅当前工作台
            </span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
              引擎 {WORKSPACE_ENGINE_VERSIONS.game} · {STUDIO_NAME} {STUDIO_VERSION}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭游戏画布设置"
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-1 min-h-0">
          <nav
            className="w-40 shrink-0 border-r p-2.5 space-y-1"
            style={{
              backgroundColor: 'var(--koka-bg-canvas)',
              borderColor: 'var(--koka-border)'
            }}
          >
            {tabs.map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2 transition-colors text-left cursor-pointer ${
                  tab === t.id
                    ? 'bg-indigo-600/20 text-indigo-500 dark:text-indigo-300 font-semibold border border-indigo-500/30'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 border border-transparent'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </nav>

          <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
            {tab === 'general' && (
              <>
                <div className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="font-semibold flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-rose-400" />
                      红线节点强锁定（默认开启）
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      开启后，已标为红线的节点必须先点锁解锁才能手动删除；关闭后删除时仍会弹出一次确认。
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdatePrefs({ strictRedlineDelete: !prefs.strictRedlineDelete })}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold shrink-0 transition-colors cursor-pointer ${
                      prefs.strictRedlineDelete
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {prefs.strictRedlineDelete ? '已开启' : '已关闭'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="font-semibold">自动保存与本地草稿保护</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      已绑定目录时 1.5s 原子写入 project.json；未绑定目录时自动存为本地崩溃恢复草稿防止误关丢失。
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleAutoSave}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer ${
                      autoSaveEnabled
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {autoSaveEnabled ? '已开启' : '已关闭'}
                  </button>
                </div>

                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold">左右侧栏与小地图布局</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        左右侧栏均可拖拽边缘调宽（双击分割线复位），也可用 Ctrl+B / Ctrl+\ 快速折叠。
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdatePrefs({
                          sidebarLeftOpen: true,
                          sidebarRightOpen: true,
                          sidebarLeftWidth: 240,
                          sidebarRightWidth: 380
                        });
                        onNotify('已恢复游戏画布左右侧栏默认宽度');
                      }}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-800 text-[11px] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>复位侧栏宽度</span>
                    </button>
                  </div>
                  <div className="flex gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onUpdatePrefs({ sidebarLeftOpen: !prefs.sidebarLeftOpen })}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer ${
                        prefs.sidebarLeftOpen ? 'border-indigo-500 bg-indigo-500/20 text-indigo-400' : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      左侧栏（画布目录）：{prefs.sidebarLeftOpen ? `开 (${prefs.sidebarLeftWidth}px)` : '已收起'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdatePrefs({ sidebarRightOpen: !prefs.sidebarRightOpen })}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer ${
                        prefs.sidebarRightOpen ? 'border-indigo-500 bg-indigo-500/20 text-indigo-400' : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      右侧栏（属性检查）：{prefs.sidebarRightOpen ? `开 (${prefs.sidebarRightWidth}px)` : '已收起'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdatePrefs({ showMiniMap: !prefs.showMiniMap })}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer ${
                        prefs.showMiniMap ? 'border-indigo-500 bg-indigo-500/20 text-indigo-400' : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      画布小地图：{prefs.showMiniMap ? '显示' : '隐藏'}
                    </button>
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">默认本地存储目录</span>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        useStudioStore.getState().openStudioSettings('storage');
                      }}
                      className="text-[11px] text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>在主设置中修改</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="font-mono text-[11px] text-slate-400 break-all">
                    当前项目：{projectDir ?? '未绑定目录（暂存本地崩溃保护草稿）'}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 break-all">
                    默认目录：{storagePaths.gameDir}
                  </div>
                </div>
              </>
            )}

            {tab === 'agent' && (
              <>
                <div className="flex items-center justify-between gap-4 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="font-semibold">本地目录信箱桥接（免鉴权、零端口）</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      外部编码 Agent 只需读写 .agent_bridge/ 即可读取实时 state.json 并向 inbox/ 投递补丁 JSON；应用前自动存安全快照且支持单步 Ctrl+Z 撤回。
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdatePrefs({ agentBridgeEnabled: !prefs.agentBridgeEnabled })}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer ${
                      prefs.agentBridgeEnabled
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {prefs.agentBridgeEnabled ? '已开启' : '已关闭'}
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">桥接状态</span>
                    <span className={bridgeActive ? 'text-emerald-500 font-mono text-[11px]' : 'text-amber-500 font-mono text-[11px]'}>
                      {bridgeActive ? `监听中${lastAgentSyncAt ? ` · 最近同步 ${lastAgentSyncAt}` : ''}` : projectDir ? '未开启（或预览模式）' : '请先在顶栏目录胶囊绑定项目文件夹'}
                    </span>
                  </div>
                  {bridgePath && (
                    <div className="flex items-center gap-2">
                      <code className="flex-1 px-2 py-1 rounded bg-white dark:bg-[#161b22] border border-slate-200 dark:border-slate-800 text-[11px] truncate">
                        {bridgePath}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(bridgePath);
                          onNotify('已复制信箱路径');
                        }}
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center gap-1 text-[11px] shrink-0 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" /> 复制
                      </button>
                    </div>
                  )}
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      disabled={!projectDir}
                      onClick={onReinitBridge}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-500/40 text-indigo-500 dark:text-indigo-300 text-[11px] disabled:opacity-40 cursor-pointer"
                    >
                      立即写入 PROTOCOL.md 与 state.json
                    </button>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">一键接入提示词（粘贴给外部 Agent）</span>
                    <button
                      type="button"
                      onClick={handleCopyPrompt}
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {promptCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {promptCopied ? '已复制' : '复制接入提示词'}
                    </button>
                  </div>
                  <pre className="p-2.5 rounded-lg bg-white dark:bg-[#161b22] border border-slate-200 dark:border-slate-800 text-[10px] font-mono text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-all max-h-40 overflow-y-auto leading-relaxed select-all">
                    {connectPrompt}
                  </pre>
                </div>
              </>
            )}

            {tab === 'ai' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-[11px] text-slate-400">
                    模型与 API Key 由 KOKAStudio 主设置统一托管，当前已同步：
                  </div>
                  <div className="font-mono font-semibold text-sm">{aiSettings.model || '未配置模型'}</div>
                  <div className="font-mono text-[11px] text-slate-400 truncate">{aiSettings.baseUrl}</div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      useStudioStore.getState().openStudioSettings('ai');
                    }}
                    className="mt-2 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>前往 KOKAStudio 主设置修改模型与密钥</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {tab === 'safety' && (
              <>
                <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="font-semibold">崩溃保护与历史快照</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      本地未绑定目录恢复草稿：{draftExists ? '存在待恢复草稿' : '无残留草稿'}
                    </div>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    {draftExists && (
                      <button
                        type="button"
                        onClick={() => {
                          clearRecoveryDraft();
                          setDraftExists(false);
                          onNotify('已清除本地恢复草稿');
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800 text-[11px] cursor-pointer"
                      >
                        清除草稿
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSnapshots();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/35 border border-purple-500/40 text-purple-500 dark:text-purple-300 text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5" /> 打开快照
                    </button>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">最近异常记录（{errors.length}）</span>
                    {errors.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          clearRuntimeErrors();
                          setErrorVersion(v => v + 1);
                        }}
                        className="text-[11px] text-slate-400 hover:text-red-400 flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" /> 清空
                      </button>
                    )}
                  </div>
                  {errors.length === 0 ? (
                    <div className="text-[11px] text-emerald-500">本次运行暂无未捕获异常</div>
                  ) : (
                    <div className="max-h-28 overflow-y-auto space-y-1 font-mono text-[10px]">
                      {errors.map((err, i) => (
                        <div key={`${err.time}_${i}`} className="text-red-400 break-words">
                          [{err.time} {err.source}] {err.message}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold">快捷键速查</div>
                  <div className="grid grid-cols-1 gap-1">
                    {SHORTCUTS.map(([k, desc]) => (
                      <div key={k} className="flex items-center justify-between px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800">
                        <kbd className="font-mono text-[11px] text-indigo-500 dark:text-indigo-400">{k}</kbd>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">{desc}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <div
          className="px-5 py-2.5 border-t flex items-center justify-between gap-2 text-[11px] shrink-0"
          style={{
            backgroundColor: 'var(--koka-bg-canvas)',
            borderColor: 'var(--koka-border)',
            color: 'var(--koka-text-muted)'
          }}
        >
          <span>修改全局皮肤、AI 密钥、默认存储路径或系统托盘？</span>
          <button
            type="button"
            onClick={() => {
              onClose();
              useStudioStore.getState().openStudioSettings('workspaces');
            }}
            className="font-semibold inline-flex items-center gap-1 hover:underline cursor-pointer"
            style={{ color: 'var(--koka-accent-text)' }}
          >
            <span>打开 KOKAStudio 主设置</span>
            <ExternalLink className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
};
