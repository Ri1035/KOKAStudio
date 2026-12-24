import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  BookMarked,
  BookOpen,
  Check,
  ChevronDown,
  Code2,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  FolderOpen,
  Gamepad2,
  GitBranch,
  Link2,
  ListTree,
  Maximize2,
  MessageSquareText,
  Minimize2,
  Moon,
  Package,
  PanelLeft,
  PenLine,
  RotateCcw,
  Save,
  Search,
  Settings,
  Sun,
  X
} from 'lucide-react';
import { StudioCornerTrigger } from '@studio/shared/shell/StudioCornerTrigger';
import { useStudioStore } from '@studio/shared/shell/studioStore';
import { useStudioAiStore } from '@studio/shared/ai/studioAiStore';
import {
  DEMO_REVIEW_PATHS,
  isDemoIpPath,
  joinSubPath,
  useIpWorkspaceStore
} from '@studio/shared/workspace-link/ipWorkspaceStore';
import type { DocGitStatus, DocRecentRoot } from '../adapters/docAdapter';
import type { AnnotatedHtmlTheme } from '../core/exportMd';

export type DocViewMode = 'reading' | 'rich' | 'source';

interface DocTopBarProps {
  rootDir: string | null;
  recentRoots: DocRecentRoot[];
  isDesktop: boolean;
  isTypstFile: boolean;
  viewMode: DocViewMode;
  onChangeViewMode: (mode: DocViewMode) => void;
  dirty: boolean;
  saving: boolean;
  noteCount: number;
  sidebarOpen: boolean;
  outlineOpen: boolean;
  notesPanelOpen: boolean;
  wideWidth: boolean;
  gitDrawerOpen: boolean;
  findOpen: boolean;
  gitStatus: DocGitStatus | null;
  onToggleSidebar: () => void;
  onToggleOutline: () => void;
  onToggleNotesPanel: () => void;
  onToggleWideWidth: () => void;
  onToggleGitDrawer: () => void;
  onToggleFind: () => void;
  onOpenGuide: () => void;
  onOpenPreferences: () => void;
  onSave: () => void;
  onSelectRootDir: () => void;
  onSwitchRootDir: (dirPath: string) => void;
  onRemoveRecentRoot: (dirPath: string) => void;
  onOpenExplorer: () => void;
  onSwitchToDemo: () => void;
  onResetDemo: () => void;
  onExportPlaceholderMd: () => void;
  onExportHtml: (theme?: AnnotatedHtmlTheme) => void;
  onExportZip: () => void;
}

function folderBasename(p: string | null): string {
  if (!p) return '内置示范库';
  return p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;
}

