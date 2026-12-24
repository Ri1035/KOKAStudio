import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  HardDrive,
  Keyboard,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Trash2,
  X
} from 'lucide-react';
import {
  STUDIO_NAME,
  STUDIO_VERSION,
  WORKSPACE_ENGINE_VERSIONS
} from '@studio/shared/constants';
import { useStudioStore } from '@studio/shared/shell/studioStore';
import type { LineDisplayMode, NoteGroupMode } from '../core/docHelpers';
import {
  clearAllDocCrashDrafts,
  listDocCrashDrafts
} from '../core/docCrashRecovery';

export interface DocPreferenceValues {
  autoSaveEnabled: boolean;
  lineMode: LineDisplayMode;
  groupMode: NoteGroupMode;
  showSidebarNumbers: boolean;
  showBodyNumbers: boolean;
  wideWidth: boolean;
  sidebarWidth: number;
  outlineWidth: number;
  notesWidth: number;
}

interface DocPreferencesModalProps {
  open: boolean;
  rootDir: string | null;
  prefs: DocPreferenceValues;
  onUpdatePrefs: (patch: Partial<DocPreferenceValues>) => void;
  onResetPaneWidths: () => void;
  onOpenGuide: () => void;
  onResetDemo: () => void;
  onClose: () => void;
}

type DocPrefTab = 'editor' | 'storage' | 'shortcuts';

const DOC_SHORTCUTS: Array<[string, string]> = [
  ['Ctrl + E', '在「批注阅读」与「富文本编辑」间丝滑互切'],
  ['Ctrl + S', '立即保存当前文档（带外部变更并发冲突检测）'],
  ['Ctrl + F', '打开文档内查找与替换浮条'],
  ['Ctrl + B', '收起或展开左侧栏（文档列表）'],
  ['Ctrl + \\', '收起或展开右侧栏（批注协作栏）'],
  ['Alt + W / Ctrl + ,', '切换三大工作台 / 打开 KOKAStudio 主设置']
];

