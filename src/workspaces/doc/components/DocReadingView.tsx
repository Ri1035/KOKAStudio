import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import {
  buildNoteIndex,
  clearHighlights,
  collectPositionAnchors,
  findPositionAnchor,
  findQuoteRange,
  NOTE_KIND_META,
  stripNoteBlocksForReading,
  wrapRange,
  type PreviewNote,
  type PreviewNoteKind
} from '../core/notes';
import { renderReadingMarkdown } from '../core/markdownRender';

export interface ReadingAnchorSnapshot {
  marksByNoteId: Map<string, HTMLElement[]>;
  positionAnchorByNoteId: Map<string, HTMLElement>;
  quoteFoundByNoteId: Record<string, boolean>;
}

interface DocReadingViewProps {
  markdown: string;
  notes: PreviewNote[];
  activeNoteId: string | null;
  hoveredNoteId: string | null;
  showBodyIndexBadges?: boolean;
  wideWidth?: boolean;
  resolveImageSrc?: (rawSrc: string) => string;
  findQuery: string;
  findCaseSensitive: boolean;
  currentFindIndex: number;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onSelectNote: (noteId: string) => void;
  onHoverNote: (noteId: string | null) => void;
  onAnchorsReady: (snapshot: ReadingAnchorSnapshot) => void;
  onActiveHeadingChange: (line: number | null) => void;
  onScrollLayout: () => void;
  onToggleTaskCheckbox?: (taskIndex: number) => void;
  onCreateSelectionNote: (
    kind: Exclude<PreviewNoteKind, 'answer'>,
    text: string,
    quote: string,
    quoteOccurrence: number
  ) => void;
}

interface SelectionPopoverState {
  quote: string;
  occurrence: number;
  left: number;
  top: number;
  placeBelow: boolean;
  composingKind: Exclude<PreviewNoteKind, 'answer'> | null;
  draftText: string;
}

const SELECTION_KINDS: Array<{ kind: Exclude<PreviewNoteKind, 'answer'>; glyph: string; label: string }> = [
  { kind: 'question', glyph: '❓', label: '问题' },
  { kind: 'disagreement', glyph: '⁉️', label: '分歧' },
  { kind: 'tip', glyph: '✦', label: '提示' },
  { kind: 'annotation', glyph: '🖍️', label: '批注' }
];

