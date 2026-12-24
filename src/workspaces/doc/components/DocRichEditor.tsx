import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Node, mergeAttributes } from '@tiptap/core';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import { Markdown } from '@tiptap/markdown';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import Placeholder from '@tiptap/extension-placeholder';
import {
  ArrowDown,
  ArrowUp,
  Bold,
  CheckSquare,
  Code,
  Columns2,
  Crosshair,
  FileCode,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Rows2,
  Send,
  Strikethrough,
  Table2,
  Trash2,
  Type,
  Underline as UnderlineIcon,
  Undo2,
  X
} from 'lucide-react';
import {
  detectNoteKind,
  getBodyStartLine,
  NOTE_KIND_META,
  type PreviewNote,
  type PreviewNoteKind
} from '../core/notes';
import { parseTabSeparatedToTable } from '../core/docHelpers';

interface DocRichEditorProps {
  markdown: string;
  notes?: PreviewNote[];
  wideWidth?: boolean;
  resolveImageSrc?: (rawSrc: string) => string;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  onChange: (nextMarkdown: string) => void;
  onSaveAsset: (filename: string, base64Data: string) => Promise<{ assetPath: string; previewUrl: string }>;
  onCreateNoteAtCursor: (
    kind: Exclude<PreviewNoteKind, 'annotation'>,
    text: string,
    quote?: string
  ) => void;
  onFocusNoteInPanel?: (noteId: string) => void;
  onMoveNoteBlock?: (blockIndex: number, direction: 'up' | 'down') => void;
  onDeleteNoteBlock?: (blockIndex: number) => void;
  onScrollLayout?: () => void;
  onNotify?: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

interface RichContextMenuState {
  x: number;
  y: number;
  selectedText: string;
  paragraphText: string;
  canConvertParagraph: boolean;
}

interface InlineNoteComposerState {
  kind: Exclude<PreviewNoteKind, 'annotation'>;
  quote: string;
  draftText: string;
}

const COMPOSER_KINDS: Array<{ kind: Exclude<PreviewNoteKind, 'annotation'>; glyph: string; label: string }> = [
  { kind: 'question', glyph: '❓', label: '问题' },
  { kind: 'disagreement', glyph: '⁉️', label: '分歧' },
  { kind: 'answer', glyph: '💬', label: '回答' },
  { kind: 'tip', glyph: '✦', label: '提示' }
];

function splitFrontmatter(src: string): { frontmatterPrefix: string; body: string } {
  const normalized = src.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const start = getBodyStartLine(lines);
  if (start === 0) return { frontmatterPrefix: '', body: normalized };
  return {
    frontmatterPrefix: `${lines.slice(0, start).join('\n')}\n`,
    body: lines.slice(start).join('\n')
  };
}

function normalizeRichMarkdown(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/^(?:&nbsp;|\u00a0)+$/gm, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('读取图片文件失败'));
    reader.readAsDataURL(file);
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildHtmlTableFromRows(rows: string[][]): string {
  if (!rows.length) return '';
  const [header, ...body] = rows;
  const thead = `<tr>${header!.map((c) => `<th><p>${escapeHtml(c)}</p></th>`).join('')}</tr>`;
  const tbody = body
    .map((r) => `<tr>${r.map((c) => `<td><p>${escapeHtml(c)}</p></td>`).join('')}</tr>`)
    .join('');
  return `<table><tbody>${thead}${tbody}</tbody></table>`;
}

/** 将光标所在表格转为普通段落（每行以 ` | ` 分隔，还原 KOKA-MKEditor 表内「转文本」交互）。 */
function convertActiveTableToText(ed: Editor): boolean {
  const { state } = ed;
  const { $from } = state.selection;
  let tableDepth = -1;
  for (let d = $from.depth; d > 0; d -= 1) {
    if ($from.node(d).type.name === 'table') {
      tableDepth = d;
      break;
    }
  }
  if (tableDepth < 0) return false;

  const tableNode = $from.node(tableDepth);
  const fromPos = $from.before(tableDepth);
  const toPos = $from.after(tableDepth);
  const rowLines: string[] = [];

  tableNode.forEach((rowNode) => {
    const cells: string[] = [];
    rowNode.forEach((cellNode) => {
      cells.push(cellNode.textContent.replace(/\s+/g, ' ').trim());
    });
    if (cells.some(Boolean)) {
      rowLines.push(cells.join(' | '));
    }
  });

  const html = rowLines.length
    ? rowLines.map((line) => `<p>${escapeHtml(line)}</p>`).join('')
    : '<p></p>';
  ed.chain().focus().deleteRange({ from: fromPos, to: toPos }).insertContentAt(fromPos, html).run();
  return true;
}

export const DocRichEditor: React.FC<DocRichEditorProps> = ({
  markdown,
  notes = [],
  wideWidth = false,
  resolveImageSrc,
  scrollContainerRef,
  onChange,
  onSaveAsset,
  onCreateNoteAtCursor,
  onFocusNoteInPanel,
  onMoveNoteBlock,
  onDeleteNoteBlock,
  onScrollLayout,
  onNotify
}) => {
  const { frontmatterPrefix, body } = useMemo(() => splitFrontmatter(markdown), [markdown]);
  const frontmatterRef = useRef(frontmatterPrefix);
  frontmatterRef.current = frontmatterPrefix;

  const resolveImageSrcRef = useRef(resolveImageSrc);
  resolveImageSrcRef.current = resolveImageSrc;

  const lastEmittedBodyRef = useRef<string>(body);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const onSaveAssetRef = useRef(onSaveAsset);
  onSaveAssetRef.current = onSaveAsset;

  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;

  const onScrollLayoutRef = useRef(onScrollLayout);
  onScrollLayoutRef.current = onScrollLayout;

  const editorRef = useRef<Editor | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [contextMenu, setContextMenu] = useState<RichContextMenuState | null>(null);
  const [noteComposer, setNoteComposer] = useState<InlineNoteComposerState | null>(null);
  const [tablePickerOpen, setTablePickerOpen] = useState(false);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  const [activeNoteInCursor, setActiveNoteInCursor] = useState<PreviewNote | null>(null);

  // 原生轻量图片节点：DOM 渲染时解析桌面/示范可访问 URL，序列化回写严格保留原始相对路径 `assets/...`
  const docImageExtension = useMemo(
    () =>
      Node.create({
        name: 'image',
        group: 'inline',
        inline: true,
        draggable: true,
        atom: true,
        addAttributes() {
          return {
            src: {
              default: '',
              parseHTML: (el) => el.getAttribute('data-raw-src') || el.getAttribute('src') || ''
            },
            alt: { default: '' },
            title: { default: null }
          };
        },
        parseHTML() {
          return [{ tag: 'img[src]' }];
        },
        renderHTML({ HTMLAttributes }) {
          const rawSrc = String(HTMLAttributes.src ?? '');
          const resolved = resolveImageSrcRef.current ? resolveImageSrcRef.current(rawSrc) : rawSrc;
          return [
            'img',
            mergeAttributes(HTMLAttributes, {
              src: resolved || rawSrc,
              'data-raw-src': rawSrc,
              class: 'max-w-full rounded-lg border border-slate-500/30 my-2 inline-block'
            })
          ];
        },
        markdownTokenName: 'image',
        parseMarkdown(token, helpers) {
          const t = token as { href?: string; text?: string; title?: string };
          return helpers.createNode('image', {
            src: t.href ?? '',
            alt: t.text ?? '',
            title: t.title ?? null
          });
        },
        renderMarkdown(node) {
          const attrs = (node.attrs ?? {}) as { src?: string; alt?: string; title?: string };
          const src = String(attrs.src ?? '');
          const alt = String(attrs.alt ?? '').replace(/\]/g, '\\]');
          const title = attrs.title ? ` "${String(attrs.title).replace(/"/g, '\\"')}"` : '';
          return `![${alt}](${src}${title})`;
        }
      }),
    []
  );