export const DocPreferencesModal: React.FC<DocPreferencesModalProps> = ({
  open,
  rootDir,
  prefs,
  onUpdatePrefs,
  onResetPaneWidths,
  onOpenGuide,
  onResetDemo,
  onClose
}) => {
  const storagePaths = useStudioStore(s => s.storagePaths);
  const [tab, setTab] = useState<DocPrefTab>('editor');
  const [draftTick, setDraftTick] = useState(0);
  void draftTick;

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

  const crashDrafts = listDocCrashDrafts();
  const tabs: Array<{ id: DocPrefTab; label: string; icon: React.ReactNode }> = [
    { id: 'editor', label: '阅读与批注偏好', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
    { id: 'storage', label: '存储与崩溃保护', icon: <HardDrive className="w-3.5 h-3.5" /> },
    { id: 'shortcuts', label: '快捷键与指南', icon: <Keyboard className="w-3.5 h-3.5" /> }
  ];

  return (
    <div
      data-testid="doc-preferences-modal"
      className="fixed inset-0 z-[115] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 select-text"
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
        {/* 顶栏 */}
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: 'var(--koka-border)' }}
        >
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <img
              src="./icons/mkeditor-doc.svg"
              alt="文档批注"
              className="w-5 h-5 rounded bg-white p-0.5 border border-slate-300 dark:border-slate-600 shrink-0"
            />
            <Settings className="w-4 h-4 text-emerald-400 shrink-0" />
            <h3 className="text-sm font-bold">文档批注偏好</h3>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 dark:text-emerald-300 border border-emerald-500/30 font-medium">
              仅当前工作台
            </span>
            <span
              className="text-[10px] font-mono px-1.5 py-0.5 rounded border"
              style={{
                backgroundColor: 'var(--koka-bg-elevated)',
                borderColor: 'var(--koka-border)',
                color: 'var(--koka-text-muted)'
              }}
            >
              引擎 {WORKSPACE_ENGINE_VERSIONS.doc} · {STUDIO_NAME} {STUDIO_VERSION}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭文档批注偏好"
            className="p-1.5 rounded-lg hover:bg-slate-500/15 cursor-pointer shrink-0"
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
                className="w-full px-2.5 py-2 rounded-lg text-xs flex items-center gap-2 transition-colors text-left border cursor-pointer"
                style={{
                  backgroundColor: tab === t.id ? 'var(--koka-accent-soft)' : 'transparent',
                  borderColor: tab === t.id ? 'var(--koka-accent)' : 'transparent',
                  color: tab === t.id ? 'var(--koka-accent-text)' : 'var(--koka-text-muted)',
                  fontWeight: tab === t.id ? 600 : 500
                }}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </nav>

          <div className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs">
            {tab === 'editor' && (
              <>
                <div
                  className="flex items-center justify-between gap-4 p-3 rounded-xl border"
                  style={{ borderColor: 'var(--koka-border)' }}
                >
                  <div>
                    <div className="font-semibold">无感自动保存（2 秒防抖）</div>
                    <div className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                      编辑停顿 2 秒及切文档/切视图前自动落盘，并与外部修改 mtime 冲突保护联动。
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdatePrefs({ autoSaveEnabled: !prefs.autoSaveEnabled })}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer ${
                      prefs.autoSaveEnabled
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {prefs.autoSaveEnabled ? '已开启' : '已关闭'}
                  </button>
                </div>

                <div
                  className="p-3 rounded-xl border space-y-2"
                  style={{ borderColor: 'var(--koka-border)' }}
                >
                  <div className="font-semibold">原文 SVG 连线默认模式</div>
                  <div className="flex gap-1.5 flex-wrap">
                    {(
                      [
                        ['current', '仅当前（默认清爽）'],
                        ['all', '全部显示'],
                        ['off', '关闭连线']
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onUpdatePrefs({ lineMode: mode })}
                        className="px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer"
                        style={{
                          backgroundColor: prefs.lineMode === mode ? 'var(--koka-accent-soft)' : 'transparent',
                          borderColor: prefs.lineMode === mode ? 'var(--koka-accent)' : 'var(--koka-border)',
                          color: prefs.lineMode === mode ? 'var(--koka-accent-text)' : 'var(--koka-text-muted)'
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  className="p-3 rounded-xl border space-y-2"
                  style={{ borderColor: 'var(--koka-border)' }}
                >
                  <div className="font-semibold">右侧栏批注分块视图</div>
                  <div className="flex gap-1.5 flex-wrap">
                    {(
                      [
                        ['h2', '按二级标题分块'],
                        ['h1', '按一级标题分块'],
                        ['flat', '全部平铺']
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onUpdatePrefs({ groupMode: mode })}
                        className="px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer"
                        style={{
                          backgroundColor: prefs.groupMode === mode ? 'var(--koka-accent-soft)' : 'transparent',
                          borderColor: prefs.groupMode === mode ? 'var(--koka-accent)' : 'var(--koka-border)',
                          color: prefs.groupMode === mode ? 'var(--koka-accent-text)' : 'var(--koka-text-muted)'
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  className="p-3 rounded-xl border space-y-2"
                  style={{ borderColor: 'var(--koka-border)' }}
                >
                  <div className="font-semibold">编号角标与版心宽度</div>
                  <div className="flex gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePrefs({
                          showSidebarNumbers: !prefs.showSidebarNumbers,
                          showBodyNumbers: prefs.showSidebarNumbers ? false : prefs.showBodyNumbers
                        })
                      }
                      className="px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer"
                      style={{
                        backgroundColor: prefs.showSidebarNumbers ? 'var(--koka-accent-soft)' : 'transparent',
                        borderColor: prefs.showSidebarNumbers ? 'var(--koka-accent)' : 'var(--koka-border)'
                      }}
                    >
                      侧栏编号：{prefs.showSidebarNumbers ? '开' : '关'}
                    </button>
                    <button
                      type="button"
                      disabled={!prefs.showSidebarNumbers}
                      onClick={() => onUpdatePrefs({ showBodyNumbers: !prefs.showBodyNumbers })}
                      className="px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer disabled:opacity-45"
                      style={{
                        backgroundColor: prefs.showBodyNumbers ? 'var(--koka-accent-soft)' : 'transparent',
                        borderColor: prefs.showBodyNumbers ? 'var(--koka-accent)' : 'var(--koka-border)'
                      }}
                    >
                      正文角标：{prefs.showBodyNumbers ? '开' : '关'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdatePrefs({ wideWidth: !prefs.wideWidth })}
                      className="px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer"
                      style={{
                        backgroundColor: prefs.wideWidth ? 'var(--koka-accent-soft)' : 'transparent',
                        borderColor: prefs.wideWidth ? 'var(--koka-accent)' : 'var(--koka-border)'
                      }}
                    >
                      正文版心：{prefs.wideWidth ? '整宽' : '860px 舒适阅读栏'}
                    </button>
                  </div>
                </div>

                <div
                  className="p-3 rounded-xl border flex items-center justify-between gap-3"
                  style={{ borderColor: 'var(--koka-border)' }}
                >
                  <div>
                    <div className="font-semibold">三侧栏拖拽宽度</div>
                    <div className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                      文档列表 {prefs.sidebarWidth}px · 大纲 {prefs.outlineWidth}px · 批注栏 {prefs.notesWidth}px（可拖分割线自由调宽，双击复位）
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onResetPaneWidths}
                    className="px-2.5 py-1.5 rounded-lg border text-[11px] inline-flex items-center gap-1 shrink-0 cursor-pointer hover:brightness-110"
                    style={{
                      backgroundColor: 'var(--koka-bg-elevated)',
                      borderColor: 'var(--koka-border-strong)'
                    }}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>恢复默认宽度</span>
                  </button>
                </div>
              </>
            )}

            {tab === 'storage' && (
              <>
                <div
                  className="p-3.5 rounded-xl border space-y-1.5"
                  style={{
                    backgroundColor: 'var(--koka-bg-canvas)',
                    borderColor: 'var(--koka-border)'
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">本地存储目录</span>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        useStudioStore.getState().openStudioSettings('storage');
                      }}
                      className="text-[11px] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      style={{ color: 'var(--koka-accent-text)' }}
                    >
                      <span>在主设置中修改默认路径</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="font-mono text-[11px] break-all" style={{ color: 'var(--koka-text-main)' }}>
                    当前目录：{rootDir ?? '内置示范文档库（浏览器/本地沙盒）'}
                  </div>
                  <div className="font-mono text-[11px] break-all" style={{ color: 'var(--koka-text-muted)' }}>
                    默认目录：{storagePaths.docDir}
                  </div>
                </div>

                <div
                  className="p-3.5 rounded-xl border space-y-2"
                  style={{
                    backgroundColor: 'var(--koka-bg-canvas)',
                    borderColor: 'var(--koka-border)'
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">崩溃恢复草稿缓存（{crashDrafts.length}）</span>
                    {crashDrafts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          clearAllDocCrashDrafts();
                          setDraftTick(v => v + 1);
                        }}
                        className="text-[11px] text-rose-400 inline-flex items-center gap-1 hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>清空全部草稿</span>
                      </button>
                    )}
                  </div>
                  {crashDrafts.length === 0 ? (
                    <div className="text-[11px] text-emerald-500">
                      当前所有文档均已正常落盘，无未恢复的崩溃草稿。
                    </div>
                  ) : (
                    <div className="space-y-1 max-h-36 overflow-y-auto">
                      {crashDrafts.map(d => (
                        <div
                          key={d.key}
                          className="px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2"
                          style={{
                            backgroundColor: 'var(--koka-bg-surface)',
                            borderColor: 'var(--koka-border)'
                          }}
                        >
                          <span className="font-mono truncate">{d.relPath}</span>
                          <span className="text-[10px] shrink-0" style={{ color: 'var(--koka-text-muted)' }}>
                            {new Date(d.updatedAt).toLocaleTimeString('zh-CN', { hour12: false })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div
                  className="p-3.5 rounded-xl border flex items-center justify-between gap-3"
                  style={{
                    backgroundColor: 'var(--koka-bg-canvas)',
                    borderColor: 'var(--koka-border)'
                  }}
                >
                  <div>
                    <div className="font-semibold">内置示范文档库</div>
                    <div className="text-[11px] mt-0.5" style={{ color: 'var(--koka-text-muted)' }}>
                      随时可重新加载并重置《使用指南》《批注审稿示范》等 4 篇样稿。
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onResetDemo();
                    }}
                    className="px-3 py-1.5 rounded-lg border text-[11px] font-medium shrink-0 cursor-pointer hover:brightness-110"
                    style={{
                      backgroundColor: 'var(--koka-bg-elevated)',
                      borderColor: 'var(--koka-border-strong)'
                    }}
                  >
                    加载 / 重置示例
                  </button>
                </div>
              </>
            )}

            {tab === 'shortcuts' && (
              <>
                <div className="space-y-1.5">
                  <div className="font-semibold">常用快捷键</div>
                  {DOC_SHORTCUTS.map(([keys, desc]) => (
                    <div
                      key={keys}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border"
                      style={{
                        backgroundColor: 'var(--koka-bg-canvas)',
                        borderColor: 'var(--koka-border)'
                      }}
                    >
                      <kbd className="font-mono text-[11px]" style={{ color: 'var(--koka-accent-text)' }}>
                        {keys}
                      </kbd>
                      <span className="text-[11px]" style={{ color: 'var(--koka-text-muted)' }}>
                        {desc}
                      </span>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenGuide();
                  }}
                  className="w-full px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-110"
                  style={{
                    backgroundColor: 'var(--koka-accent-soft)',
                    borderColor: 'var(--koka-accent)',
                    color: 'var(--koka-accent-text)'
                  }}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>打开「文档批注 · 使用指南」</span>
                </button>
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
