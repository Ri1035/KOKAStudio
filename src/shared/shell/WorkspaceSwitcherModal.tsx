import React, { useEffect } from 'react';
import {
  ArrowRight,
  Check,
  Link2,
  Palette,
  Settings,
  Star,
  X
} from 'lucide-react';
import {
  STUDIO_MAIN_ICON,
  STUDIO_NAME,
  STUDIO_VERSION,
  WORKSPACE_ENGINE_VERSIONS,
  WORKSPACE_LIST,
  type WorkspaceId
} from '../constants';
import { useStudioStore } from './studioStore';
import { useIpWorkspaceStore } from '../workspace-link/ipWorkspaceStore';

export const WorkspaceSwitcherModal: React.FC = () => {
  const switcherOpen = useStudioStore(s => s.switcherOpen);
  const activeWorkspace = useStudioStore(s => s.activeWorkspace);
  const defaultWorkspace = useStudioStore(s => s.defaultWorkspace);
  const dirtyMap = useStudioStore(s => s.dirtyMap);
  const setSwitcherOpen = useStudioStore(s => s.setSwitcherOpen);
  const switchWorkspace = useStudioStore(s => s.switchWorkspace);
  const setDefaultWorkspace = useStudioStore(s => s.setDefaultWorkspace);
  const openStudioSettings = useStudioStore(s => s.openStudioSettings);
  const ipLinkFeatureEnabled = useStudioStore(s => s.ipLinkFeatureEnabled);
  const ipBundle = useIpWorkspaceStore(s => s.bundle);

  useEffect(() => {
    if (!switcherOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSwitcherOpen(false);
      } else if (e.key === '1' || e.key === '2' || e.key === '3') {
        const target: WorkspaceId = e.key === '1' ? 'game' : e.key === '2' ? 'doc' : 'novel';
        e.preventDefault();
        switchWorkspace(target);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [switcherOpen, setSwitcherOpen, switchWorkspace]);

  if (!switcherOpen) return null;

  return (
    <div
      data-testid="workspace-switcher-modal"
      className="fixed inset-0 z-[120] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => setSwitcherOpen(false)}
    >
      <div
        className="w-full max-w-4xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col"
        style={{
          backgroundColor: 'var(--koka-bg-surface)',
          borderColor: 'var(--koka-border-strong)',
          color: 'var(--koka-text-main)'
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* 头部品牌栏 */}
        <div
          className="px-6 py-4 border-b flex items-center justify-between gap-4"
          style={{ borderColor: 'var(--koka-border)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white p-1 shadow-sm border border-slate-300 dark:border-slate-600 shrink-0">
              <img
                src={STUDIO_MAIN_ICON}
                alt={STUDIO_NAME}
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold tracking-tight">切换工作台页面</h2>
                <span
                  className="text-[11px] font-mono px-2 py-0.5 rounded-md border"
                  style={{
                    backgroundColor: 'var(--koka-bg-elevated)',
                    borderColor: 'var(--koka-border-strong)',
                    color: 'var(--koka-text-muted)'
                  }}
                >
                  {STUDIO_VERSION}
                </span>
              </div>
              <p className="text-xs mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                三个工作台页面独立保活运行，切换页面不会丢失当前编辑进度、画布视口与未保存草稿。
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSwitcherOpen(false)}
            aria-label="关闭切换页面"
            className="p-2 rounded-lg hover:bg-slate-500/15 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 三大工作台卡片网格 */}
        <div
          className="p-6 grid grid-cols-1 md:grid-cols-3 gap-4"
          style={{ backgroundColor: 'var(--koka-bg-canvas)' }}
        >
          {WORKSPACE_LIST.map(ws => {
            const isActive = activeWorkspace === ws.id;
            const isDefault = defaultWorkspace === ws.id;
            const isDirty = dirtyMap[ws.id];

            return (
              <div
                key={ws.id}
                data-testid={`switcher-card-${ws.id}`}
                onClick={() => switchWorkspace(ws.id)}
                className="group relative rounded-2xl border p-4 flex flex-col justify-between gap-4 transition-all cursor-pointer hover:-translate-y-0.5 hover:shadow-lg"
                style={{
                  backgroundColor: 'var(--koka-bg-surface)',
                  borderColor: isActive ? 'var(--koka-accent)' : 'var(--koka-border-strong)',
                  boxShadow: isActive ? '0 0 0 1px var(--koka-accent)' : undefined
                }}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="w-12 h-12 rounded-xl bg-white p-1.5 shadow-sm border border-slate-200 dark:border-slate-700 shrink-0">
                      <img
                        src={ws.icon}
                        alt={ws.title}
                        className="w-full h-full object-contain"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1">
                      {isActive && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                          style={{
                            backgroundColor: 'var(--koka-accent-soft)',
                            color: 'var(--koka-accent-text)'
                          }}
                        >
                          <Check className="w-3 h-3" />
                          当前页面
                        </span>
                      )}
                      {isDefault && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-500 dark:text-amber-300 border border-amber-500/30">
                          <Star className="w-2.5 h-2.5 fill-current" />
                          默认打开
                        </span>
                      )}
                      {isDirty && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-rose-500/15 text-rose-400">
                          未保存
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold">{ws.title}</h3>
                      <kbd
                        className="text-[10px] font-mono px-1.5 py-0.5 rounded border"
                        style={{
                          backgroundColor: 'var(--koka-bg-elevated)',
                          borderColor: 'var(--koka-border)',
                          color: 'var(--koka-text-muted)'
                        }}
                      >
                        {ws.shortcutLabel}
                      </kbd>
                    </div>
                    <div
                      className="text-[11px] font-medium mt-0.5"
                      style={{ color: ws.accentColor }}
                    >
                      {ws.subtitle}
                    </div>
                    <p
                      className="text-xs leading-relaxed mt-2"
                      style={{ color: 'var(--koka-text-muted)' }}
                    >
                      {ws.description}
                    </p>
                  </div>
                </div>

                <div
                  className="pt-3 border-t flex items-center justify-between gap-2"
                  style={{ borderColor: 'var(--koka-border)' }}
                >
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      setDefaultWorkspace(ws.id);
                    }}
                    disabled={isDefault}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer disabled:cursor-default ${
                      isDefault
                        ? 'border-amber-500/35 bg-amber-500/10 text-amber-500 dark:text-amber-300'
                        : 'hover:bg-slate-500/10'
                    }`}
                    style={
                      !isDefault
                        ? {
                            borderColor: 'var(--koka-border-strong)',
                            color: 'var(--koka-text-muted)'
                          }
                        : undefined
                    }
                  >
                    {isDefault ? '已设为默认页' : '设为默认打开'}
                  </button>

                  <span
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white shadow-sm transition-transform group-hover:translate-x-0.5"
                    style={{ backgroundColor: 'var(--koka-accent)' }}
                  >
                    <span>{isActive ? '继续使用' : '切换进入'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* 底部全局设置与主题快捷栏 */}
        <div
          className="px-6 py-3.5 border-t flex flex-wrap items-center justify-between gap-3 text-xs"
          style={{
            backgroundColor: 'var(--koka-bg-surface)',
            borderColor: 'var(--koka-border)'
          }}
        >
          <div className="flex items-center gap-3 flex-wrap" style={{ color: 'var(--koka-text-muted)' }}>
            {ipLinkFeatureEnabled && ipBundle && (
              <button
                type="button"
                data-testid="switcher-ip-bundle-badge"
                onClick={() => openStudioSettings('workspaces')}
                title="点击打开主设置管理同 IP 项目包"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-emerald-500/40 bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 text-[11px] font-semibold hover:bg-emerald-500/20 transition-colors cursor-pointer max-w-[260px]"
              >
                <Link2 className="w-3 h-3 shrink-0" />
                <span className="truncate">同 IP 联动 · {ipBundle.projectName}</span>
              </button>
            )}
            <span>快捷切换：按数字键 <kbd className="font-mono px-1 py-0.5 rounded border border-slate-500/40">1</kbd> / <kbd className="font-mono px-1 py-0.5 rounded border border-slate-500/40">2</kbd> / <kbd className="font-mono px-1 py-0.5 rounded border border-slate-500/40">3</kbd> 或全局 <kbd className="font-mono px-1 py-0.5 rounded border border-slate-500/40">Alt+1~3</kbd></span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openStudioSettings('themes')}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-500/10 transition-colors cursor-pointer"
              style={{
                borderColor: 'var(--koka-border-strong)',
                color: 'var(--koka-text-main)'
              }}
            >
              <Palette className="w-3.5 h-3.5" style={{ color: 'var(--koka-accent)' }} />
              <span>全局外观换肤</span>
            </button>
            <button
              type="button"
              onClick={() => openStudioSettings('workspaces')}
              data-testid="switcher-open-studio-settings"
              className="px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-500/10 transition-colors cursor-pointer"
              style={{
                borderColor: 'var(--koka-border-strong)',
                color: 'var(--koka-text-main)'
              }}
            >
              <Settings className="w-3.5 h-3.5" style={{ color: 'var(--koka-accent)' }} />
              <span>KOKAStudio 主设置</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
