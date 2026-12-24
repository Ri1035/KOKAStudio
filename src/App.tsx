import React, { Suspense, lazy, useEffect } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { BookOpen, X } from 'lucide-react';
import {
  STUDIO_NAME,
  STUDIO_VERSION,
  WORKSPACE_MAP,
  isValidWorkspaceId
} from './shared/constants';
import { StudioSettingsModal } from './shared/shell/StudioSettingsModal';
import { WorkspaceErrorBoundary } from './shared/shell/WorkspaceErrorBoundary';
import { WorkspaceSwitcherModal } from './shared/shell/WorkspaceSwitcherModal';
import { flushAllWorkspaces, flushAndQuitDesktop } from './shared/shell/quitBarrier';
import { useStudioStore } from './shared/shell/studioStore';
import { useStudioAiStore } from './shared/ai/studioAiStore';
import { useIpWorkspaceStore } from './shared/workspace-link/ipWorkspaceStore';

const GameWorkspace = lazy(() => import('./workspaces/game/App'));
const DocWorkspace = lazy(() => import('./workspaces/doc/DocWorkspace'));
const NovelWorkspace = lazy(() => import('./workspaces/novel/NovelWorkspace'));

const WorkspaceLoadingFallback: React.FC<{ label: string }> = ({ label }) => (
  <div
    className="h-full w-full flex items-center justify-center text-xs font-medium"
    style={{ backgroundColor: 'var(--koka-bg-canvas)', color: 'var(--koka-text-muted)' }}
  >
    正在载入「{label}」工作台...
  </div>
);