export const DocTopBar: React.FC<DocTopBarProps> = ({
  rootDir,
  recentRoots,
  isDesktop,
  isTypstFile,
  viewMode,
  onChangeViewMode,
  dirty,
  saving,
  noteCount,
  sidebarOpen,
  outlineOpen,
  notesPanelOpen,
  wideWidth,
  gitDrawerOpen,
  findOpen,
  gitStatus,
  onToggleSidebar,
  onToggleOutline,
  onToggleNotesPanel,
  onToggleWideWidth,
  onToggleGitDrawer,
  onToggleFind,
  onOpenGuide,
  onOpenPreferences,
  onSave,
  onSelectRootDir,
  onSwitchRootDir,
  onRemoveRecentRoot,
  onOpenExplorer,
  onSwitchToDemo,
  onResetDemo,
  onExportPlaceholderMd,
  onExportHtml,
  onExportZip
}) => {
  const colorMode = useStudioStore((s) => s.colorMode);
  const ipLinkFeatureEnabled = useStudioStore((s) => s.ipLinkFeatureEnabled);
  const toggleLightDarkMode = useStudioStore((s) => s.toggleLightDarkMode);
  const ipBundle = useIpWorkspaceStore((s) => s.bundle);
  const mountInDocWorkspace = useIpWorkspaceStore((s) => s.mountInDocWorkspace);
  const gatewayInfo = useStudioAiStore((s) => s.gatewayInfo);

  const [dirMenuOpen, setDirMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [confirmResetDemo, setConfirmResetDemo] = useState(false);

  const resolvedGameDir = isDesktop
    ? ipBundle?.gameDir && !isDemoIpPath(ipBundle.gameDir)
      ? ipBundle.gameDir
      : gatewayInfo?.gameDir ?? null
    : null;
  const resolvedNovelDir = isDesktop
    ? ipBundle?.novelDir && !isDemoIpPath(ipBundle.novelDir)
      ? ipBundle.novelDir
      : gatewayInfo?.novelDir ?? null
    : null;

  const handleMountGameExports = async () => {
    setDirMenuOpen(false);
    let targetGameDir = resolvedGameDir;
    if (isDesktop && !targetGameDir) {
      try {
        targetGameDir = await invoke<string | null>('game_get_last_project_dir');
      } catch {
        targetGameDir = null;
      }
    }
    if (isDesktop && targetGameDir) {
      mountInDocWorkspace(
        joinSubPath(targetGameDir, 'exports'),
        '游戏策划导出稿 (exports/)'
      );
      return;
    }
    mountInDocWorkspace(
      null,
      '游戏策划导出稿示范',
      DEMO_REVIEW_PATHS.gameExportDemoFile
    );
  };

  const handleMountNovelVault = () => {
    setDirMenuOpen(false);
    if (isDesktop && resolvedNovelDir) {
      mountInDocWorkspace(resolvedNovelDir, '小说创作设定/章节库');
      return;
    }
    mountInDocWorkspace(
      null,
      '《纸上港》小说设定初稿示范',
      DEMO_REVIEW_PATHS.novelVaultDemoFile
    );
  };

  const dirMenuRef = useRef<HTMLDivElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!dirMenuOpen && !exportMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (dirMenuOpen && dirMenuRef.current && !dirMenuRef.current.contains(target)) {
        setDirMenuOpen(false);
        setConfirmResetDemo(false);
      }
      if (exportMenuOpen && exportMenuRef.current && !exportMenuRef.current.contains(target)) {
        setExportMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDirMenuOpen(false);
        setExportMenuOpen(false);
        setConfirmResetDemo(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [dirMenuOpen, exportMenuOpen]);

  const iconBtnClass = (active?: boolean) =>
    `inline-flex items-center justify-center gap-1 h-7 px-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer shrink-0 ${
      active
        ? 'border-transparent text-white shadow-sm'
        : 'hover:brightness-110'
    }`;

  const iconBtnStyle = (active?: boolean): React.CSSProperties =>
    active
      ? { backgroundColor: 'var(--koka-accent)', borderColor: 'var(--koka-accent)' }
      : {
          backgroundColor: 'var(--koka-bg-elevated)',
          borderColor: 'var(--koka-border-strong)',
          color: 'var(--koka-text-main)'
        };

  return (
    <header
      className="h-12 shrink-0 px-3 border-b flex items-center justify-between gap-2 relative z-30 select-none"
      style={{
        backgroundColor: 'var(--koka-bg-surface)',
        borderColor: 'var(--koka-border)'
      }}
    >
      {/* 左侧：三合一主图标 + 文档图标 + 目录工作区胶囊 */}
      <div className="flex items-center gap-2 min-w-0 shrink">
        <StudioCornerTrigger />
        <div
          className="h-4 w-px shrink-0"
          style={{ backgroundColor: 'var(--koka-border-strong)' }}
        />
        <img
          src="./icons/mkeditor-doc.svg"
          alt="文档批注"
          className="w-6 h-6 rounded-md object-contain bg-white p-0.5 shadow-sm shrink-0 border border-slate-300 dark:border-slate-600"
        />
        <span className="text-xs font-bold tracking-tight shrink-0 hidden md:inline">
          文档批注
        </span>

        {/* 左侧文件树折叠按钮 */}
        <button
          type="button"
          onClick={onToggleSidebar}
          className={iconBtnClass(sidebarOpen)}
          style={
            sidebarOpen
              ? {
                  backgroundColor: 'var(--koka-accent-soft)',
                  borderColor: 'var(--koka-accent)',
                  color: 'var(--koka-accent-text)'
                }
              : iconBtnStyle(false)
          }
          title="切换左侧文件树 (Ctrl+B)"
          aria-label="切换左侧文件树"
        >
          <PanelLeft className="w-3.5 h-3.5" />
        </button>

        {/* 目录工作区下拉胶囊 */}
        <div ref={dirMenuRef} className="relative min-w-0">
          <button
            type="button"
            onClick={() => {
              setDirMenuOpen((prev) => !prev);
              setConfirmResetDemo(false);
            }}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border text-xs font-medium transition-colors cursor-pointer max-w-[200px]"
            style={{
              backgroundColor: 'var(--koka-bg-elevated)',
              borderColor: 'var(--koka-border-strong)',
              color: 'var(--koka-text-main)'
            }}
            title={rootDir ? `当前文档目录：${rootDir}` : '当前使用内置中文示范文档库'}
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--koka-accent-text)' }} />
            <span className="truncate">{folderBasename(rootDir)}</span>
            <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
          </button>

          {dirMenuOpen && (
            <div
              className="absolute left-0 mt-1.5 w-80 rounded-xl border shadow-2xl p-1.5 z-50 text-xs"
              style={{
                backgroundColor: 'var(--koka-bg-elevated)',
                borderColor: 'var(--koka-border-strong)',
                color: 'var(--koka-text-main)'
              }}
            >
              <div className="px-2.5 py-1.5 text-[11px] font-semibold opacity-70">
                文档工作区目录
              </div>

              <button
                type="button"
                onClick={() => {
                  setDirMenuOpen(false);
                  onSelectRootDir();
                }}
                disabled={!isDesktop}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed hover:bg-slate-500/10"
              >
                <FolderOpen className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--koka-accent-text)' }} />
                <div className="min-w-0">
                  <div className="font-medium">打开本地文档目录…</div>
                  {!isDesktop && (
                    <div className="text-[10px] opacity-70">仅桌面端支持绑定本机磁盘目录</div>
                  )}
                </div>
              </button>

              {rootDir && isDesktop && (
                <button
                  type="button"
                  onClick={() => {
                    setDirMenuOpen(false);
                    onOpenExplorer();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer hover:bg-slate-500/10"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  <span>在资源管理器中打开</span>
                </button>
              )}

              {recentRoots.length > 0 && (
                <>
                  <div
                    className="my-1 border-t"
                    style={{ borderColor: 'var(--koka-border)' }}
                  />
                  <div className="px-2.5 py-1 text-[10px] font-semibold opacity-65">
                    最近打开目录
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-0.5">
                    {recentRoots.map((item) => {
                      const active = rootDir === item.path;
                      return (
                        <div
                          key={item.path}
                          className="group flex items-center gap-1 rounded-lg hover:bg-slate-500/10 pr-1"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setDirMenuOpen(false);
                              onSwitchRootDir(item.path);
                            }}
                            className="flex-1 min-w-0 flex items-center gap-2 px-2.5 py-1.5 text-left cursor-pointer"
                            title={item.path}
                          >
                            <Check
                              className={`w-3 h-3 shrink-0 ${active ? 'opacity-100' : 'opacity-0'}`}
                              style={{ color: 'var(--koka-accent-text)' }}
                            />
                            <div className="min-w-0">
                              <div className="truncate font-medium">{item.name}</div>
                              <div className="truncate text-[10px] opacity-60">{item.path}</div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveRecentRoot(item.path)}
                            className="p-1 rounded opacity-0 group-hover:opacity-70 hover:!opacity-100 hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                            title="从最近列表移除"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {/* 跨工作台快捷审稿分组（按用户设定默认暂缓，待开启联动后自动呈现） */}
              {ipLinkFeatureEnabled && (
              <div
                data-testid="doc-cross-mount-section"
                className="mt-1 pt-1 border-t space-y-0.5"
                style={{ borderColor: 'var(--koka-border)' }}
              >
                <div className="px-2.5 py-1 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold opacity-70">跨工作台快捷审稿</span>
                  {ipBundle && (
                    <span className="inline-flex items-center gap-1 text-[9.5px] font-medium text-emerald-500 dark:text-emerald-300 truncate max-w-[130px]">
                      <Link2 className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{ipBundle.projectName}</span>
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  data-testid="doc-cross-mount-game-exports"
                  onClick={() => void handleMountGameExports()}
                  className="w-full flex items-start gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer hover:bg-slate-500/10"
                >
                  <Gamepad2 className="w-3.5 h-3.5 mt-0.5 shrink-0 text-cyan-400" />
                  <div className="min-w-0">
                    <div className="font-medium">
                      审阅游戏策划导出稿 (<code className="font-mono text-[10.5px]">exports/</code>)
                    </div>
                    <div className="text-[10px] opacity-65 truncate">
                      {resolvedGameDir
                        ? `挂载 ${folderBasename(resolvedGameDir)}/exports`
                        : '打开示范审稿稿（绑定游戏目录后直连 exports/）'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="doc-cross-mount-novel"
                  onClick={handleMountNovelVault}
                  className="w-full flex items-start gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer hover:bg-slate-500/10"
                >
                  <BookMarked className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-400" />
                  <div className="min-w-0">
                    <div className="font-medium">审阅小说创作设定/章节库</div>
                    <div className="text-[10px] opacity-65 truncate">
                      {resolvedNovelDir
                        ? `只读挂载 ${folderBasename(resolvedNovelDir)}（保护 .ocstudio/）`
                        : '示范态直达 02-世界观设定初稿.md 四栏批注'}
                    </div>
                  </div>
                </button>
              </div>
              )}

              <div className="my-1 border-t" style={{ borderColor: 'var(--koka-border)' }} />

              {rootDir ? (
                <button
                  type="button"
                  onClick={() => {
                    setDirMenuOpen(false);
                    onSwitchToDemo();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer hover:bg-slate-500/10"
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  <span>切回内置示范库</span>
                </button>
              ) : !confirmResetDemo ? (
                <button
                  type="button"
                  onClick={() => setConfirmResetDemo(true)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer hover:bg-slate-500/10"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  <span>重置内置示范文档</span>
                </button>
              ) : (
                <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 rounded-lg bg-amber-500/10">
                  <span className="text-[11px] text-amber-400">确认重置示范内容？</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmResetDemo(false);
                        setDirMenuOpen(false);
                        onResetDemo();
                      }}
                      className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-semibold cursor-pointer"
                    >
                      重置
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetDemo(false)}
                      className="px-1.5 py-0.5 rounded opacity-75 hover:opacity-100 cursor-pointer"
                    >
                      取消
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 中间：三态视图分段切换（批注阅读 / 富文本编辑 / Markdown 源码） */}
      <div className="flex items-center justify-center shrink-0">
        {isTypstFile ? (
          <div
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-semibold"
            style={{
              backgroundColor: 'var(--koka-accent-soft)',
              borderColor: 'var(--koka-accent)',
              color: 'var(--koka-accent-text)'
            }}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Typst 分栏编译视图</span>
          </div>
        ) : (
          <div
            className="inline-flex items-center p-0.5 rounded-xl border"
            style={{
              backgroundColor: 'var(--koka-bg-muted)',
              borderColor: 'var(--koka-border-strong)'
            }}
            role="tablist"
            aria-label="文档视图模式切换"
          >
            {(
              [
                { id: 'reading', label: '批注阅读', icon: BookOpen, hint: '批注阅读模式 (Ctrl+E 快速互切)' },
                { id: 'rich', label: '富文本编辑', icon: PenLine, hint: '原位富文本编辑 (Ctrl+E 快速互切)' },
                { id: 'source', label: 'Markdown 源码', icon: Code2, hint: '纯文本 Markdown 源码模式' }
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = viewMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  title={tab.hint}
                  onClick={() => onChangeViewMode(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    active ? 'text-white shadow-sm' : 'opacity-75 hover:opacity-100'
                  }`}
                  style={
                    active
                      ? { backgroundColor: 'var(--koka-accent)' }
                      : { color: 'var(--koka-text-muted)' }
                  }
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 右侧：查找替换、保存、Git 历史、导出、大纲、批注栏、设置、明暗切换 */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleFind}
          className={iconBtnClass(findOpen)}
          style={iconBtnStyle(findOpen)}
          title="查找与替换 (Ctrl+F)"
        >
          <Search className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="relative inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer disabled:opacity-60"
          style={
            dirty
              ? {
                  backgroundColor: 'rgba(245, 158, 11, 0.16)',
                  borderColor: 'rgba(245, 158, 11, 0.65)',
                  color: '#f59e0b'
                }
              : iconBtnStyle(false)
          }
          title={dirty ? '有未保存修改，点击保存 (Ctrl+S)' : '已保存 (Ctrl+S)'}
        >
          <Save className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">{saving ? '保存中…' : dirty ? '保存*' : '保存'}</span>
          {dirty && (
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleGitDrawer}
          className={iconBtnClass(gitDrawerOpen)}
          style={iconBtnStyle(gitDrawerOpen)}
          title="Git 历史与快照面板"
        >
          <GitBranch className="w-3.5 h-3.5" />
          {gitStatus && gitStatus.changedCount > 0 && (
            <span className="text-[10px] px-1 rounded-full bg-amber-500/20 text-amber-400 font-mono">
              {gitStatus.changedCount}
            </span>
          )}
        </button>

        {/* 导出下拉 */}
        <div ref={exportMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setExportMenuOpen((prev) => !prev)}
            className={iconBtnClass(exportMenuOpen)}
            style={iconBtnStyle(exportMenuOpen)}
            title="导出文档"
          >
            <Download className="w-3.5 h-3.5" />
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          {exportMenuOpen && (
            <div
              className="absolute right-0 mt-1.5 w-60 rounded-xl border shadow-2xl p-1.5 z-50 text-xs"
              style={{
                backgroundColor: 'var(--koka-bg-elevated)',
                borderColor: 'var(--koka-border-strong)',
                color: 'var(--koka-text-main)'
              }}
            >
              <div className="px-2.5 py-1 text-[11px] font-semibold opacity-65">导出格式</div>
              <button
                type="button"
                onClick={() => {
                  setExportMenuOpen(false);
                  onExportPlaceholderMd();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left hover:bg-slate-500/10 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                <div>
                  <div className="font-medium">带图占位 Markdown (.md)</div>
                  <div className="text-[10px] opacity-65">保留全部批注块，图片转编号占位</div>
                </div>
              </button>
              <div className="px-2.5 pt-2 pb-1 text-[11px] font-semibold opacity-65">
                自包含带批注 HTML 主题（可离线切肤与打印）
              </div>
              <div className="grid grid-cols-3 gap-1 px-1.5 pb-1.5">
                {(
                  [
                    { id: 'light', label: '浅色版' },
                    { id: 'dark', label: '暗黑版' },
                    { id: 'paper', label: '印刷纸张' }
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`doc-export-html-${item.id}`}
                    onClick={() => {
                      setExportMenuOpen(false);
                      onExportHtml(item.id);
                    }}
                    className="px-2 py-1.5 rounded-lg border text-center text-[11px] font-medium hover:bg-indigo-500/15 cursor-pointer transition-colors"
                    style={{ borderColor: 'var(--koka-border)' }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setExportMenuOpen(false);
                  onExportZip();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left hover:bg-slate-500/10 cursor-pointer"
              >
                <Package className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                <div>
                  <div className="font-medium">标准归档包 (.zip)</div>
                  <div className="text-[10px] opacity-65">包含原始 MD 与自包含 HTML 双版本</div>
                </div>
              </button>
            </div>
          )}
        </div>

        {!isTypstFile && (
          <button
            type="button"
            data-testid="doc-wide-width-toggle"
            onClick={onToggleWideWidth}
            className={iconBtnClass(wideWidth)}
            style={
              wideWidth
                ? {
                    backgroundColor: 'var(--koka-accent-soft)',
                    borderColor: 'var(--koka-accent)',
                    color: 'var(--koka-accent-text)'
                  }
                : iconBtnStyle(false)
            }
            title={wideWidth ? '当前整宽显示，点击切回 860px 舒适阅读栏' : '切换为整宽显示'}
            aria-label="切换整宽显示"
          >
            {wideWidth ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        )}

        <button
          type="button"
          onClick={onToggleOutline}
          className={iconBtnClass(outlineOpen)}
          style={
            outlineOpen
              ? {
                  backgroundColor: 'var(--koka-accent-soft)',
                  borderColor: 'var(--koka-accent)',
                  color: 'var(--koka-accent-text)'
                }
              : iconBtnStyle(false)
          }
          title="切换大纲竖条"
          aria-label="切换大纲竖条"
        >
          <ListTree className="w-3.5 h-3.5" />
        </button>

        {!isTypstFile && (
          <button
            type="button"
            onClick={onToggleNotesPanel}
            className={iconBtnClass(notesPanelOpen)}
            style={
              notesPanelOpen
                ? {
                    backgroundColor: 'var(--koka-accent-soft)',
                    borderColor: 'var(--koka-accent)',
                    color: 'var(--koka-accent-text)'
                  }
                : iconBtnStyle(false)
            }
            title="切换右侧批注协作栏"
            aria-label="切换右侧批注协作栏"
          >
            <MessageSquareText className="w-3.5 h-3.5" />
            <span className="text-[10px] font-mono px-1 rounded-full bg-slate-500/20">
              {noteCount}
            </span>
          </button>
        )}

        <div
          className="h-4 w-px mx-0.5 shrink-0"
          style={{ backgroundColor: 'var(--koka-border-strong)' }}
        />

        <button
          type="button"
          onClick={toggleLightDarkMode}
          className={iconBtnClass(false)}
          style={iconBtnStyle(false)}
          title={colorMode === 'dark' ? '切换浅色主题' : '切换深色主题'}
          aria-label="切换明暗主题"
        >
          {colorMode === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          data-testid="doc-guide-btn"
          onClick={onOpenGuide}
          className={iconBtnClass(false)}
          style={iconBtnStyle(false)}
          title="文档批注使用指南与内置示例"
          aria-label="文档批注使用指南"
        >
          <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
          <span className="hidden 2xl:inline text-[11px]">指南</span>
        </button>

        <button
          type="button"
          data-testid="doc-local-settings-btn"
          onClick={onOpenPreferences}
          className={iconBtnClass(false)}
          style={iconBtnStyle(false)}
          title="文档批注偏好（仅当前工作台：自动保存 / 连线 / 分块 / 侧栏 / 崩溃草稿）"
          aria-label="文档批注偏好"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
