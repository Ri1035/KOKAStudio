import React from 'react';
import { ChevronDown } from 'lucide-react';
import {
  STUDIO_MAIN_ICON,
  STUDIO_NAME,
  WORKSPACE_MAP
} from '../constants';
import { useStudioStore } from './studioStore';

interface StudioCornerTriggerProps {
  compact?: boolean;
}

/**
 * 固定在应用左上角的三合一主图标入口：
 * 点击弹出三工作台切换页面（WorkspaceSwitcherModal）。
 */
export const StudioCornerTrigger: React.FC<StudioCornerTriggerProps> = ({ compact = false }) => {
  const activeWorkspace = useStudioStore(s => s.activeWorkspace);
  const setSwitcherOpen = useStudioStore(s => s.setSwitcherOpen);
  const currentMeta = WORKSPACE_MAP[activeWorkspace];

  return (
    <button
      type="button"
      onClick={() => setSwitcherOpen(true)}
      data-testid="studio-corner-trigger"
      aria-label="打开工作台切换页面"
      title={`${STUDIO_NAME} · 当前：${currentMeta.title}（点击切换工作台 / Alt+W）`}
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
          <span className="text-[10px] font-bold tracking-tight opacity-75">
            {STUDIO_NAME}
          </span>
          <span className="text-[11px] font-semibold flex items-center gap-0.5 mt-0.5">
            <span>{currentMeta.shortTitle}</span>
          </span>
        </span>
      )}
      <ChevronDown className="w-3 h-3 opacity-70 group-hover:opacity-100 transition-opacity shrink-0" />
    </button>
  );
};
