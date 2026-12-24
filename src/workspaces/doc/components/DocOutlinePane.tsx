import React, { useMemo, useState } from 'react';
import { ListTree, X } from 'lucide-react';
import type { HeadingEntry, PreviewNote } from '../core/notes';

interface DocOutlinePaneProps {
  width?: number;
  headings: HeadingEntry[];
  notes: PreviewNote[];
  activeHeadingLine: number | null;
  onJumpToHeading: (line: number) => void;
  onClose: () => void;
}

export const DocOutlinePane: React.FC<DocOutlinePaneProps> = ({
  width = 210,
  headings,
  notes,
  activeHeadingLine,
  onJumpToHeading,
  onClose
}) => {
  const [includeH3, setIncludeH3] = useState(true);

  // 支持原版 H1–H2 / H1–H3 紧凑层级切换
  const visibleHeadings = useMemo(
    () => headings.filter((h) => h.level <= (includeH3 ? 3 : 2)),
    [headings, includeH3]
  );

  // 计算每个标题区间内的批注数量
  const noteCountByHeading = useMemo(() => {
    const counts = new Map<number, number>();
    if (!visibleHeadings.length || !notes.length) return counts;
    for (const note of notes) {
      let ownerLine: number | null = null;
      for (const h of visibleHeadings) {
        if (h.line <= note.line) ownerLine = h.line;
        else break;
      }
      if (ownerLine !== null) {
        counts.set(ownerLine, (counts.get(ownerLine) ?? 0) + 1);
      }
    }
    return counts;
  }, [visibleHeadings, notes]);

  return (
    <aside
      data-testid="doc-outline-pane"
      className="shrink-0 border-r flex flex-col min-h-0 select-none"
      style={{
        width,
        backgroundColor: 'var(--koka-bg-surface)',
        borderColor: 'var(--koka-border)'
      }}
    >
      <div
        className="px-3 py-2 border-b flex items-center justify-between shrink-0"
        style={{ borderColor: 'var(--koka-border)' }}
      >
        <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase opacity-75">
          <ListTree className="w-3.5 h-3.5" />
          <span>大纲</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setIncludeH3((prev) => !prev)}
            className="px-1.5 py-0.5 rounded border text-[10px] font-mono cursor-pointer transition-colors"
            style={
              includeH3
                ? {
                    backgroundColor: 'var(--koka-accent-soft)',
                    borderColor: 'var(--koka-accent)',
                    color: 'var(--koka-accent-text)'
                  }
                : {
                    backgroundColor: 'transparent',
                    borderColor: 'var(--koka-border-strong)',
                    color: 'var(--koka-text-muted)'
                  }
            }
            title={includeH3 ? '当前显示 H1–H3，点击仅看 H1–H2' : '当前仅显示 H1–H2，点击展开 H3'}
          >
            H3
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-0.5 rounded hover:bg-slate-500/15 opacity-65 hover:opacity-100 cursor-pointer"
            title="收起大纲竖条"
            aria-label="收起大纲"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto p-2 space-y-0.5" aria-label="文档标题大纲">
        {visibleHeadings.length === 0 ? (
          <div className="px-2 py-8 text-center text-[11px] opacity-55 leading-relaxed">
            当前文档暂无 H1–H3 标题
          </div>
        ) : (
          visibleHeadings.map((item) => {
            const isActive = activeHeadingLine === item.line;
            const count = noteCountByHeading.get(item.line) ?? 0;
            const indent = (item.level - 1) * 12;
            return (
              <button
                key={`${item.line}-${item.text}`}
                type="button"
                onClick={() => onJumpToHeading(item.line)}
                className={`w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                  isActive ? 'font-semibold' : 'hover:bg-slate-500/10'
                }`}
                style={{
                  paddingLeft: `${8 + indent}px`,
                  backgroundColor: isActive ? 'var(--koka-accent-soft)' : undefined,
                  color: isActive
                    ? 'var(--koka-accent-text)'
                    : item.level === 1
                      ? 'var(--koka-text-main)'
                      : 'var(--koka-text-muted)'
                }}
                title={`L${item.line} · ${item.text}`}
              >
                <span
                  className={`truncate ${
                    item.level === 1 ? 'text-xs font-semibold' : item.level === 2 ? 'text-[11.5px]' : 'text-[11px]'
                  }`}
                >
                  {item.text}
                </span>
                {count > 0 && (
                  <span
                    className="text-[10px] font-mono px-1 rounded-full shrink-0"
                    style={{
                      backgroundColor: 'var(--koka-bg-elevated)',
                      color: 'var(--koka-text-muted)'
                    }}
                    title={`本节包含 ${count} 条批注`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })
        )}
      </nav>
    </aside>
  );
};
