/**
 * Markdown 批注引用块纯算法读写层。
 *
 * 完整支持：
 * - parseBlocks：解析全部引用块（跳过真 YAML frontmatter 与代码围栏）
 * - formatBlock / insertNoteBlock：按标准格式新建并插入批注块
 * - updateBlock / deleteBlock / moveBlock：更新、删除、同标题内上下移动
 * - appendReply / addReply / toggleReplyAccepted：追加回复与切换 ✅ 已采纳
 * - replaceQuoteInDocument / replaceWithText / replaceWithReply / replyAndReplace：
 *   按 quoteOccurrence 安全替换正文原文并同步更新批注里的「原文：」行
 */

import { getBodyStartLine } from './notes';

export type BlockKind = 'annotation' | 'question' | 'disagreement' | 'answer' | 'tip' | 'quote' | 'text';

export interface BlockReply {
  /** 1-based 回复序号。 */
  index: number;
  text: string;
  accepted: boolean;
}

export interface BlockInfo {
  /** 文档中第几个引用块（从 0 开始）。 */
  index: number;
  /** 1-based 正文起始行（跳过 frontmatter，便于与阅读态 data-line 对照）。 */
  line: number;
  /** 0-based 原始文档行范围（含 frontmatter），end 不含。 */
  start: number;
  end: number;
  kind: BlockKind;
  text: string;
  quote?: string;
  replies: BlockReply[];
  /** 回答块自身的 `💬 ✅` 采纳状态。 */
  bodyAccepted: boolean;
  /** 所在标题文字与原始行索引；标题前为 -1。 */
  heading: string;
  headingLine: number;
}

export interface ParsedBlocks {
  lines: string[];
  blocks: BlockInfo[];
}

export interface BlockPatch {
  kind?: BlockKind;
  text?: string;
  quote?: string;
  replies?: Array<{ text: string; accepted: boolean }>;
  bodyAccepted?: boolean;
}

export interface InsertNoteOptions {
  kind: Exclude<BlockKind, 'text' | 'quote'>;
  text: string;
  quote?: string;
  /** 同一原文第几次出现（0-based），用于将批注插在该段原文之后。 */
  quoteOccurrence?: number;
  /** 显式指定插入在正文某 1-based 行所在段落之后。 */
  afterLine?: number;
  /** 可选作者前缀（例如 "Agent"）。 */
  author?: string;
}

export interface ReplaceQuoteOptions {
  /** 指定要替换正文中第几次出现的原文（0-based）；缺省时按同名原文批注顺序自动推算。 */
  quoteOccurrence?: number;
  /** 同步将某条回复（0 为回答块正文，1..n 为嵌套回复）标记为已采纳。 */
  markReplyIndexAccepted?: number;
}

export type EditResult = { markdown: string; error?: never } | { error: string; markdown?: never };

const MARKS: Record<Exclude<BlockKind, 'text' | 'tip'>, string> = {
  annotation: '🖍️ ',
  question: '❓ ',
  disagreement: '⁉️ ',
  answer: '💬 ',
  quote: ''
};

