import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Edit3,
  GitCommitHorizontal,
  MessageSquarePlus,
  MessageSquareText,
  Plus,
  Replace,
  Search,
  Send,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import type { DocReviewSuggestion } from '@studio/shared/ai/docAiReview';
import {
  buildNoteIndex,
  NOTE_KIND_META,
  type HeadingEntry,
  type PreviewNote,
  type PreviewNoteKind
} from '../core/notes';
import { DocAiReviewDrawer } from './DocAiReviewDrawer';

interface DocNotesPanelProps {
  docTitle: string;
  markdown: string;
  notes: PreviewNote[];
  headings: HeadingEntry[];
  activeNoteId: string | null;
  hoveredNoteId: string | null;
  showAllLines: boolean;
  quoteFoundByNoteId: Record<string, boolean>;
  panelScrollRef: React.RefObject<HTMLDivElement | null>;
  onToggleShowAllLines: () => void;
  onSelectNote: (noteId: string) => void;
  onHoverNote: (noteId: string | null) => void;
  onJumpToQuote: (noteId: string) => void;
  onCreateStandaloneNote: (kind: Exclude<PreviewNoteKind, 'answer'>, text: string) => void;
  onUpdateNote: (blockIndex: number, nextText: string, nextKind: PreviewNoteKind) => void;
  onDeleteNote: (blockIndex: number) => void;
  onAppendReply: (blockIndex: number, text: string) => void;
  onToggleReplyAccepted: (blockIndex: number, replyIndex: number) => void;
  onReplaceQuote: (blockIndex: number, replacement: string, quoteOccurrence: number, markReplyIndex?: number) => void;
  onApplyAiSuggestion: (suggestion: DocReviewSuggestion) => boolean;
  onApplyAllAiSuggestions: (suggestions: DocReviewSuggestion[]) => number;
  onScrollLayout: () => void;
}

const FILTER_TABS: Array<{ id: 'all' | PreviewNoteKind; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'question', label: '❓' },
  { id: 'disagreement', label: '⁉️' },
  { id: 'answer', label: '💬' },
  { id: 'tip', label: '✦' },
  { id: 'annotation', label: '🖍️' }
];

const NEW_NOTE_KINDS: Array<{ kind: Exclude<PreviewNoteKind, 'answer'>; label: string }> = [
  { kind: 'question', label: '❓ 问题' },
  { kind: 'disagreement', label: '⁉️ 分歧' },
  { kind: 'tip', label: '✦ 提示' },
  { kind: 'annotation', label: '🖍️ 批注' }
];

