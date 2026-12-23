import React, { useEffect, useMemo, useRef } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  CheckSquare,
  Code,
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
  Strikethrough,
  Table2,
  Underline as UnderlineIcon
} from 'lucide-react';
import { getBodyStartLine } from '../core/notes';

interface DocRichEditorProps {
  markdown: string;
  onChange: (nextMarkdown: string) => void;
  onSaveAsset: (filename: string, base64Data: string) => Promise<{ assetPath: string; previewUrl: string }>;
  onInsertQuickNote: (kind: 'question' | 'disagreement' | 'tip') => void;
}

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
    .trimEnd();
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('读取剪贴板图片失败'));
    reader.readAsDataURL(file);
  });
}

export const DocRichEditor: React.FC<DocRichEditorProps> = ({
  markdown,
  onChange,
  onSaveAsset,
  onInsertQuickNote
}) => {
  const { frontmatterPrefix, body } = useMemo(() => splitFrontmatter(markdown), [markdown]);
  const frontmatterRef = useRef(frontmatterPrefix);
  frontmatterRef.current = frontmatterPrefix;

  const lastEmittedBodyRef = useRef<string>(body);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const onSaveAssetRef = useRef(onSaveAsset);
  onSaveAssetRef.current = onSaveAsset;

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const extensions = useMemo(
    () => [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] }
      }),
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
        placeholder: '在此进行富文本原位写作，支持 Markdown 快捷键与直接粘贴图片…'
      })
    ],
    []
  );

  const insertImageFile = async (file: File, ed: NonNullable<typeof editor>) => {
    try {
      const dataUrl = await fileToDataUrl(file);
      const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
      const safeName = file.name && file.name.includes('.') ? file.name : `paste-${Date.now()}.${ext}`;
      const saved = await onSaveAssetRef.current(safeName, dataUrl);
      ed.chain().focus().insertContent(`![${safeName}](${saved.assetPath})\n`).run();
    } catch {
      // 忽略异常图片粘贴
    }
  };

  const editor = useEditor({
    extensions,
    content: body,
    contentType: 'markdown',
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        class: 'koka-tiptap focus:outline-none'
      },
      handlePaste: (_view, event) => {
        const items = event.clipboardData?.items;
        if (!items) return false;
        for (const item of Array.from(items)) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file && editor) {
              event.preventDefault();
              void insertImageFile(file, editor);
              return true;
            }
          }
        }
        return false;
      }
    },
    onUpdate: ({ editor: ed }) => {
      const nextBody = normalizeRichMarkdown(ed.getMarkdown());
      if (nextBody !== lastEmittedBodyRef.current) {
        lastEmittedBodyRef.current = nextBody;
        const full = frontmatterRef.current
          ? `${frontmatterRef.current}${nextBody ? `\n${nextBody}\n` : ''}`
          : `${nextBody}\n`;
        onChangeRef.current(full);
      }
    }
  });

  // 同步外部缓冲区变动（切换文档、右侧批注修改、外部文件刷新）
  useEffect(() => {
    if (!editor) return;
    const normIncoming = normalizeRichMarkdown(body);
    if (normIncoming === normalizeRichMarkdown(lastEmittedBodyRef.current)) return;
    lastEmittedBodyRef.current = body;
    editor.commands.setContent(body, { contentType: 'markdown', emitUpdate: false });
  }, [editor, body]);

  const btnCls = (active?: boolean) =>
    `p-1.5 rounded-md transition-colors cursor-pointer ${
      active ? 'text-white shadow-sm' : 'opacity-80 hover:opacity-100 hover:bg-slate-500/15'
    }`;

  const btnStyle = (active?: boolean): React.CSSProperties =>
    active ? { backgroundColor: 'var(--koka-accent)' } : { color: 'var(--koka-text-main)' };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* 紧凑富文本格式工具条 */}
      {editor && (
        <div
          className="px-4 py-1.5 border-b flex items-center gap-1 flex-wrap shrink-0 select-none"
          style={{
            backgroundColor: 'var(--koka-bg-surface)',
            borderColor: 'var(--koka-border)'
          }}
        >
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
            title="加粗"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={btnCls(editor.isActive('italic'))}
            style={btnStyle(editor.isActive('italic'))}
            title="斜体"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            className={btnCls(editor.isActive('underline'))}
            style={btnStyle(editor.isActive('underline'))}
            title="下划线"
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
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
            }
            className={btnCls(false)}
            style={btnStyle(false)}
            title="插入 3×3 表格"
          >
            <Table2 className="w-3.5 h-3.5" />
          </button>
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
            title="插入本地图片（亦支持直接 Ctrl+V 粘贴截图）"
          >
            <ImagePlus className="w-3.5 h-3.5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file && editor) void insertImageFile(file, editor);
              e.target.value = '';
            }}
          />

          <div className="ml-auto flex items-center gap-1 text-[11px]">
            <span className="opacity-55 hidden xl:inline mr-1">快捷插批注：</span>
            <button
              type="button"
              onClick={() => onInsertQuickNote('question')}
              className="px-1.5 py-0.5 rounded-md border hover:bg-rose-500/15 cursor-pointer"
              style={{ borderColor: 'var(--koka-border-strong)' }}
              title="在文末插入问题批注块"
            >
              ❓
            </button>
            <button
              type="button"
              onClick={() => onInsertQuickNote('disagreement')}
              className="px-1.5 py-0.5 rounded-md border hover:bg-blue-500/15 cursor-pointer"
              style={{ borderColor: 'var(--koka-border-strong)' }}
              title="在文末插入分歧批注块"
            >
              ⁉️
            </button>
            <button
              type="button"
              onClick={() => onInsertQuickNote('tip')}
              className="px-1.5 py-0.5 rounded-md border hover:bg-amber-500/15 cursor-pointer"
              style={{ borderColor: 'var(--koka-border-strong)' }}
              title="在文末插入提示块"
            >
              ✦
            </button>
          </div>
        </div>
      )}

      {/* Tiptap 编辑滚动区 */}
      <div className="flex-1 overflow-y-auto koka-doc-tiptap">
        <div className="max-w-[820px] mx-auto px-7 sm:px-10 py-8 pb-24">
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
    </div>
  );
};
