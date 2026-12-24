import React from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import {
  STUDIO_MAIN_ICON,
  STUDIO_NAME,
  STUDIO_VERSION,
  WORKSPACE_MAP
} from '../constants';
import { useStudioStore } from './studioStore';

interface StudioCornerTriggerProps {
  compact?: boolean;
}

/**
 * 固定在应用左上角的三合一主图标入口与独立「主设置（全局）」入口：
 * - 左侧主图标胶囊：醒目标注 KOKAStudio 两段式版本号，点击弹出三工作台切换页（Alt+W）
 * - 右侧紧邻主设置按钮：打开全软件全局主设置（Ctrl+,），与各工作台右侧局部专属设置彻底区分
 */
export const StudioCornerTrigger: React.FC<StudioCornerTriggerProps> = ({ compact = false }) => {
  const activeWorkspace = useStudioStore(s => s.activeWorkspace);
  const setSwitcherOpen = useStudioStore(s => s.setSwitcherOpen);
  const openStudioSettings = useStudioStore(s => s.openStudioSettings);
  const currentMeta = WORKSPACE_MAP[activeWorkspace];

  return (
    <div className="inline-flex items-center gap-1 shrink-0 select-none">
      <button
        type="button"
        onClick={() => setSwitcherOpen(true)}
        data-testid="studio-corner-trigger"
        aria-label="打开工作台切换页面"
        title={`${STUDIO_NAME} ${STUDIO_VERSION} · 当前：${currentMeta.title}（点击切换工作台 / Alt+W）`}
        className="group inline-flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-xl border transition-all shrink-0 cursor-pointer hover:brightness-110 active:scale-[0.98]"
        style={{
          backgroundColor: 'var(--koka-bg-elevated)',
          borderColor: 'var(--koka-border-strong)',
          color: 'var(--koka-text-main)'
        }}
      >
        <span className="relative flex items-center justify-center w-7 h-7 rounded-lg bg-white/95 p-0.5 shadow-sm border border-slate-300/80 dark:border-slate-600/80 shrink-0">
          <img
            src={STUDIO_MAIN_ICON}
            alt={STUDIO_NAME}
            className="w-full h-full object-contain"
          />
        </span>
        {!compact && (
          <span className="hidden sm:flex flex-col items-start leading-none pr-0.5">
            <span className="text-[10px] font-bold tracking-tight flex items-center gap-1">
              <span className="opacity-80">{STUDIO_NAME}</span>
              <span
                data-testid="studio-corner-version"
                className="font-mono text-[9px] px-1 py-0.25 rounded"
                style={{
                  backgroundColor: 'var(--koka-accent-soft)',
                  color: 'var(--koka-accent-text)'
                }}
              >
                {STUDIO_VERSION}
              </span>
            </span>
            <span className="text-[11px] font-semibold flex items-center gap-0.5 mt-0.5">
              <span>{currentMeta.shortTitle}</span>
            </span>
          </span>
        )}
        <ChevronDown className="w-3 h-3 opacity-70 group-hover:opacity-100 transition-opacity shrink-0" />
      </button>

      <button
        type="button"
        onClick={() => openStudioSettings('workspaces')}
        data-testid="studio-global-settings-btn"
        aria-label="打开 KOKAStudio 主设置（全局）"
        title={`${STUDIO_NAME} ${STUDIO_VERSION} 主设置（全局：默认页 / 外观换肤 / 统一 AI / 存储路径 / 托盘 · Ctrl+,）`}
        className="inline-flex items-center gap-1 h-8 px-2 rounded-xl border text-[11px] font-medium transition-all shrink-0 cursor-pointer hover:brightness-110 active:scale-[0.98]"
        style={{
          backgroundColor: 'var(--koka-bg-elevated)',
          borderColor: 'var(--koka-border)',
          color: 'var(--koka-text-muted)'
        }}
      >
        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--koka-accent)' }} />
        <span className="hidden 2xl:inline">主设置</span>
      </button>
    </div>
  );
};
