import { NOTE_KIND_META, type HeadingEntry, type PreviewNote } from './notes';

/** SVG 贝塞尔连线三态显示模式（对齐 KOKA-MKEditor：当前 -> 全部 -> 关闭）。 */
export type LineDisplayMode = 'current' | 'all' | 'off';

/** 右侧批注栏分组视图模式：按二级标题分块 / 按一级标题分块 / 全部平铺。 */
export type NoteGroupMode = 'h2' | 'h1' | 'flat';

export interface GroupedNoteSection {
  key: string;
  heading: string;
  headingLine: number;
  items: PreviewNote[];
}

export function nextLineDisplayMode(current: LineDisplayMode): LineDisplayMode {
  if (current === 'current') return 'all';
  if (current === 'all') return 'off';
  return 'current';
}

export function getLineDisplayModeLabel(mode: LineDisplayMode): string {
  switch (mode) {
    case 'current':
      return '连线: 当前';
    case 'all':
      return '连线: 全部';
    case 'off':
      return '连线: 关闭';
  }
}

export function getNoteGroupModeLabel(mode: NoteGroupMode): string {
  switch (mode) {
    case 'h2':
      return '按二级分块';
    case 'h1':
      return '按一级分块';
    case 'flat':
      return '全部平铺';
  }
}

/**
 * 按指定分组模式整理批注列表：
 * - `flat`：全部平铺在一个列表内；
 * - `h1`：按最近的一级标题分块；
 * - `h2`：按最近的二级（或更上级）标题分块；若全文仅有 H1 自动按 H1，无标题归入「文档批注」。
 */
export function groupNotesByMode(
  notes: PreviewNote[],
  headings: HeadingEntry[],
  mode: NoteGroupMode
): GroupedNoteSection[] {
  if (notes.length === 0) return [];
  if (mode === 'flat') {
    return [
      {
        key: 'flat::all',
        heading: '全部批注',
        headingLine: 0,
        items: notes
      }
    ];
  }

  const maxLevel = mode === 'h1' ? 1 : 2;
  const scopedHeadings = headings.filter((h) => h.level <= maxLevel);
  const groups: GroupedNoteSection[] = [];
  const byKey = new Map<string, GroupedNoteSection>();

  for (const note of notes) {
    let sectionHeading = scopedHeadings.length > 0 ? '文首导言' : '文档批注';
    let sectionLine = 0;
    for (const h of scopedHeadings) {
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
      group = { key, heading: sectionHeading, headingLine: sectionLine, items: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    group.items.push(note);
  }
  return groups;
}

/**
 * 将当前筛选后的批注列表整理为结构化 Markdown 清单，便于直接复制进邮件、周报或评审纪要。
 */
export function buildNotesMarkdownChecklist(
  notes: PreviewNote[],
  noteIndexMap: Map<string, number>,
  docTitle: string
): string {
  const lines: string[] = [
    `# ${docTitle || '未命名文档'} · 批注清单（共 ${notes.length} 条）`,
    ''
  ];

  notes.forEach((note, idx) => {
    const meta = NOTE_KIND_META[note.kind];
    const seq = noteIndexMap.get(note.id) ?? idx + 1;
    const authorPart = note.author ? ` · ${note.author}` : '';
    const acceptedPart = note.kind === 'answer' && note.accepted ? ' · ✅已采纳' : '';
    lines.push(
      `${idx + 1}. **${meta.glyph} ${note.kindLabel} #${seq}**（L${note.line}${authorPart}${acceptedPart}）：${note.text.replace(/\s*\n\s*/g, ' / ')}`
    );
    if (note.quote) {
      lines.push(`   - 原文：${note.quote}`);
    }
    for (const reply of note.replies) {
      const rAuthor = reply.author ? `${reply.author}: ` : '';
      const rStatus = reply.accepted ? '✅ ' : '';
      lines.push(`   - 💬 ${rStatus}${rAuthor}${reply.text.replace(/\s*\n\s*/g, ' / ')}`);
    }
  });

  return `${lines.join('\n')}\n`;
}

/**
 * 检测从 Excel / WPS 复制的制表符（TSV）表格文本并解析为标准二维字符串数组。
 * 普通纯文本（不含制表符或只有单列）返回 `null`，避免误触发转表。
 */
export function parseTabSeparatedToTable(rawText: string): string[][] | null {
  const normalized = rawText.replace(/\r\n?/g, '\n').trim();
  if (!normalized || !normalized.includes('\t')) return null;

  const rawLines = normalized.split('\n').filter((line) => line.trim().length > 0);
  if (rawLines.length === 0) return null;

  const rows = rawLines.map((line) => line.split('\t').map((cell) => cell.trim()));
  const maxCols = Math.max(...rows.map((r) => r.length));
  if (maxCols < 2) return null;

  const hasMultiColRows = rows.filter((r) => r.length >= 2).length;
  if (hasMultiColRows === 0) return null;

  // 补齐齐整列数，限制最大尺寸避免粘贴超大 TSV 卡顿
  const clampedRows = rows.slice(0, 60).map((row) => {
    const out = row.slice(0, 16);
    while (out.length < Math.min(maxCols, 16)) out.push('');
    return out;
  });
  return clampedRows;
}

const FENCE_RE = /^\s{0,3}(`{3,}|~{3,})/;
const TASK_ITEM_RE = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s+.*)$/;

/**
 * 切换 Markdown 正文中第 `targetTaskIndex` 个（0-based）任务列表项的勾选状态（跳过代码围栏与引用块）。
 */
export function toggleTaskCheckboxAtIndex(markdown: string, targetTaskIndex: number): string | null {
  if (targetTaskIndex < 0) return null;
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  let fence: string | null = null;
  let seen = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const fm = FENCE_RE.exec(line);
    if (fm) {
      const mark = fm[1]![0]!;
      if (!fence) fence = mark;
      else if (fence === mark) fence = null;
      continue;
    }
    if (fence) continue;
    if (line.trimStart().startsWith('>')) continue;

    const match = TASK_ITEM_RE.exec(line);
    if (!match) continue;
    if (seen === targetTaskIndex) {
      const nextMark = match[2]!.toLowerCase() === 'x' ? ' ' : 'x';
      lines[i] = `${match[1]}${nextMark}${match[3]}`;
      return lines.join('\n');
    }
    seen += 1;
  }
  return null;
}

export function formatDocClockNow(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}
