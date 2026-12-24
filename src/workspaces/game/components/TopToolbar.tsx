import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ExternalLink,
  FileDown,
  FileImage,
  FileText,
  FileUp,
  FolderKanban,
  FolderOpen,
  History,
  LayoutGrid,
  Moon,
  MoreHorizontal,
  Redo2,
  Save,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Table2,
  Undo2,
  Wand2,
  X
} from 'lucide-react';
import { StudioCornerTrigger } from '@studio/shared/shell/StudioCornerTrigger';
import { useStudioStore } from '@studio/shared/shell/studioStore';
import { APP_VERSION, type RecentProjectItem } from '../types/schema';
import { useProjectStore } from '../store/useProjectStore';
import type { ProjectTemplateId } from '../templates/starterTemplates';

const TEMPLATE_OPTIONS: { id: ProjectTemplateId; label: string; desc: string }[] = [
  { id: 'showcase', label: '引导示例：王国与恶魔', desc: '3 画布完整示范项目' },
  { id: 'indie_std', label: '通用独立游戏骨架', desc: '主循环 / UI / 数值骨架' },
  { id: 'rpg', label: 'RPG / 剧情冒险模版', desc: '剧情分支与角色设定结构' },
  { id: 'blank', label: '极简空白画布', desc: '从零开始自由搭建' }
];

interface TopToolbarProps {
  viewMode: 'canvas' | 'table';
  onChangeViewMode: (mode: 'canvas' | 'table') => void;
  rightPanelTab: 'inspector' | 'assistant';
  onToggleAssistant: () => void;
  onSelectFolder: () => void;
  recentProjects: RecentProjectItem[];
  onSwitchRecentProject: (dirPath: string) => void;
  onRemoveRecentProject: (dirPath: string) => void;
  onOpenExplorer: (subDir?: string) => void;
  onSaveProject: () => void;
  onImportMarkdown: () => void;
  onExportMarkdown: () => void;
  onExportGroupedDesignDoc?: () => void;
  onExportCanvasSvg?: () => void;
  onExportCanvasPng?: () => void;
  onOpenSearch: () => void;
  onAutoLayout: () => void;
  onOpenSnapshots: () => void;
  onRequestResetTemplate: (tpl: ProjectTemplateId, label: string) => void;
  onOpenGuide: () => void;
  onOpenSettings: () => void;
}

