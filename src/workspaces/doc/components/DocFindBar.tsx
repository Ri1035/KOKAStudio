import React, { useEffect, useRef, useState } from 'react';
import {
  CaseSensitive,
  ChevronDown,
  ChevronUp,
  Replace,
  ReplaceAll,
  X
} from 'lucide-react';

interface DocFindBarProps {
  query: string;
  replaceText: string;
  caseSensitive: boolean;
  matchCount: number;
  currentMatchIndex: number;
  onChangeQuery: (q: string) => void;
  onChangeReplaceText: (r: string) => void;
  onToggleCaseSensitive: () => void;
  onPrev: () => void;
  onNext: () => void;
  onReplaceCurrent: () => void;
  onReplaceAll: () => void;
  onClose: () => void;
}

export const DocFindBar: React.FC<DocFindBarProps> = ({
  query,
  replaceText,
  caseSensitive,
  matchCount,
  currentMatchIndex,
  onChangeQuery,
  onChangeReplaceText,
  onToggleCaseSensitive,
  onPrev,
  onNext,
  onReplaceCurrent,
  onReplaceAll,
  onClose
}) => {
  const [showReplace, setShowReplace] = useState(true);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  return (
    <div
      className="absolute top-3 right-4 z-30 w-[340px] max-w-[calc(100%-24px)] rounded-xl border shadow-2xl p-2 space-y-1.5 text-xs"
      style={{
        backgroundColor: 'var(--koka-bg-elevated)',
        borderColor: 'var(--koka-border-strong)',
        color: 'var(--koka-text-main)'
      }}
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setShowReplace((p) => !p)}
          className="p-1 rounded hover:bg-slate-500/15 opacity-75 hover:opacity-100 cursor-pointer shrink-0"
          title={showReplace ? '收起替换栏' : '展开替换栏'}
        >
          {showReplace ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
        </button>

        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => onChangeQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (e.shiftKey) onPrev();
              else onNext();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
            }
          }}
          placeholder="查找文本…"
          className="flex-1 min-w-0 px-2 py-1 rounded-md border bg-transparent text-xs focus:outline-none"
          style={{ borderColor: 'var(--koka-border-strong)' }}
        />

        <span className="text-[11px] font-mono px-1 opacity-75 shrink-0 min-w-[44px] text-center">
          {query ? (matchCount > 0 ? `${currentMatchIndex + 1}/${matchCount}` : '0/0') : '—'}
        </span>

        <button
          type="button"
          onClick={onToggleCaseSensitive}
          className="p-1 rounded border transition-colors cursor-pointer shrink-0"
          style={
            caseSensitive
              ? {
                  backgroundColor: 'var(--koka-accent-soft)',
                  borderColor: 'var(--koka-accent)',
                  color: 'var(--koka-accent-text)'
                }
              : { borderColor: 'transparent' }
          }
          title="区分大小写"
        >
          <CaseSensitive className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onPrev}
          disabled={matchCount === 0}
          className="p-1 rounded hover:bg-slate-500/15 disabled:opacity-35 cursor-pointer shrink-0"
          title="上一处 (Shift+Enter)"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onNext}
          disabled={matchCount === 0}
          className="p-1 rounded hover:bg-slate-500/15 disabled:opacity-35 cursor-pointer shrink-0"
          title="下一处 (Enter)"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-slate-500/15 opacity-75 hover:opacity-100 cursor-pointer shrink-0"
          title="关闭 (Esc)"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {showReplace && (
        <div className="flex items-center gap-1 pl-6">
          <input
            type="text"
            value={replaceText}
            onChange={(e) => onChangeReplaceText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onReplaceCurrent();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="替换为…"
            className="flex-1 min-w-0 px-2 py-1 rounded-md border bg-transparent text-xs focus:outline-none"
            style={{ borderColor: 'var(--koka-border-strong)' }}
          />
          <button
            type="button"
            onClick={onReplaceCurrent}
            disabled={matchCount === 0}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border hover:brightness-110 disabled:opacity-35 cursor-pointer shrink-0"
            style={{
              backgroundColor: 'var(--koka-bg-surface)',
              borderColor: 'var(--koka-border-strong)'
            }}
            title="替换当前匹配"
          >
            <Replace className="w-3 h-3" />
            <span>替换</span>
          </button>
          <button
            type="button"
            onClick={onReplaceAll}
            disabled={matchCount === 0}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border hover:brightness-110 disabled:opacity-35 cursor-pointer shrink-0"
            style={{
              backgroundColor: 'var(--koka-bg-surface)',
              borderColor: 'var(--koka-border-strong)'
            }}
            title="替换全部匹配"
          >
            <ReplaceAll className="w-3 h-3" />
            <span>全部</span>
          </button>
        </div>
      )}
    </div>
  );
};