  const extensions = useMemo(
    () => [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] }
      }),
      Underline,
      docImageExtension,
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      Markdown.configure({
        markedOptions: {
          gfm: true,
          breaks: false
        }
      }),
      Placeholder.configure({
        placeholder: '在此进行原位写作，支持 Markdown 快捷键、截图粘贴/拖图与 Excel 制表符粘贴转表格…'
      })
    ],
    [docImageExtension]
  );

  const insertImageFile = async (file: File, ed: Editor) => {
    const allowed = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml'];
    if (!allowed.includes(file.type)) {
      onNotifyRef.current?.('仅支持插入 PNG / JPG / GIF / WebP / SVG 格式图片', 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      onNotifyRef.current?.('单张图片不能超过 8 MB，请压缩后再插入', 'error');
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg').replace('svg+xml', 'svg') || 'png';
      const safeName = file.name && file.name.includes('.') ? file.name : `paste-${Date.now()}.${ext}`;
      const saved = await onSaveAssetRef.current(safeName, dataUrl);
      ed.chain()
        .focus()
        .insertContent({
          type: 'image',
          attrs: { src: saved.assetPath, alt: safeName }
        })
        .run();
    } catch (err) {
      onNotifyRef.current?.(err instanceof Error ? err.message : '插入图片失败', 'error');
    }
  };

  const editor = useEditor({
    extensions,
    content: body,
    contentType: 'markdown',
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        class: 'koka-tiptap select-text focus:outline-none'
      },
      handlePaste: (_view, event) => {
        const activeEd = editorRef.current;
        if (!activeEd) return false;
        const items = event.clipboardData?.items;
        if (items) {
          for (const item of Array.from(items)) {
            if (item.type.startsWith('image/')) {
              const file = item.getAsFile();
              if (file) {
                event.preventDefault();
                void insertImageFile(file, activeEd);
                return true;
              }
            }
          }
        }
        // 支持从 Excel / WPS 复制含制表符的多列表格直接粘贴转成 GFM 表格
        const plainText = event.clipboardData?.getData('text/plain') ?? '';
        const tsvRows = parseTabSeparatedToTable(plainText);
        if (tsvRows && !activeEd.isActive('codeBlock')) {
          event.preventDefault();
          activeEd.chain().focus().insertContent(buildHtmlTableFromRows(tsvRows)).run();
          onNotifyRef.current?.(
            `已自动转换为 ${tsvRows.length}×${tsvRows[0]?.length ?? 0} 表格（可 Ctrl+Z 撤销）`,
            'success'
          );
          return true;
        }
        return false;
      },
      handleDrop: (_view, event) => {
        const activeEd = editorRef.current;
        if (!activeEd) return false;
        const files = event.dataTransfer?.files;
        if (!files || files.length === 0) return false;
        const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
        if (imageFiles.length === 0) return false;
        event.preventDefault();
        for (const imgFile of imageFiles) {
          void insertImageFile(imgFile, activeEd);
        }
        return true;
      }
    },
    onUpdate: ({ editor: ed }) => {
      const nextBody = normalizeRichMarkdown(ed.getMarkdown());
      if (nextBody !== normalizeRichMarkdown(lastEmittedBodyRef.current)) {
        lastEmittedBodyRef.current = nextBody;
        const full = frontmatterRef.current
          ? `${frontmatterRef.current}${nextBody ? `${nextBody}\n` : ''}`
          : `${nextBody}\n`;
        onChangeRef.current(full);
      }
    }
  });

  editorRef.current = editor;

  // 同步外部缓冲区变动（切换文档、右侧批注修改、外部文件刷新）
  useEffect(() => {
    if (!editor) return;
    const normIncoming = normalizeRichMarkdown(body);
    if (normIncoming === normalizeRichMarkdown(lastEmittedBodyRef.current)) return;
    lastEmittedBodyRef.current = body;
    editor.commands.setContent(body, { contentType: 'markdown', emitUpdate: false });
  }, [editor, body]);

  // 自动识别编辑态内的五色批注引用块并同步 data-note-kind 属性 + 通知重绘连线
  useEffect(() => {
    if (!editor) return;
    const decorateBlocks = () => {
      const pm = editor.view?.dom as HTMLElement | undefined;
      if (!pm) return;
      pm.querySelectorAll<HTMLElement>('blockquote').forEach((bq) => {
        const firstLine = (bq.textContent ?? '').trim().split('\n')[0]?.trim() ?? '';
        const detected = detectNoteKind(firstLine);
        if (detected) {
          bq.dataset.noteKind = detected.kind;
        } else {
          delete bq.dataset.noteKind;
        }
      });
      onScrollLayoutRef.current?.();
    };
    const raf = window.requestAnimationFrame(decorateBlocks);
    return () => window.cancelAnimationFrame(raf);
  }, [editor, body, notes]);

  // 追踪光标是否位于某个批注引用块内，联动显示原位批注操作条
  useEffect(() => {
    if (!editor) {
      setActiveNoteInCursor(null);
      return;
    }
    const syncActiveBlockNote = () => {
      if (!editor.isActive('blockquote')) {
        setActiveNoteInCursor(null);
        return;
      }
      const { $from } = editor.state.selection;
      let bqDepth = -1;
      for (let d = $from.depth; d > 0; d -= 1) {
        if ($from.node(d).type.name === 'blockquote') {
          bqDepth = d;
          break;
        }
      }
      if (bqDepth < 0) {
        setActiveNoteInCursor(null);
        return;
      }
      const targetPos = $from.before(bqDepth);
      let bqIdx = 0;
      let matchedIdx = -1;
      editor.state.doc.forEach((child, offset) => {
        if (child.type.name === 'blockquote') {
          if (offset === targetPos) matchedIdx = bqIdx;
          bqIdx += 1;
        }
      });
      const hit =
        matchedIdx >= 0
          ? notes.find((n) => n.blockIndex === matchedIdx) ?? null
          : null;
      setActiveNoteInCursor(hit);
    };
    syncActiveBlockNote();
    editor.on('selectionUpdate', syncActiveBlockNote);
    editor.on('update', syncActiveBlockNote);
    return () => {
      editor.off('selectionUpdate', syncActiveBlockNote);
      editor.off('update', syncActiveBlockNote);
    };
  }, [editor, notes]);

  // 打开原位批注输入弹层（自动带入当前选区文本或光标所在段落作为原文）
  const openInlineNoteComposer = (
    kind: Exclude<PreviewNoteKind, 'annotation'>,
    explicitQuote?: string
  ) => {
    let quote = explicitQuote?.trim() ?? '';
    if (!quote && editor) {
      const { from, to, $from } = editor.state.selection;
      const selText = from !== to ? editor.state.doc.textBetween(from, to, ' ').trim() : '';
      const paraText =
        !editor.isActive('blockquote') && !editor.isActive('codeBlock')
          ? ($from.parent?.textContent?.trim() ?? '')
          : '';
      quote = (selText || paraText).slice(0, 200);
    }
    setNoteComposer({
      kind,
      quote,
      draftText: ''
    });
  };

  const handleSubmitInlineComposer = () => {
    if (!noteComposer || !noteComposer.draftText.trim()) return;
    onCreateNoteAtCursor(
      noteComposer.kind,
      noteComposer.draftText.trim(),
      noteComposer.quote.trim() || undefined
    );
    setNoteComposer(null);
  };

  const insertSizedTable = (rows: number, cols: number) => {
    if (!editor) return;
    const safeRows = Math.max(2, Math.min(12, Math.round(rows)));
    const safeCols = Math.max(2, Math.min(8, Math.round(cols)));
    const prevTableCount = (() => {
      let count = 0;
      editor.state.doc.descendants((n) => {
        if (n.type.name === 'table') count += 1;
      });
      return count;
    })();
    const ok = editor
      .chain()
      .focus()
      .insertTable({ rows: safeRows, cols: safeCols, withHeaderRow: true })
      .run();
    if (!ok) {
      editor
        .chain()
        .focus('end')
        .insertContent('<p></p>')
        .insertTable({ rows: safeRows, cols: safeCols, withHeaderRow: true })
        .run();
    }
    if (!editor.isActive('table')) {
      let seenTables = 0;
      let targetCellPos: number | null = null;
      editor.state.doc.descendants((node, pos) => {
        if (targetCellPos !== null) return false;
        if (node.type.name === 'table') {
          seenTables += 1;
          if (seenTables > prevTableCount) {
            node.descendants((child, relPos) => {
              if (targetCellPos !== null) return false;
              if (child.type.name === 'paragraph') {
                targetCellPos = pos + 1 + relPos + 1;
                return false;
              }
              return true;
            });
          }
          return false;
        }
        return true;
      });
      if (targetCellPos !== null) {
        editor.chain().focus().setTextSelection(targetCellPos).run();
      }
    }
    setTablePickerOpen(false);
  };

  // 关闭编辑态右键菜单
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const handleEditorContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!editor) return;
    const target = e.target as HTMLElement | null;
    if (!target?.closest('.ProseMirror')) return;
    e.preventDefault();

    const { state } = editor;
    const { from, to, $from } = state.selection;
    const selectedText = from !== to ? state.doc.textBetween(from, to, ' ').trim() : '';
    const parentNode = $from.parent;
    const paragraphText = parentNode?.textContent?.trim() ?? '';
    const inTable = editor.isActive('table');
    const inBlockquote = editor.isActive('blockquote');
    const inCodeBlock = editor.isActive('codeBlock');
    const inHeading = editor.isActive('heading');
    const inList = editor.isActive('bulletList') || editor.isActive('orderedList') || editor.isActive('taskList');

    const canConvertParagraph = Boolean(
      paragraphText && !inTable && !inBlockquote && !inCodeBlock && !inHeading && !inList
    );

    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - 224));
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - 240));

    setContextMenu({
      x,
      y,
      selectedText,
      paragraphText,
      canConvertParagraph
    });
  };

  const convertCurrentParagraphToNote = (kind: Exclude<PreviewNoteKind, 'answer' | 'annotation'>) => {
    if (!editor) return;
    const { $from } = editor.state.selection;
    const text = $from.parent.textContent.trim();
    if (!text) return;
    const prefix = kind === 'question' ? '❓ ' : kind === 'disagreement' ? '⁉️ ' : '[!TIP]\n';
    const startPos = $from.before($from.depth);
    const endPos = $from.after($from.depth);
    const html =
      kind === 'tip'
        ? `<blockquote><p>[!TIP]</p><p>${escapeHtml(text)}</p></blockquote>`
        : `<blockquote><p>${prefix}${escapeHtml(text)}</p></blockquote>`;
    editor.chain().focus().deleteRange({ from: startPos, to: endPos }).insertContentAt(startPos, html).run();
    onNotifyRef.current?.('已将当前段落转为批注块', 'success');
  };

  const btnCls = (active?: boolean) =>
    `p-1.5 rounded-md transition-colors cursor-pointer ${
      active ? 'text-white shadow-sm' : 'opacity-80 hover:opacity-100 hover:bg-slate-500/15'
    }`;

  const btnStyle = (active?: boolean): React.CSSProperties =>
    active ? { backgroundColor: 'var(--koka-accent)' } : { color: 'var(--koka-text-main)' };

  const inTable = Boolean(editor?.isActive('table'));

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden relative">
      {/* 紧凑富文本格式工具条 */}
      {editor && (
        <div
          className="px-4 py-1.5 border-b flex items-center gap-1 flex-wrap shrink-0 select-none relative"
          style={{
            backgroundColor: 'var(--koka-bg-surface)',
            borderColor: 'var(--koka-border)'
          }}
        >
          <button
            type="button"
            disabled={!editor.can().undo()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().undo().run()}
            className={`${btnCls(false)} disabled:opacity-35`}
            style={btnStyle(false)}
            title="撤销 (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!editor.can().redo()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().redo().run()}
            className={`${btnCls(false)} disabled:opacity-35`}
            style={btnStyle(false)}
            title="重做 (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 mx-1" style={{ backgroundColor: 'var(--koka-border-strong)' }} />

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
            className={btnCls(editor.isActive('heading', { level: 1 }))}
            style={btnStyle(editor.isActive('heading', { level: 1 }))}
            title="一级标题"
          >
            <Heading1 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            className={btnCls(editor.isActive('heading', { level: 2 }))}
            style={btnStyle(editor.isActive('heading', { level: 2 }))}
            title="二级标题"
          >
            <Heading2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            className={btnCls(editor.isActive('heading', { level: 3 }))}
            style={btnStyle(editor.isActive('heading', { level: 3 }))}
            title="三级标题"
          >
            <Heading3 className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 mx-1" style={{ backgroundColor: 'var(--koka-border-strong)' }} />

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={btnCls(editor.isActive('bold'))}
            style={btnStyle(editor.isActive('bold'))}
            title="加粗 (Ctrl+B)"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={btnCls(editor.isActive('italic'))}
            style={btnStyle(editor.isActive('italic'))}
            title="斜体 (Ctrl+I)"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            className={btnCls(editor.isActive('underline'))}
            style={btnStyle(editor.isActive('underline'))}
            title="下划线 (Ctrl+U)"
          >
            <UnderlineIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleStrike().run()}
            className={btnCls(editor.isActive('strike'))}
            style={btnStyle(editor.isActive('strike'))}
            title="删除线"
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleCode().run()}
            className={btnCls(editor.isActive('code'))}
            style={btnStyle(editor.isActive('code'))}
            title="行内代码"
          >
            <Code className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 mx-1" style={{ backgroundColor: 'var(--koka-border-strong)' }} />

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={btnCls(editor.isActive('bulletList'))}
            style={btnStyle(editor.isActive('bulletList'))}
            title="无序列表"
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            className={btnCls(editor.isActive('orderedList'))}
            style={btnStyle(editor.isActive('orderedList'))}
            title="有序列表"
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleTaskList().run()}
            className={btnCls(editor.isActive('taskList'))}
            style={btnStyle(editor.isActive('taskList'))}
            title="待办清单"
          >
            <CheckSquare className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            className={btnCls(editor.isActive('blockquote'))}
            style={btnStyle(editor.isActive('blockquote'))}
            title="引用块"
          >
            <Quote className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
            className={btnCls(editor.isActive('codeBlock'))}
            style={btnStyle(editor.isActive('codeBlock'))}
            title="代码块"
          >
            <FileCode className="w-3.5 h-3.5" />
          </button>
          <div className="relative">
            <button
              type="button"
              data-testid="doc-insert-table-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setTablePickerOpen((v) => !v)}
              className={btnCls(inTable || tablePickerOpen)}
              style={btnStyle(inTable || tablePickerOpen)}
              title="插入自定义行列数表格（也支持直接粘贴 Excel/WPS 表格）"
            >
              <Table2 className="w-3.5 h-3.5" />
            </button>

            {tablePickerOpen && (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                className="absolute left-0 top-full mt-1.5 z-40 w-56 rounded-xl border shadow-2xl p-3 space-y-2.5 text-xs"
                style={{
                  backgroundColor: 'var(--koka-bg-elevated)',
                  borderColor: 'var(--koka-border-strong)',
                  color: 'var(--koka-text-main)'
                }}
              >
                <div className="flex items-center justify-between font-semibold">
                  <span>插入表格</span>
                  <button
                    type="button"
                    onClick={() => setTablePickerOpen(false)}
                    className="opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <label className="space-y-1">
                    <span className="opacity-75">行数 (2–12)</span>
                    <input
                      type="number"
                      min={2}
                      max={12}
                      value={tableRows}
                      onChange={(e) => setTableRows(Number(e.target.value) || 3)}
                      className="w-full px-2 py-1 rounded border bg-transparent font-mono"
                      style={{ borderColor: 'var(--koka-border-strong)' }}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="opacity-75">列数 (2–8)</span>
                    <input
                      type="number"
                      min={2}
                      max={8}
                      value={tableCols}
                      onChange={(e) => setTableCols(Number(e.target.value) || 3)}
                      className="w-full px-2 py-1 rounded border bg-transparent font-mono"
                      style={{ borderColor: 'var(--koka-border-strong)' }}
                    />
                  </label>
                </div>
                <div className="flex items-center gap-1 flex-wrap text-[10.5px]">
                  {[
                    [3, 3],
                    [4, 4],
                    [5, 3]
                  ].map(([r, c]) => (
                    <button
                      key={`${r}x${c}`}
                      type="button"
                      onClick={() => insertSizedTable(r!, c!)}
                      className="px-2 py-0.5 rounded border hover:bg-slate-500/15 cursor-pointer font-mono"
                      style={{ borderColor: 'var(--koka-border-strong)' }}
                    >
                      {r}×{c}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => insertSizedTable(tableRows, tableCols)}
                    className="ml-auto px-2.5 py-1 rounded-md text-white font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--koka-accent)' }}
                  >
                    插入
                  </button>
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().setHorizontalRule().run()}
            className={btnCls(false)}
            style={btnStyle(false)}
            title="分割线"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={btnCls(false)}
            style={btnStyle(false)}
            title="插入本地图片（支持直接 Ctrl+V 粘贴截图或拖拽图片到正文）"
          >
            <ImagePlus className="w-3.5 h-3.5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file && editor) void insertImageFile(file, editor);
              e.target.value = '';
            }}
          />

          <div className="ml-auto flex items-center gap-1 text-[11px]">
            <span className="opacity-55 hidden xl:inline mr-1">插入批注：</span>
            <button
              type="button"
              onClick={() => openInlineNoteComposer('question')}
              className="px-1.5 py-0.5 rounded-md border hover:bg-rose-500/15 cursor-pointer"
              style={{ borderColor: 'var(--koka-border-strong)' }}
              title="在光标所在段落后插入 ❓ 问题批注"
            >
              ❓
            </button>
            <button
              type="button"
              onClick={() => openInlineNoteComposer('disagreement')}
              className="px-1.5 py-0.5 rounded-md border hover:bg-blue-500/15 cursor-pointer"
              style={{ borderColor: 'var(--koka-border-strong)' }}
              title="在光标所在段落后插入 ⁉️ 分歧批注"
            >
              ⁉️
            </button>
            <button
              type="button"
              onClick={() => openInlineNoteComposer('answer')}
              className="px-1.5 py-0.5 rounded-md border hover:bg-slate-500/15 cursor-pointer"
              style={{ borderColor: 'var(--koka-border-strong)' }}
              title="在光标所在段落后插入 💬 回答/结论批注"
            >
              💬
            </button>
            <button
              type="button"
              onClick={() => openInlineNoteComposer('tip')}
              className="px-1.5 py-0.5 rounded-md border hover:bg-amber-500/15 cursor-pointer"
              style={{ borderColor: 'var(--koka-border-strong)' }}
              title="在光标所在段落后插入 ✦ 提示块"
            >
              ✦
            </button>
          </div>
        </div>
      )}

      {/* 光标在批注块内时显示的原位快捷批注操作条（对齐 KOKA-MKEditor §4.2） */}
      {editor && activeNoteInCursor && (
        <div
          data-testid="doc-active-note-bar"
          className="px-4 py-1 border-b flex items-center gap-1.5 flex-wrap shrink-0 text-[11px] select-none"
          style={{
            backgroundColor: 'var(--koka-bg-elevated)',
            borderColor: 'var(--koka-border)'
          }}
        >
          <span
            className="font-bold inline-flex items-center gap-1 mr-1"
            style={{ color: NOTE_KIND_META[activeNoteInCursor.kind].color }}
          >
            <span>{NOTE_KIND_META[activeNoteInCursor.kind].glyph}</span>
            <span>当前批注 · {activeNoteInCursor.kindLabel} (L{activeNoteInCursor.line})</span>
          </span>
          {onFocusNoteInPanel && (
            <button
              type="button"
              onClick={() => onFocusNoteInPanel(activeNoteInCursor.id)}
              className="px-2 py-0.5 rounded border hover:bg-slate-500/15 inline-flex items-center gap-1 cursor-pointer font-medium"
              style={{ borderColor: 'var(--koka-border-strong)' }}
              title="在右侧批注栏展开并定位该批注卡片（可回复、采纳或替换原文）"
            >
              <Crosshair className="w-3 h-3" /> 在右侧栏管理/回复
            </button>
          )}
          {onMoveNoteBlock && (
            <>
              <button
                type="button"
                onClick={() => onMoveNoteBlock(activeNoteInCursor.blockIndex, 'up')}
                className="px-1.5 py-0.5 rounded border hover:bg-slate-500/15 inline-flex items-center gap-0.5 cursor-pointer"
                style={{ borderColor: 'var(--koka-border-strong)' }}
                title="同节内上移批注"
              >
                <ArrowUp className="w-3 h-3" /> 上移
              </button>
              <button
                type="button"
                onClick={() => onMoveNoteBlock(activeNoteInCursor.blockIndex, 'down')}
                className="px-1.5 py-0.5 rounded border hover:bg-slate-500/15 inline-flex items-center gap-0.5 cursor-pointer"
                style={{ borderColor: 'var(--koka-border-strong)' }}
                title="同节内下移批注"
              >
                <ArrowDown className="w-3 h-3" /> 下移
              </button>
            </>
          )}
          {onDeleteNoteBlock && (
            <button
              type="button"
              onClick={() => onDeleteNoteBlock(activeNoteInCursor.blockIndex)}
              className="px-2 py-0.5 rounded border border-rose-500/40 text-rose-400 hover:bg-rose-500/15 inline-flex items-center gap-1 cursor-pointer ml-auto"
              title="删除此批注块"
            >
              <Trash2 className="w-3 h-3" /> 删除批注
            </button>
          )}
        </div>
      )}

      {/* 原位新建批注弹层（彻底替代硬编码占位文本） */}
      {noteComposer && (
        <div
          data-testid="doc-rich-note-composer"
          className="px-4 py-2.5 border-b space-y-2 text-xs shrink-0"
          style={{
            backgroundColor: 'var(--koka-bg-elevated)',
            borderColor: 'var(--koka-border-strong)'
          }}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 flex-wrap">
              <span className="font-bold mr-1">新建批注：</span>
              {COMPOSER_KINDS.map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => setNoteComposer((prev) => (prev ? { ...prev, kind: item.kind } : null))}
                  className="px-2 py-0.5 rounded-md border text-[11px] cursor-pointer"
                  style={
                    noteComposer.kind === item.kind
                      ? {
                          borderColor: NOTE_KIND_META[item.kind].color,
                          color: NOTE_KIND_META[item.kind].color,
                          backgroundColor: 'var(--koka-bg-surface)',
                          fontWeight: 700
                        }
                      : { borderColor: 'var(--koka-border)', opacity: 0.75 }
                  }
                >
                  {item.glyph} {item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setNoteComposer(null)}
              className="p-0.5 rounded opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] opacity-70 shrink-0">关联原文：</span>
            <input
              type="text"
              value={noteComposer.quote}
              onChange={(e) => setNoteComposer((prev) => (prev ? { ...prev, quote: e.target.value } : null))}
              placeholder="留空则创建无原文独立批注，填写则锚定到对应正文…"
              className="flex-1 min-w-0 px-2 py-1 rounded-md border bg-transparent text-[11px] focus:outline-none"
              style={{ borderColor: 'var(--koka-border)' }}
            />
          </div>

          <textarea
            autoFocus
            rows={2}
            value={noteComposer.draftText}
            onChange={(e) => setNoteComposer((prev) => (prev ? { ...prev, draftText: e.target.value } : null))}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                handleSubmitInlineComposer();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setNoteComposer(null);
              }
            }}
            placeholder="输入批注正文… (Ctrl+Enter 立即写入当前段落之后)"
            className="w-full px-2.5 py-1.5 rounded-lg border bg-transparent text-xs focus:outline-none resize-none"
            style={{ borderColor: 'var(--koka-border-strong)' }}
          />

          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setNoteComposer(null)}
              className="px-2 py-1 rounded opacity-75 hover:opacity-100 cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!noteComposer.draftText.trim()}
              onClick={handleSubmitInlineComposer}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-white font-semibold cursor-pointer disabled:opacity-40"
              style={{ backgroundColor: NOTE_KIND_META[noteComposer.kind].color }}
            >
              <Send className="w-3 h-3" />
              <span>写入批注</span>
            </button>
          </div>
        </div>
      )}

      {/* 光标在表格内时自动显示的表内工具条（还原 KOKA-MKEditor §3.3） */}
      {editor && inTable && (
        <div
          data-testid="doc-table-toolbar"
          className="px-4 py-1 border-b flex items-center gap-1.5 flex-wrap shrink-0 text-[11px] select-none"
          style={{
            backgroundColor: 'var(--koka-bg-elevated)',
            borderColor: 'var(--koka-border)'
          }}
        >
          <span className="font-semibold opacity-70 mr-1 inline-flex items-center gap-1">
            <Table2 className="w-3 h-3" style={{ color: 'var(--koka-accent)' }} />
            <span>表内工具</span>
          </span>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().addRowAfter().run()}
            className="px-2 py-0.5 rounded border hover:bg-slate-500/15 inline-flex items-center gap-1 cursor-pointer"
            style={{ borderColor: 'var(--koka-border-strong)' }}
          >
            <Rows2 className="w-3 h-3" /> ＋行
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().addColumnAfter().run()}
            className="px-2 py-0.5 rounded border hover:bg-slate-500/15 inline-flex items-center gap-1 cursor-pointer"
            style={{ borderColor: 'var(--koka-border-strong)' }}
          >
            <Columns2 className="w-3 h-3" /> ＋列
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().deleteRow().run()}
            className="px-2 py-0.5 rounded border hover:bg-slate-500/15 cursor-pointer"
            style={{ borderColor: 'var(--koka-border-strong)' }}
          >
            −行
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().deleteColumn().run()}
            className="px-2 py-0.5 rounded border hover:bg-slate-500/15 cursor-pointer"
            style={{ borderColor: 'var(--koka-border-strong)' }}
          >
            −列
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (convertActiveTableToText(editor)) {
                onNotifyRef.current?.('已将表格转为普通段落（可 Ctrl+Z 撤销）', 'info');
              }
            }}
            className="px-2 py-0.5 rounded border hover:bg-slate-500/15 inline-flex items-center gap-1 cursor-pointer"
            style={{ borderColor: 'var(--koka-border-strong)' }}
            title="将整张表格按行转为普通文本段落"
          >
            <Type className="w-3 h-3" /> 转文本
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().deleteTable().run()}
            className="px-2 py-0.5 rounded border border-rose-500/40 text-rose-400 hover:bg-rose-500/15 inline-flex items-center gap-1 cursor-pointer ml-auto"
          >
            <Trash2 className="w-3 h-3" /> 删除表格
          </button>
        </div>
      )}

      {/* Tiptap 编辑滚动区 */}
      <div
        ref={scrollContainerRef}
        onScroll={() => onScrollLayoutRef.current?.()}
        onContextMenu={handleEditorContextMenu}
        className="flex-1 overflow-y-auto koka-doc-tiptap"
      >
        <div
          className={`${
            wideWidth ? 'max-w-none px-6 sm:px-10' : 'max-w-[860px] mx-auto px-7 sm:px-10'
          } py-8 pb-24 transition-all`}
        >
          {frontmatterPrefix && (
            <div
              className="mb-4 px-3 py-1.5 rounded-lg border text-[11px] opacity-70"
              style={{
                backgroundColor: 'var(--koka-bg-surface)',
                borderColor: 'var(--koka-border)'
              }}
            >
              已自动保护文档顶部 YAML Frontmatter（如需编辑元数据请切至「Markdown 源码」视图）
            </div>
          )}
          <EditorContent editor={editor} />
        </div>
      </div>

      {/* 编辑态正文右键快捷批注菜单（还原 KOKA-MKEditor §4.1） */}
      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
          className="fixed z-50 w-52 rounded-xl border shadow-2xl p-1.5 space-y-0.5 text-xs select-none"
          data-testid="doc-rich-context-menu"
        >
          <div
            className="rounded-lg p-1 space-y-0.5"
            style={{
              backgroundColor: 'var(--koka-bg-elevated)',
              borderColor: 'var(--koka-border-strong)',
              color: 'var(--koka-text-main)'
            }}
          >
            <div className="px-2 py-1 text-[10px] font-semibold opacity-65">
              {contextMenu.selectedText ? '针对所选原文插入批注' : '针对当前段落插入批注'}
            </div>
            {(
              [
                { kind: 'question', label: '❓ 插入问题批注' },
                { kind: 'disagreement', label: '⁉️ 插入分歧批注' },
                { kind: 'answer', label: '💬 插入回答/结论批注' },
                { kind: 'tip', label: '✦ 插入写作提示' }
              ] as const
            ).map((item) => (
              <button
                key={item.kind}
                type="button"
                onClick={() => {
                  const quote = (contextMenu.selectedText || contextMenu.paragraphText).slice(0, 200) || '';
                  openInlineNoteComposer(item.kind, quote);
                  setContextMenu(null);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-left hover:bg-slate-500/15 cursor-pointer"
              >
                {item.label}
              </button>
            ))}

            {contextMenu.canConvertParagraph && (
              <>
                <div className="my-1 border-t" style={{ borderColor: 'var(--koka-border)' }} />
                <div className="px-2 py-1 text-[10px] font-semibold opacity-65">整段转为批注块</div>
                <button
                  type="button"
                  onClick={() => {
                    convertCurrentParagraphToNote('question');
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left hover:bg-slate-500/15 cursor-pointer"
                >
                  ❓ 转为问题批注
                </button>
                <button
                  type="button"
                  onClick={() => {
                    convertCurrentParagraphToNote('disagreement');
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left hover:bg-slate-500/15 cursor-pointer"
                >
                  ⁉️ 转为分歧批注
                </button>
                <button
                  type="button"
                  onClick={() => {
                    convertCurrentParagraphToNote('tip');
                    setContextMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left hover:bg-slate-500/15 cursor-pointer"
                >
                  ✦ 转为提示批注
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
