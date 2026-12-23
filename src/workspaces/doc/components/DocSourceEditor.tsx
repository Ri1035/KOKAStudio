import React, { useEffect, useRef } from 'react';

interface DocSourceEditorProps {
  value: string;
  onChange: (next: string) => void;
  highlightRange?: { start: number; end: number } | null;
  jumpToLine?: number | null;
}

export const DocSourceEditor: React.FC<DocSourceEditorProps> = ({
  value,
  onChange,
  highlightRange,
  jumpToLine
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // 当查找定位变化时，将光标选区滚动定位到目标匹配
  useEffect(() => {
    const el = textareaRef.current;
    if (!el || !highlightRange) return;
    el.focus();
    el.setSelectionRange(highlightRange.start, highlightRange.end);
    const before = value.slice(0, highlightRange.start);
    const lineIdx = before.split('\n').length - 1;
    el.scrollTop = Math.max(0, lineIdx * 22 - el.clientHeight / 3);
  }, [highlightRange, value]);

  // 大纲跳转至指定行
  useEffect(() => {
    const el = textareaRef.current;
    if (!el || !jumpToLine || jumpToLine < 1) return;
    const lines = value.split('\n');
    let offset = 0;
    for (let i = 0; i < Math.min(jumpToLine - 1, lines.length); i++) {
      offset += lines[i]!.length + 1;
    }
    el.focus();
    el.setSelectionRange(offset, offset);
    el.scrollTop = Math.max(0, (jumpToLine - 1) * 22 - 48);
  }, [jumpToLine, value]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = `${value.slice(0, start)}  ${value.slice(end)}`;
      onChange(next);
      window.requestAnimationFrame(() => {
        el.setSelectionRange(start + 2, start + 2);
      });
    }
  };

  const lineCount = value === '' ? 1 : value.split('\n').length;

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden">
      <div className="flex-1 min-h-0 flex flex-col">
        <div
          className="px-4 py-1.5 border-b flex items-center justify-between text-[11px] shrink-0"
          style={{
            backgroundColor: 'var(--koka-bg-surface)',
            borderColor: 'var(--koka-border)',
            color: 'var(--koka-text-muted)'
          }}
        >
          <span className="font-mono">Markdown 源码编辑器 · 共 {lineCount} 行</span>
          <span className="opacity-75">支持 Tab 双空格缩进 · Ctrl+F 查找替换</span>
        </div>
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          spellCheck={false}
          placeholder="在此编写 Markdown 与标准批注引用块…"
          className="flex-1 w-full px-6 py-5 font-mono text-[13px] leading-[22px] bg-transparent focus:outline-none resize-none"
          style={{ color: 'var(--koka-text-main)' }}
        />
      </div>
    </div>
  );
};
