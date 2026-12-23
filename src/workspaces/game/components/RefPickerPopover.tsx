import React, { useMemo } from 'react';
import { AtSign, BookOpen, X } from 'lucide-react';
import {
  buildNovelRefOptions,
  filterRefOptions,
  type RefOption
} from '../utils/refOptions';
import { useIpWorkspaceStore } from '../../../shared/workspace-link/ipWorkspaceStore';

interface RefPickerPopoverProps {
  options: RefOption[];
  query: string;
  activeIndex: number;
  positionStyle?: React.CSSProperties;
  onChangeActiveIndex: (idx: number) => void;
  onSelect: (token: string) => void;
  onClose: () => void;
  onQueryChange?: (q: string) => void;
  showSearchInput?: boolean;
}

export const RefPickerPopover: React.FC<RefPickerPopoverProps> = ({
  options,
  query,
  activeIndex,
  positionStyle,
  onChangeActiveIndex,
  onSelect,
  onClose,
  onQueryChange,
  showSearchInput = false
}) => {
  const novelEntities = useIpWorkspaceStore(s => s.novelEntities);

  const mergedOptions = useMemo(() => {
    const allNovelOptions = buildNovelRefOptions(novelEntities);
    const filteredNovelOptions = filterRefOptions(allNovelOptions, query, 20);
    if (filteredNovelOptions.length === 0) return options;
    const seen = new Set(options.map(o => o.token));
    const appended = filteredNovelOptions.filter(opt => !seen.has(opt.token));
    return appended.length > 0 ? [...options, ...appended] : options;
  }, [options, novelEntities, query]);

  return (
    <div
      onClick={e => e.stopPropagation()}
      onMouseDown={e => {
        // Keep focus in the triggering input/textarea unless clicking inside the search input
        if ((e.target as HTMLElement).tagName !== 'INPUT') {
          e.preventDefault();
        }
      }}
      style={positionStyle}
      className="fixed z-[70] w-80 rounded-xl bg-white dark:bg-[#161b22] border border-cyan-500/60 shadow-2xl overflow-hidden flex flex-col max-h-64"
    >
      <div className="px-2.5 py-1.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 shrink-0 bg-slate-50 dark:bg-[#0d1117]">
        <AtSign className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
        {showSearchInput && onQueryChange ? (
          <input
            type="text"
            data-ignore-tsv-paste="true"
            autoFocus
            value={query}
            onChange={e => onQueryChange(e.target.value)}
            placeholder="筛选节点 ID / 标题 / 表行 / @novel..."
            className="flex-1 bg-transparent text-xs focus:outline-none"
          />
        ) : (
          <span className="flex-1 text-[11px] font-mono text-slate-500 dark:text-slate-300 truncate">
            {query ? `@${query}` : '输入关键词筛选节点或 @novel 设定，Enter 插入'}
          </span>
        )}
        <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-200 p-0.5" title="关闭 (Esc)">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-1 space-y-0.5 text-xs">
        {mergedOptions.length === 0 ? (
          <div className="text-center text-slate-400 py-4 text-[11px]">无匹配引用</div>
        ) : (
          mergedOptions.map((opt, idx) => {
            const isNovel = opt.kind === 'novel_entity' || Boolean(opt.novelEntity);
            const active = idx === activeIndex;
            return (
              <button
                key={opt.token}
                type="button"
                data-ref-option-kind={isNovel ? 'novel_entity' : opt.kind ?? 'node'}
                title={
                  isNovel && opt.detail
                    ? `${opt.token}（${opt.meta}）：${opt.detail}`
                    : `${opt.token} · ${opt.meta}`
                }
                onMouseEnter={() => onChangeActiveIndex(idx)}
                onClick={() => onSelect(opt.token)}
                className={`w-full px-2 py-1.5 rounded-lg text-left transition-colors ${
                  isNovel
                    ? active
                      ? 'bg-amber-500/20 text-slate-900 dark:text-white'
                      : 'hover:bg-amber-500/12'
                    : active
                      ? 'bg-cyan-500/20 text-slate-900 dark:text-white'
                      : 'hover:bg-cyan-500/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-1.5">
                    {isNovel ? (
                      <BookOpen className="w-3 h-3 shrink-0 text-amber-500 dark:text-amber-400" />
                    ) : (
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: opt.color }} />
                    )}
                    <span className="truncate font-mono text-[11px]">
                      {isNovel ? opt.token : opt.label}
                    </span>
                  </div>
                  {isNovel ? (
                    <span className="shrink-0 inline-flex items-center px-1.5 py-0.2 rounded-full text-[9.5px] font-semibold border border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-300">
                      小说只读
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 shrink-0 max-w-[96px] truncate">{opt.meta}</span>
                  )}
                </div>
                {isNovel && (opt.detail || opt.meta) && (
                  <div className="mt-0.5 pl-4 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    <span className="text-amber-600/85 dark:text-amber-300/80 mr-1">[{opt.meta}]</span>
                    {opt.detail}
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
