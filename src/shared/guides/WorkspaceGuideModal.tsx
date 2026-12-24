import React, { useEffect } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { BookOpen, FolderOpen, Keyboard, RotateCcw, Sparkles, X } from 'lucide-react';
import {
  STUDIO_NAME,
  STUDIO_VERSION,
  WORKSPACE_ENGINE_VERSIONS,
  WORKSPACE_MAP,
  type WorkspaceId
} from '../constants';
import { WORKSPACE_GUIDES } from './workspaceGuides';

interface WorkspaceGuideModalProps {
  workspaceId: WorkspaceId;
  open: boolean;
  onClose: () => void;
  onLoadDemo?: () => void;
  onResetDemo?: () => void;
  loadingDemo?: boolean;
}

export const WorkspaceGuideModal: React.FC<WorkspaceGuideModalProps> = ({
  workspaceId,
  open,
  onClose,
  onLoadDemo,
  onResetDemo,
  loadingDemo = false
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const guide = WORKSPACE_GUIDES[workspaceId];
  const meta = WORKSPACE_MAP[workspaceId];
  const engineVer = WORKSPACE_ENGINE_VERSIONS[workspaceId];

  return (
    <div
      data-testid={`workspace-guide-modal-${workspaceId}`}
      className="fixed inset-0 z-[125] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 select-text"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[84vh]"
        style={{
          backgroundColor: 'var(--koka-bg-surface)',
          borderColor: 'var(--koka-border-strong)',
          color: 'var(--koka-text-main)'
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* 顶栏 */}
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--koka-border)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={meta.icon}
              alt={meta.title}
              className="w-7 h-7 rounded-lg bg-white p-0.5 border border-slate-300 dark:border-slate-600 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <BookOpen className="w-4 h-4 shrink-0" style={{ color: meta.accentColor }} />
                <h3 className="text-sm font-bold truncate">{guide.title}</h3>
                <span
                  className="text-[10px] font-mono px-1.5 py-0.5 rounded border shrink-0"
                  style={{
                    backgroundColor: 'var(--koka-bg-elevated)',
                    borderColor: 'var(--koka-border)',
                    color: 'var(--koka-text-muted)'
                  }}
                >
                  引擎 {engineVer} · {STUDIO_NAME} {STUDIO_VERSION}
                </span>
              </div>
              <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                {guide.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭使用指南"
            className="p-1.5 rounded-lg hover:bg-slate-500/15 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 内容区 */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {/* 一键加载内置示例卡片 */}
          {onLoadDemo && (
            <div
              className="p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              style={{
                backgroundColor: 'var(--koka-accent-soft)',
                borderColor: 'var(--koka-accent)'
              }}
            >
              <div className="min-w-0">
                <div className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--koka-accent-text)' }}>
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>{guide.demoLabel}</span>
                </div>
                <p className="text-[11px] mt-1 leading-relaxed" style={{ color: 'var(--koka-text-muted)' }}>
                  {guide.demoDescription}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                <button
                  type="button"
                  disabled={loadingDemo}
                  data-testid={`guide-load-demo-${workspaceId}`}
                  onClick={() => onLoadDemo()}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold text-white shadow-sm shrink-0 cursor-pointer hover:brightness-110 disabled:opacity-50"
                  style={{ backgroundColor: meta.accentColor }}
                >
                  {loadingDemo ? '正在载入示例…' : '加载全功能示例'}
                </button>
                {onResetDemo && (
                  <button
                    type="button"
                    disabled={loadingDemo}
                    data-testid={`guide-reset-demo-${workspaceId}`}
                    onClick={() => onResetDemo()}
                    title="从随软件分发的 examples/ 目录重新克隆一份全新可写示例副本"
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border text-[11px] font-medium shrink-0 cursor-pointer hover:bg-slate-500/10 disabled:opacity-50"
                    style={{
                      backgroundColor: 'var(--koka-bg-surface)',
                      borderColor: 'var(--koka-border-strong)',
                      color: 'var(--koka-text-main)'
                    }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>重置示例</span>
                  </button>
                )}
                {isTauri() && (
                  <button
                    type="button"
                    data-testid={`guide-open-bundled-dir-${workspaceId}`}
                    onClick={() => {
                      void invoke('core_open_bundled_examples_dir').catch(() => {});
                    }}
                    title="在系统文件管理器中打开随软件一起分发的 examples/ 示例文件夹"
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border text-[11px] font-medium shrink-0 cursor-pointer hover:bg-slate-500/10"
                    style={{
                      backgroundColor: 'var(--koka-bg-surface)',
                      borderColor: 'var(--koka-border-strong)',
                      color: 'var(--koka-text-muted)'
                    }}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>随包示例目录</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 核心功能指引 */}
          <div className="space-y-3">
            {guide.sections.map(sec => (
              <section
                key={sec.title}
                className="p-3.5 rounded-xl border space-y-1.5"
                style={{
                  backgroundColor: 'var(--koka-bg-canvas)',
                  borderColor: 'var(--koka-border)'
                }}
              >
                <h4 className="font-semibold text-xs">{sec.title}</h4>
                <ul className="space-y-1 list-disc pl-4 text-[11px] leading-relaxed" style={{ color: 'var(--koka-text-muted)' }}>
                  {sec.items.map(line => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          {/* 高频快捷键 */}
          <section
            className="p-3.5 rounded-xl border space-y-2"
            style={{
              backgroundColor: 'var(--koka-bg-canvas)',
              borderColor: 'var(--koka-border)'
            }}
          >
            <div className="font-semibold text-xs flex items-center gap-1.5">
              <Keyboard className="w-3.5 h-3.5" style={{ color: meta.accentColor }} />
              <span>常用快捷键</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {guide.shortcuts.map(sc => (
                <div
                  key={sc.keys}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px]"
                  style={{
                    backgroundColor: 'var(--koka-bg-surface)',
                    borderColor: 'var(--koka-border)'
                  }}
                >
                  <kbd className="font-mono font-semibold shrink-0" style={{ color: 'var(--koka-accent-text)' }}>
                    {sc.keys}
                  </kbd>
                  <span className="truncate text-right" style={{ color: 'var(--koka-text-muted)' }}>
                    {sc.desc}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div
          className="px-5 py-3 border-t flex items-center justify-between text-[11px] shrink-0"
          style={{ borderColor: 'var(--koka-border)', color: 'var(--koka-text-muted)' }}
        >
          <span>提示：随时可点击顶栏「指南」按钮再次打开本说明。</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border font-medium cursor-pointer hover:brightness-110"
            style={{
              backgroundColor: 'var(--koka-bg-elevated)',
              borderColor: 'var(--koka-border-strong)',
              color: 'var(--koka-text-main)'
            }}
          >
            知道了
          </button>
        </div>
      </div>
    </div>
  );
};
