import React from 'react';
import { Layers, Settings } from 'lucide-react';
import { WORKSPACE_MAP } from '../../shared/constants';
import { StudioCornerTrigger } from '../../shared/shell/StudioCornerTrigger';
import { useStudioStore } from '../../shared/shell/studioStore';

/**
 * 小说创作工作台入口容器（v1.2 阶段接入完整 WOC-Studio-Ri 与 novel-engine）。
 */
export const NovelWorkspace: React.FC = () => {
  const meta = WORKSPACE_MAP.novel;
  const switchWorkspace = useStudioStore(s => s.switchWorkspace);
  const openStudioSettings = useStudioStore(s => s.openStudioSettings);

  return (
    <div className="ws-novel h-full w-full flex flex-col overflow-hidden" style={{ backgroundColor: 'var(--koka-bg-canvas)', color: 'var(--koka-text-main)' }}>
      <header
        className="h-12 shrink-0 px-3 border-b flex items-center justify-between gap-2"
        style={{ backgroundColor: 'var(--koka-bg-surface)', borderColor: 'var(--koka-border)' }}
      >
        <div className="flex items-center gap-2.5">
          <StudioCornerTrigger />
          <div className="h-4 w-px" style={{ backgroundColor: 'var(--koka-border-strong)' }} />
          <img
            src={meta.icon}
            alt={meta.title}
            className="w-6 h-6 rounded-md bg-white p-0.5 border border-slate-300 dark:border-slate-600"
          />
          <span className="text-xs font-bold">{meta.title}</span>
          <span className="text-[11px] hidden sm:inline" style={{ color: 'var(--koka-text-muted)' }}>
            {meta.subtitle}
          </span>
        </div>

        <button
          type="button"
          onClick={() => openStudioSettings('workspaces')}
          className="p-1.5 rounded-lg border hover:bg-slate-500/10 cursor-pointer"
          style={{ borderColor: 'var(--koka-border-strong)' }}
          title="打开全局设置"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div
          className="max-w-md w-full rounded-2xl border p-6 text-center space-y-4 shadow-xl"
          style={{ backgroundColor: 'var(--koka-bg-surface)', borderColor: 'var(--koka-border-strong)' }}
        >
          <div className="w-16 h-16 mx-auto rounded-2xl bg-white p-2 shadow border border-slate-200 dark:border-slate-700">
            <img src={meta.icon} alt={meta.title} className="w-full h-full object-contain" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold">{meta.title}工作台</h2>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--koka-text-muted)' }}>
              {meta.description}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => switchWorkspace('game')}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--koka-accent)' }}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>返回游戏构建</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};

export default NovelWorkspace;
