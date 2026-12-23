import React from 'react';
import { CheckCircle2, Eye, GitBranch, MessageSquareText, Radio } from 'lucide-react';
import type { WordCountStats } from '@studio/shared/editor/wordCount';
import type { DocGitStatus } from '../adapters/docAdapter';

interface DocStatusBarProps {
  activePath: string | null;
  stats: WordCountStats;
  noteCount: number;
  dirty: boolean;
  watching: boolean;
  isDemoMode: boolean;
  gitStatus: DocGitStatus | null;
}

export const DocStatusBar: React.FC<DocStatusBarProps> = ({
  activePath,
  stats,
  noteCount,
  dirty,
  watching,
  isDemoMode,
  gitStatus
}) => {
  return (
    <footer
      className="h-7 shrink-0 px-3 border-t flex items-center justify-between gap-3 text-[11px] select-none"
      style={{
        backgroundColor: 'var(--koka-bg-surface)',
        borderColor: 'var(--koka-border)',
        color: 'var(--koka-text-muted)'
      }}
    >
      <div className="flex items-center gap-3 min-w-0 overflow-hidden">
        {activePath && (
          <span className="font-mono truncate max-w-[180px]" style={{ color: 'var(--koka-text-main)' }}>
            {activePath}
          </span>
        )}
        <span className="truncate whitespace-nowrap">
          中文 <strong className="font-mono">{stats.chineseChars}</strong> 字 · 英文{' '}
          <strong className="font-mono">{stats.englishWords}</strong> 词 · 总计{' '}
          <strong className="font-mono">{stats.totalWords}</strong> · 行数{' '}
          <strong className="font-mono">{stats.lines}</strong>
          <span className="hidden lg:inline">
            {' '}
            · 字符 <strong className="font-mono">{stats.characters}</strong>
          </span>
        </span>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <span className="inline-flex items-center gap-1">
          <MessageSquareText className="w-3 h-3" />
          <span>批注 {noteCount} 条</span>
        </span>

        {gitStatus?.isRepo && (
          <span className="hidden sm:inline-flex items-center gap-1 font-mono">
            <GitBranch className="w-3 h-3" />
            <span>{gitStatus.branch || 'main'}</span>
            {gitStatus.changedCount > 0 && (
              <span className="text-amber-400">({gitStatus.changedCount})</span>
            )}
          </span>
        )}

        <span className="hidden md:inline-flex items-center gap-1">
          {watching ? (
            <>
              <Radio className="w-3 h-3 text-emerald-400" />
              <span className="text-emerald-400">目录监听中</span>
            </>
          ) : isDemoMode ? (
            <>
              <Eye className="w-3 h-3 opacity-70" />
              <span>示范库（本地缓存）</span>
            </>
          ) : (
            <span>本地目录</span>
          )}
        </span>

        <span className="inline-flex items-center gap-1 font-medium">
          {dirty ? (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
              <span className="text-amber-400">未保存</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
              <span>已保存</span>
            </>
          )}
        </span>
      </div>
    </footer>
  );
};
