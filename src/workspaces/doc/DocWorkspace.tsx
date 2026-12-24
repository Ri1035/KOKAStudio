import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { save as saveFileDialog } from '@tauri-apps/plugin-dialog';
import { AlertTriangle, CheckCircle2, Info, MessageSquareText, RefreshCw, ShieldAlert, X } from 'lucide-react';
import 'katex/dist/katex.min.css';
import './doc.css';
import { countMarkdown } from '@studio/shared/editor/wordCount';
import { useStudioStore } from '@studio/shared/shell/studioStore';
import { registerWorkspaceFlushHandler } from '@studio/shared/shell/quitBarrier';
import { useStudioAiStore } from '@studio/shared/ai/studioAiStore';
import { useIpWorkspaceStore } from '@studio/shared/workspace-link/ipWorkspaceStore';
import type { DocReviewSuggestion } from '@studio/shared/ai/docAiReview';
import {
  docAdapter,
  loadFavoritePaths,
  saveFavoritePaths,
  type DocGitCommit,
  type DocGitStatus,
  type DocRecentRoot,
  type DocTreeNode,
  type DocTypstCompileResult
} from './adapters/docAdapter';
import {
  collectHeadings,
  drawNoteLines,
  findQuoteRangeInEditor,
  isNoteBlockquote,
  parsePreviewNotes,
  stripNoteBlocksForReading,
  type NoteLineAnchor,
  type PreviewNoteKind
} from './core/notes';
import {
  appendReply,
  deleteBlock,
  insertNoteBlock,
  moveBlock,
  replaceQuoteInDocument,
  replyAndReplace,
  toggleReplyAccepted,
  updateBlock
} from './core/blockEdit';
import {
  formatDocClockNow,
  nextLineDisplayMode,
  toggleTaskCheckboxAtIndex,
  type LineDisplayMode,
  type NoteGroupMode
} from './core/docHelpers';
import {
  clearDocCrashDraft,
  getDocCrashDraft,
  saveDocCrashDraft,
  type DocCrashDraft
} from './core/docCrashRecovery';
import { resolveDocImageSrc } from './core/docAssets';
import {
  buildAnnotatedHtml,
  buildZip,
  collectLocalImages,
  placeholderImages,
  resolveLocalImage,
  type AnnotatedHtmlTheme
} from './core/exportMd';
import { renderReadingMarkdown } from './core/markdownRender';
import { WorkspaceGuideModal } from '@studio/shared/guides/WorkspaceGuideModal';
import { DocPreferencesModal } from './components/DocPreferencesModal';
import { DocTopBar, type DocViewMode } from './components/DocTopBar';
import { DocFileTree } from './components/DocFileTree';
import { DocOutlinePane } from './components/DocOutlinePane';
import { DocReadingView, type ReadingAnchorSnapshot } from './components/DocReadingView';
import { DocRichEditor } from './components/DocRichEditor';
import { DocSourceEditor } from './components/DocSourceEditor';
import { DocTypstView } from './components/DocTypstView';
import { DocNotesPanel } from './components/DocNotesPanel';
import { DocGitDrawer } from './components/DocGitDrawer';
import { DocFindBar } from './components/DocFindBar';
import { DocStatusBar } from './components/DocStatusBar';

interface ConflictBannerState {
  externalContent: string;
  externalMtimeMs: number;
  message: string;
}

interface ToastState {
  id: number;
  tone: 'info' | 'success' | 'error';
  text: string;
}

function findFirstDocPath(nodes: DocTreeNode[]): string | null {
  for (const n of nodes) {
    if (!n.isDir && (n.ext === 'md' || n.ext === 'markdown')) return n.relPath;
    if (n.isDir && n.children) {
      const hit = findFirstDocPath(n.children);
      if (hit) return hit;
    }
  }
  for (const n of nodes) {
    if (!n.isDir) return n.relPath;
    if (n.isDir && n.children) {
      const hit = findFirstDocPath(n.children);
      if (hit) return hit;
    }
  }
  return null;
}

function findAllMatchRanges(
  source: string,
  query: string,
  caseSensitive: boolean
): Array<{ start: number; end: number }> {
  if (!query) return [];
  const hay = caseSensitive ? source : source.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  const out: Array<{ start: number; end: number }> = [];
  let from = 0;
  while (from <= hay.length) {
    const idx = hay.indexOf(needle, from);
    if (idx < 0) break;
    out.push({ start: idx, end: idx + query.length });
    from = idx + Math.max(1, query.length);
  }
  return out;
}