export const DocNotesPanel: React.FC<DocNotesPanelProps> = ({
  docTitle,
  markdown,
  notes,
  headings,
  activeNoteId,
  hoveredNoteId,
  showAllLines,
  quoteFoundByNoteId,
  panelScrollRef,
  onToggleShowAllLines,
  onSelectNote,
  onHoverNote,
  onJumpToQuote,
  onCreateStandaloneNote,
  onUpdateNote,
  onDeleteNote,
  onAppendReply,
  onToggleReplyAccepted,
  onReplaceQuote,
  onApplyAiSuggestion,
  onApplyAllAiSuggestions,
  onScrollLayout
}) => {
  const [panelMode, setPanelMode] = useState<'notes' | 'ai'>('notes');
  const [kindFilter, setKindFilter] = useState<'all' | PreviewNoteKind>('all');
  const [keyword, setKeyword] = useState('');
  const [creatingNote, setCreatingNote] = useState(false);
  const [newKind, setNewKind] = useState<Exclude<PreviewNoteKind, 'answer'>>('question');
  const [newText, setNewText] = useState('');

  // 每张卡片的独立交互态
  const [collapsedReplies, setCollapsedReplies] = useState<Record<string, boolean>>({});
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editDraftText, setEditDraftText] = useState('');
  const [editDraftKind, setEditDraftKind] = useState<PreviewNoteKind>('question');
  const [replacingNoteId, setReplacingNoteId] = useState<string | null>(null);
  const [replaceDraft, setReplaceDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const noteIndexMap = useMemo(() => buildNoteIndex(notes), [notes]);

  const kindCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const n of notes) map.set(n.kind, (map.get(n.kind) ?? 0) + 1);
    return map;
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return notes.filter((n) => {
      if (kindFilter !== 'all' && n.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        n.text.toLowerCase().includes(q) ||
        (n.quote ?? '').toLowerCase().includes(q) ||
        n.author.toLowerCase().includes(q) ||
        n.replies.some((r) => r.text.toLowerCase().includes(q))
      );
    });
  }, [notes, kindFilter, keyword]);

  // 按所在标题分组展示
  const groupedSections = useMemo(() => {
    const groups: Array<{ heading: string; headingLine: number; items: PreviewNote[] }> = [];
    const byKey = new Map<string, { heading: string; headingLine: number; items: PreviewNote[] }>();
    for (const note of filteredNotes) {
      let sectionHeading = '文首导言';
      let sectionLine = 0;
      for (const h of headings) {
        if (h.line <= note.line) {
          sectionHeading = h.text;
          sectionLine = h.line;
        } else {
          break;
        }
      }
      const key = `${sectionLine}::${sectionHeading}`;
      let group = byKey.get(key);
      if (!group) {
        group = { heading: sectionHeading, headingLine: sectionLine, items: [] };
        byKey.set(key, group);
        groups.push(group);
      }
      group.items.push(note);
    }
    return groups;
  }, [filteredNotes, headings]);

  const currentIdx = useMemo(
    () => filteredNotes.findIndex((n) => n.id === activeNoteId),
    [filteredNotes, activeNoteId]
  );

  const handleStepNav = (delta: -1 | 1) => {
    if (filteredNotes.length === 0) return;
    const base = currentIdx >= 0 ? currentIdx : delta > 0 ? -1 : 0;
    const nextIdx = (base + delta + filteredNotes.length) % filteredNotes.length;
    const nextNote = filteredNotes[nextIdx];
    if (nextNote) {
      onSelectNote(nextNote.id);
      onJumpToQuote(nextNote.id);
    }
  };

  const handleSubmitNewNote = () => {
    const trimmed = newText.trim();
    if (!trimmed) return;
    onCreateStandaloneNote(newKind, trimmed);
    setNewText('');
    setCreatingNote(false);
  };

  const handleSubmitReply = (note: PreviewNote) => {
    const draft = (replyDrafts[note.id] ?? '').trim();
    if (!draft) return;
    onAppendReply(note.blockIndex, draft);
    setReplyDrafts((prev) => ({ ...prev, [note.id]: '' }));
  };

  const switchPanelMode = (nextMode: 'notes' | 'ai') => {
    setPanelMode(nextMode);
    window.requestAnimationFrame(() => {
      onScrollLayout();
    });
  };

  return (
    <aside
      className="w-[300px] xl:w-[340px] shrink-0 border-l flex flex-col min-h-0"
      style={{
        backgroundColor: 'var(--koka-bg-surface)',
        borderColor: 'var(--koka-border)'
      }}
    >
      {/* 顶部模式切换条：在右侧批注栏内无遮挡切换「批注列表」与「AI 审稿」 */}
      <div
        className="px-2.5 py-2 border-b flex items-center justify-between gap-1.5 shrink-0 select-none"
        style={{
          backgroundColor: 'var(--koka-bg-canvas)',
          borderColor: 'var(--koka-border)'
        }}
      >
        <button
          type="button"
          onClick={() => switchPanelMode('notes')}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11.5px] transition-colors cursor-pointer"
          style={
            panelMode === 'notes'
              ? {
                  backgroundColor: 'var(--koka-accent-soft)',
                  borderColor: 'var(--koka-accent)',
                  color: 'var(--koka-accent-text)',
                  fontWeight: 600
                }
              : {
                  backgroundColor: 'transparent',
                  borderColor: 'transparent',
                  color: 'var(--koka-text-muted)',
                  fontWeight: 500
                }
          }
        >
          <MessageSquareText className="w-3.5 h-3.5" />
          <span>批注列表</span>
          <span className="font-mono text-[10px] opacity-80">({notes.length})</span>
        </button>

        <button
          type="button"
          data-testid="doc-ai-review-toggle"
          onClick={() => switchPanelMode(panelMode === 'ai' ? 'notes' : 'ai')}
          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11.5px] transition-colors cursor-pointer shrink-0"
          style={
            panelMode === 'ai'
              ? {
                  backgroundColor: 'var(--koka-accent)',
                  borderColor: 'var(--koka-accent)',
                  color: '#ffffff',
                  fontWeight: 600
                }
              : {
                  backgroundColor: 'var(--koka-bg-elevated)',
                  borderColor: 'var(--koka-border-strong)',
                  color: 'var(--koka-text-main)',
                  fontWeight: 500
                }
          }
          title={panelMode === 'ai' ? '返回批注列表' : '打开流式 AI 审稿协作面板'}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>AI 审稿</span>
        </button>
      </div>

      {/* 视图 B：AI 审稿面板（保活，切回批注列表再切回时不丢失审稿进度与结果） */}
      <div className={panelMode === 'ai' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
        <DocAiReviewDrawer
          docTitle={docTitle}
          markdown={markdown}
          onApplySuggestion={onApplyAiSuggestion}
          onApplyAllSuggestions={onApplyAllAiSuggestions}
          onSwitchToNotesList={() => switchPanelMode('notes')}
        />
      </div>

      {/* 视图 A：原有批注列表视图 */}
      <div className={panelMode === 'notes' ? 'flex-1 min-h-0 flex flex-col' : 'hidden'}>
      {/* 顶部控制区：筛选胶囊 + 关键词搜索 + 导航与连线开关 */}
      <div
        className="p-2.5 border-b space-y-2 shrink-0 select-none"
        style={{ borderColor: 'var(--koka-border)' }}
      >
        {/* 导航行：‹ i / n › + 全显连线 + 新建 */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={filteredNotes.length === 0}
              onClick={() => handleStepNav(-1)}
              className="p-1 rounded-md border hover:brightness-110 disabled:opacity-35 cursor-pointer"
              style={{
                backgroundColor: 'var(--koka-bg-elevated)',
                borderColor: 'var(--koka-border-strong)'
              }}
              title="上一条批注"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono min-w-[44px] text-center opacity-80">
              {filteredNotes.length > 0 ? `${currentIdx >= 0 ? currentIdx + 1 : 0} / ${filteredNotes.length}` : '0 / 0'}
            </span>
            <button
              type="button"
              disabled={filteredNotes.length === 0}
              onClick={() => handleStepNav(1)}
              className="p-1 rounded-md border hover:brightness-110 disabled:opacity-35 cursor-pointer"
              style={{
                backgroundColor: 'var(--koka-bg-elevated)',
                borderColor: 'var(--koka-border-strong)'
              }}
              title="下一条批注"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleShowAllLines}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer"
              style={
                showAllLines
                  ? {
                      backgroundColor: 'var(--koka-accent-soft)',
                      borderColor: 'var(--koka-accent)',
                      color: 'var(--koka-accent-text)'
                    }
                  : {
                      backgroundColor: 'var(--koka-bg-elevated)',
                      borderColor: 'var(--koka-border-strong)',
                      color: 'var(--koka-text-muted)'
                    }
              }
              title="在阅读态显示全部可见批注的原文贝塞尔连线"
            >
              <GitCommitHorizontal className="w-3 h-3" />
              <span>全显连线</span>
            </button>

            <button
              type="button"
              onClick={() => setCreatingNote((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--koka-accent)' }}
              title="新建独立批注块"
            >
              <Plus className="w-3 h-3" />
              <span>新建</span>
            </button>
          </div>
        </div>

        {/* 类型筛选胶囊 */}
        <div className="flex items-center gap-1 flex-wrap">
          {FILTER_TABS.map((tab) => {
            const count = tab.id === 'all' ? notes.length : (kindCounts.get(tab.id) ?? 0);
            const active = kindFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setKindFilter(tab.id)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border transition-colors cursor-pointer ${
                  active ? 'font-semibold' : 'opacity-75 hover:opacity-100'
                }`}
                style={
                  active
                    ? {
                        backgroundColor: 'var(--koka-accent-soft)',
                        borderColor: 'var(--koka-accent)',
                        color: 'var(--koka-accent-text)'
                      }
                    : {
                        backgroundColor: 'var(--koka-bg-elevated)',
                        borderColor: 'var(--koka-border)',
                        color: 'var(--koka-text-muted)'
                      }
                }
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[10px] opacity-80">{count}</span>
              </button>
            );
          })}
        </div>

        {/* 关键词搜索框 */}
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
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索批注、原文或回复…"
            className="flex-1 min-w-0 bg-transparent text-xs focus:outline-none"
          />
          {keyword && (
            <button
              type="button"
              onClick={() => setKeyword('')}
              className="opacity-60 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* 新建独立批注表单 */}
      {creatingNote && (
        <div
          className="p-3 border-b space-y-2 text-xs shrink-0"
          style={{
            backgroundColor: 'var(--koka-bg-elevated)',
            borderColor: 'var(--koka-border-strong)'
          }}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold">新建独立批注</span>
            <button
              type="button"
              onClick={() => setCreatingNote(false)}
              className="p-0.5 rounded opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-1 flex-wrap">
            {NEW_NOTE_KINDS.map((item) => (
              <button
                key={item.kind}
                type="button"
                onClick={() => setNewKind(item.kind)}
                className="px-2 py-0.5 rounded-md border text-[11px] cursor-pointer"
                style={
                  newKind === item.kind
                    ? {
                        borderColor: NOTE_KIND_META[item.kind].color,
                        color: NOTE_KIND_META[item.kind].color,
                        backgroundColor: 'var(--koka-bg-surface)',
                        fontWeight: 600
                      }
                    : { borderColor: 'var(--koka-border)', opacity: 0.75 }
                }
              >
                {item.label}
              </button>
            ))}
          </div>
          <textarea
            autoFocus
            rows={3}
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                handleSubmitNewNote();
              }
            }}
            placeholder="输入批注正文… (Ctrl+Enter 写入)"
            className="w-full px-2.5 py-1.5 rounded-lg border bg-transparent text-xs focus:outline-none resize-none"
            style={{ borderColor: 'var(--koka-border-strong)' }}
          />
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setCreatingNote(false)}
              className="px-2 py-1 rounded opacity-75 hover:opacity-100 cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!newText.trim()}
              onClick={handleSubmitNewNote}
              className="px-2.5 py-1 rounded-md text-white font-semibold cursor-pointer disabled:opacity-40"
              style={{ backgroundColor: 'var(--koka-accent)' }}
            >
              写入文档
            </button>
          </div>
        </div>
      )}

      {/* 批注卡片滚动列表（按标题分组） */}
      <div
        ref={panelScrollRef}
        onScroll={onScrollLayout}
        className="flex-1 overflow-y-auto p-2.5 space-y-4"
      >
        {groupedSections.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2 opacity-65">
            <MessageSquarePlus className="w-7 h-7 mx-auto opacity-60" />
            <div className="text-xs font-medium">
              {notes.length === 0 ? '本文档暂无批注' : '当前筛选条件下无匹配批注'}
            </div>
            <p className="text-[11px] leading-relaxed">
              在阅读态拖选正文任意文字，即可弹出划词浮条一键添加批注并自动建立 SVG 原文连线。
            </p>
          </div>
        ) : (
          groupedSections.map((group) => (
            <section key={`${group.headingLine}-${group.heading}`} className="space-y-2">
              <div
                className="px-1.5 py-0.5 text-[11px] font-bold flex items-center justify-between gap-2 sticky top-0 z-10 backdrop-blur"
                style={{
                  backgroundColor: 'var(--koka-bg-surface)',
                  color: 'var(--koka-text-muted)'
                }}
              >
                <span className="truncate">{group.heading}</span>
                <span className="font-mono text-[10px] opacity-70 shrink-0">{group.items.length}</span>
              </div>

              {group.items.map((note) => {
                const meta = NOTE_KIND_META[note.kind];
                const isActive = activeNoteId === note.id || hoveredNoteId === note.id;
                const isEditing = editingNoteId === note.id;
                const isReplacing = replacingNoteId === note.id;
                const isDeleting = confirmDeleteId === note.id;
                const repliesCollapsed = Boolean(collapsedReplies[note.id]);
                const quoteMissing = Boolean(note.quote && quoteFoundByNoteId[note.id] === false);
                const kindSeq = noteIndexMap.get(note.id) ?? 1;

                return (
                  <article
                    key={note.id}
                    data-note-card-id={note.id}
                    data-kind={note.kind}
                    onMouseEnter={() => onHoverNote(note.id)}
                    onMouseLeave={() => onHoverNote(null)}
                    onClick={() => onSelectNote(note.id)}
                    className={`koka-note-card p-2.5 space-y-2 text-xs ${isActive ? 'is-active' : ''}`}
                  >
                    {/* 卡片头：类型徽标 + 序号 + 作者 + 行号 + 操作按钮 */}
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className="font-bold shrink-0" style={{ color: meta.color }}>
                          {meta.glyph} {note.kindLabel} #{kindSeq}
                        </span>
                        {note.author && (
                          <span
                            className="px-1.5 py-0.2 rounded-full text-[10px] font-semibold"
                            style={{
                              backgroundColor: 'var(--koka-accent-soft)',
                              color: 'var(--koka-accent-text)'
                            }}
                          >
                            {note.author}
                          </span>
                        )}
                        {note.kind === 'answer' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleReplyAccepted(note.blockIndex, 0);
                            }}
                            className={`px-1.5 py-0.2 rounded-full text-[10px] font-semibold cursor-pointer transition-colors ${
                              note.accepted
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : 'bg-slate-500/15 opacity-70 hover:opacity-100'
                            }`}
                            title="切换回答采纳状态"
                          >
                            {note.accepted ? '✅ 已采纳' : '采纳'}
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <span className="text-[10px] font-mono opacity-55 mr-1">L{note.line}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setReplacingNoteId(null);
                            setConfirmDeleteId(null);
                            setEditingNoteId(note.id);
                            setEditDraftText(note.author ? `${note.author}: ${note.text}` : note.text);
                            setEditDraftKind(note.kind);
                          }}
                          className="p-1 rounded hover:bg-slate-500/15 opacity-65 hover:opacity-100 cursor-pointer"
                          title="编辑批注正文"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteId(null);
                            setConfirmDeleteId(null);
                            setReplacingNoteId(isReplacing ? null : note.id);
                            setReplaceDraft(note.quote ?? note.text);
                          }}
                          className="p-1 rounded hover:bg-slate-500/15 opacity-65 hover:opacity-100 cursor-pointer"
                          title={note.quote ? '替换正文中的对应原文' : '改写批注正文'}
                        >
                          <Replace className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteId(null);
                            setReplacingNoteId(null);
                            setConfirmDeleteId(isDeleting ? null : note.id);
                          }}
                          className="p-1 rounded hover:bg-rose-500/15 hover:text-rose-400 opacity-65 hover:opacity-100 cursor-pointer"
                          title="删除批注"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {/* 删除二次内联确认 */}
                    {isDeleting && (
                      <div
                        className="px-2 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 flex items-center justify-between gap-2 text-[11px]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="text-rose-400 font-medium">
                          确认删除{note.replies.length > 0 ? `（含 ${note.replies.length} 条回复）` : ''}？
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteNote(note.blockIndex);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-0.5 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                          >
                            删除
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1.5 py-0.5 rounded opacity-80 hover:opacity-100 cursor-pointer"
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    )}

                    {/* 原文片段定位按钮 */}
                    {note.quote && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectNote(note.id);
                          onJumpToQuote(note.id);
                        }}
                        className="w-full text-left px-2 py-1 rounded-md border-l-2 text-[11px] flex items-start justify-between gap-1.5 hover:brightness-110 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--koka-bg-muted)',
                          borderLeftColor: meta.color,
                          color: 'var(--koka-text-muted)'
                        }}
                        title="点击定位到正文对应原文"
                      >
                        <span className="line-clamp-2 break-words">原文：{note.quote}</span>
                        {quoteMissing && (
                          <span
                            className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-amber-500/20 text-amber-400 text-[10px] shrink-0"
                            title="正文中未找到该原文，可能已被修改"
                          >
                            <AlertCircle className="w-2.5 h-2.5" />
                            已改
                          </span>
                        )}
                      </button>
                    )}

                    {/* 批注正文 / 原地编辑表单 */}
                    {isEditing ? (
                      <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1 flex-wrap">
                          {(['question', 'disagreement', 'answer', 'tip', 'annotation'] as const).map((k) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => setEditDraftKind(k)}
                              className="px-1.5 py-0.5 rounded border text-[10px] cursor-pointer"
                              style={
                                editDraftKind === k
                                  ? {
                                      borderColor: NOTE_KIND_META[k].color,
                                      color: NOTE_KIND_META[k].color,
                                      fontWeight: 700
                                    }
                                  : { borderColor: 'var(--koka-border)', opacity: 0.7 }
                              }
                            >
                              {NOTE_KIND_META[k].glyph} {NOTE_KIND_META[k].shortLabel}
                            </button>
                          ))}
                        </div>
                        <textarea
                          autoFocus
                          rows={3}
                          value={editDraftText}
                          onChange={(e) => setEditDraftText(e.target.value)}
                          onKeyDown={(e) => {
                            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && editDraftText.trim()) {
                              e.preventDefault();
                              onUpdateNote(note.blockIndex, editDraftText.trim(), editDraftKind);
                              setEditingNoteId(null);
                            } else if (e.key === 'Escape') {
                              setEditingNoteId(null);
                            }
                          }}
                          className="w-full px-2 py-1.5 rounded-lg border bg-transparent text-xs focus:outline-none resize-none"
                          style={{ borderColor: 'var(--koka-accent)' }}
                        />
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingNoteId(null)}
                            className="px-2 py-0.5 rounded opacity-75 hover:opacity-100 cursor-pointer"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            disabled={!editDraftText.trim()}
                            onClick={() => {
                              onUpdateNote(note.blockIndex, editDraftText.trim(), editDraftKind);
                              setEditingNoteId(null);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-white font-semibold cursor-pointer disabled:opacity-40"
                            style={{ backgroundColor: 'var(--koka-accent)' }}
                          >
                            <Check className="w-3 h-3" />
                            <span>保存</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="whitespace-pre-wrap break-words leading-relaxed">
                        {note.text || <span className="opacity-50 italic">（空正文）</span>}
                      </div>
                    )}

                    {/* 替换原文内联确认面板 */}
                    {isReplacing && (
                      <div
                        className="p-2 rounded-lg border space-y-1.5"
                        style={{
                          backgroundColor: 'var(--koka-bg-muted)',
                          borderColor: 'var(--koka-border-strong)'
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="text-[11px] font-semibold flex items-center justify-between">
                          <span>{note.quote ? '替换为新原文（同步更新正文与原文行）' : '改写批注内容'}</span>
                          <button
                            type="button"
                            onClick={() => setReplacingNoteId(null)}
                            className="opacity-70 hover:opacity-100 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                        <textarea
                          autoFocus
                          rows={2}
                          value={replaceDraft}
                          onChange={(e) => setReplaceDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && replaceDraft.trim()) {
                              e.preventDefault();
                              onReplaceQuote(note.blockIndex, replaceDraft.trim(), note.quoteOccurrence);
                              setReplacingNoteId(null);
                            }
                          }}
                          className="w-full px-2 py-1 rounded border bg-transparent text-xs focus:outline-none resize-none"
                          style={{ borderColor: 'var(--koka-border-strong)' }}
                        />
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setReplacingNoteId(null)}
                            className="px-2 py-0.5 rounded text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            disabled={!replaceDraft.trim()}
                            onClick={() => {
                              onReplaceQuote(note.blockIndex, replaceDraft.trim(), note.quoteOccurrence);
                              setReplacingNoteId(null);
                            }}
                            className="px-2.5 py-0.5 rounded text-[11px] font-semibold text-white cursor-pointer disabled:opacity-40"
                            style={{ backgroundColor: 'var(--koka-accent)' }}
                          >
                            确认替换
                          </button>
                        </div>
                      </div>
                    )}

                    {/* 回复线程 */}
                    {note.replies.length > 0 && (
                      <div
                        className="pt-1.5 border-t space-y-1.5"
                        style={{ borderColor: 'var(--koka-border)' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedReplies((prev) => ({ ...prev, [note.id]: !prev[note.id] }))
                          }
                          className="w-full flex items-center justify-between text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
                        >
                          <span>回复线程 ({note.replies.length})</span>
                          {repliesCollapsed ? (
                            <ChevronDown className="w-3 h-3" />
                          ) : (
                            <ChevronUp className="w-3 h-3" />
                          )}
                        </button>

                        {!repliesCollapsed && (
                          <div className="space-y-1.5">
                            {note.replies.map((reply, rIdx) => {
                              const replyOneBased = rIdx + 1;
                              return (
                                <div
                                  key={`${note.id}-r-${replyOneBased}`}
                                  className={`p-2 rounded-lg border text-[11.5px] space-y-1 ${
                                    reply.accepted ? 'border-emerald-500/45 bg-emerald-500/10' : ''
                                  }`}
                                  style={
                                    reply.accepted
                                      ? undefined
                                      : {
                                          backgroundColor: 'var(--koka-bg-muted)',
                                          borderColor: 'var(--koka-border)'
                                        }
                                  }
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-semibold opacity-80">
                                      💬 {reply.author || `回复 #${replyOneBased}`}
                                    </span>
                                    <div className="flex items-center gap-1">
                                      {note.quote && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onReplaceQuote(
                                              note.blockIndex,
                                              reply.text,
                                              note.quoteOccurrence,
                                              replyOneBased
                                            )
                                          }
                                          className="px-1.5 py-0.2 rounded text-[10px] opacity-70 hover:opacity-100 hover:bg-slate-500/15 cursor-pointer"
                                          title="采用此回复直接替换正文中的原文"
                                        >
                                          替换原文
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => onToggleReplyAccepted(note.blockIndex, replyOneBased)}
                                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-semibold cursor-pointer ${
                                          reply.accepted
                                            ? 'bg-emerald-500/20 text-emerald-400'
                                            : 'opacity-70 hover:opacity-100 hover:bg-slate-500/15'
                                        }`}
                                        title={reply.accepted ? '取消已采纳标记' : '标记为已采纳 ✅'}
                                      >
                                        <CheckCircle2 className="w-2.5 h-2.5" />
                                        <span>{reply.accepted ? '已采纳' : '采纳'}</span>
                                      </button>
                                    </div>
                                  </div>
                                  <div className="whitespace-pre-wrap break-words leading-relaxed">
                                    {reply.text}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* 追加回复输入框 */}
                    <div
                      className="pt-1 flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        value={replyDrafts[note.id] ?? ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [note.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.nativeEvent.isComposing) return;
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSubmitReply(note);
                          }
                        }}
                        placeholder="追加回复… (Enter / Ctrl+Enter)"
                        className="flex-1 min-w-0 px-2 py-1 rounded-lg border bg-transparent text-[11.5px] focus:outline-none"
                        style={{ borderColor: 'var(--koka-border)' }}
                      />
                      <button
                        type="button"
                        disabled={!(replyDrafts[note.id] ?? '').trim()}
                        onClick={() => handleSubmitReply(note)}
                        className="p-1.5 rounded-lg text-white cursor-pointer disabled:opacity-35 shrink-0"
                        style={{ backgroundColor: 'var(--koka-accent)' }}
                        title="发送回复"
                      >
                        <Send className="w-3 h-3" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </section>
          ))
        )}
      </div>
      </div>
    </aside>
  );
};