export const App: React.FC = () => {
  const activeWorkspace = useStudioStore(s => s.activeWorkspace);
  const visitedWorkspaces = useStudioStore(s => s.visitedWorkspaces);
  const switcherOpen = useStudioStore(s => s.switcherOpen);
  const ipLinkFeatureEnabled = useStudioStore(s => s.ipLinkFeatureEnabled);
  const hydrateFromBackend = useStudioStore(s => s.hydrateFromBackend);
  const switchWorkspace = useStudioStore(s => s.switchWorkspace);
  const setSwitcherOpen = useStudioStore(s => s.setSwitcherOpen);
  const openStudioSettings = useStudioStore(s => s.openStudioSettings);
  const lastJumpNotice = useIpWorkspaceStore(s => s.lastJumpNotice);
  const clearJumpNotice = useIpWorkspaceStore(s => s.clearJumpNotice);

  useEffect(() => {
    void hydrateFromBackend();
    void useStudioAiStore.getState().hydrateAiAndGateway();
    if (ipLinkFeatureEnabled) {
      void useIpWorkspaceStore.getState().hydrateIpWorkspace();
    }
  }, [hydrateFromBackend, ipLinkFeatureEnabled]);

  useEffect(() => {
    if (!lastJumpNotice) return;
    const timer = window.setTimeout(() => {
      clearJumpNotice();
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [lastJumpNotice, clearJumpNotice]);

  // 同步文档标题为两段式版本与当前激活工作台，并通知本机外部 Agent 网关当前工作台
  useEffect(() => {
    const meta = WORKSPACE_MAP[activeWorkspace];
    document.title = `${STUDIO_NAME} ${STUDIO_VERSION} · ${meta.title}`;
    void useStudioAiStore.getState().syncActiveWorkspaceToGateway(activeWorkspace);
  }, [activeWorkspace]);

  // 全局工作台快捷键：Alt+W 打开切换页，Alt+1/2/3 秒切三个工作台，Ctrl+, 打开 KOKAStudio 主设置
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === 'w') {
          e.preventDefault();
          setSwitcherOpen(!switcherOpen);
        } else if (key === '1') {
          e.preventDefault();
          switchWorkspace('game');
        } else if (key === '2') {
          e.preventDefault();
          switchWorkspace('doc');
        } else if (key === '3') {
          e.preventDefault();
          switchWorkspace('novel');
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        openStudioSettings('workspaces');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [switcherOpen, setSwitcherOpen, switchWorkspace, openStudioSettings]);

  // 监听桌面端系统托盘事件：切页、隐藏至托盘联合落盘、以及三工作台统一退出落盘屏障
  useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    const unlisteners: Array<() => void> = [];
    const track = (p: Promise<() => void>) => {
      void p
        .then(fn => {
          if (disposed) fn();
          else unlisteners.push(fn);
        })
        .catch(() => {});
    };

    track(
      listen<string>('studio-switch-workspace', event => {
        if (!disposed && isValidWorkspaceId(event.payload)) {
          switchWorkspace(event.payload);
        }
      })
    );

    track(
      listen('window-hidden-to-tray', () => {
        if (!disposed) {
          void flushAllWorkspaces(2800);
        }
      })
    );

    track(
      listen('app-quit-requested', () => {
        if (!disposed) {
          void flushAndQuitDesktop(2800);
        }
      })
    );

    return () => {
      disposed = true;
      unlisteners.forEach(fn => fn());
    };
  }, [switchWorkspace]);

  return (
    <div className="h-screen w-screen overflow-hidden relative koka-canvas-bg">
      {/* 工作台 A：游戏构建（默认挂载并保活，独立错误边界隔离） */}
      {visitedWorkspaces.game && (
        <div
          data-testid="workspace-pane-game"
          className={activeWorkspace === 'game' ? 'h-full w-full' : 'hidden'}
        >
          <WorkspaceErrorBoundary workspaceId="game">
            <Suspense fallback={<WorkspaceLoadingFallback label="游戏构建" />}>
              <GameWorkspace />
            </Suspense>
          </WorkspaceErrorBoundary>
        </div>
      )}

      {/* 工作台 B：文档批注（首次进入后懒挂载并保活，独立错误边界隔离） */}
      {visitedWorkspaces.doc && (
        <div
          data-testid="workspace-pane-doc"
          className={activeWorkspace === 'doc' ? 'h-full w-full' : 'hidden'}
        >
          <WorkspaceErrorBoundary workspaceId="doc">
            <Suspense fallback={<WorkspaceLoadingFallback label="文档批注" />}>
              <DocWorkspace />
            </Suspense>
          </WorkspaceErrorBoundary>
        </div>
      )}

      {/* 工作台 C：小说创作（首次进入后懒挂载并保活，独立错误边界隔离） */}
      {visitedWorkspaces.novel && (
        <div
          data-testid="workspace-pane-novel"
          className={activeWorkspace === 'novel' ? 'h-full w-full' : 'hidden'}
        >
          <WorkspaceErrorBoundary workspaceId="novel">
            <Suspense fallback={<WorkspaceLoadingFallback label="小说创作" />}>
              <NovelWorkspace />
            </Suspense>
          </WorkspaceErrorBoundary>
        </div>
      )}

      {/* 左上角主图标弹出的工作台切换页面 */}
      <WorkspaceSwitcherModal />

      {/* 三合一全局主设置与 UI 主题替换弹窗 */}
      <StudioSettingsModal />

      {/* 跨工作台跳转非阻塞提示（联动开启时生效） */}
      {ipLinkFeatureEnabled && lastJumpNotice && (
        <div
          data-testid="cross-workspace-jump-toast"
          className="fixed bottom-5 right-5 z-[110] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border shadow-2xl text-xs font-medium backdrop-blur"
          style={{
            backgroundColor: 'var(--koka-bg-elevated)',
            borderColor: 'rgba(245, 158, 11, 0.55)',
            color: 'var(--koka-text-main)'
          }}
        >
          <BookOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{lastJumpNotice}</span>
          <button
            type="button"
            onClick={clearJumpNotice}
            aria-label="关闭跳转提示"
            className="p-0.5 rounded hover:bg-slate-500/15 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
};

export default App;
