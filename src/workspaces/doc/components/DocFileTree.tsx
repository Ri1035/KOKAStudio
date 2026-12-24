import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  FileCode2,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  Pencil,
  Search,
  Star,
  Trash2,
  X
} from 'lucide-react';
import type { DocTreeNode } from '../adapters/docAdapter';

interface DocFileTreeProps {
  width?: number;
  tree: DocTreeNode[];
  activePath: string | null;
  dirtyPath: string | null;
  favorites: string[];
  onSelectFile: (relPath: string) => void;
  onToggleFavorite: (relPath: string) => void;
  onCreateFile: (relPath: string, ext: 'md' | 'typ') => Promise<void>;
  onRenameFile: (oldRelPath: string, newRelPath: string) => Promise<void>;
  onDeleteFile: (relPath: string) => Promise<void>;
}

function flattenFiles(nodes: DocTreeNode[]): DocTreeNode[] {
  const out: DocTreeNode[] = [];
  for (const n of nodes) {
    if (n.isDir) {
      if (n.children) out.push(...flattenFiles(n.children));
    } else {
      out.push(n);
    }
  }
  return out;
}

function filterTree(nodes: DocTreeNode[], query: string): DocTreeNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;
  const out: DocTreeNode[] = [];
  for (const node of nodes) {
    if (node.isDir) {
      const children = filterTree(node.children ?? [], q);
      if (children.length > 0 || node.name.toLowerCase().includes(q)) {
        out.push({ ...node, children });
      }
    } else if (node.name.toLowerCase().includes(q) || node.relPath.toLowerCase().includes(q)) {
      out.push(node);
    }
  }
  return out;
}

