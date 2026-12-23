import React, { useState } from 'react';
import { GitBranch, GitCommit, History, RefreshCw, RotateCcw, X } from 'lucide-react';
import type { DocGitCommit, DocGitStatus } from '../adapters/docAdapter';

interface DocGitDrawerProps {
  activePath: string | null;
  status: DocGitStatus | null;
  commits: DocGitCommit[];
  loading: boolean;
  onRefresh: () => void;
  onCommit: (message: string) => Promise<void>;
  onRestoreFile: (commitHash: string) => Promise<void>;
  onClose: () => void;
}

export const DocGitDrawer: React.FC<DocGitDrawerProps> = ({
  activePath,
  status,
  commits,
  loading,
  onRefresh,
  onCommit,
  onRestoreFile,
  onClose
}) => {
  const [commitMessage, setCommitMessage] = useState('');
  const [committing, setCommitting] = useState(false);
  const [confirmHash, setConfirmHash] = useState<string | null>(null);

  const handleCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commitMessage.trim() || committing) return;
    setCommitting(true);
    try {
      await onCommit(commitMessage.trim());
      setCommitMessage('');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div
      className="absolute top-12 right-0 bottom-7 w-80 max-w-full border-l shadow-2xl z-40 flex flex-col"
      style={{
        backgroundColor: 'var(--koka-bg-surface)',
        borderColor: 'var(--koka-border-strong)',
        color: 'var(--koka-text-main)'
      }}
    >
      {/* 标题头 */}
      <div
        className="px-3.5 py-2.5 border-b flex items-center justify-between shrink-0"
        style={{ borderColor: 'var(--koka-border)' }}
      >
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <History className="w-3.5 h-3.5" style={{ color: 'var(--koka-accent-text)' }} />
          <span>Git 版本历史</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onRefresh}
            className="p-1 rounded hover:bg-slate-500/15 opacity-75 hover:opacity-100 cursor-pointer"
            title="刷新 Git 状态"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-500/15 opacity-75 hover:opacity-100 cursor-pointer"
            title="关闭历史面板"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 状态与快捷提交区 */}
      <div
        className="p-3 border-b space-y-2.5 shrink-0 text-xs"
        style={{ borderColor: 'var(--koka-border)' }}
      >
        {!status?.isRepo ? (
          <div className="text-[11px] opacity-75 leading-relaxed">
            当前目录尚未初始化 Git 仓库。绑定带 `.git` 的文档目录后可查看提交历史与单文件回滚。
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 font-mono font-semibold">
                <GitBranch className="w-3.5 h-3.5 text-emerald-400" />
                <span>{status.branch || 'main'}</span>
              </span>
              <span className="text-[11px]" style={{ color: 'var(--koka-text-muted)' }}>
                {status.changedCount > 0 ? `${status.changedCount} 项待提交变更` : '工作区干净'}
              </span>
            </div>

            {status.changedFiles.length > 0 && (
              <div
                className="max-h-24 overflow-y-auto rounded-lg border p-1.5 space-y-0.5 text-[11px] font-mono"
                style={{
                  backgroundColor: 'var(--koka-bg-muted)',
                  borderColor: 'var(--koka-border)'
                }}
              >
                {status.changedFiles.map((f) => (
                  <div key={`${f.status}-${f.path}`} className="flex items-center gap-1.5 truncate">
                    <span className="text-amber-400 font-bold w-4 text-center shrink-0">{f.status}</span>
                    <span className="truncate">{f.path}</span>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={(e) => void handleCommit(e)} className="flex items-center gap-1.5">
              <input
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                placeholder="输入提交说明…"
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border bg-transparent text-xs focus:outline-none"
                style={{ borderColor: 'var(--koka-border-strong)' }}
              />
              <button
                type="submit"
                disabled={!commitMessage.trim() || committing}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-40 shrink-0"
                style={{ backgroundColor: 'var(--koka-accent)' }}
              >
                提交
              </button>
            </form>
          </>
        )}
      </div>

      {/* 提交历史列表 */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
        <div className="text-[11px] font-semibold opacity-65">最近提交记录</div>
        {commits.length === 0 ? (
          <div className="py-8 text-center opacity-55">暂无提交记录</div>
        ) : (
          commits.map((commit) => {
            const isConfirming = confirmHash === commit.hash;
            return (
              <div
                key={commit.hash}
                className="p-2.5 rounded-xl border space-y-1.5"
                style={{
                  backgroundColor: 'var(--koka-bg-elevated)',
                  borderColor: 'var(--koka-border)'
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-medium leading-snug break-words">{commit.message}</div>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-500/15 shrink-0">
                    {commit.shortHash}
                  </span>
                </div>
                <div
                  className="flex items-center justify-between text-[10.5px]"
                  style={{ color: 'var(--koka-text-muted)' }}
                >
                  <span className="inline-flex items-center gap-1 truncate">
                    <GitCommit className="w-3 h-3 shrink-0" />
                    <span className="truncate">{commit.author || '本地'}</span>
                  </span>
                  <span className="shrink-0">{commit.date}</span>
                </div>

                {activePath &&
                  (!isConfirming ? (
                    <button
                      type="button"
                      onClick={() => setConfirmHash(commit.hash)}
                      className="inline-flex items-center gap-1 text-[11px] opacity-75 hover:opacity-100 cursor-pointer pt-0.5"
                      style={{ color: 'var(--koka-accent-text)' }}
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>恢复当前文档到此版本</span>
                    </button>
                  ) : (
                    <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-amber-400">
                      <span>确认覆盖当前文档？</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmHash(null);
                            void onRestoreFile(commit.hash);
                          }}
                          className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-semibold cursor-pointer"
                        >
                          恢复
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmHash(null)}
                          className="px-1.5 py-0.5 rounded opacity-80 hover:opacity-100 cursor-pointer text-slate-300"
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