function normalizeDirKey(p: string | null | undefined): string {
  return (p ?? '').trim().replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase();
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  viewMode,
  onChangeViewMode,
  rightPanelTab,
  onToggleAssistant,
  onSelectFolder,
  recentProjects,
  onSwitchRecentProject,
  onRemoveRecentProject,
  onOpenExplorer,
  onSaveProject,
  onImportMarkdown,
  onExportMarkdown,
  onExportGroupedDesignDoc,
  onExportCanvasSvg,
  onExportCanvasPng,
  onOpenSearch,
  onAutoLayout,
  onOpenSnapshots,
  onRequestResetTemplate,
  onOpenGuide,
  onOpenSettings
}) => {
  const {
    project,
    projectDir,
    theme,
    dirty,
    past,
    future,
    setTheme,
    setProjectName,
    undo,
    redo
  } = useProjectStore();

  const [moreOpen, setMoreOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen && !workspaceOpen && !exportOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (moreOpen && moreRef.current && !moreRef.current.contains(target)) {
        setMoreOpen(false);
      }
      if (workspaceOpen && workspaceRef.current && !workspaceRef.current.contains(target)) {
        setWorkspaceOpen(false);
      }
      if (exportOpen && exportRef.current && !exportRef.current.contains(target)) {
        setExportOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
        setWorkspaceOpen(false);
        setExportOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [moreOpen, workspaceOpen, exportOpen]);

  const folderShortName = projectDir
    ? projectDir.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || projectDir
    : null;
  const activeDirKey = normalizeDirKey(projectDir);

  return (
    <header
      className="h-12 shrink-0 px-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161b22] flex items-center justify-between gap-2 relative z-30 select-none"
      style={{
        backgroundColor: 'var(--koka-bg-surface)',
        borderColor: 'var(--koka-border)'
      }}
    >
      <div className="flex items-center gap-2 min-w-0 shrink">
        <StudioCornerTrigger />
        <div
          className="h-4 w-px bg-slate-300 dark:bg-slate-700 shrink-0"
          style={{ backgroundColor: 'var(--koka-border-strong)' }}
        />
        <img
          src="./icons/game-canvas.svg"
          alt="游戏构建"
          className="w-6 h-6 rounded-md object-contain bg-white p-0.5 shadow-sm shrink-0 border border-slate-300 dark:border-slate-600"
        />
        <input
          type="text"
          value={project.name}
          onChange={e => setProjectName(e.target.value)}
          className="text-xs font-semibold bg-transparent border-b border-transparent focus:border-indigo-500 focus:outline-none truncate w-28 xl:w-40 text-slate-600 dark:text-slate-200"
          title={`点击修改项目名称（游戏构建引擎基线 ${APP_VERSION}）`}
        />

        {/* Multi-project workspace switcher & folder quick-open dropdown */}
        <div ref={workspaceRef} className="relative hidden md:block shrink-0">
          <button
            type="button"
            onClick={() => setWorkspaceOpen(prev => !prev)}
            title={
              projectDir
                ? `当前工作区：${projectDir}（点击切换最近项目或打开文件夹）`
                : '当前尚未绑定本地目录（仅暂存本地恢复草稿），点击绑定或切换最近项目'
            }
            aria-label="项目工作区与最近项目切换"
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] border transition-colors max-w-[165px] ${
              projectDir
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/20'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300 hover:bg-amber-500/20'
            }`}
          >
            <FolderKanban className="w-3 h-3 shrink-0" />
            <span className="truncate">{folderShortName ?? '未绑目录 · 存本地'}</span>
            <ChevronDown className="w-2.5 h-2.5 opacity-75 shrink-0" />
          </button>

          {workspaceOpen && (
            <div className="absolute left-0 top-full mt-1.5 w-80 rounded-xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl p-2 space-y-1.5 z-50 text-xs">
              <div className="px-2 py-1.5 rounded-lg bg-slate-100/80 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold text-slate-400">当前绑定目录</span>
                  {projectDir ? (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 dark:text-emerald-300 font-medium">
                      自动落盘中
                    </span>
                  ) : (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 font-medium">
                      本地草稿态
                    </span>
                  )}
                </div>
                <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 break-all leading-snug">
                  {projectDir ?? '尚未绑定本地文件夹（改动仅保存在本地恢复缓存）'}
                </div>

                {projectDir && (
                  <div className="flex items-center gap-1 pt-0.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        setWorkspaceOpen(false);
                        onOpenExplorer();
                      }}
                      className="px-2 py-1 rounded bg-white dark:bg-slate-800 hover:bg-indigo-500/15 border border-slate-300 dark:border-slate-700 text-[10px] flex items-center gap-1 text-slate-700 dark:text-slate-200"
                    >
                      <ExternalLink className="w-2.5 h-2.5 text-indigo-400" />
                      <span>打开目录</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setWorkspaceOpen(false);
                        onOpenExplorer('exports');
                      }}
                      className="px-2 py-1 rounded bg-white dark:bg-slate-800 hover:bg-indigo-500/15 border border-slate-300 dark:border-slate-700 text-[10px] flex items-center gap-1 text-slate-700 dark:text-slate-200"
                    >
                      <ExternalLink className="w-2.5 h-2.5 text-cyan-400" />
                      <span>打开 exports/</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setWorkspaceOpen(false);
                        onOpenExplorer('assets');
                      }}
                      className="px-2 py-1 rounded bg-white dark:bg-slate-800 hover:bg-indigo-500/15 border border-slate-300 dark:border-slate-700 text-[10px] flex items-center gap-1 text-slate-700 dark:text-slate-200"
                    >
                      <ExternalLink className="w-2.5 h-2.5 text-emerald-400" />
                      <span>打开 assets/</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setWorkspaceOpen(false);
                  onSelectFolder();
                }}
                className="w-full px-2.5 py-1.5 rounded-lg bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-600 dark:text-indigo-300 font-medium text-left flex items-center gap-2"
              >
                <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                <span>打开其他目录 / 绑定新项目文件夹...</span>
              </button>

              <div className="pt-1 border-t border-slate-200 dark:border-slate-800">
                <div className="px-2 py-0.5 text-[10px] font-semibold text-slate-400 flex items-center justify-between">
                  <span>最近打开的项目</span>
                  <span>{recentProjects.length}</span>
                </div>
                {recentProjects.length === 0 ? (
                  <div className="px-2 py-2 text-[11px] text-slate-400">
                    绑定本地项目目录后将自动记录在此，方便多项目一键切换。
                  </div>
                ) : (
                  <div className="max-h-56 overflow-y-auto space-y-0.5 mt-0.5">
                    {recentProjects.map(item => {
                      const isCurrent = activeDirKey !== '' && normalizeDirKey(item.path) === activeDirKey;
                      const shortDir = item.path.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || item.path;
                      return (
                        <div
                          key={item.path}
                          className={`group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 ${
                            isCurrent
                              ? 'bg-emerald-500/12 border border-emerald-500/30'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <button
                            type="button"
                            disabled={isCurrent}
                            onClick={() => {
                              setWorkspaceOpen(false);
                              onSwitchRecentProject(item.path);
                            }}
                            title={item.path}
                            className="flex-1 min-w-0 text-left flex flex-col gap-0.5"
                          >
                            <div className="flex items-center gap-1.5">
                              {isCurrent && <Check className="w-3 h-3 text-emerald-500 shrink-0" />}
                              <span className="font-semibold truncate text-slate-700 dark:text-slate-200">
                                {item.name}
                              </span>
                              <span className="text-[10px] px-1 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400 truncate">
                                {shortDir}
                              </span>
                            </div>
                            <span className="text-[10px] font-mono text-slate-400 truncate">{item.path}</span>
                          </button>
                          {!isCurrent && (
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                onRemoveRecentProject(item.path);
                              }}
                              title="从最近列表移除（不删除磁盘文件）"
                              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-rose-500/15 text-slate-400 hover:text-rose-400 shrink-0"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {dirty && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-500 dark:text-amber-400 shrink-0 whitespace-nowrap">
            未保存
          </span>
        )}

        <div className="flex items-center rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden shrink-0 ml-0.5">
          <button
            type="button"
            onClick={() => onChangeViewMode('canvas')}
            className={`px-2 py-1 text-[11px] flex items-center gap-1 whitespace-nowrap ${
              viewMode === 'canvas'
                ? 'bg-indigo-600 text-white font-semibold'
                : 'text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title="节点画布视图"
            aria-label="节点画布视图"
          >
            <LayoutGrid className="w-3 h-3 shrink-0" />
            <span className="hidden xl:inline">画布</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode('table')}
            className={`px-2 py-1 text-[11px] flex items-center gap-1 whitespace-nowrap ${
              viewMode === 'table'
                ? 'bg-indigo-600 text-white font-semibold'
                : 'text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title="全局总表视图"
            aria-label="全局总表视图"
          >
            <Table2 className="w-3 h-3 shrink-0" />
            <span className="hidden xl:inline">总表</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onOpenSearch}
          className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs flex items-center gap-1 text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
          title="全局命令面板与搜索跳转 (Ctrl+K)"
          aria-label="全局命令面板与搜索跳转"
        >
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden lg:inline">命令/搜索</span>
          <kbd className="text-[10px] font-mono opacity-60 hidden sm:inline">Ctrl+K</kbd>
        </button>

        <button
          type="button"
          onClick={onAutoLayout}
          className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs flex items-center gap-1 text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
          title="一键自动整理布局（可 Ctrl+Z 撤销）"
          aria-label="一键自动整理布局"
        >
          <LayoutGrid className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400 shrink-0" />
          <span className="hidden xl:inline">排版</span>
        </button>

        <button
          type="button"
          onClick={undo}
          disabled={!past.length}
          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 shrink-0"
          title="撤销 (Ctrl+Z)"
          aria-label="撤销"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={!future.length}
          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 shrink-0"
          title="重做 (Ctrl+Y)"
          aria-label="重做"
        >
          <Redo2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onSaveProject}
          className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs flex items-center gap-1 whitespace-nowrap shrink-0"
          title="保存项目 (Ctrl+S)"
          aria-label="保存项目"
        >
          <Save className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 shrink-0" />
          <span className="hidden xl:inline">保存</span>
        </button>

        <button
          type="button"
          onClick={onToggleAssistant}
          className={`px-2 py-1.5 rounded-lg border text-xs flex items-center gap-1 whitespace-nowrap shrink-0 ${
            rightPanelTab === 'assistant'
              ? 'border-indigo-500 bg-indigo-500/20 text-indigo-500 dark:text-indigo-300 font-semibold'
              : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
          }`}
          title="切换右侧属性检查 / 智能助手"
          aria-label="切换智能助手"
        >
          {rightPanelTab === 'assistant' ? (
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Wand2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          )}
          <span className="hidden xl:inline">助手</span>
        </button>

        <div ref={exportRef} className="relative shrink-0">
          <button
            type="button"
            data-testid="game-export-menu-btn"
            onClick={() => setExportOpen(prev => !prev)}
            className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1 shadow whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="导出选项"
          >
            <FileDown className="w-3.5 h-3.5 shrink-0" />
            <span>导出</span>
            <ChevronDown className="w-3 h-3 opacity-80 shrink-0" />
          </button>

          {exportOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-60 rounded-xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl p-1.5 space-y-0.5 z-50 text-xs">
              <button
                type="button"
                onClick={() => {
                  setExportOpen(false);
                  onExportMarkdown();
                }}
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-indigo-500/15 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                <div>
                  <div className="font-medium">导出 Agent 规格包 (MD)</div>
                  <div className="text-[10px] text-slate-400">按画布拆分 INDEX + 变更单</div>
                </div>
              </button>
              {onExportGroupedDesignDoc && (
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    onExportGroupedDesignDoc();
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg hover:bg-indigo-500/15 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <div>
                    <div className="font-medium">按分组导出策划书 (MD)</div>
                    <div className="text-[10px] text-slate-400">目录 + 分组章节 + 进度汇总</div>
                  </div>
                </button>
              )}
              <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
              {onExportCanvasSvg && (
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    onExportCanvasSvg();
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg hover:bg-indigo-500/15 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <FileImage className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <div>
                    <div className="font-medium">导出当前画布高清矢量 (SVG)</div>
                    <div className="text-[10px] text-slate-400">无损缩放，完整涵盖整张画布</div>
                  </div>
                </button>
              )}
              {onExportCanvasPng && (
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    onExportCanvasPng();
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg hover:bg-indigo-500/15 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <FileImage className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <div>
                    <div className="font-medium">导出当前画布高清长图 (PNG)</div>
                    <div className="text-[10px] text-slate-400">2x 超清渲染，直接分享审阅</div>
                  </div>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Compact Project Tools & Templates Dropdown (keeps toolbar clean + guards template reset) */}
        <div ref={moreRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMoreOpen(prev => !prev)}
            className={`px-2 py-1.5 rounded-lg border text-xs flex items-center gap-1 transition-colors ${
              moreOpen
                ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500 dark:text-indigo-300'
                : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
            title="项目工具：导入 MD / 版本快照 / 切换目录 / 切换项目模版"
            aria-label="更多项目操作"
          >
            <MoreHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden 2xl:inline">项目</span>
            <ChevronDown className="w-3 h-3 opacity-70 shrink-0" />
          </button>

          {moreOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-60 rounded-xl bg-white dark:bg-[#161b22] border border-slate-300 dark:border-slate-700 shadow-2xl p-1.5 space-y-0.5 z-50 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onSelectFolder();
                }}
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-indigo-500/15 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200"
              >
                <FolderOpen className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>打开 / 切换本地项目目录</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onImportMarkdown();
                }}
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-indigo-500/15 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200"
              >
                <FileUp className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                <span>从 Markdown 反向同步导入</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenSnapshots();
                }}
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-indigo-500/15 text-left flex items-center gap-2 text-slate-700 dark:text-slate-200"
              >
                <History className="w-3.5 h-3.5 text-purple-500 shrink-0" />
                <span>版本快照管理 (.snapshots)</span>
              </button>

              <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
              <div className="px-2.5 py-1 text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-indigo-400" />
                <span>切换项目初始模版（需确认）</span>
              </div>
              {TEMPLATE_OPTIONS.map(tpl => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onRequestResetTemplate(tpl.id, tpl.label);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg hover:bg-amber-500/15 text-left flex flex-col gap-0.5 text-slate-700 dark:text-slate-200"
                >
                  <span className="font-medium truncate">{tpl.label}</span>
                  <span className="text-[10px] text-slate-400 truncate">{tpl.desc}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          data-testid="game-guide-btn"
          onClick={onOpenGuide}
          className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs flex items-center gap-1 text-slate-600 dark:text-slate-300 shrink-0 cursor-pointer"
          title="游戏构建使用指南与内置示例工程"
          aria-label="游戏构建使用指南"
        >
          <BookOpen className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          <span className="hidden 2xl:inline">指南</span>
        </button>

        <button
          type="button"
          data-testid="game-local-settings-btn"
          onClick={onOpenSettings}
          className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
          title="游戏画布设置（仅当前工作台：红线锁 / 自动保存 / 侧栏 / 快照 / 快捷键）"
          aria-label="游戏画布设置"
        >
          <Settings className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
        </button>

        <button
          type="button"
          onClick={() => {
            useStudioStore.getState().toggleLightDarkMode();
            const nextMode = useStudioStore.getState().colorMode;
            if (useProjectStore.getState().theme !== nextMode) {
              setTheme(nextMode);
            }
          }}
          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          title="切换暗黑 / 浅色主题"
          aria-label="切换主题"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-500" />}
        </button>
      </div>
    </header>
  );
};