export const DocFileTree: React.FC<DocFileTreeProps> = ({
  width = 240,
  tree,
  activePath,
  dirtyPath,
  favorites,
  onSelectFile,
  onToggleFavorite,
  onCreateFile,
  onRenameFile,
  onDeleteFile
}) => {
  const [filterText, setFilterText] = useState('');
  const [collapsedDirs, setCollapsedDirs] = useState<Record<string, boolean>>({});
  const [creating, setCreating] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [newFileExt, setNewFileExt] = useState<'md' | 'typ'>('md');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const allFiles = useMemo(() => flattenFiles(tree), [tree]);
  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);
  const favoriteNodes = useMemo(
    () => allFiles.filter((f) => favoriteSet.has(f.relPath)),
    [allFiles, favoriteSet]
  );
  const filteredTree = useMemo(() => filterTree(tree, filterText), [tree, filterText]);

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = newFileName.trim();
    if (!raw || busy) return;
    const hasExt = /\.(md|markdown|typ)$/i.test(raw);
    const finalName = hasExt ? raw : `${raw}.${newFileExt}`;
    const ext: 'md' | 'typ' = /\.typ$/i.test(finalName) ? 'typ' : 'md';
    setBusy(true);
    try {
      await onCreateFile(finalName, ext);
      setCreating(false);
      setNewFileName('');
    } finally {
      setBusy(false);
    }
  };

  const handleStartRename = (node: DocTreeNode) => {
    setConfirmDeletePath(null);
    setRenamingPath(node.relPath);
    setRenameValue(node.name);
  };

  const handleConfirmRename = async (oldRelPath: string) => {
    const trimmed = renameValue.trim();
    if (!trimmed || busy) {
      setRenamingPath(null);
      return;
    }
    const dirPart = oldRelPath.includes('/') ? oldRelPath.slice(0, oldRelPath.lastIndexOf('/') + 1) : '';
    const nextRel = `${dirPart}${trimmed}`;
    if (nextRel === oldRelPath) {
      setRenamingPath(null);
      return;
    }
    setBusy(true);
    try {
      await onRenameFile(oldRelPath, nextRel);
      setRenamingPath(null);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async (relPath: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await onDeleteFile(relPath);
      setConfirmDeletePath(null);
    } finally {
      setBusy(false);
    }
  };

  const renderFileRow = (node: DocTreeNode, depth: number, keyPrefix: string) => {
    const isActive = activePath === node.relPath;
    const isDirty = dirtyPath === node.relPath;
    const isFav = favoriteSet.has(node.relPath);
    const isTypst = node.ext === 'typ';
    const isRenaming = renamingPath === node.relPath;
    const isDeleting = confirmDeletePath === node.relPath;

    if (isRenaming) {
      return (
        <div
          key={`${keyPrefix}-${node.relPath}`}
          className="px-2 py-1 flex items-center gap-1"
          style={{ paddingLeft: `${8 + depth * 14}px` }}
        >
          <input
            type="text"
            autoFocus
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleConfirmRename(node.relPath);
              if (e.key === 'Escape') setRenamingPath(null);
            }}
            className="flex-1 min-w-0 px-1.5 py-0.5 rounded border text-xs bg-transparent focus:outline-none"
            style={{ borderColor: 'var(--koka-accent)' }}
          />
          <button
            type="button"
            onClick={() => void handleConfirmRename(node.relPath)}
            className="p-1 rounded hover:bg-emerald-500/20 text-emerald-400 cursor-pointer"
            title="确认重命名"
          >
            <Check className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => setRenamingPath(null)}
            className="p-1 rounded hover:bg-slate-500/20 opacity-75 cursor-pointer"
            title="取消"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      );
    }

    if (isDeleting) {
      return (
        <div
          key={`${keyPrefix}-${node.relPath}`}
          className="mx-1.5 my-0.5 px-2 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 flex items-center justify-between gap-1 text-[11px]"
        >
          <span className="truncate text-rose-400 font-medium">删除 {node.name}？</span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void handleConfirmDelete(node.relPath)}
              className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-semibold cursor-pointer hover:bg-rose-500"
            >
              删除
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeletePath(null)}
              className="px-1.5 py-0.5 rounded hover:bg-slate-500/20 opacity-80 cursor-pointer"
            >
              取消
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        key={`${keyPrefix}-${node.relPath}`}
        className={`group flex items-center gap-1.5 mx-1.5 px-2 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
          isActive ? 'font-semibold' : 'hover:bg-slate-500/10'
        }`}
        style={{
          paddingLeft: `${8 + depth * 14}px`,
          backgroundColor: isActive ? 'var(--koka-accent-soft)' : undefined,
          color: isActive ? 'var(--koka-accent-text)' : 'var(--koka-text-main)'
        }}
        onClick={() => onSelectFile(node.relPath)}
        title={node.relPath}
      >
        {isTypst ? (
          <FileCode2 className="w-3.5 h-3.5 shrink-0 text-cyan-400" />
        ) : (
          <FileText className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
        )}
        <span className="truncate flex-1">{node.name}</span>
        {isDirty && (
          <span
            className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0"
            title="有未保存修改"
          />
        )}
        <div
          className="hidden group-hover:flex items-center gap-0.5 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onToggleFavorite(node.relPath)}
            className={`p-0.5 rounded hover:bg-slate-500/20 cursor-pointer ${
              isFav ? 'text-amber-400' : 'opacity-65 hover:opacity-100'
            }`}
            title={isFav ? '取消收藏' : '星标收藏'}
          >
            <Star className="w-3 h-3" fill={isFav ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            onClick={() => handleStartRename(node)}
            className="p-0.5 rounded hover:bg-slate-500/20 opacity-65 hover:opacity-100 cursor-pointer"
            title="重命名"
          >
            <Pencil className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => {
              setRenamingPath(null);
              setConfirmDeletePath(node.relPath);
            }}
            className="p-0.5 rounded hover:bg-rose-500/20 hover:text-rose-400 opacity-65 hover:opacity-100 cursor-pointer"
            title="删除文档"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  };

  const renderNodes = (nodes: DocTreeNode[], depth = 0): React.ReactNode =>
    nodes.map((node) => {
      if (!node.isDir) {
        return renderFileRow(node, depth, 'tree');
      }
      const collapsed = Boolean(collapsedDirs[node.relPath]);
      return (
        <div key={`dir-${node.relPath}`}>
          <button
            type="button"
            onClick={() =>
              setCollapsedDirs((prev) => ({ ...prev, [node.relPath]: !prev[node.relPath] }))
            }
            className="w-full flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium hover:bg-slate-500/10 rounded-lg cursor-pointer text-left"
            style={{
              paddingLeft: `${10 + depth * 14}px`,
              color: 'var(--koka-text-muted)'
            }}
          >
            {collapsed ? (
              <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-70" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
            )}
            {collapsed ? (
              <Folder className="w-3.5 h-3.5 shrink-0 text-amber-400/80" />
            ) : (
              <FolderOpen className="w-3.5 h-3.5 shrink-0 text-amber-400" />
            )}
            <span className="truncate">{node.name}</span>
          </button>
          {!collapsed && node.children && <div>{renderNodes(node.children, depth + 1)}</div>}
        </div>
      );
    });

  return (
    <aside
      data-testid="doc-file-tree"
      className="shrink-0 border-r flex flex-col min-h-0 select-none"
      style={{
        width,
        backgroundColor: 'var(--koka-bg-surface)',
        borderColor: 'var(--koka-border)'
      }}
    >
      {/* 头部：标题 + 新建按钮 */}
      <div
        className="px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0"
        style={{ borderColor: 'var(--koka-border)' }}
      >
        <span className="text-[11px] font-bold tracking-wide uppercase opacity-75">
          文档文件树
        </span>
        <button
          type="button"
          onClick={() => {
            setCreating((prev) => !prev);
            setNewFileName('');
          }}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium hover:brightness-110 cursor-pointer"
          style={{
            backgroundColor: 'var(--koka-bg-elevated)',
            borderColor: 'var(--koka-border-strong)',
            color: 'var(--koka-text-main)'
          }}
          title="新建 Markdown 或 Typst 文档"
        >
          <FilePlus className="w-3 h-3" />
          <span>新建</span>
        </button>
      </div>

      {/* 行内新建文档面板 */}
      {creating && (
        <form
          onSubmit={(e) => void handleSubmitCreate(e)}
          className="p-2 border-b space-y-1.5 shrink-0"
          style={{
            backgroundColor: 'var(--koka-bg-elevated)',
            borderColor: 'var(--koka-border)'
          }}
        >
          <div className="flex items-center gap-1">
            <input
              type="text"
              autoFocus
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setCreating(false);
              }}
              placeholder="输入文件名（如 审稿记录）"
              className="flex-1 min-w-0 px-2 py-1 rounded-md border text-xs bg-transparent focus:outline-none"
              style={{ borderColor: 'var(--koka-border-strong)' }}
            />
            <select
              value={newFileExt}
              onChange={(e) => setNewFileExt(e.target.value as 'md' | 'typ')}
              className="px-1.5 py-1 rounded-md border text-[11px] bg-transparent cursor-pointer"
              style={{
                borderColor: 'var(--koka-border-strong)',
                backgroundColor: 'var(--koka-bg-surface)'
              }}
            >
              <option value="md">.md</option>
              <option value="typ">.typ</option>
            </select>
          </div>
          <div className="flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="px-2 py-0.5 rounded text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!newFileName.trim() || busy}
              className="px-2.5 py-0.5 rounded text-[11px] font-semibold text-white cursor-pointer disabled:opacity-40"
              style={{ backgroundColor: 'var(--koka-accent)' }}
            >
              创建
            </button>
          </div>
        </form>
      )}

      {/* 过滤搜索框 */}
      <div className="p-2 shrink-0">
        <div
          className="flex items-center gap-1.5 px-2 py-1 rounded-lg border text-xs"
          style={{
            backgroundColor: 'var(--koka-bg-muted)',
            borderColor: 'var(--koka-border)'
          }}
        >
          <Search className="w-3.5 h-3.5 opacity-55 shrink-0" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="过滤文件名…"
            className="flex-1 min-w-0 bg-transparent focus:outline-none text-xs"
          />
          {filterText && (
            <button
              type="button"
              onClick={() => setFilterText('')}
              className="opacity-60 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* 文件列表滚动体 */}
      <div className="flex-1 overflow-y-auto pb-3 space-y-2">
        {/* 星标收藏分组 */}
        {favoriteNodes.length > 0 && !filterText.trim() && (
          <div>
            <div className="px-3 py-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider opacity-65">
              <Star className="w-3 h-3 text-amber-400" fill="currentColor" />
              <span>星标收藏 ({favoriteNodes.length})</span>
            </div>
            <div className="space-y-0.5">
              {favoriteNodes.map((node) => renderFileRow(node, 0, 'fav'))}
            </div>
            <div
              className="mx-3 mt-2 border-t"
              style={{ borderColor: 'var(--koka-border)' }}
            />
          </div>
        )}

        {/* 全部文档树 */}
        <div className="space-y-0.5">
          {filteredTree.length > 0 ? (
            renderNodes(filteredTree, 0)
          ) : (
            <div className="px-4 py-8 text-center text-xs opacity-55">
              {filterText ? '未找到匹配文档' : '目录内暂无 .md / .typ 文档'}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