const HEADING_RE = /^(#{1,6})\s+(.*)$/;
const QUOTE_RE = /^>\s?/;
const FENCE_RE = /^\s{0,3}(`{3,}|~{3,})/;
const REPLY_START_RE = /^(✅|🚫)?\s*\u{1F4AC}\s?(.*)$/u;
const LEADING_ACCEPT_RE = /^(?:✅|🚫)\s*/u;

function normalizeSpace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function kindOf(first: string): { kind: BlockKind; rest: string; bodyAccepted: boolean } {
  const leadingAccepted = LEADING_ACCEPT_RE.test(first);
  const value = first.replace(LEADING_ACCEPT_RE, '').trim();
  if (value.startsWith('💬')) {
    let rest = value.slice('💬'.length).trim();
    const afterAccepted = /^✅\s*/u.test(rest);
    rest = rest.replace(/^✅\s*/u, '').trim();
    return { kind: 'answer', rest, bodyAccepted: leadingAccepted || afterAccepted };
  }
  const markers: ReadonlyArray<readonly [string, BlockKind]> = [
    ['🖍️', 'annotation'],
    ['❝', 'annotation'],
    ['⁉️', 'disagreement'],
    ['❓', 'question'],
    ['[!TIP]', 'tip'],
    ['💡', 'tip']
  ];
  for (const [marker, kind] of markers) {
    if (value.startsWith(marker)) {
      return { kind, rest: value.slice(marker.length).trim(), bodyAccepted: false };
    }
  }
  return { kind: 'quote', rest: value.trim(), bodyAccepted: false };
}

function parseQuotedBlock(
  quoted: string[],
  index: number,
  start: number,
  end: number,
  bodyStart: number,
  heading: string,
  headingLine: number
): BlockInfo {
  const firstIndex = quoted.findIndex((text) => text.trim().length > 0);
  const first = firstIndex === -1 ? '' : quoted[firstIndex]!;
  const { kind, rest, bodyAccepted } = kindOf(first);
  const textLines: string[] = [];
  const replies: BlockReply[] = [];
  let current: BlockReply | null = null;

  for (let i = 0; i < quoted.length; i++) {
    if (i === firstIndex) continue;
    const raw = quoted[i]!;
    const reply = REPLY_START_RE.exec(raw.trim());
    if (reply) {
      const body = reply[2]!.trim();
      current = {
        index: replies.length + 1,
        text: body.replace(/^✅\s*/u, '').trim(),
        accepted: reply[1] === '✅' || /^✅/u.test(body)
      };
      replies.push(current);
      continue;
    }
    if (current) current.text = `${current.text}\n${raw}`;
    else textLines.push(raw);
  }
  if (firstIndex !== -1) textLines.unshift(rest);

  const quoteLine = textLines.find((text) => text.trim().startsWith('原文：'));
  const text = textLines
    .filter((text) => !text.trim().startsWith('原文：'))
    .join('\n')
    .trim();
  for (const reply of replies) reply.text = reply.text.trim();

  return {
    index,
    line: start - bodyStart + 1,
    start,
    end,
    kind,
    text,
    quote: quoteLine ? quoteLine.trim().slice(3).trim() : undefined,
    replies,
    bodyAccepted,
    heading,
    headingLine
  };
}

/** 解析文档中的所有引用块（跳过真 YAML frontmatter 与代码围栏）。 */
export function parseBlocks(markdown: string): ParsedBlocks {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const bodyStart = getBodyStartLine(lines);
  const blocks: BlockInfo[] = [];
  let heading = '';
  let headingLine = -1;
  let fence: string | null = null;

  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i]!;
    const fenceLine = FENCE_RE.exec(line);
    if (fenceLine) {
      const mark = fenceLine[1]![0]!;
      if (!fence) fence = mark;
      else if (fence === mark) fence = null;
      continue;
    }
    if (fence) continue;

    const head = HEADING_RE.exec(line);
    if (head) {
      heading = head[2]!.trim();
      headingLine = i;
      continue;
    }
    if (!line.startsWith('>')) continue;

    const start = i;
    const quoted: string[] = [];
    while (i < lines.length && lines[i]!.startsWith('>')) {
      quoted.push(lines[i]!.replace(QUOTE_RE, ''));
      i++;
    }
    const end = i;
    i--;
    blocks.push(parseQuotedBlock(quoted, blocks.length, start, end, bodyStart, heading, headingLine));
  }
  return { lines, blocks };
}

function bodyLines(text: string): string[] {
  return text.replace(/\r/g, '').replace(/\s+$/, '').split('\n');
}

function appendQuoteAndReplies(
  out: string[],
  quote: string | undefined,
  replies: Array<{ text: string; accepted: boolean }>
) {
  if (quote && quote.trim()) {
    const quoteLines = quote.replace(/\r/g, '').replace(/\s+$/, '').split('\n');
    out.push('>');
    out.push(`> 原文：${quoteLines[0] ?? ''}`.trimEnd());
    for (const line of quoteLines.slice(1)) out.push(line ? `> ${line}` : '>');
  }
  if (!replies.length) return;
  out.push('>');
  replies.forEach((reply, replyIndex) => {
    if (replyIndex > 0) out.push('>');
    const lines = bodyLines(reply.text);
    out.push(`> 💬 ${reply.accepted ? '✅ ' : ''}${lines[0] ?? ''}`.trimEnd());
    for (const line of lines.slice(1)) out.push(line ? `> ${line}` : '>');
  });
}

/** 将批注块格式化为标准 Markdown 引用块行数组。 */
export function formatBlock(
  kind: BlockKind,
  text: string,
  quote?: string,
  replies: Array<{ text: string; accepted: boolean }> = [],
  bodyAccepted = false
): string[] {
  const lines = bodyLines(text);
  if (kind === 'text') return lines;
  if (kind === 'tip') {
    const out = ['> [!TIP]', ...lines.map((line) => (line ? `> ${line}` : '>'))];
    appendQuoteAndReplies(out, quote, replies);
    return out;
  }

  const out: string[] = [];
  const mark = MARKS[kind as Exclude<BlockKind, 'text' | 'tip'>] ?? '';
  const head = `> ${mark}${kind === 'answer' && bodyAccepted ? '✅ ' : ''}${lines[0] ?? ''}`.trimEnd();
  out.push(head);
  for (const line of lines.slice(1)) out.push(line ? `> ${line}` : '>');
  appendQuoteAndReplies(out, quote, replies);
  return out;
}

function replaceRange(lines: string[], start: number, end: number, replacement: string[]): string[] {
  const next = [...lines];
  next.splice(start, end - start, ...replacement);
  return next;
}

/** 在文档非引用、非代码围栏正文中查找第 occurrence 次出现某原文的行索引（0-based）。 */
function findQuoteLineInBody(lines: string[], bodyStart: number, quote: string, occurrence: number): number {
  const target = quote.trim();
  if (!target) return -1;
  let fence: string | null = null;
  let seen = 0;
  let singleMatchLine = -1;

  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i]!;
    const fenceLine = FENCE_RE.exec(line);
    if (fenceLine) {
      const mark = fenceLine[1]![0]!;
      if (!fence) fence = mark;
      else if (fence === mark) fence = null;
      continue;
    }
    if (fence) continue;
    if (line.trimStart().startsWith('>')) continue;

    let pos = 0;
    while (pos <= line.length) {
      const at = line.indexOf(target, pos);
      if (at < 0) break;
      if (seen === occurrence) return i;
      singleMatchLine = i;
      seen += 1;
      pos = at + target.length;
    }
  }
  return seen === 1 ? singleMatchLine : -1;
}

/**
 * 格式化并插入一条新批注块。
 * - 提供 `afterLine` 时插在该正文行所在段落末尾；
 * - 否则若提供 `quote`，自动定位对应 `quoteOccurrence` 段落末尾插入；
 * - 否则追加至文档末尾。
 */
export function insertNoteBlock(markdown: string, options: InsertNoteOptions): EditResult {
  const rawText = options.text.trim();
  if (!rawText) return { error: '批注内容不能为空' };

  const prefixedText =
    options.author && options.author.trim() && !new RegExp(`^${options.author.trim()}\\s*[:：]`, 'i').test(rawText)
      ? `${options.author.trim()}: ${rawText}`
      : rawText;

  const blockLines = formatBlock(options.kind, prefixedText, options.quote?.trim() || undefined);
  const normalized = markdown.replace(/\r\n?/g, '\n');

  if (!normalized.trim()) {
    return { markdown: `${blockLines.join('\n')}\n` };
  }

  const lines = normalized.split('\n');
  const bodyStart = getBodyStartLine(lines);

  let anchorLine = -1;
  if (typeof options.afterLine === 'number' && Number.isFinite(options.afterLine) && options.afterLine >= 1) {
    anchorLine = Math.min(lines.length - 1, bodyStart + Math.floor(options.afterLine) - 1);
  } else if (options.quote?.trim()) {
    anchorLine = findQuoteLineInBody(lines, bodyStart, options.quote.trim(), options.quoteOccurrence ?? 0);
  }

  if (anchorLine >= 0) {
    // 推进到当前段落结束（遇到空行或文件尾）
    let insertAt = anchorLine + 1;
    while (insertAt < lines.length && lines[insertAt]!.trim() !== '' && !lines[insertAt]!.startsWith('>')) {
      insertAt++;
    }
    const before = lines.slice(0, insertAt);
    const after = lines.slice(insertAt);
    const pieces: string[] = [...before];
    if (pieces.length > 0 && pieces[pieces.length - 1]!.trim() !== '') {
      pieces.push('');
    }
    pieces.push(...blockLines);
    if (after.length > 0 && after[0]!.trim() !== '') {
      pieces.push('');
    }
    pieces.push(...after);
    return { markdown: pieces.join('\n') };
  }

  // 追加到文末
  const out = [...lines];
  while (out.length > 0 && out[out.length - 1]!.trim() === '') {
    out.pop();
  }
  out.push('', ...blockLines, '');
  return { markdown: out.join('\n') };
}

/** 更新批注块正文、类型、原文、回复列表或回答采纳状态。 */
export function updateBlock(markdown: string, index: number, patch: BlockPatch): EditResult {
  const parsed = parseBlocks(markdown);
  const block = parsed.blocks[index];
  if (!block) return { error: '找不到这个批注' };

  const kind = patch.kind ?? block.kind;
  const replies = patch.replies ?? block.replies.map((reply) => ({ text: reply.text, accepted: reply.accepted }));
  const text = patch.text ?? block.text;
  const bodyAccepted = patch.bodyAccepted ?? block.bodyAccepted;
  let quote = patch.quote !== undefined ? patch.quote.trim() : block.quote;

  if (kind === 'text') {
    if (replies.length) return { error: '转普通文本前请先删除回复' };
    if (block.quote && patch.quote === undefined) {
      return { error: '转普通文本会丢弃原文，请确认后再转换' };
    }
    quote = undefined;
  }

  const replacement = formatBlock(kind, text, quote, kind === 'text' ? [] : replies, bodyAccepted);
  const lines = replaceRange(parsed.lines, block.start, block.end, replacement);
  return { markdown: lines.join('\n') };
}

/** 删除整条批注块并清理多余连续空行。 */
export function deleteBlock(markdown: string, index: number): EditResult {
  const parsed = parseBlocks(markdown);
  const block = parsed.blocks[index];
  if (!block) return { error: '找不到这个批注' };
  const lines = [...parsed.lines];
  lines.splice(block.start, block.end - block.start);
  if (lines[block.start]?.trim() === '' && lines[block.start - 1]?.trim() === '') {
    lines.splice(block.start, 1);
  }
  return { markdown: lines.join('\n') };
}

/** 与同一标题下的相邻批注块交换顺序。 */
export function moveBlock(markdown: string, index: number, direction: 'up' | 'down'): EditResult {
  const parsed = parseBlocks(markdown);
  const block = parsed.blocks[index];
  if (!block) return { error: '找不到这个批注' };
  const target = parsed.blocks[direction === 'up' ? index - 1 : index + 1];
  if (!target) return { error: direction === 'up' ? '已经是第一个批注' : '已经是最后一个批注' };
  if (target.headingLine !== block.headingLine) {
    return { error: '只能在同一标题下移动批注' };
  }

  const lines = [...parsed.lines];
  const blockLines = lines.slice(block.start, block.end);
  const targetLines = lines.slice(target.start, target.end);

  if (block.start < target.start) {
    lines.splice(target.start, target.end - target.start, ...blockLines);
    lines.splice(block.start, block.end - block.start, ...targetLines);
  } else {
    lines.splice(target.start, target.end - target.start, ...blockLines);
    const delta = blockLines.length - (target.end - target.start);
    const movedStart = block.start + delta;
    lines.splice(movedStart, block.end - block.start, ...targetLines);
  }
  return { markdown: lines.join('\n') };
}

/** 在指定批注块内追加一条回复。 */
export function appendReply(
  markdown: string,
  index: number,
  text: string,
  options?: { author?: string; accepted?: boolean }
): EditResult {
  const block = parseBlocks(markdown).blocks[index];
  if (!block) return { error: '找不到这个批注' };
  const trimmed = text.trim();
  if (!trimmed) return { error: '回复不能为空' };
  const fullText =
    options?.author && options.author.trim() && !new RegExp(`^${options.author.trim()}\\s*[:：]`, 'i').test(trimmed)
      ? `${options.author.trim()}: ${trimmed}`
      : trimmed;
  return updateBlock(markdown, index, {
    replies: [
      ...block.replies.map((reply) => ({ text: reply.text, accepted: reply.accepted })),
      { text: fullText, accepted: Boolean(options?.accepted) }
    ]
  });
}

/** `appendReply` 兼容别名。 */
export function addReply(markdown: string, index: number, text: string): EditResult {
  return appendReply(markdown, index, text);
}

/**
 * 切换回复的 ✅ 采纳状态。
 * - `replyIndex === 0`：切换回答块（`answer`）自身的采纳状态；
 * - `replyIndex >= 1`：切换第 `replyIndex` 条嵌套回复的采纳状态。
 */
export function toggleReplyAccepted(markdown: string, index: number, replyIndex: number): EditResult {
  const block = parseBlocks(markdown).blocks[index];
  if (!block) return { error: '找不到这个批注' };

  if (replyIndex === 0) {
    if (block.kind !== 'answer') return { error: '只有回答块支持切换正文采纳状态' };
    return updateBlock(markdown, index, { bodyAccepted: !block.bodyAccepted });
  }

  const target = block.replies[replyIndex - 1];
  if (!target) return { error: '找不到这条回复' };

  const nextReplies = block.replies.map((reply) => ({
    text: reply.text,
    accepted: reply.index === replyIndex ? !reply.accepted : reply.accepted
  }));
  return updateBlock(markdown, index, { replies: nextReplies });
}

/** 推算指定批注块在其前面同名原文批注中的出现序（0-based）。 */
function inferQuoteOccurrence(blocks: BlockInfo[], targetIndex: number): number {
  const target = blocks[targetIndex];
  if (!target?.quote) return 0;
  const norm = normalizeSpace(target.quote);
  let count = 0;
  for (let i = 0; i < targetIndex; i++) {
    const b = blocks[i]!;
    if (b.kind === 'quote' || b.kind === 'text') continue;
    if (b.quote && normalizeSpace(b.quote) === norm) {
      count += 1;
    }
  }
  return count;
}

interface QuoteReplacementOutcome {
  replaced: boolean;
  replacedLineIndex: number;
  lineDelta: number;
}

/**
 * 在全文档非引用、非代码围栏正文行中，精准替换第 `occurrence` 次出现的 `quote`。
 * 若 `occurrence` 越界但全文仅存在唯一一处原文，安全回退到该唯一位置；若存在多处则拒绝误替换。
 */
function replaceQuoteOccurrenceInLines(
  lines: string[],
  bodyStart: number,
  quote: string,
  replacement: string,
  occurrence: number
): QuoteReplacementOutcome {
  const matches: Array<{ lineIndex: number; col: number }> = [];
  let fence: string | null = null;

  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i]!;
    const fenceLine = FENCE_RE.exec(line);
    if (fenceLine) {
      const mark = fenceLine[1]![0]!;
      if (!fence) fence = mark;
      else if (fence === mark) fence = null;
      continue;
    }
    if (fence) continue;
    if (line.trimStart().startsWith('>')) continue;

    let pos = 0;
    while (pos <= line.length) {
      const at = line.indexOf(quote, pos);
      if (at < 0) break;
      matches.push({ lineIndex: i, col: at });
      pos = at + Math.max(1, quote.length);
    }
  }

  let chosen = matches[occurrence];
  if (!chosen) {
    if (matches.length === 1) {
      chosen = matches[0];
    } else {
      return { replaced: false, replacedLineIndex: -1, lineDelta: 0 };
    }
  }

  const line = lines[chosen.lineIndex]!;
  let tail = line.slice(chosen.col + quote.length);
  const endChar = replacement.slice(-1);
  if (endChar && /[。，、；：！？,.!?]/.test(endChar)) {
    while (tail.startsWith(endChar)) tail = tail.slice(1);
  }
  const nextText = line.slice(0, chosen.col) + replacement + tail;
  const splitLines = nextText.split('\n');
  lines.splice(chosen.lineIndex, 1, ...splitLines);

  return {
    replaced: true,
    replacedLineIndex: chosen.lineIndex,
    lineDelta: splitLines.length - 1
  };
}

/**
 * 按指定出现次序 `quoteOccurrence` 安全替换正文中的原文，并同步更新批注块里的「原文：」行。
 * 若该批注块不含原文，则退化为改写批注正文。
 */
export function replaceQuoteInDocument(
  markdown: string,
  index: number,
  replacement: string,
  options?: ReplaceQuoteOptions
): EditResult {
  const parsed = parseBlocks(markdown);
  const block = parsed.blocks[index];
  if (!block) return { error: '找不到这个批注' };

  const value = replacement.trim();
  if (!value) return { error: '替换内容不能为空' };

  const markReplyIdx = options?.markReplyIndexAccepted;
  const replies = block.replies.map((reply) => ({
    text: reply.text,
    accepted: reply.accepted || (markReplyIdx !== undefined && reply.index === markReplyIdx)
  }));
  const bodyAccepted = block.bodyAccepted || markReplyIdx === 0;

  if (!block.quote) {
    const formatted = formatBlock(block.kind, value, undefined, replies, bodyAccepted);
    const nextLines = replaceRange(parsed.lines, block.start, block.end, formatted);
    return { markdown: nextLines.join('\n') };
  }

  const occurrence = options?.quoteOccurrence ?? inferQuoteOccurrence(parsed.blocks, index);
  const workingLines = [...parsed.lines];
  const bodyStart = getBodyStartLine(workingLines);
  const outcome = replaceQuoteOccurrenceInLines(workingLines, bodyStart, block.quote, value, occurrence);
  if (!outcome.replaced) {
    return { error: '正文里找不到这段原文，可能已经被修改' };
  }

  const shift = outcome.replacedLineIndex < block.start ? outcome.lineDelta : 0;
  const blockStart = block.start + shift;
  const blockEnd = block.end + shift;

  const formatted = formatBlock(block.kind, block.text, value, replies, bodyAccepted);
  const finalLines = replaceRange(workingLines, blockStart, blockEnd, formatted);
  return { markdown: finalLines.join('\n') };
}

/**
 * 用回复替换原文：replyIndex=0 表示回答块自身正文，1..n 表示嵌套回复。
 */
export function replaceWithReply(
  markdown: string,
  index: number,
  replyIndex: number,
  quoteOccurrence?: number
): EditResult {
  const parsed = parseBlocks(markdown);
  const block = parsed.blocks[index];
  if (!block) return { error: '找不到这个批注' };

  const targetText =
    replyIndex === 0 ? (block.kind === 'answer' ? block.text : '') : (block.replies[replyIndex - 1]?.text ?? '');
  if (!targetText) return { error: '找不到这条回复' };

  // 去掉回复里的 Agent: 前缀再写入正文
  const cleanTarget = targetText.replace(/^Agent\s*[:：]\s*/i, '').trim() || targetText;
  return replaceQuoteInDocument(markdown, index, cleanTarget, {
    quoteOccurrence,
    markReplyIndexAccepted: replyIndex
  });
}

/** 追加一条回复并立即用它替换原文（回复自动标为已采纳）。 */
export function replyAndReplace(
  markdown: string,
  index: number,
  text: string,
  quoteOccurrence?: number
): EditResult {
  const added = appendReply(markdown, index, text);
  if ('error' in added) return added;
  const block = parseBlocks(added.markdown).blocks[index];
  if (!block) return { error: '找不到这个批注' };
  return replaceWithReply(added.markdown, index, block.replies.length, quoteOccurrence);
}

/** 直接用一段文字替换原文（或无原文时改写批注正文）。 */
export function replaceWithText(
  markdown: string,
  index: number,
  text: string,
  quoteOccurrence?: number
): EditResult {
  return replaceQuoteInDocument(markdown, index, text, { quoteOccurrence });
}