function parseSimpleFrontmatter(raw: string): Array<{ key: string; value: string }> {
  const entries: Array<{ key: string; value: string }> = [];
  for (const line of raw.split('\n')) {
    const m = /^\s*([^:#][^:]*):\s*(.+?)\s*$/.exec(line);
    if (m) {
      entries.push({ key: m[1]!.trim(), value: m[2]!.trim().replace(/^["']|["']$/g, '') });
    }
  }
  return entries.slice(0, 6);
}

/** 在正文 DOM 中高亮当前查找匹配项（跳过代码块行号等非正文角标）。 */
function highlightFindMatches(
  root: HTMLElement,
  query: string,
  caseSensitive: boolean,
  currentIndex: number
): HTMLElement[] {
  const needle = query;
  if (!needle) return [];
  const compareNeedle = caseSensitive ? needle : needle.toLowerCase();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = (node as Text).parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest('script, style, .koka-note-hit-index, .katex-mathml')) {
        return NodeFilter.FILTER_REJECT;
      }
      return node.nodeValue ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    }
  });
  const textNodes: Text[] = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode as Text);

  const hitMarks: HTMLElement[] = [];
  for (const node of textNodes) {
    const raw = node.nodeValue ?? '';
    const hay = caseSensitive ? raw : raw.toLowerCase();
    const positions: number[] = [];
    let from = 0;
    while (from <= hay.length) {
      const idx = hay.indexOf(compareNeedle, from);
      if (idx < 0) break;
      positions.push(idx);
      from = idx + Math.max(1, compareNeedle.length);
    }
    if (!positions.length) continue;

    let currentNode: Text = node;
    let consumed = 0;
    for (const pos of positions) {
      const start = pos - consumed;
      const len = needle.length;
      if (start > 0) {
        currentNode = currentNode.splitText(start);
        consumed += start;
      }
      const afterNode = len < (currentNode.nodeValue?.length ?? 0) ? currentNode.splitText(len) : null;
      const mark = document.createElement('mark');
      mark.className = 'koka-find-hit';
      currentNode.parentNode?.insertBefore(mark, currentNode);
      mark.appendChild(currentNode);
      hitMarks.push(mark);
      consumed += len;
      if (!afterNode) break;
      currentNode = afterNode;
    }
  }

  if (hitMarks.length > 0) {
    const safeIdx = ((currentIndex % hitMarks.length) + hitMarks.length) % hitMarks.length;
    const active = hitMarks[safeIdx];
    if (active) {
      active.classList.add('is-current');
      active.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
  return hitMarks;
}

export const DocReadingView: React.FC<DocReadingViewProps> = ({
  markdown,
  notes,
  activeNoteId,
  hoveredNoteId,
  showBodyIndexBadges = false,
  wideWidth = false,
  resolveImageSrc,
  findQuery,
  findCaseSensitive,
  currentFindIndex,
  scrollContainerRef,
  onSelectNote,
  onHoverNote,
  onAnchorsReady,
  onActiveHeadingChange,
  onScrollLayout,
  onToggleTaskCheckbox,
  onCreateSelectionNote
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const proseRef = useRef<HTMLDivElement | null>(null);
  const [selectionPopover, setSelectionPopover] = useState<SelectionPopoverState | null>(null);

  const stripped = useMemo(() => stripNoteBlocksForReading(markdown), [markdown]);
  const renderedHtml = useMemo(
    () => renderReadingMarkdown(stripped.markdown, stripped.lineMap, resolveImageSrc),
    [stripped.markdown, stripped.lineMap, resolveImageSrc]
  );
  const frontmatterEntries = useMemo(
    () => (stripped.frontmatter ? parseSimpleFrontmatter(stripped.frontmatter) : []),
    [stripped.frontmatter]
  );
  const noteIndexMap = useMemo(() => buildNoteIndex(notes), [notes]);

  const onAnchorsReadyRef = useRef(onAnchorsReady);
  onAnchorsReadyRef.current = onAnchorsReady;

  // 在内容或批注变更时重建阅读态 DOM 并注入原文高亮与位置锚点（绝不因 hover/active 重建 DOM）
  useLayoutEffect(() => {
    const el = proseRef.current;
    if (!el) return;

    el.innerHTML = renderedHtml;
    clearHighlights(el);

    const marksByNoteId = new Map<string, HTMLElement[]>();
    const positionAnchorByNoteId = new Map<string, HTMLElement>();
    const quoteFoundByNoteId: Record<string, boolean> = {};
    const positionAnchors = collectPositionAnchors(el);

    for (const note of notes) {
      const idxNum = noteIndexMap.get(note.id);
      const badgeText = showBodyIndexBadges && idxNum ? String(idxNum) : undefined;
      if (note.quote) {
        const range = findQuoteRange(el, note.quote, note.quoteOccurrence);
        if (range) {
          const marks = wrapRange(range, note.id, note.kind, badgeText);
          if (marks.length > 0) {
            marksByNoteId.set(note.id, marks);
            quoteFoundByNoteId[note.id] = true;
            continue;
          }
        }
        quoteFoundByNoteId[note.id] = false;
      }
      const posEl = findPositionAnchor(positionAnchors, note.line);
      if (posEl) {
        positionAnchorByNoteId.set(note.id, posEl);
      }
    }

    if (findQuery.trim()) {
      highlightFindMatches(el, findQuery, findCaseSensitive, currentFindIndex);
    }

    onAnchorsReadyRef.current({
      marksByNoteId,
      positionAnchorByNoteId,
      quoteFoundByNoteId
    });
  }, [renderedHtml, notes, noteIndexMap, showBodyIndexBadges, findQuery, findCaseSensitive, currentFindIndex]);

  // 轻量同步激活/悬停高亮态，不触发 DOM 重建
  useEffect(() => {
    const el = proseRef.current;
    if (!el) return;
    el.querySelectorAll<HTMLElement>('mark.koka-note-hit').forEach((mark) => {
      const nid = mark.dataset.noteId;
      const focused = Boolean(nid && (nid === activeNoteId || nid === hoveredNoteId));
      mark.classList.toggle('is-active', focused);
    });
  }, [activeNoteId, hoveredNoteId, renderedHtml, notes]);

  // 检测正文划词并定位浮条
  const inspectSelection = useCallback(() => {
    const proseEl = proseRef.current;
    const containerEl = scrollContainerRef.current;
    if (!proseEl || !containerEl) return;

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setSelectionPopover((prev) => (prev?.composingKind ? prev : null));
      return;
    }

    const range = sel.getRangeAt(0);
    if (!proseEl.contains(range.commonAncestorContainer)) {
      setSelectionPopover((prev) => (prev?.composingKind ? prev : null));
      return;
    }

    const rawText = sel.toString().replace(/\s+/g, ' ').trim();
    if (!rawText || rawText.length < 2) {
      setSelectionPopover((prev) => (prev?.composingKind ? prev : null));
      return;
    }

    const rect = range.getBoundingClientRect();
    const containerRect = containerEl.getBoundingClientRect();
    if (!rect.width && !rect.height) return;

    // 计算该选区文本在正文中的真实出现次序
    const fullNormalized = (proseEl.innerText || '').replace(/\s+/g, ' ');
    let occurrence = 0;
    try {
      const preRange = document.createRange();
      preRange.setStart(proseEl, 0);
      preRange.setEnd(range.startContainer, range.startOffset);
      const beforeText = preRange.toString().replace(/\s+/g, ' ');
      let searchFrom = 0;
      while (searchFrom <= beforeText.length) {
        const foundAt = beforeText.indexOf(rawText, searchFrom);
        if (foundAt < 0) break;
        occurrence += 1;
        searchFrom = foundAt + Math.max(1, rawText.length);
      }
    } catch {
      occurrence = fullNormalized.includes(rawText) ? 0 : 0;
    }

    const relLeft = rect.left + rect.width / 2 - containerRect.left;
    const viewportSpaceAbove = rect.top - containerRect.top;
    const placeBelow = viewportSpaceAbove < 64;
    const relTop = placeBelow
      ? rect.bottom - containerRect.top + containerEl.scrollTop + 10
      : rect.top - containerRect.top + containerEl.scrollTop - 10;
    const clampedLeft = Math.max(160, Math.min(containerEl.clientWidth - 160, relLeft));

    setSelectionPopover({
      quote: rawText.slice(0, 220),
      occurrence,
      left: clampedLeft,
      top: Math.max(12, relTop),
      placeBelow,
      composingKind: null,
      draftText: ''
    });
  }, [scrollContainerRef]);

  // 滚动时同步大纲激活标题并触发 SVG 连线重绘
  const handleScroll = useCallback(() => {
    onScrollLayout();
    const container = scrollContainerRef.current;
    const prose = proseRef.current;
    if (!container || !prose) return;
    const headings = Array.from(prose.querySelectorAll<HTMLElement>('[data-heading-line]'));
    if (!headings.length) return;
    const topThreshold = container.getBoundingClientRect().top + 88;
    let activeLine: number | null = Number(headings[0]!.dataset.headingLine);
    for (const h of headings) {
      if (h.getBoundingClientRect().top <= topThreshold) {
        activeLine = Number(h.dataset.headingLine);
      } else {
        break;
      }
    }
    if (Number.isFinite(activeLine)) {
      onActiveHeadingChange(activeLine);
    }
  }, [onActiveHeadingChange, onScrollLayout, scrollContainerRef]);

  const handleProseClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const taskBox = target?.closest<HTMLElement>('.koka-task-box');
    if (taskBox && proseRef.current && onToggleTaskCheckbox) {
      e.stopPropagation();
      const allBoxes = Array.from(proseRef.current.querySelectorAll<HTMLElement>('.koka-task-box'));
      const idx = allBoxes.indexOf(taskBox);
      if (idx >= 0) {
        onToggleTaskCheckbox(idx);
      }
      return;
    }
    const hit = target?.closest<HTMLElement>('mark.koka-note-hit, .koka-note-hit-index');
    if (hit?.dataset.noteId) {
      e.stopPropagation();
      onSelectNote(hit.dataset.noteId);
    }
  };

  const handleProseMouseOver = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const hit = target?.closest<HTMLElement>('mark.koka-note-hit, .koka-note-hit-index');
    if (hit?.dataset.noteId) {
      onHoverNote(hit.dataset.noteId);
    }
  };

  const handleProseMouseOut = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const hit = target?.closest<HTMLElement>('mark.koka-note-hit, .koka-note-hit-index');
    if (hit?.dataset.noteId) {
      onHoverNote(null);
    }
  };

  const handleSubmitSelectionNote = () => {
    if (!selectionPopover?.composingKind || !selectionPopover.draftText.trim()) return;
    onCreateSelectionNote(
      selectionPopover.composingKind,
      selectionPopover.draftText.trim(),
      selectionPopover.quote,
      selectionPopover.occurrence
    );
    setSelectionPopover(null);
    window.getSelection()?.removeAllRanges();
  };

  return (
    <div
      ref={scrollContainerRef}
      onScroll={handleScroll}
      onMouseDown={(e) => {
        const target = e.target as HTMLElement | null;
        if (!target?.closest('[data-selection-popover]')) {
          setSelectionPopover(null);
        }
      }}
      className="flex-1 min-h-0 overflow-y-auto relative"
    >
      <div
        ref={wrapperRef}
        className={`${
          wideWidth ? 'max-w-none px-6 sm:px-10' : 'max-w-[860px] mx-auto px-7 sm:px-10'
        } py-8 pb-28 relative transition-all`}
      >
        {/* 可选 Frontmatter 元信息条 */}
        {frontmatterEntries.length > 0 && (
          <div
            className="mb-5 px-3.5 py-2 rounded-xl border flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]"
            style={{
              backgroundColor: 'var(--koka-bg-surface)',
              borderColor: 'var(--koka-border)',
              color: 'var(--koka-text-muted)'
            }}
          >
            {frontmatterEntries.map((item) => (
              <span key={item.key} className="inline-flex items-center gap-1">
                <span className="opacity-65 font-mono">{item.key}:</span>
                <span className="font-medium" style={{ color: 'var(--koka-text-main)' }}>
                  {item.value}
                </span>
              </span>
            ))}
          </div>
        )}

        {/* 阅读态文档正文 */}
        <article
          ref={proseRef}
          onMouseUp={inspectSelection}
          onKeyUp={inspectSelection}
          onClick={handleProseClick}
          onMouseOver={handleProseMouseOver}
          onMouseOut={handleProseMouseOut}
          className="md koka-doc-prose select-text"
        />
      </div>

      {/* 划词悬浮快捷批注条与紧凑输入框 */}
      {selectionPopover && (
        <div
          data-selection-popover="true"
          style={{
            left: `${selectionPopover.left}px`,
            top: `${selectionPopover.top}px`,
            transform: selectionPopover.placeBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)'
          }}
          className="absolute z-40"
        >
          {!selectionPopover.composingKind ? (
            <div className="inline-flex items-center gap-1 px-2 py-1.5 rounded-full bg-slate-900/95 text-slate-100 border border-slate-700 shadow-2xl backdrop-blur text-xs whitespace-nowrap">
              {SELECTION_KINDS.map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    setSelectionPopover((prev) =>
                      prev ? { ...prev, composingKind: item.kind, draftText: '' } : null
                    )
                  }
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full hover:bg-slate-700/90 transition-colors cursor-pointer font-medium"
                  title={`对所选原文添加${item.label}`}
                >
                  <span>{item.glyph}</span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          ) : (
            <div
              className="w-80 rounded-xl border shadow-2xl p-3 space-y-2 text-xs"
              style={{
                backgroundColor: 'var(--koka-bg-elevated)',
                borderColor: 'var(--koka-border-strong)',
                color: 'var(--koka-text-main)'
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="font-bold inline-flex items-center gap-1"
                  style={{ color: NOTE_KIND_META[selectionPopover.composingKind].color }}
                >
                  <span>{NOTE_KIND_META[selectionPopover.composingKind].glyph}</span>
                  <span>新建{NOTE_KIND_META[selectionPopover.composingKind].shortLabel}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectionPopover(null)}
                  className="p-0.5 rounded hover:bg-slate-500/20 opacity-75 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div
                className="px-2 py-1 rounded-md border-l-2 text-[11px] truncate opacity-80"
                style={{
                  backgroundColor: 'var(--koka-bg-muted)',
                  borderLeftColor: NOTE_KIND_META[selectionPopover.composingKind].color
                }}
                title={selectionPopover.quote}
              >
                原文：{selectionPopover.quote}
              </div>
              <textarea
                autoFocus
                rows={3}
                value={selectionPopover.draftText}
                onChange={(e) =>
                  setSelectionPopover((prev) => (prev ? { ...prev, draftText: e.target.value } : null))
                }
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    handleSubmitSelectionNote();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setSelectionPopover(null);
                  }
                }}
                placeholder="输入批注意见… (Ctrl+Enter 提交)"
                className="w-full px-2.5 py-1.5 rounded-lg border bg-transparent text-xs focus:outline-none resize-none"
                style={{ borderColor: 'var(--koka-border-strong)' }}
              />
              <div className="flex items-center justify-between">
                <span className="text-[10px] opacity-60">Ctrl+Enter 快速写入引用块</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectionPopover(null)}
                    className="px-2 py-1 rounded-md opacity-75 hover:opacity-100 cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={!selectionPopover.draftText.trim()}
                    onClick={handleSubmitSelectionNote}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-white font-semibold cursor-pointer disabled:opacity-40"
                    style={{ backgroundColor: NOTE_KIND_META[selectionPopover.composingKind].color }}
                  >
                    <Send className="w-3 h-3" />
                    <span>写入批注</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