function triggerBrowserDownload(filename: string, data: BlobPart, mime: string): void {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

const DOC_UI_PREFS_KEY = 'kokastudio.doc.ui.prefs.v1';

interface DocUiPrefs {
  autoSaveEnabled: boolean;
  lineMode: LineDisplayMode;
  groupMode: NoteGroupMode;
  showSidebarNumbers: boolean;
  showBodyNumbers: boolean;
  wideWidth: boolean;
  notesPanelOpen: boolean;
  sidebarWidth: number;
  outlineWidth: number;
  notesWidth: number;
}

const DEFAULT_DOC_UI_PREFS: DocUiPrefs = {
  autoSaveEnabled: true,
  lineMode: 'current',
  groupMode: 'h2',
  showSidebarNumbers: true,
  showBodyNumbers: false,
  wideWidth: false,
  notesPanelOpen: true,
  sidebarWidth: 240,
  outlineWidth: 210,
  notesWidth: 340
};

function clampWidth(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function loadDocUiPrefs(): DocUiPrefs {
  try {
    const raw = localStorage.getItem(DOC_UI_PREFS_KEY);
    if (!raw) return DEFAULT_DOC_UI_PREFS;
    const parsed = JSON.parse(raw) as Partial<DocUiPrefs>;
    return {
      autoSaveEnabled: typeof parsed.autoSaveEnabled === 'boolean' ? parsed.autoSaveEnabled : true,
      lineMode:
        parsed.lineMode === 'current' || parsed.lineMode === 'all' || parsed.lineMode === 'off'
          ? parsed.lineMode
          : 'current',
      groupMode:
        parsed.groupMode === 'h2' || parsed.groupMode === 'h1' || parsed.groupMode === 'flat'
          ? parsed.groupMode
          : 'h2',
      showSidebarNumbers: typeof parsed.showSidebarNumbers === 'boolean' ? parsed.showSidebarNumbers : true,
      showBodyNumbers: typeof parsed.showBodyNumbers === 'boolean' ? parsed.showBodyNumbers : false,
      wideWidth: typeof parsed.wideWidth === 'boolean' ? parsed.wideWidth : false,
      notesPanelOpen: typeof parsed.notesPanelOpen === 'boolean' ? parsed.notesPanelOpen : true,
      sidebarWidth: clampWidth(parsed.sidebarWidth, 240, 170, 420),
      outlineWidth: clampWidth(parsed.outlineWidth, 210, 150, 340),
      notesWidth: clampWidth(parsed.notesWidth, 340, 260, 560)
    };
  } catch {
    return DEFAULT_DOC_UI_PREFS;
  }
}

function saveDocUiPrefs(prefs: DocUiPrefs): void {
  try {
    localStorage.setItem(DOC_UI_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // 忽略受限存储
  }
}

function pulseElement(el: HTMLElement | null | undefined): void {
  if (!el) return;
  el.classList.remove('is-jump-highlight');
  void el.offsetWidth;
  el.classList.add('is-jump-highlight');
  window.setTimeout(() => {
    el.classList.remove('is-jump-highlight');
  }, 1300);
}

function stripExt(relPath: string): string {
  const base = relPath.split('/').pop() || 'document';
  return base.replace(/\.[^.]+$/, '') || base;
}

export const DocWorkspace: React.FC = () => {
  const isDesktop = docAdapter.isDesktop();
  const pendingDocMount = useIpWorkspaceStore((s) => s.pendingDocMount);
  const consumePendingDocMount = useIpWorkspaceStore((s) => s.consumePendingDocMount);

  // 目录与文档树状态
  const [rootDir, setRootDir] = useState<string | null>(null);
  const [recentRoots, setRecentRoots] = useState<DocRecentRoot[]>([]);
  const [tree, setTree] = useState<DocTreeNode[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<string[]>(() => loadFavoritePaths('__demo__'));

  // 编辑器内容与保存状态
  const [content, setContent] = useState('');
  const [savedContent, setSavedContent] = useState('');
  const [baseMtimeMs, setBaseMtimeMs] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [watching, setWatching] = useState(false);
  const [conflictState, setConflictState] = useState<ConflictBannerState | null>(null);
  const [pendingCrashDraft, setPendingCrashDraft] = useState<DocCrashDraft | null>(null);

  // 视图与面板布局开关（持久化偏好 + 按视口宽度自适应展开）
  const [uiPrefs, setUiPrefs] = useState<DocUiPrefs>(() => loadDocUiPrefs());
  const updateUiPrefs = useCallback((patch: Partial<DocUiPrefs>) => {
    setUiPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveDocUiPrefs(next);
      return next;
    });
  }, []);

  const [viewMode, setViewMode] = useState<DocViewMode>('reading');
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 860
  );
  const [outlineOpen, setOutlineOpen] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1280
  );
  const [dragSidebarWidth, setDragSidebarWidth] = useState<number | null>(null);
  const [dragOutlineWidth, setDragOutlineWidth] = useState<number | null>(null);
  const [dragNotesWidth, setDragNotesWidth] = useState<number | null>(null);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [loadingExample, setLoadingExample] = useState(false);

  const resolveImageSrc = useCallback(
    (rawSrc: string) => resolveDocImageSrc(rawSrc, rootDir, activePath),
    [rootDir, activePath]
  );

  const effectiveSidebarWidth = dragSidebarWidth ?? uiPrefs.sidebarWidth;
  const effectiveOutlineWidth = dragOutlineWidth ?? uiPrefs.outlineWidth;
  const effectiveNotesWidth = dragNotesWidth ?? uiPrefs.notesWidth;
  const autoSaveEnabled = uiPrefs.autoSaveEnabled;
  const notesPanelOpen = uiPrefs.notesPanelOpen;
  const lineMode = uiPrefs.lineMode;
  const groupMode = uiPrefs.groupMode;
  const showSidebarNumbers = uiPrefs.showSidebarNumbers;
  const showBodyNumbers = uiPrefs.showBodyNumbers;
  const wideWidth = uiPrefs.wideWidth;
  const [gitDrawerOpen, setGitDrawerOpen] = useState(false);
  const [wordStatsOpen, setWordStatsOpen] = useState(false);

  // 批注交互与 SVG 连线状态
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [hoveredNoteId, setHoveredNoteId] = useState<string | null>(null);
  const [quoteFoundByNoteId, setQuoteFoundByNoteId] = useState<Record<string, boolean>>({});
  const [activeHeadingLine, setActiveHeadingLine] = useState<number | null>(null);
  const [sourceJumpLine, setSourceJumpLine] = useState<number | null>(null);

  // 查找替换状态
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [findCaseSensitive, setFindCaseSensitive] = useState(false);
  const [currentFindIndex, setCurrentFindIndex] = useState(0);

  // Git 与 Typst 状态
  const [gitStatus, setGitStatus] = useState<DocGitStatus | null>(null);
  const [gitCommits, setGitCommits] = useState<DocGitCommit[]>([]);
  const [gitLoading, setGitLoading] = useState(false);
  const [typstCompiling, setTypstCompiling] = useState(false);
  const [typstResult, setTypstResult] = useState<DocTypstCompileResult | null>(null);

  // 轻提示状态
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // SVG 连线与 DOM 引用
  const stageRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const readingScrollRef = useRef<HTMLDivElement | null>(null);
  const richScrollRef = useRef<HTMLDivElement | null>(null);
  const notesPanelScrollRef = useRef<HTMLDivElement | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);
  const anchorsRef = useRef<ReadingAnchorSnapshot>({
    marksByNoteId: new Map(),
    positionAnchorByNoteId: new Map(),
    quoteFoundByNoteId: {}
  });
  const rafIdRef = useRef<number | null>(null);

  // 派生状态
  const dirty = content !== savedContent;
  const isTypstFile = Boolean(activePath && /\.typ$/i.test(activePath));
  const notes = useMemo(() => (isTypstFile ? [] : parsePreviewNotes(content)), [content, isTypstFile]);
  const headings = useMemo(() => (isTypstFile ? [] : collectHeadings(content)), [content, isTypstFile]);
  const wordStats = useMemo(() => countMarkdown(content), [content]);
  const findMatches = useMemo(
    () => (findOpen && findQuery ? findAllMatchRanges(content, findQuery, findCaseSensitive) : []),
    [findOpen, findQuery, content, findCaseSensitive]
  );
  const currentFindRange =
    findMatches.length > 0
      ? findMatches[((currentFindIndex % findMatches.length) + findMatches.length) % findMatches.length] ?? null
      : null;

  // 最新值 Ref（供异步监听与快捷键闭包安全读取）
  const latestStateRef = useRef({
    rootDir,
    activePath,
    content,
    savedContent,
    baseMtimeMs,
    dirty,
    isTypstFile
  });
  latestStateRef.current = {
    rootDir,
    activePath,
    content,
    savedContent,
    baseMtimeMs,
    dirty,
    isTypstFile
  };

  const showToast = useCallback((text: string, tone: ToastState['tone'] = 'info') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), tone, text });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  // 同步未保存状态到三合一外壳全局 Store
  useEffect(() => {
    useStudioStore.getState().setWorkspaceDirty('doc', dirty);
  }, [dirty]);

  useEffect(() => {
    return () => {
      useStudioStore.getState().setWorkspaceDirty('doc', false);
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, []);

  // 刷新 Git 状态与提交记录
  const refreshGitInfo = useCallback(async (dir: string | null, relPath: string | null) => {
    setGitLoading(true);
    try {
      const [status, log] = await Promise.all([
        docAdapter.gitStatus(dir),
        docAdapter.gitLog(dir, relPath, 25)
      ]);
      setGitStatus(status);
      setGitCommits(log);
    } finally {
      setGitLoading(false);
    }
  }, []);

  // 编译 Typst 文件
  const handleCompileTypst = useCallback(
    async (dir: string | null, relPath: string) => {
      setTypstCompiling(true);
      try {
        const res = await docAdapter.typstCompile(dir, relPath);
        setTypstResult(res);
      } finally {
        setTypstCompiling(false);
      }
    },
    []
  );

  // 打开指定文档
  const openDocument = useCallback(
    async (dir: string | null, relPath: string) => {
      try {
        const res = await docAdapter.readFile(dir, relPath);
        setActivePath(res.relPath);
        setContent(res.content);
        setSavedContent(res.content);
        setBaseMtimeMs(res.mtimeMs);
        setConflictState(null);
        const crashDraft = getDocCrashDraft(dir, res.relPath);
        if (crashDraft && crashDraft.content !== res.content) {
          setPendingCrashDraft(crashDraft);
        } else {
          setPendingCrashDraft(null);
          if (crashDraft) clearDocCrashDraft(dir, res.relPath);
        }
        setActiveNoteId(null);
        setHoveredNoteId(null);
        setTypstResult(null);
        void refreshGitInfo(dir, res.relPath);
        if (/\.typ$/i.test(res.relPath)) {
          void handleCompileTypst(dir, res.relPath);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), 'error');
      }
    },
    [handleCompileTypst, refreshGitInfo, showToast]
  );

  // 加载工作区目录树并打开默认文档
  const loadWorkspaceRoot = useCallback(
    async (dir: string | null, preferredPath?: string | null) => {
      setRootDir(dir);
      if (dir) {
        void useStudioAiStore.getState().syncGatewayPatch({ docDir: dir });
      }
      const scopeKey = dir ?? '__demo__';
      setFavorites(loadFavoritePaths(scopeKey));
      try {
        const nextTree = await docAdapter.listTree(dir);
        setTree(nextTree);
        if (isDesktop) {
          const recents = await docAdapter.getRecentRoots();
          setRecentRoots(recents);
        }
        const target = preferredPath || findFirstDocPath(nextTree);
        if (target) {
          await openDocument(dir, target);
        } else {
          setActivePath(null);
          setContent('');
          setSavedContent('');
          setBaseMtimeMs(null);
          void refreshGitInfo(dir, null);
        }
      } catch (err) {
        showToast(`载入文档目录失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    },
    [isDesktop, openDocument, refreshGitInfo, showToast]
  );

  // 初始化挂载：桌面端尝试恢复上次打开的文档目录，否则直接载入开箱即用的中文示范库
  useEffect(() => {
    if (useIpWorkspaceStore.getState().pendingDocMount) {
      return;
    }
    let cancelled = false;
    void (async () => {
      let lastDir: string | null = null;
      if (isDesktop) {
        lastDir = await docAdapter.getLastRootDir();
      }
      if (!cancelled) {
        await loadWorkspaceRoot(lastDir);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isDesktop, loadWorkspaceRoot]);

  // 监听跨工作台挂载审稿请求（来自顶栏跨页入口或同 IP 项目包）
  useEffect(() => {
    if (!pendingDocMount) return;
    const req = pendingDocMount;
    consumePendingDocMount();

    let cancelled = false;
    void (async () => {
      setViewMode('reading');
      if (req.dirPath && isDesktop) {
        try {
          const probeTree = await docAdapter.listTree(req.dirPath);
          if (cancelled) return;
          await loadWorkspaceRoot(req.dirPath);
          if (cancelled) return;
          if (probeTree.length === 0) {
            showToast(
              `已挂载「${req.label}」，但目录中暂无可审阅文档（若为 exports/ 请先在游戏构建执行导出）`,
              'info'
            );
          } else {
            showToast(
              `已以批注阅读模式挂载「${req.label}」（只读安全进入，不破坏原有项目元数据）`,
              'success'
            );
          }
        } catch (err) {
          if (cancelled) return;
          showToast(
            `无法挂载「${req.label}」：${err instanceof Error ? err.message : '目标目录尚未创建'}`,
            'error'
          );
        }
        return;
      }

      const targetDemoFile = req.demoFile || '01-批注审稿示范.md';
      await loadWorkspaceRoot(null, targetDemoFile);
      if (!cancelled) {
        showToast(
          `已打开「${req.label}」（${targetDemoFile}）；绑定同 IP 项目包后可直接挂载本机目录四栏审稿`,
          'info'
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pendingDocMount, consumePendingDocMount, isDesktop, loadWorkspaceRoot, showToast]);

  // 桌面端目录实时监听 ("doc-fs-changed")
  useEffect(() => {
    if (!isDesktop || !rootDir) {
      setWatching(false);
      return;
    }
    let disposed = false;
    let unlisten: (() => void) | null = null;

    void (async () => {
      const ok = await docAdapter.watchDir(rootDir);
      if (!disposed) setWatching(ok);
      unlisten = await docAdapter.listenFsChanged((ev) => {
        if (disposed) return;
        const cur = latestStateRef.current;
        if (cur.rootDir !== rootDir) return;

        // 刷新目录树与 Git 状态
        void docAdapter.listTree(rootDir).then((nextTree) => {
          if (!disposed) setTree(nextTree);
        });
        void refreshGitInfo(rootDir, cur.activePath);

        if (!cur.activePath) return;
        const activeTouched =
          ev.paths.length === 0 ||
          ev.paths.some((p) => p === cur.activePath || p.endsWith(`/${cur.activePath}`));
        if (!activeTouched) return;

        void docAdapter
          .readFile(rootDir, cur.activePath)
          .then((latest) => {
            if (disposed) return;
            const nowState = latestStateRef.current;
            if (nowState.activePath !== latest.relPath) return;
            if (latest.content === nowState.content) {
              setBaseMtimeMs(latest.mtimeMs);
              setSavedContent(latest.content);
              return;
            }
            if (!nowState.dirty) {
              setContent(latest.content);
              setSavedContent(latest.content);
              setBaseMtimeMs(latest.mtimeMs);
              setConflictState(null);
              showToast('检测到外部更新，已自动同步最新内容', 'info');
            } else {
              setConflictState({
                externalContent: latest.content,
                externalMtimeMs: latest.mtimeMs,
                message: '磁盘上的文档已被外部工具修改，当前本地有未保存草稿。'
              });
            }
          })
          .catch(() => {
            // 文件可能刚被外部删除，忽略单次读取错误
          });
      });
    })();

    return () => {
      disposed = true;
      setWatching(false);
      if (unlisten) unlisten();
      void docAdapter.unwatchDir(rootDir);
    };
  }, [isDesktop, rootDir, refreshGitInfo, showToast]);

  // 保存当前文档（含乐观并发冲突校验；silent=true 时供自动保存与切页静默落盘使用）
  const handleSave = useCallback(
    async (forceOverwrite = false, silent = false): Promise<boolean> => {
      const cur = latestStateRef.current;
      if (!cur.activePath) return true;
      setSaving(true);
      try {
        const res = await docAdapter.saveFile(
          cur.rootDir,
          cur.activePath,
          cur.content,
          forceOverwrite ? null : cur.baseMtimeMs
        );
        if (res.conflict) {
          let extContent = res.currentContent;
          let extMtime = res.currentMtimeMs ?? Date.now();
          if (extContent === undefined) {
            try {
              const latest = await docAdapter.readFile(cur.rootDir, cur.activePath);
              extContent = latest.content;
              extMtime = latest.mtimeMs;
            } catch {
              extContent = cur.savedContent;
            }
          }
          setConflictState({
            externalContent: extContent,
            externalMtimeMs: extMtime,
            message: res.message || '保存时检测到文件已被外部更新，请选择载入最新版本或用草稿覆盖。'
          });
          showToast('检测到外部写入冲突，请在顶部提示条确认处理方式', 'error');
          return false;
        }
        setSavedContent(cur.content);
        setBaseMtimeMs(res.mtimeMs);
        setLastSavedAt(formatDocClockNow());
        setConflictState(null);
        setPendingCrashDraft(null);
        clearDocCrashDraft(cur.rootDir, cur.activePath);
        if (!silent) {
          showToast('文档已保存', 'success');
        }
        void refreshGitInfo(cur.rootDir, cur.activePath);
        if (cur.isTypstFile) {
          void handleCompileTypst(cur.rootDir, cur.activePath);
        }
        return true;
      } catch (err) {
        showToast(`保存失败：${err instanceof Error ? err.message : String(err)}`, 'error');
        return false;
      } finally {
        setSaving(false);
      }
    },
    [handleCompileTypst, refreshGitInfo, showToast]
  );

  // 脏改动 600ms 节流写入崩溃恢复草稿（意外断电或崩溃重启后可一键恢复）
  useEffect(() => {
    if (!dirty || !activePath) return;
    const timer = window.setTimeout(() => {
      saveDocCrashDraft(rootDir, activePath, content, baseMtimeMs ?? 0);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [dirty, activePath, rootDir, content, baseMtimeMs]);

  // 2 秒防抖自动保存（还原 KOKA-MKEditor §3 停止输入后约 2 秒自动落盘，可在「文档批注偏好」开关）
  useEffect(() => {
    if (!autoSaveEnabled || !dirty || !activePath || conflictState || saving) return;
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      void handleSave(false, true);
    }, 2000);
    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [autoSaveEnabled, dirty, activePath, content, conflictState, saving, handleSave]);

  // 注册到 KOKAStudio 三工作台统一退出与托盘落盘屏障
  useEffect(() => {
    return registerWorkspaceFlushHandler('doc', async () => {
      const cur = latestStateRef.current;
      if (cur.dirty && cur.activePath) {
        await handleSave(false, true);
      }
    });
  }, [handleSave]);

  // 切换文档前先自动保存脏改动，避免静默丢失编辑
  const handleSelectFileSafe = useCallback(
    async (relPath: string) => {
      const cur = latestStateRef.current;
      if (cur.activePath === relPath) return;
      if (cur.dirty && cur.activePath && !conflictState) {
        const savedOk = await handleSave(false, true);
        if (!savedOk) return;
      }
      await openDocument(cur.rootDir, relPath);
    },
    [conflictState, handleSave, openDocument]
  );

  // 切换阅读/编辑/源码视图：切离编辑前自动保存，并按滚动比例平滑继承当前阅读位置
  const handleChangeViewModeSafe = useCallback(
    (nextMode: DocViewMode) => {
      if (nextMode === viewMode) return;
      const prevScroller =
        viewMode === 'reading' ? readingScrollRef.current : viewMode === 'rich' ? richScrollRef.current : null;
      const scrollRatio =
        prevScroller && prevScroller.scrollHeight > prevScroller.clientHeight
          ? prevScroller.scrollTop / (prevScroller.scrollHeight - prevScroller.clientHeight)
          : 0;

      if (latestStateRef.current.dirty && !conflictState) {
        void handleSave(false, true);
      }
      setViewMode(nextMode);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const nextScroller =
            nextMode === 'reading' ? readingScrollRef.current : nextMode === 'rich' ? richScrollRef.current : null;
          if (nextScroller && scrollRatio > 0 && nextScroller.scrollHeight > nextScroller.clientHeight) {
            nextScroller.scrollTop = Math.round(
              scrollRatio * (nextScroller.scrollHeight - nextScroller.clientHeight)
            );
          }
        });
      });
    },
    [conflictState, handleSave, viewMode]
  );

  // SVG 实时原文连线绘制（经 requestAnimationFrame 节流；阅读态与富文本编辑态均支持）
  const redrawLinesNow = useCallback(() => {
    const svg = svgRef.current;
    const stage = stageRef.current;
    if (!svg || !stage) return;

    if ((viewMode !== 'reading' && viewMode !== 'rich') || !notesPanelOpen || isTypstFile || lineMode === 'off') {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      return;
    }

    const panelEl = notesPanelScrollRef.current;
    if (!panelEl) {
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      return;
    }

    const cardsById = new Map<string, HTMLElement>();
    panelEl.querySelectorAll<HTMLElement>('[data-note-card-id]').forEach((card) => {
      const id = card.dataset.noteCardId;
      if (id) cardsById.set(id, card);
    });

    const anchors: NoteLineAnchor[] = [];
    if (viewMode === 'reading') {
      for (const note of notes) {
        const card = cardsById.get(note.id);
        if (!card) continue;
        const marks = anchorsRef.current.marksByNoteId.get(note.id);
        if (marks && marks.length > 0) {
          anchors.push({ id: note.id, kind: note.kind, marks, card });
          continue;
        }
        const posEl = anchorsRef.current.positionAnchorByNoteId.get(note.id);
        if (posEl) {
          anchors.push({ id: note.id, kind: note.kind, marks: [posEl], card, position: true });
        }
      }
    } else if (viewMode === 'rich') {
      const pmRoot = richScrollRef.current?.querySelector<HTMLElement>('.ProseMirror') ?? null;
      if (pmRoot) {
        const allBlockquotes = Array.from(pmRoot.querySelectorAll<HTMLElement>('blockquote')).filter(
          (el) => !el.parentElement?.closest('blockquote')
        );
        for (const note of notes) {
          const card = cardsById.get(note.id);
          if (!card) continue;
          if (note.quote) {
            const quoteText = note.quote;
            const quoteOcc = note.quoteOccurrence;
            if (findQuoteRangeInEditor(pmRoot, quoteText, quoteOcc)) {
              anchors.push({
                id: note.id,
                kind: note.kind,
                marks: [],
                card,
                measure: () => findQuoteRangeInEditor(pmRoot, quoteText, quoteOcc)?.getBoundingClientRect() ?? null
              });
              continue;
            }
          }
          const bq = allBlockquotes[note.blockIndex] ?? null;
          if (bq) {
            let prev = bq.previousElementSibling as HTMLElement | null;
            while (prev && isNoteBlockquote(prev)) {
              prev = prev.previousElementSibling as HTMLElement | null;
            }
            anchors.push({
              id: note.id,
              kind: note.kind,
              marks: [prev ?? bq],
              card,
              position: Boolean(prev)
            });
          }
        }
      }
    }

    const viewport =
      (viewMode === 'reading' ? readingScrollRef.current : richScrollRef.current)?.getBoundingClientRect() ?? null;
    drawNoteLines(svg, stage, anchors, panelEl, {
      bufferPx: 40,
      viewport,
      activeNoteId,
      hoveredNoteId,
      showAllLines: lineMode === 'all'
    });
  }, [activeNoteId, hoveredNoteId, isTypstFile, lineMode, notes, notesPanelOpen, viewMode]);

  const redrawLinesNowRef = useRef(redrawLinesNow);
  redrawLinesNowRef.current = redrawLinesNow;

  const scheduleRedrawLines = useCallback(() => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      redrawLinesNowRef.current();
    });
  }, []);

  const activeStudioWorkspace = useStudioStore((s) => s.activeWorkspace);

  useEffect(() => {
    if (activeStudioWorkspace !== 'doc') return;
    redrawLinesNow();
    scheduleRedrawLines();
  }, [activeStudioWorkspace, redrawLinesNow, scheduleRedrawLines, sidebarOpen, outlineOpen, notesPanelOpen, viewMode, notes, activeNoteId, hoveredNoteId, lineMode, wideWidth, groupMode]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    const handleViewportAdapt = () => {
      if (window.innerWidth < 1260) {
        setOutlineOpen(false);
      }
      if (window.innerWidth < 1020) {
        setSidebarOpen(false);
      }
      scheduleRedrawLines();
    };
    const ro = new ResizeObserver(() => scheduleRedrawLines());
    ro.observe(stage);
    window.addEventListener('resize', handleViewportAdapt);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', handleViewportAdapt);
    };
  }, [scheduleRedrawLines]);

  // 三侧栏拖拽调宽辅助函数（无损还原 body.style，拖拽结束自动持久化并重绘连线）
  const startPaneResize = useCallback(
    (
      e: React.MouseEvent,
      pane: 'sidebar' | 'outline' | 'notes',
      startWidth: number,
      min: number,
      max: number,
      direction: 1 | -1
    ) => {
      e.preventDefault();
      const startX = e.clientX;
      let latest = startWidth;
      const prevCursor = document.body.style.cursor;
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const applyLive = (w: number) => {
        if (pane === 'sidebar') setDragSidebarWidth(w);
        else if (pane === 'outline') setDragOutlineWidth(w);
        else setDragNotesWidth(w);
      };

      const onMove = (ev: MouseEvent) => {
        const delta = (ev.clientX - startX) * direction;
        latest = Math.min(max, Math.max(min, Math.round(startWidth + delta)));
        applyLive(latest);
        scheduleRedrawLines();
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        if (pane === 'sidebar') {
          setDragSidebarWidth(null);
          updateUiPrefs({ sidebarWidth: latest });
        } else if (pane === 'outline') {
          setDragOutlineWidth(null);
          updateUiPrefs({ outlineWidth: latest });
        } else {
          setDragNotesWidth(null);
          updateUiPrefs({ notesWidth: latest });
        }
        scheduleRedrawLines();
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [scheduleRedrawLines, updateUiPrefs]
  );

  // 严格作用域限定的快捷键（绝不串页、不与工作台切换弹窗或主设置冲突）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const studio = useStudioStore.getState();
      if (studio.activeWorkspace !== 'doc' || studio.switcherOpen || studio.studioSettingsOpen) {
        return;
      }
      if (e.key === 'Escape' && wordStatsOpen) {
        e.preventDefault();
        setWordStatsOpen(false);
        return;
      }
      // Alt+↑ / Alt+↓：快速在上一条/下一条批注之间跳转巡航
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        if (!latestStateRef.current.isTypstFile && notes.length > 0) {
          e.preventDefault();
          const idx = notes.findIndex((n) => n.id === activeNoteId);
          const delta = e.key === 'ArrowDown' ? 1 : -1;
          const base = idx >= 0 ? idx : delta > 0 ? -1 : 0;
          const next = notes[(base + delta + notes.length) % notes.length];
          if (next) {
            setActiveNoteId(next.id);
            handleJumpToQuoteRef.current(next.id);
          }
          return;
        }
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 's') {
        e.preventDefault();
        void handleSave(false, false);
      } else if (key === 'e' && !latestStateRef.current.isTypstFile) {
        // 对齐 KOKA-MKEditor §3：Ctrl+E 在批注阅读与原位富文本编辑之间切换（切换前自动保存）
        e.preventDefault();
        handleChangeViewModeSafe(viewMode === 'reading' ? 'rich' : 'reading');
      } else if (key === 'f') {
        e.preventDefault();
        setFindOpen(true);
      } else if (key === 'b') {
        // 富文本编辑焦点内将 Ctrl+B 留给 Tiptap 加粗
        const activeEl = document.activeElement as HTMLElement | null;
        if (activeEl?.closest('.ProseMirror')) return;
        e.preventDefault();
        setSidebarOpen((prev) => !prev);
      } else if (key === '\\' && !latestStateRef.current.isTypstFile) {
        e.preventDefault();
        updateUiPrefs({ notesPanelOpen: !notesPanelOpen });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeNoteId, handleChangeViewModeSafe, handleSave, notes, notesPanelOpen, updateUiPrefs, viewMode, wordStatsOpen]);

  // 批注纯逻辑写回操作
  const applyBlockEdit = useCallback(
    (result: { markdown?: string; error?: string }, successMsg?: string) => {
      if ('error' in result && result.error) {
        showToast(result.error, 'error');
        return false;
      }
      if (typeof result.markdown === 'string') {
        setContent(result.markdown);
        if (successMsg) showToast(successMsg, 'success');
        return true;
      }
      return false;
    },
    [showToast]
  );

  const handleCreateSelectionNote = useCallback(
    (
      kind: Exclude<PreviewNoteKind, 'answer'>,
      text: string,
      quote: string,
      quoteOccurrence: number
    ) => {
      // 遵循原版 §4.6：尊重用户的批注栏收起偏好，收起时不强行弹出
      applyBlockEdit(
        insertNoteBlock(content, { kind, text, quote, quoteOccurrence }),
        '已写入划词批注'
      );
    },
    [applyBlockEdit, content]
  );

  const handleCreateStandaloneNote = useCallback(
    (kind: PreviewNoteKind, text: string, quote?: string) => {
      applyBlockEdit(insertNoteBlock(content, { kind, text, quote }), '已新增批注');
    },
    [applyBlockEdit, content]
  );

  const handleUpdateNote = useCallback(
    (blockIndex: number, nextText: string, nextKind: PreviewNoteKind) => {
      applyBlockEdit(
        updateBlock(content, blockIndex, { text: nextText, kind: nextKind }),
        '批注已更新'
      );
    },
    [applyBlockEdit, content]
  );

  const handleDeleteNote = useCallback(
    (blockIndex: number) => {
      applyBlockEdit(deleteBlock(content, blockIndex), '批注已删除');
    },
    [applyBlockEdit, content]
  );

  const handleMoveNote = useCallback(
    (blockIndex: number, direction: 'up' | 'down') => {
      applyBlockEdit(
        moveBlock(content, blockIndex, direction),
        direction === 'up' ? '已将批注上移' : '已将批注下移'
      );
    },
    [applyBlockEdit, content]
  );

  const handleAppendReply = useCallback(
    (blockIndex: number, text: string) => {
      applyBlockEdit(appendReply(content, blockIndex, text), '已追加回复');
    },
    [applyBlockEdit, content]
  );

  const handleReplyAndReplace = useCallback(
    (blockIndex: number, text: string, quoteOccurrence: number) => {
      applyBlockEdit(
        replyAndReplace(content, blockIndex, text, quoteOccurrence),
        '已回复并替换正文原文（自动标为 ✅ 已采纳）'
      );
    },
    [applyBlockEdit, content]
  );

  const handleToggleTaskCheckbox = useCallback(
    (taskIndex: number) => {
      const next = toggleTaskCheckboxAtIndex(latestStateRef.current.content, taskIndex);
      if (next !== null) {
        setContent(next);
      }
    },
    []
  );

  const handleToggleReplyAccepted = useCallback(
    (blockIndex: number, replyIndex: number) => {
      applyBlockEdit(toggleReplyAccepted(content, blockIndex, replyIndex));
    },
    [applyBlockEdit, content]
  );

  const handleReplaceQuote = useCallback(
    (blockIndex: number, replacement: string, quoteOccurrence: number, markReplyIndex?: number) => {
      applyBlockEdit(
        replaceQuoteInDocument(content, blockIndex, replacement, {
          quoteOccurrence,
          markReplyIndexAccepted: markReplyIndex
        }),
        '已安全替换正文原文并同步批注'
      );
    },
    [applyBlockEdit, content]
  );

  // 将 AI 审稿建议写入为标准 Markdown 批注引用块（携带 Agent 作者前缀）
  const handleApplyAiSuggestion = useCallback(
    (suggestion: DocReviewSuggestion): boolean => {
      const currentMd = latestStateRef.current.content;
      const result = insertNoteBlock(currentMd, {
        kind: suggestion.kind,
        text: suggestion.text,
        quote: suggestion.quote,
        author: 'Agent'
      });
      return applyBlockEdit(result, '已将审稿建议写入批注');
    },
    [applyBlockEdit]
  );

  const handleApplyAllAiSuggestions = useCallback(
    (suggestions: DocReviewSuggestion[]): number => {
      let acc = latestStateRef.current.content;
      let written = 0;
      for (const s of suggestions) {
        const res = insertNoteBlock(acc, {
          kind: s.kind,
          text: s.text,
          quote: s.quote,
          author: 'Agent'
        });
        if (typeof res.markdown === 'string') {
          acc = res.markdown;
          written += 1;
        }
      }
      if (written > 0) {
        setContent(acc);
        showToast(`已批量写入 ${written} 条审稿批注`, 'success');
      } else {
        showToast('未能写入有效审稿建议', 'error');
      }
      return written;
    },
    [showToast]
  );

  // 点击批注正文高亮 -> 右侧对应卡片平滑滚入视口
  const handleSelectNoteFromBody = useCallback(
    (noteId: string) => {
      setActiveNoteId(noteId);
      if (!notesPanelOpen) {
        updateUiPrefs({ notesPanelOpen: true });
      }
      window.requestAnimationFrame(() => {
        const card = notesPanelScrollRef.current?.querySelector<HTMLElement>(
          `[data-note-card-id="${noteId}"]`
        );
        card?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    },
    [notesPanelOpen, updateUiPrefs]
  );

  // 点击右侧卡片 -> 三态全精准跳转并脉冲闪烁高亮，绝不哑火
  const handleJumpToQuote = useCallback(
    (noteId: string) => {
      const targetNote = notes.find((n) => n.id === noteId);
      setActiveNoteId(noteId);

      if (viewMode === 'rich') {
        if (!targetNote) return;
        const pmRoot = richScrollRef.current?.querySelector<HTMLElement>('.ProseMirror') ?? null;
        if (pmRoot) {
          // 1) 若批注关联「原文：」，优先直接定位并高亮编辑器正文里的对应原文所在块
          if (targetNote.quote) {
            const range = findQuoteRangeInEditor(pmRoot, targetNote.quote, targetNote.quoteOccurrence);
            if (range) {
              const container =
                range.startContainer.nodeType === Node.TEXT_NODE
                  ? range.startContainer.parentElement
                  : (range.startContainer as HTMLElement);
              const blockEl =
                container?.closest<HTMLElement>('p, li, h1, h2, h3, h4, td, th, pre') ?? container;
              if (blockEl) {
                blockEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                pulseElement(blockEl);
                scheduleRedrawLines();
                return;
              }
            }
          }
          // 2) 无原文或正文未找到时，精准定位对应批注引用块
          const blocks = Array.from(pmRoot.querySelectorAll<HTMLElement>('blockquote')).filter(
            (el) => !el.parentElement?.closest('blockquote')
          );
          const probe = (targetNote.text || targetNote.quote || '').slice(0, 18).trim();
          const hit =
            blocks[targetNote.blockIndex] ??
            (probe ? blocks.find((b) => (b.textContent ?? '').includes(probe)) : null) ??
            null;
          if (hit) {
            hit.scrollIntoView({ behavior: 'smooth', block: 'center' });
            pulseElement(hit);
            scheduleRedrawLines();
            return;
          }
        }
      }

      if (viewMode === 'source') {
        if (targetNote) {
          setSourceJumpLine(targetNote.line);
          window.setTimeout(() => setSourceJumpLine(null), 150);
          return;
        }
      }

      if (viewMode !== 'reading') {
        handleChangeViewModeSafe('reading');
      }

      window.requestAnimationFrame(() => {
        const marks = anchorsRef.current.marksByNoteId.get(noteId);
        let targetEl: HTMLElement | null =
          marks?.[0] ?? anchorsRef.current.positionAnchorByNoteId.get(noteId) ?? null;

        // 兜底：若刚切换视图或锚点表尚未包含该条，则按正文行号匹配最邻近的 [data-line] 块
        if (!targetEl && targetNote && readingScrollRef.current) {
          const lineEls = Array.from(
            readingScrollRef.current.querySelectorAll<HTMLElement>('[data-line], [data-heading-line]')
          );
          let best: HTMLElement | null = null;
          for (const el of lineEls) {
            const ln = Number(el.dataset.line ?? el.dataset.headingLine);
            if (Number.isFinite(ln) && ln <= targetNote.line) {
              best = el;
            }
          }
          targetEl = best ?? lineEls[0] ?? null;
        }

        if (targetEl) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          pulseElement(targetEl);
        }
        scheduleRedrawLines();
      });
    },
    [handleChangeViewModeSafe, notes, scheduleRedrawLines, viewMode]
  );

  const handleJumpToQuoteRef = useRef(handleJumpToQuote);
  handleJumpToQuoteRef.current = handleJumpToQuote;

  // 点击大纲标题 -> 精准滚动定位 + 柔和脉冲高亮
  const handleJumpToHeading = useCallback(
    (line: number) => {
      setActiveHeadingLine(line);
      if (viewMode === 'reading') {
        const el = readingScrollRef.current?.querySelector<HTMLElement>(`[data-heading-line="${line}"]`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        pulseElement(el);
      } else if (viewMode === 'source') {
        setSourceJumpLine(line);
        window.setTimeout(() => setSourceJumpLine(null), 150);
      } else {
        const headingEntry = headings.find((h) => h.line === line);
        if (headingEntry) {
          const allH = Array.from(
            document.querySelectorAll<HTMLElement>('.ws-doc .ProseMirror h1, .ws-doc .ProseMirror h2, .ws-doc .ProseMirror h3')
          );
          const hit = allH.find((el) => (el.textContent ?? '').trim() === headingEntry.text);
          hit?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          pulseElement(hit);
        }
      }
    },
    [headings, viewMode]
  );

  // 查找替换动作
  const handleReplaceCurrent = useCallback(() => {
    if (!currentFindRange) return;
    const next =
      content.slice(0, currentFindRange.start) + replaceText + content.slice(currentFindRange.end);
    setContent(next);
  }, [content, currentFindRange, replaceText]);

  const handleReplaceAll = useCallback(() => {
    if (!findQuery || findMatches.length === 0) return;
    let out = '';
    let cursor = 0;
    for (const m of findMatches) {
      out += content.slice(cursor, m.start) + replaceText;
      cursor = m.end;
    }
    out += content.slice(cursor);
    setContent(out);
    showToast(`已替换全部 ${findMatches.length} 处匹配`, 'success');
  }, [content, findMatches, findQuery, replaceText, showToast]);

  // 导出动作（桌面端优先使用系统原生保存框，浏览器/测试环境回退 Blob 下载）
  const saveExportOutput = useCallback(
    async (
      filename: string,
      data: string | Uint8Array,
      mimeType: string,
      filterName: string,
      ext: string
    ): Promise<string | null> => {
      if (isDesktop) {
        const picked = await saveFileDialog({
          defaultPath: filename,
          filters: [{ name: filterName, extensions: [ext] }]
        });
        if (!picked) return null;
        if (typeof data === 'string') {
          await invoke<number>('save_text', { path: picked, content: data });
        } else {
          await invoke<number>('save_bytes', { path: picked, bytes: Array.from(data) });
        }
        return picked;
      }
      if (typeof data === 'string') {
        triggerBrowserDownload(filename, data, mimeType);
      } else {
        const copy = new Uint8Array(data.byteLength);
        copy.set(data);
        triggerBrowserDownload(filename, copy.buffer, mimeType);
      }
      return filename;
    },
    [isDesktop]
  );

  const handleExportPlaceholderMd = useCallback(() => {
    const base = activePath ? stripExt(activePath) : 'document';
    const out = placeholderImages(content);
    void saveExportOutput(
      `${base}-placeholder.md`,
      out,
      'text/markdown;charset=utf-8',
      'Markdown 文档',
      'md'
    )
      .then((saved) => {
        if (saved) showToast(`已导出 ${saved}`, 'success');
      })
      .catch((err) => showToast(`导出失败：${err instanceof Error ? err.message : String(err)}`, 'error'));
  }, [activePath, content, saveExportOutput, showToast]);

  const inlineLocalImagesForExport = useCallback(
    async (
      markdown: string
    ): Promise<{
      resolveSrc: (rawSrc: string) => string;
      zipAssets: Array<{ name: string; data: Uint8Array }>;
    }> => {
      const { images } = collectLocalImages(markdown, activePath ?? 'document.md');
      const dataUrlByWire = new Map<string, string>();
      const zipAssets: Array<{ name: string; data: Uint8Array }> = [];

      const blobToDataUrl = (blob: Blob) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(reader.error ?? new Error('读取图片失败'));
          reader.readAsDataURL(blob);
        });

      for (const img of images) {
        const resolved = resolveDocImageSrc(img.wire, rootDir, null);
        if (!resolved) continue;
        if (resolved.startsWith('data:')) {
          dataUrlByWire.set(img.wire, resolved);
          continue;
        }
        try {
          const resp = await fetch(resolved);
          if (!resp.ok) continue;
          const blob = await resp.blob();
          const buf = new Uint8Array(await blob.arrayBuffer());
          zipAssets.push({ name: img.wire, data: buf });
          const dataUrl = await blobToDataUrl(blob);
          if (dataUrl) dataUrlByWire.set(img.wire, dataUrl);
        } catch {
          // 读取失败时保留原始解析地址，不阻断导出
        }
      }

      return {
        resolveSrc: (rawSrc: string) => {
          const local = resolveLocalImage(activePath ?? 'document.md', rawSrc);
          if (local && dataUrlByWire.has(local.wire)) {
            return dataUrlByWire.get(local.wire)!;
          }
          return resolveDocImageSrc(rawSrc, rootDir, activePath);
        },
        zipAssets
      };
    },
    [activePath, rootDir]
  );

  const handleExportHtml = useCallback(
    (themeOverride?: AnnotatedHtmlTheme) => {
      void (async () => {
        try {
          const base = activePath ? stripExt(activePath) : 'document';
          const stripped = stripNoteBlocksForReading(content);
          const { resolveSrc } = await inlineLocalImagesForExport(stripped.markdown);
          const bodyHtml = renderReadingMarkdown(stripped.markdown, stripped.lineMap, resolveSrc);
          const chosenTheme: AnnotatedHtmlTheme =
            themeOverride ?? (useStudioStore.getState().colorMode === 'dark' ? 'dark' : 'light');
          const html = buildAnnotatedHtml(base, bodyHtml, notes, { theme: chosenTheme });
          const themeLabel =
            chosenTheme === 'dark' ? '暗黑版' : chosenTheme === 'paper' ? '印刷纸张版' : '浅色版';
          const saved = await saveExportOutput(
            `${base}-annotated-${chosenTheme}.html`,
            html,
            'text/html;charset=utf-8',
            'HTML 审稿文档',
            'html'
          );
          if (saved) showToast(`已导出自包含 HTML（${themeLabel}）：${saved}`, 'success');
        } catch (err) {
          showToast(`导出失败：${err instanceof Error ? err.message : String(err)}`, 'error');
        }
      })();
    },
    [activePath, content, inlineLocalImagesForExport, notes, saveExportOutput, showToast]
  );

  const handleExportZip = useCallback(() => {
    void (async () => {
      try {
        const base = activePath ? stripExt(activePath) : 'document';
        const stripped = stripNoteBlocksForReading(content);
        const { resolveSrc, zipAssets } = await inlineLocalImagesForExport(stripped.markdown);
        const bodyHtml = renderReadingMarkdown(stripped.markdown, stripped.lineMap, resolveSrc);
        const chosenTheme: AnnotatedHtmlTheme =
          useStudioStore.getState().colorMode === 'dark' ? 'dark' : 'light';
        const html = buildAnnotatedHtml(base, bodyHtml, notes, { theme: chosenTheme });
        const encoder = new TextEncoder();
        const mdZipPath = activePath ? activePath.replace(/\\/g, '/') : `${base}.md`;
        const zipBytes = buildZip([
          { name: mdZipPath, data: encoder.encode(content) },
          { name: `${base}-annotated.html`, data: encoder.encode(html) },
          ...zipAssets
        ]);
        const saved = await saveExportOutput(
          `${base}-bundle.zip`,
          zipBytes,
          'application/zip',
          '归档压缩包',
          'zip'
        );
        if (saved) showToast(`已导出图文归档包：${saved}`, 'success');
      } catch (err) {
        showToast(`导出失败：${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    })();
  }, [activePath, content, inlineLocalImagesForExport, notes, saveExportOutput, showToast]);

  // 文件树 CRUD 操作
  const handleToggleFavorite = useCallback(
    (relPath: string) => {
      const scopeKey = rootDir ?? '__demo__';
      setFavorites((prev) => {
        const next = prev.includes(relPath)
          ? prev.filter((p) => p !== relPath)
          : [relPath, ...prev];
        saveFavoritePaths(scopeKey, next);
        return next;
      });
    },
    [rootDir]
  );

  const handleCreateFile = useCallback(
    async (relPath: string, ext: 'md' | 'typ') => {
      const title = stripExt(relPath);
      const initialContent =
        ext === 'typ'
          ? `// ${title}\n#set page(paper: "a4")\n= ${title}\n\n在此开始编写 Typst 文档。\n`
          : `# ${title}\n\n在此开始撰写文档正文。\n`;
      try {
        await docAdapter.createFile(rootDir, relPath, initialContent);
        const nextTree = await docAdapter.listTree(rootDir);
        setTree(nextTree);
        await openDocument(rootDir, relPath);
        showToast(`已新建文档 ${relPath}`, 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), 'error');
      }
    },
    [openDocument, rootDir, showToast]
  );

  const handleRenameFile = useCallback(
    async (oldRelPath: string, newRelPath: string) => {
      try {
        const nextRel = await docAdapter.renameFile(rootDir, oldRelPath, newRelPath);
        const nextTree = await docAdapter.listTree(rootDir);
        setTree(nextTree);
        if (activePath === oldRelPath) {
          setActivePath(nextRel);
        }
        if (favorites.includes(oldRelPath)) {
          const scopeKey = rootDir ?? '__demo__';
          const nextFav = favorites.map((p) => (p === oldRelPath ? nextRel : p));
          setFavorites(nextFav);
          saveFavoritePaths(scopeKey, nextFav);
        }
        showToast(`已重命名为 ${nextRel}`, 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), 'error');
      }
    },
    [activePath, favorites, rootDir, showToast]
  );

  const handleDeleteFile = useCallback(
    async (relPath: string) => {
      try {
        await docAdapter.deleteFile(rootDir, relPath);
        const nextTree = await docAdapter.listTree(rootDir);
        setTree(nextTree);
        if (activePath === relPath) {
          const fallback = findFirstDocPath(nextTree);
          if (fallback) {
            await openDocument(rootDir, fallback);
          } else {
            setActivePath(null);
            setContent('');
            setSavedContent('');
            setBaseMtimeMs(null);
          }
        }
        showToast(`已删除文档 ${relPath}`, 'info');
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), 'error');
      }
    },
    [activePath, openDocument, rootDir, showToast]
  );

  // 目录绑定操作
  const handleSelectRootDir = useCallback(async () => {
    const picked = await docAdapter.selectRootDir();
    if (picked) {
      await loadWorkspaceRoot(picked);
      showToast('已切换本地文档目录', 'success');
    }
  }, [loadWorkspaceRoot, showToast]);

  const handleRemoveRecentRoot = useCallback(
    async (dirPath: string) => {
      const next = await docAdapter.removeRecentRoot(dirPath);
      setRecentRoots(next);
    },
    []
  );

  const handleOpenExplorer = useCallback(async () => {
    if (!rootDir) return;
    try {
      await docAdapter.openInExplorer(rootDir);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), 'error');
    }
  }, [rootDir, showToast]);

  const handleResetDemo = useCallback(async () => {
    docAdapter.resetDemoVault();
    await loadWorkspaceRoot(null);
    showToast('已重置内置示范文档库', 'success');
  }, [loadWorkspaceRoot, showToast]);

  // 粘贴/上传图片资产
  const handleSaveAsset = useCallback(
    async (filename: string, base64Data: string) => {
      const res = await docAdapter.saveAsset(rootDir, filename, base64Data);
      showToast(rootDir ? `图片已保存至 ${res.assetPath}` : '图片已内联插入示范文档', 'success');
      return { assetPath: res.assetPath, previewUrl: res.previewUrl };
    },
    [rootDir, showToast]
  );

  // Git 历史抽屉操作
  const handleGitCommit = useCallback(
    async (message: string) => {
      try {
        if (dirty && activePath) {
          await handleSave(false);
        }
        const res = await docAdapter.gitCommit(rootDir, message);
        showToast(res.message, res.ok ? 'success' : 'error');
        await refreshGitInfo(rootDir, activePath);
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), 'error');
      }
    },
    [activePath, dirty, handleSave, refreshGitInfo, rootDir, showToast]
  );

  const handleGitRestore = useCallback(
    async (commitHash: string) => {
      if (!activePath) return;
      try {
        const restored = await docAdapter.gitRestoreFile(rootDir, activePath, commitHash);
        setContent(restored.content);
        setSavedContent(restored.content);
        setBaseMtimeMs(restored.mtimeMs);
        setConflictState(null);
        showToast(`已将 ${activePath} 恢复至版本 ${commitHash.slice(0, 7)}`, 'success');
        await refreshGitInfo(rootDir, activePath);
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), 'error');
      }
    },
    [activePath, refreshGitInfo, rootDir, showToast]
  );

  const handleAnchorsReady = useCallback(
    (snapshot: ReadingAnchorSnapshot) => {
      anchorsRef.current = snapshot;
      setQuoteFoundByNoteId(snapshot.quoteFoundByNoteId);
      scheduleRedrawLines();
    },
    [scheduleRedrawLines]
  );

  return (
    <div className="ws-doc h-full w-full flex flex-col overflow-hidden relative">
      {/* 顶栏（h-12） */}
      <DocTopBar
        rootDir={rootDir}
        recentRoots={recentRoots}
        isDesktop={isDesktop}
        isTypstFile={isTypstFile}
        viewMode={viewMode}
        onChangeViewMode={handleChangeViewModeSafe}
        dirty={dirty}
        saving={saving}
        noteCount={notes.length}
        sidebarOpen={sidebarOpen}
        outlineOpen={outlineOpen}
        notesPanelOpen={notesPanelOpen}
        wideWidth={wideWidth}
        gitDrawerOpen={gitDrawerOpen}
        findOpen={findOpen}
        gitStatus={gitStatus}
        onToggleSidebar={() => setSidebarOpen((p) => !p)}
        onToggleOutline={() => setOutlineOpen((p) => !p)}
        onToggleNotesPanel={() => updateUiPrefs({ notesPanelOpen: !notesPanelOpen })}
        onToggleWideWidth={() => updateUiPrefs({ wideWidth: !wideWidth })}
        onToggleGitDrawer={() => {
          setGitDrawerOpen((prev) => {
            const next = !prev;
            if (next) void refreshGitInfo(rootDir, activePath);
            return next;
          });
        }}
        onToggleFind={() => setFindOpen((p) => !p)}
        onOpenGuide={() => setGuideOpen(true)}
        onOpenPreferences={() => setPreferencesOpen(true)}
        onSave={() => void handleSave(false, false)}
        onSelectRootDir={() => void handleSelectRootDir()}
        onSwitchRootDir={(dir) => void loadWorkspaceRoot(dir)}
        onRemoveRecentRoot={(dir) => void handleRemoveRecentRoot(dir)}
        onOpenExplorer={() => void handleOpenExplorer()}
        onSwitchToDemo={() => void loadWorkspaceRoot(null)}
        onResetDemo={() => void handleResetDemo()}
        onExportPlaceholderMd={handleExportPlaceholderMd}
        onExportHtml={handleExportHtml}
        onExportZip={handleExportZip}
      />

      {/* 四栏主工作区（三侧栏均支持拖拽调宽与双击复位） */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* 第一栏：左侧文档列表 */}
        {sidebarOpen && (
          <>
            <DocFileTree
              width={effectiveSidebarWidth}
              tree={tree}
              activePath={activePath}
              dirtyPath={dirty ? activePath : null}
              favorites={favorites}
              onSelectFile={(relPath) => void handleSelectFileSafe(relPath)}
              onToggleFavorite={handleToggleFavorite}
              onCreateFile={handleCreateFile}
              onRenameFile={handleRenameFile}
              onDeleteFile={handleDeleteFile}
            />
            <div
              role="separator"
              data-testid="doc-sidebar-resizer"
              aria-orientation="vertical"
              aria-label="拖拽调整左侧文档列表宽度"
              onMouseDown={(e) => startPaneResize(e, 'sidebar', effectiveSidebarWidth, 170, 420, 1)}
              onDoubleClick={() => updateUiPrefs({ sidebarWidth: DEFAULT_DOC_UI_PREFS.sidebarWidth })}
              title="拖拽调整文档列表宽度（双击恢复默认 240px）"
              className="w-1.5 -ml-0.5 shrink-0 cursor-col-resize hover:bg-emerald-500/35 active:bg-emerald-500/55 transition-colors z-20"
            />
          </>
        )}

        {/* 第二栏：可折叠 H1–H3 大纲竖条 */}
        {outlineOpen && !isTypstFile && (
          <>
            <DocOutlinePane
              width={effectiveOutlineWidth}
              headings={headings}
              notes={notes}
              activeHeadingLine={activeHeadingLine}
              onJumpToHeading={handleJumpToHeading}
              onClose={() => setOutlineOpen(false)}
            />
            <div
              role="separator"
              data-testid="doc-outline-resizer"
              aria-orientation="vertical"
              aria-label="拖拽调整大纲栏宽度"
              onMouseDown={(e) => startPaneResize(e, 'outline', effectiveOutlineWidth, 150, 340, 1)}
              onDoubleClick={() => updateUiPrefs({ outlineWidth: DEFAULT_DOC_UI_PREFS.outlineWidth })}
              title="拖拽调整大纲栏宽度（双击恢复默认 210px）"
              className="w-1.5 -ml-0.5 shrink-0 cursor-col-resize hover:bg-emerald-500/35 active:bg-emerald-500/55 transition-colors z-20"
            />
          </>
        )}

        {/* 第三栏（正文）+ 第四栏（右侧批注协作栏）+ 跨栏 SVG 贝塞尔连线层 */}
        <div ref={stageRef} className="flex-1 min-w-0 flex overflow-hidden relative">
          {/* 中央文档区（第三栏） */}
          <main className="flex-1 min-w-0 flex flex-col overflow-hidden relative">
            {/* 崩溃保护未落盘草稿恢复横幅 */}
            {pendingCrashDraft && (
              <div
                data-testid="doc-crash-recovery-banner"
                className="px-4 py-2 border-b border-emerald-500/45 bg-emerald-500/12 flex items-center justify-between gap-3 text-xs shrink-0"
              >
                <div className="flex items-center gap-2 min-w-0 text-emerald-600 dark:text-emerald-300">
                  <ShieldAlert className="w-4 h-4 shrink-0 text-emerald-400" />
                  <span className="truncate">
                    检测到上次异常中断前的未落盘草稿（更新于{' '}
                    {new Date(pendingCrashDraft.updatedAt).toLocaleTimeString('zh-CN', { hour12: false })}），是否恢复？
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="doc-crash-recover-btn"
                    onClick={() => {
                      setContent(pendingCrashDraft.content);
                      setPendingCrashDraft(null);
                      showToast('已恢复未落盘草稿，请确认后保存', 'success');
                    }}
                    className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                  >
                    恢复草稿
                  </button>
                  <button
                    type="button"
                    data-testid="doc-crash-discard-btn"
                    onClick={() => {
                      if (activePath) clearDocCrashDraft(rootDir, activePath);
                      setPendingCrashDraft(null);
                      showToast('已丢弃本地崩溃草稿', 'info');
                    }}
                    className="px-2.5 py-1 rounded-md border border-emerald-500/40 hover:bg-emerald-500/15 font-medium cursor-pointer"
                  >
                    丢弃草稿
                  </button>
                </div>
              </div>
            )}

            {/* 乐观并发冲突非阻塞提示条 */}
            {conflictState && (
              <div className="px-4 py-2 border-b border-amber-500/45 bg-amber-500/12 flex items-center justify-between gap-3 text-xs shrink-0">
                <div className="flex items-center gap-2 min-w-0 text-amber-300">
                  <ShieldAlert className="w-4 h-4 shrink-0 text-amber-400" />
                  <span className="truncate">{conflictState.message}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setContent(conflictState.externalContent);
                      setSavedContent(conflictState.externalContent);
                      setBaseMtimeMs(conflictState.externalMtimeMs);
                      setConflictState(null);
                      showToast('已载入外部最新版本', 'info');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-500 text-slate-950 font-semibold cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>载入外部最新</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSave(true)}
                    className="px-2.5 py-1 rounded-md border border-amber-400/60 text-amber-200 hover:bg-amber-500/20 font-medium cursor-pointer"
                  >
                    保留草稿覆盖
                  </button>
                </div>
              </div>
            )}

            {/* 顶部非遮挡查找替换浮条 */}
            {findOpen && (
              <DocFindBar
                query={findQuery}
                replaceText={replaceText}
                caseSensitive={findCaseSensitive}
                matchCount={findMatches.length}
                currentMatchIndex={
                  findMatches.length > 0
                    ? ((currentFindIndex % findMatches.length) + findMatches.length) % findMatches.length
                    : 0
                }
                onChangeQuery={(q) => {
                  setFindQuery(q);
                  setCurrentFindIndex(0);
                }}
                onChangeReplaceText={setReplaceText}
                onToggleCaseSensitive={() => setFindCaseSensitive((p) => !p)}
                onPrev={() => setCurrentFindIndex((i) => i - 1)}
                onNext={() => setCurrentFindIndex((i) => i + 1)}
                onReplaceCurrent={handleReplaceCurrent}
                onReplaceAll={handleReplaceAll}
                onClose={() => setFindOpen(false)}
              />
            )}

            {/* 主体文档视图切换 */}
            {!activePath ? (
              <div className="flex-1 flex items-center justify-center p-8 text-xs opacity-65">
                请从左侧文件树选择文档，或点击「新建」创建第一篇 Markdown / Typst 文档。
              </div>
            ) : isTypstFile ? (
              <DocTypstView
                relPath={activePath}
                content={content}
                compiling={typstCompiling}
                result={typstResult}
                onChange={setContent}
                onCompile={() => void handleCompileTypst(rootDir, activePath)}
              />
            ) : viewMode === 'reading' ? (
              <DocReadingView
                markdown={content}
                notes={notes}
                activeNoteId={activeNoteId}
                hoveredNoteId={hoveredNoteId}
                showBodyIndexBadges={showSidebarNumbers && showBodyNumbers}
                wideWidth={wideWidth}
                resolveImageSrc={resolveImageSrc}
                findQuery={findOpen ? findQuery : ''}
                findCaseSensitive={findCaseSensitive}
                currentFindIndex={currentFindIndex}
                scrollContainerRef={readingScrollRef}
                onSelectNote={handleSelectNoteFromBody}
                onHoverNote={setHoveredNoteId}
                onAnchorsReady={handleAnchorsReady}
                onActiveHeadingChange={setActiveHeadingLine}
                onScrollLayout={scheduleRedrawLines}
                onToggleTaskCheckbox={handleToggleTaskCheckbox}
                onCreateSelectionNote={handleCreateSelectionNote}
              />
            ) : viewMode === 'rich' ? (
              <DocRichEditor
                markdown={content}
                notes={notes}
                wideWidth={wideWidth}
                resolveImageSrc={resolveImageSrc}
                scrollContainerRef={richScrollRef}
                onChange={setContent}
                onSaveAsset={handleSaveAsset}
                onCreateNoteAtCursor={(kind, text, quote) =>
                  handleCreateStandaloneNote(kind, text, quote)
                }
                onFocusNoteInPanel={handleSelectNoteFromBody}
                onMoveNoteBlock={handleMoveNote}
                onDeleteNoteBlock={handleDeleteNote}
                onScrollLayout={scheduleRedrawLines}
                onNotify={showToast}
              />
            ) : (
              <DocSourceEditor
                value={content}
                onChange={setContent}
                highlightRange={findOpen ? currentFindRange : null}
                jumpToLine={sourceJumpLine}
              />
            )}

            {/* 批注栏收起时的右下角悬浮恢复胶囊（还原 KOKA-MKEditor §4.6） */}
            {!isTypstFile && !notesPanelOpen && (
              <button
                type="button"
                data-testid="doc-show-notes-fab"
                onClick={() => updateUiPrefs({ notesPanelOpen: true })}
                className="absolute bottom-5 right-5 z-30 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border shadow-xl text-xs font-semibold backdrop-blur cursor-pointer hover:brightness-110 transition-all"
                style={{
                  backgroundColor: 'var(--koka-bg-elevated)',
                  borderColor: 'var(--koka-accent)',
                  color: 'var(--koka-accent-text)'
                }}
                title="展开右侧批注协作栏"
              >
                <MessageSquareText className="w-3.5 h-3.5" />
                <span>显示批注 {notes.length}</span>
              </button>
            )}
          </main>

          {/* 第四栏：右侧批注协作栏（可拖拽 260–560px，双击复位） */}
          {!isTypstFile && notesPanelOpen && (
            <>
              <div
                role="separator"
                data-testid="doc-notes-resizer"
                aria-orientation="vertical"
                aria-label="拖拽调整右侧批注协作栏宽度"
                onMouseDown={(e) => startPaneResize(e, 'notes', effectiveNotesWidth, 260, 560, -1)}
                onDoubleClick={() => updateUiPrefs({ notesWidth: DEFAULT_DOC_UI_PREFS.notesWidth })}
                title="拖拽调整右侧批注栏宽度（双击恢复默认 340px）"
                className="w-1.5 -mr-0.5 shrink-0 cursor-col-resize hover:bg-emerald-500/35 active:bg-emerald-500/55 transition-colors z-20"
              />
              <DocNotesPanel
                width={effectiveNotesWidth}
                docTitle={activePath ? stripExt(activePath) : '未命名文档'}
              markdown={content}
              notes={notes}
              headings={headings}
              activeNoteId={activeNoteId}
              hoveredNoteId={hoveredNoteId}
              lineMode={lineMode}
              groupMode={groupMode}
              showSidebarNumbers={showSidebarNumbers}
              showBodyNumbers={showBodyNumbers}
              quoteFoundByNoteId={quoteFoundByNoteId}
              panelScrollRef={notesPanelScrollRef}
              onCycleLineMode={() => updateUiPrefs({ lineMode: nextLineDisplayMode(lineMode) })}
              onChangeGroupMode={(nextMode) => updateUiPrefs({ groupMode: nextMode })}
              onToggleSidebarNumbers={() =>
                updateUiPrefs({
                  showSidebarNumbers: !showSidebarNumbers,
                  showBodyNumbers: showSidebarNumbers ? false : showBodyNumbers
                })
              }
              onToggleBodyNumbers={() => updateUiPrefs({ showBodyNumbers: !showBodyNumbers })}
              onSelectNote={setActiveNoteId}
              onHoverNote={setHoveredNoteId}
              onJumpToQuote={handleJumpToQuote}
              onCreateStandaloneNote={(kind, text) => handleCreateStandaloneNote(kind, text)}
              onUpdateNote={handleUpdateNote}
              onDeleteNote={handleDeleteNote}
              onMoveNote={handleMoveNote}
              onAppendReply={handleAppendReply}
              onReplyAndReplace={handleReplyAndReplace}
              onToggleReplyAccepted={handleToggleReplyAccepted}
              onReplaceQuote={handleReplaceQuote}
              onApplyAiSuggestion={handleApplyAiSuggestion}
              onApplyAllAiSuggestions={handleApplyAllAiSuggestions}
              onNotify={showToast}
              onScrollLayout={scheduleRedrawLines}
            />
            </>
          )}

          {/* SVG 实时原文贝塞尔连线层（覆盖中央正文与右侧批注栏之间） */}
          <svg
            ref={svgRef}
            data-testid="doc-note-lines-svg"
            aria-hidden="true"
            className="koka-note-svg pointer-events-none absolute inset-0 z-20 overflow-visible"
          />
        </div>
      </div>

      {/* Git 历史侧滑抽屉 */}
      {gitDrawerOpen && (
        <DocGitDrawer
          activePath={activePath}
          status={gitStatus}
          commits={gitCommits}
          loading={gitLoading}
          onRefresh={() => void refreshGitInfo(rootDir, activePath)}
          onCommit={handleGitCommit}
          onRestoreFile={handleGitRestore}
          onClose={() => setGitDrawerOpen(false)}
        />
      )}

      {/* 底部实时字数与协作状态栏 */}
      <DocStatusBar
        activePath={activePath}
        stats={wordStats}
        noteCount={notes.length}
        dirty={dirty}
        saving={saving}
        lastSavedAt={lastSavedAt}
        watching={watching}
        isDemoMode={!rootDir}
        gitStatus={gitStatus}
        onOpenWordStats={() => setWordStatsOpen(true)}
      />

      {/* 独立字数统计浮窗（还原 KOKA-MKEditor §3.2 统计口径） */}
      {wordStatsOpen && (
        <div
          data-testid="doc-word-stats-modal"
          className="fixed inset-0 z-[95] bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setWordStatsOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border shadow-2xl p-4 space-y-3 text-xs"
            style={{
              backgroundColor: 'var(--koka-bg-surface)',
              borderColor: 'var(--koka-border-strong)',
              color: 'var(--koka-text-main)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-sm">字数统计明细</div>
              <button
                type="button"
                onClick={() => setWordStatsOpen(false)}
                aria-label="关闭字数统计"
                className="p-1 rounded-lg hover:bg-slate-500/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[
                { label: '总字数（中+英词）', value: wordStats.totalWords },
                { label: '中文字符（不含标点）', value: wordStats.chineseChars },
                { label: '英文单词', value: wordStats.englishWords },
                { label: '总行数', value: wordStats.lines },
                { label: '全部字符（含标记）', value: wordStats.characters },
                { label: '批注条数', value: notes.length }
              ].map((row) => (
                <div
                  key={row.label}
                  className="p-2.5 rounded-xl border"
                  style={{
                    backgroundColor: 'var(--koka-bg-canvas)',
                    borderColor: 'var(--koka-border)'
                  }}
                >
                  <div className="text-[10.5px]" style={{ color: 'var(--koka-text-muted)' }}>
                    {row.label}
                  </div>
                  <div className="text-base font-bold font-mono mt-0.5">{row.value.toLocaleString()}</div>
                </div>
              ))}
            </div>

            <p className="text-[11px] leading-relaxed" style={{ color: 'var(--koka-text-muted)' }}>
              统计口径已自动剥离顶部 YAML Frontmatter、链接 URL 与图片地址，编辑态与阅读态数字严格一致。
            </p>
          </div>
        </div>
      )}

      {/* 文档批注专属局部偏好弹窗（与 KOKAStudio 主设置分离） */}
      <DocPreferencesModal
        open={preferencesOpen}
        rootDir={rootDir}
        prefs={{
          autoSaveEnabled,
          lineMode,
          groupMode,
          showSidebarNumbers,
          showBodyNumbers,
          wideWidth,
          sidebarWidth: uiPrefs.sidebarWidth,
          outlineWidth: uiPrefs.outlineWidth,
          notesWidth: uiPrefs.notesWidth
        }}
        onUpdatePrefs={(patch) => updateUiPrefs(patch)}
        onResetPaneWidths={() => {
          updateUiPrefs({
            sidebarWidth: DEFAULT_DOC_UI_PREFS.sidebarWidth,
            outlineWidth: DEFAULT_DOC_UI_PREFS.outlineWidth,
            notesWidth: DEFAULT_DOC_UI_PREFS.notesWidth
          });
          showToast('已恢复三侧栏默认宽度', 'info');
        }}
        onOpenGuide={() => setGuideOpen(true)}
        onResetDemo={() => void handleResetDemo()}
        onClose={() => setPreferencesOpen(false)}
      />

      {/* 文档批注使用指南与随包全功能示例引导 */}
      <WorkspaceGuideModal
        workspaceId="doc"
        open={guideOpen}
        loadingDemo={loadingExample}
        onClose={() => setGuideOpen(false)}
        onLoadDemo={() => {
          if (!isDesktop) {
            setGuideOpen(false);
            if (rootDir) {
              void loadWorkspaceRoot(null, '00-使用指南.md');
            } else {
              void handleResetDemo();
            }
            return;
          }
          setLoadingExample(true);
          void invoke<{ path: string; copied: boolean }>('core_install_bundled_example', {
            workspaceId: 'doc',
            forceReset: false
          })
            .then(async (res) => {
              await loadWorkspaceRoot(res.path, '00-全功能交互手册.md');
              setGuideOpen(false);
              showToast(
                res.copied
                  ? `已从随包示例安装并打开：${res.path}`
                  : `已打开本地全功能示例目录：${res.path}`,
                'success'
              );
            })
            .catch(() => {
              setGuideOpen(false);
              void loadWorkspaceRoot(null, '00-使用指南.md');
            })
            .finally(() => setLoadingExample(false));
        }}
        onResetDemo={
          isDesktop
            ? () => {
                setLoadingExample(true);
                void invoke<{ path: string }>('core_install_bundled_example', {
                  workspaceId: 'doc',
                  forceReset: true
                })
                  .then(async (res) => {
                    await loadWorkspaceRoot(res.path, '00-全功能交互手册.md');
                    setGuideOpen(false);
                    showToast(`已重置为随包全新全功能示例：${res.path}`, 'success');
                  })
                  .catch((err) => {
                    showToast(
                      `重置随包示例失败：${err instanceof Error ? err.message : String(err)}`,
                      'error'
                    );
                  })
                  .finally(() => setLoadingExample(false));
              }
            : undefined
        }
      />

      {/* 非阻塞轻量操作提示 */}
      {toast && (
        <div
          key={toast.id}
          className="absolute bottom-10 right-4 z-50 inline-flex items-center gap-2 px-3 py-2 rounded-xl border shadow-2xl text-xs font-medium backdrop-blur"
          style={{
            backgroundColor: 'var(--koka-bg-elevated)',
            borderColor:
              toast.tone === 'error'
                ? 'rgba(244, 63, 94, 0.6)'
                : toast.tone === 'success'
                  ? 'rgba(16, 185, 129, 0.55)'
                  : 'var(--koka-border-strong)',
            color: 'var(--koka-text-main)'
          }}
        >
          {toast.tone === 'error' ? (
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          ) : toast.tone === 'success' ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          ) : (
            <Info className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--koka-accent-text)' }} />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
};

export default DocWorkspace;
