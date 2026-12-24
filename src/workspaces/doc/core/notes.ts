/**
 * 文档批注解析、标题收集、阅读态剥离与正文连线锚点引擎。
 *
 * 完整兼容标准引用块批注语法：
 * - `> ❓ 问题` / `> ⁉️ 分歧` / `> 💬 回答` / `> [!TIP]` / `> 💡 提示` / `> 🖍️` / `> ❝`
 * - `Agent:` / `Agent：` 作者前缀
 * - `原文：…` 同原文出现次序 `quoteOccurrence`
 * - `> 💬 ✅` / `> ✅ 💬` 回复采纳标记
 */

export type PreviewNoteKind = 'annotation' | 'question' | 'disagreement' | 'answer' | 'tip';

export interface PreviewNoteReply {
  author: string;
  text: string;
  accepted: boolean;
}

export interface PreviewNote {
  id: string;
  /** 1-based 正文起始行（已跳过真 YAML frontmatter），与渲染后 data-line 一致。 */
  line: number;
  /** 对应 parseBlocks() 返回数组中的 0-based 引用块索引，便于精准回写编辑。 */
  blockIndex: number;
  /** 0-based 原始文档起始行号（含 frontmatter）。 */
  rawStart: number;
  /** 0-based 原始文档结束行号（不含）。 */
  rawEnd: number;
  kind: PreviewNoteKind;
  kindLabel: string;
  glyph: string;
  /** 空字符串表示人类，Agent 批注显示 "Agent"。 */
  author: string;
  text: string;
  quote?: string;
  /** 同一段原文在批注中的出现序（从 0 开始）。 */
  quoteOccurrence: number;
  accepted: boolean;
  replies: PreviewNoteReply[];
}

export interface NoteLineAnchor {
  id: string;
  kind: PreviewNoteKind;
  marks: HTMLElement[];
  card: HTMLElement;
  /** 无原文批注锚到前置段落时，从块底部连出。 */
  position?: boolean;
  measure?: () => DOMRect | null;
}

export interface HeadingEntry {
  /** 1-based 正文行号（与 PreviewNote.line 同一坐标系）。 */
  line: number;
  level: number;
  text: string;
}

export interface PositionAnchor {
  el: HTMLElement;
  line: number;
}

export interface StrippedReadingResult {
  /** 剥离批注引用块与真 YAML frontmatter 后的纯净阅读正文；普通无标记引用块原样保留。 */
  markdown: string;
  /** 0-based 输出行号 -> 1-based 原始正文行号映射（与 HeadingEntry.line / PreviewNote.line 同坐标）。 */
  lineMap: number[];
  /** 被剥离的批注块原始正文行号区间（1-based 闭区间）。 */
  strippedRanges: Array<{ startLine: number; endLine: number; kind: PreviewNoteKind }>;
  /** 原始真 YAML frontmatter 内容（不含 --- 分隔行）；无则 undefined。 */
  frontmatter?: string;
}

export interface NoteKindMeta {
  label: string;
  shortLabel: string;
  glyph: string;
  color: string;
}

export const NOTE_KIND_META: Record<PreviewNoteKind, NoteKindMeta> = {
  question: { label: '问题', shortLabel: '问题', glyph: '❓', color: '#d64545' },
  disagreement: { label: '分歧', shortLabel: '分歧', glyph: '⁉️', color: '#3b82f6' },
  answer: { label: '回答', shortLabel: '回答', glyph: '💬', color: '#6b7280' },
  tip: { label: '提示', shortLabel: '提示', glyph: '✦', color: '#c99700' },
  annotation: { label: '旧批注', shortLabel: '批注', glyph: '🖍️', color: '#a855f7' }
};

const QUOTE_RE = /^>\s?/;
const HEADING_RE = /^(#{1,6})\s+(.*)$/;
const FENCE_RE = /^\s{0,3}(`{3,}|~{3,})/;
const LEADING_ACCEPT_RE = /^(?:✅|🚫)\s*/u;
const REPLY_RE = /^(✅|🚫)?\s*\u{1F4AC}\s?(.*)$/u;
const AGENT_RE = /^Agent\s*[:：]\s*/i;
const QUOTE_LINE_RE = /^原文：\s*/;
const YAML_KEY_RE = /^["']?[\w-][^:]*:(?:[ \t]|$)/;
const NOTE_LEAD_RE = /^(?:❓|⁉️|💬|🖍️|❝|✅|🚫|\[!TIP\]|💡)/u;

export const NOTE_HIT_CLASS = 'koka-note-hit';

function normalizeSpace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function splitAuthor(text: string): { author: string; text: string } {
  const value = text.trim();
  if (!AGENT_RE.test(value)) return { author: '', text: value };
  return { author: 'Agent', text: value.replace(AGENT_RE, '').trim() };
}

/** 标题纯文本清洗：剥离行内 Markdown 标记与收尾 #，但保留 C# 等本身含 # 的标题。 */
function cleanHeadingText(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+#+\s*$/, '')
    .trim();
}

/**
 * 识别引用块首行是否带有批注标记。
 * 普通引用块（无标记）返回 null。
 */
export function detectNoteKind(first: string): { kind: PreviewNoteKind; rest: string; accepted: boolean } | null {
  const leading = LEADING_ACCEPT_RE.test(first);
  const value = first.replace(LEADING_ACCEPT_RE, '').trim();
  if (value.startsWith('💬')) {
    let rest = value.slice('💬'.length).trim();
    const inner = /^✅\s*/u.test(rest);
    rest = rest.replace(/^✅\s*/u, '').trim();
    return { kind: 'answer', rest, accepted: leading || inner };
  }
  const markers: ReadonlyArray<readonly [string, PreviewNoteKind]> = [
    ['🖍️', 'annotation'],
    ['❝', 'annotation'],
    ['⁉️', 'disagreement'],
    ['❓', 'question'],
    ['[!TIP]', 'tip'],
    ['💡', 'tip']
  ];
  for (const [marker, kind] of markers) {
    if (value.startsWith(marker)) {
      const rest = value.slice(marker.length).trim();
      return { kind, rest, accepted: false };
    }
  }
  return null;
}

/**
 * 计算正文起始行索引（0-based）。
 * 严格区分真 YAML frontmatter（首行 `---` 且第二行是 YAML 键）与顶部装饰线（`---` + 标题）。
 */
export function getBodyStartLine(lines: string[]): number {
  const bare = (index: number) => (lines[index] ?? '').replace(/[ \t\r]+$/, '');
  if (bare(0) !== '---' || !YAML_KEY_RE.test(bare(1))) return 0;
  for (let i = 2; i < lines.length; i++) {
    if (/^(?:---|\.\.\.)$/.test(bare(i))) return i + 1;
  }
  return 0;
}

/**
 * 解析文档中的所有批注引用块。
 * 普通引用块保持原样不进入侧栏，围栏代码块内部的内容被跳过。
 */
export function parsePreviewNotes(markdown: string): PreviewNote[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const bodyStart = getBodyStartLine(lines);
  const notes: PreviewNote[] = [];
  const seenQuotes = new Map<string, number>();
  let fence: string | null = null;
  let blockquoteIndex = 0;

  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const fenceMatch = FENCE_RE.exec(line);
    if (fenceMatch) {
      const mark = fenceMatch[1]![0]!;
      if (!fence) fence = mark;
      else if (fence === mark) fence = null;
      continue;
    }
    if (fence) continue;
    if (HEADING_RE.test(line)) continue;
    if (!line.startsWith('>')) continue;

    const start = i;
    const quoted: string[] = [];
    while (i < lines.length && lines[i]!.startsWith('>')) {
      quoted.push(lines[i]!.replace(QUOTE_RE, ''));
      i++;
    }
    const end = i;
    const currentBlockIndex = blockquoteIndex;
    blockquoteIndex += 1;
    i--;

    const firstIndex = quoted.findIndex((text) => text.trim().length > 0);
    if (firstIndex === -1) continue;
    const info = detectNoteKind(quoted[firstIndex]!.trim());
    if (!info) continue;

    const textLines: string[] = [];
    const replies: PreviewNoteReply[] = [];
    let currentReply: { text: string; accepted: boolean } | null = null;

    for (let index = 0; index < quoted.length; index++) {
      const raw = quoted[index]!;
      if (index === firstIndex) {
        if (info.rest) textLines.push(info.rest);
        continue;
      }
      const replyMatch = REPLY_RE.exec(raw.trim());
      if (replyMatch) {
        const body = replyMatch[2] ?? '';
        currentReply = {
          text: body.replace(/^✅\s*/u, '').trim(),
          accepted: replyMatch[1] === '✅' || /^✅/u.test(body)
        };
        replies.push({ author: '', text: currentReply.text, accepted: currentReply.accepted });
        continue;
      }
      if (currentReply) {
        currentReply.text = `${currentReply.text}\n${raw}`;
        const entry = replies[replies.length - 1];
        if (entry) entry.text = currentReply.text.trim();
      } else {
        textLines.push(raw);
      }
    }

    const quoteLine = textLines.find((value) => QUOTE_LINE_RE.test(value.trim()));
    const text = textLines
      .filter((value) => !QUOTE_LINE_RE.test(value.trim()))
      .join('\n')
      .trim();
    const quote = quoteLine ? quoteLine.trim().replace(QUOTE_LINE_RE, '').trim() : undefined;
    const noteAuthor = splitAuthor(text);
    const normQuote = quote ? normalizeSpace(quote) : '';
    const occurrences = normQuote ? (seenQuotes.get(normQuote) ?? 0) : 0;
    if (normQuote) seenQuotes.set(normQuote, occurrences + 1);

    const meta = NOTE_KIND_META[info.kind];
    const parsedReplies = replies.map((reply) => {
      const parsed = splitAuthor(reply.text);
      return { author: parsed.author, text: parsed.text, accepted: reply.accepted };
    });

    const bodyLine = start - bodyStart + 1;
    notes.push({
      id: `note-${bodyLine}-${notes.length}`,
      line: bodyLine,
      blockIndex: currentBlockIndex,
      rawStart: start,
      rawEnd: end,
      kind: info.kind,
      kindLabel: meta.label,
      glyph: meta.glyph,
      author: noteAuthor.author,
      text: noteAuthor.text,
      quote,
      quoteOccurrence: occurrences,
      accepted: info.accepted,
      replies: parsedReplies
    });
  }

  return notes;
}

/**
 * 收集正文标题，行号与批注行号同一坐标系（1-based，已跳过真 YAML frontmatter）。
 */
export function collectHeadings(markdown: string): HeadingEntry[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const start = getBodyStartLine(lines);
  const out: HeadingEntry[] = [];
  let fence: string | null = null;

  for (let i = start; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const fenceMatch = FENCE_RE.exec(line);
    if (fenceMatch) {
      const mark = fenceMatch[1]![0]!;
      if (!fence) fence = mark;
      else if (mark === fence) fence = null;
      continue;
    }
    if (fence) continue;
    const match = HEADING_RE.exec(line);
    if (!match) continue;
    const text = cleanHeadingText(match[2] ?? '');
    if (!text) continue;
    out.push({ line: i - start + 1, level: match[1]!.length, text });
  }
  return out;
}

/**
 * 阅读态正文净化：将已提取至右侧栏的批注引用块从阅读 Markdown 中剥离，
 * 同时保留每一行到原始正文 1-based 行号的精确映射；普通无标记引用块原样保留展示。
 */
export function stripNoteBlocksForReading(markdown: string): StrippedReadingResult {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const bodyStart = getBodyStartLine(lines);
  const frontmatter = bodyStart > 0 ? lines.slice(1, bodyStart - 1).join('\n') : undefined;

  const keptLines: string[] = [];
  const lineMap: number[] = [];
  const strippedRanges: Array<{ startLine: number; endLine: number; kind: PreviewNoteKind }> = [];

  let fence: string | null = null;
  let justStripped = false;

  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const bodyLine = i - bodyStart + 1;

    const fenceMatch = FENCE_RE.exec(line);
    if (fenceMatch) {
      const mark = fenceMatch[1]![0]!;
      if (!fence) fence = mark;
      else if (fence === mark) fence = null;
      keptLines.push(line);
      lineMap.push(bodyLine);
      justStripped = false;
      continue;
    }

    if (fence) {
      keptLines.push(line);
      lineMap.push(bodyLine);
      justStripped = false;
      continue;
    }

    if (line.startsWith('>')) {
      const start = i;
      const rawBlock: string[] = [];
      const quoted: string[] = [];
      while (i < lines.length && lines[i]!.startsWith('>')) {
        rawBlock.push(lines[i]!);
        quoted.push(lines[i]!.replace(QUOTE_RE, ''));
        i++;
      }
      const end = i;
      i--;

      const firstNonEmpty = quoted.find((t) => t.trim().length > 0);
      const info = firstNonEmpty ? detectNoteKind(firstNonEmpty.trim()) : null;

      if (info) {
        strippedRanges.push({
          startLine: start - bodyStart + 1,
          endLine: end - bodyStart,
          kind: info.kind
        });
        justStripped = true;
        continue;
      }

      // 普通引用块原样保留
      for (let k = 0; k < rawBlock.length; k++) {
        keptLines.push(rawBlock[k]!);
        lineMap.push(start + k - bodyStart + 1);
      }
      justStripped = false;
      continue;
    }

    // 剥离批注后若紧跟着多余空行且前一行已是空行（或位于文首），收拢这一行空行避免断层
    if (justStripped && line.trim() === '') {
      const prevBlank = keptLines.length === 0 || keptLines[keptLines.length - 1]!.trim() === '';
      if (prevBlank) {
        justStripped = false;
        continue;
      }
    }

    keptLines.push(line);
    lineMap.push(bodyLine);
    justStripped = false;
  }

  return {
    markdown: keptLines.join('\n'),
    lineMap,
    strippedRanges,
    frontmatter
  };
}

/** 按类型独立编号（问题 1..n、分歧 1..n……），按正文行号排序。 */
export function buildNoteIndex(notes: PreviewNote[]): Map<string, number> {
  const counters = new Map<PreviewNoteKind, number>();
  const index = new Map<string, number>();
  for (const note of [...notes].sort((a, b) => a.line - b.line)) {
    const next = (counters.get(note.kind) ?? 0) + 1;
    counters.set(note.kind, next);
    index.set(note.id, next);
  }
  return index;
}

/** 判断 DOM 引用块是否为批注块（普通引用块返回 false）。 */
export function isNoteBlockquote(el: HTMLElement): boolean {
  return el.tagName === 'BLOCKQUOTE' && NOTE_LEAD_RE.test((el.textContent ?? '').trim());
}

/** 收集正文可见块级元素（带 data-line），供无原文批注定位插入点。 */
export function collectPositionAnchors(root: HTMLElement): PositionAnchor[] {
  const items: Array<PositionAnchor & { depth: number }> = [];
  root.querySelectorAll<HTMLElement>('[data-line]').forEach((el) => {
    const line = Number(el.dataset.line);
    if (!Number.isFinite(line)) return;
    const rect = el.getBoundingClientRect();
    if (!rect.height && !el.querySelector('img, video, svg')) return;
    let depth = 0;
    let parent = el.parentElement;
    while (parent && parent !== root) {
      depth += 1;
      parent = parent.parentElement;
    }
    items.push({ el, line, depth });
  });
  items.sort((a, b) => a.line - b.line || a.depth - b.depth);
  return items.map(({ el, line }) => ({ el, line }));
}

/** 查找无原文批注在正文中的前置锚点块。 */
export function findPositionAnchor(anchors: PositionAnchor[], line: number): HTMLElement | null {
  let before: PositionAnchor | null = null;
  for (const item of anchors) {
    if (item.line < line) before = item;
    else break;
  }
  return (before ?? anchors[0])?.el ?? null;
}

function visibleTextNodes(root: HTMLElement, skipBlockquote = false): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = (node as Text).parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest('script, style, .koka-note-hit-index, .katex-mathml')) {
        return NodeFilter.FILTER_REJECT;
      }
      if (skipBlockquote && parent.closest('blockquote')) {
        return NodeFilter.FILTER_REJECT;
      }
      return node.nodeValue ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    }
  });
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
}

/** 在正文 DOM 中查找第 occurrence 次出现的原文片段（支持跨节点与跨段空白归一）。 */
function findQuoteRangeCore(
  root: HTMLElement,
  quote: string,
  occurrence: number,
  skipBlockquote: boolean
): Range | null {
  const target = normalizeSpace(quote);
  if (!target) return null;

  const nodes = visibleTextNodes(root, skipBlockquote);
  if (!nodes.length) return null;

  let raw = '';
  const chars: Array<{ node: Text; offset: number }> = [];
  let lastBlock: Element | null = null;
  for (const node of nodes) {
    const value = node.nodeValue ?? '';
    const block =
      node.parentElement?.closest('p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote, pre, div, section, article') ??
      node.parentElement;
    if (raw.length && block !== lastBlock) {
      raw += ' ';
      chars.push({ node, offset: 0 });
    }
    for (let index = 0; index < value.length; index++) {
      raw += value[index];
      chars.push({ node, offset: index });
    }
    lastBlock = block;
  }

  let flat = '';
  const toRaw: number[] = [];
  for (let index = 0; index < raw.length; ) {
    if (/\s/.test(raw[index]!)) {
      let end = index;
      while (end < raw.length && /\s/.test(raw[end]!)) end++;
      flat += ' ';
      toRaw.push(index);
      index = end;
    } else {
      flat += raw[index];
      toRaw.push(index);
      index++;
    }
  }

  let flatStart = 0;
  while (flatStart < flat.length && flat[flatStart] === ' ') flatStart++;
  let flatEnd = flat.length;
  while (flatEnd > flatStart && flat[flatEnd - 1] === ' ') flatEnd--;
  const flatText = flat.slice(flatStart, flatEnd);
  if (!flatText) return null;

  let at = -1;
  let from = 0;
  for (let count = 0; count <= occurrence; count++) {
    at = flatText.indexOf(target, from);
    if (at < 0) break;
    from = at + 1;
  }
  if (at < 0) {
    const first = flatText.indexOf(target);
    if (first < 0) return null;
    if (flatText.indexOf(target, first + 1) >= 0) return null;
    at = first;
  }

  const startChar = chars[toRaw[flatStart + at]!];
  const endChar = chars[toRaw[flatStart + at + target.length - 1]!];
  if (!startChar || !endChar) return null;

  const range = document.createRange();
  range.setStart(startChar.node, startChar.offset);
  range.setEnd(endChar.node, endChar.offset + 1);
  return range;
}

/** 在阅读态渲染后的正文 DOM 中查找第 occurrence 次出现的原文片段。 */
export function findQuoteRange(root: HTMLElement, quote: string, occurrence = 0): Range | null {
  return findQuoteRangeCore(root, quote, occurrence, false);
}

/**
 * 在富文本编辑态（ProseMirror）正文中查找第 occurrence 次出现的原文片段。
 * 自动跳过所有 blockquote 内部，避免误命中批注块里的「原文：…」回显。
 */
export function findQuoteRangeInEditor(root: HTMLElement, quote: string, occurrence = 0): Range | null {
  return findQuoteRangeCore(root, quote, occurrence, true);
}

/** 清除上次包裹的高亮标记与角标。 */
export function clearHighlights(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('.koka-note-hit-index').forEach((badge) => badge.remove());
  root.querySelectorAll<HTMLElement>(`.${NOTE_HIT_CLASS}`).forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
  });
  root.normalize();
}

/** 将 Range 覆盖的文本节点包裹为 <mark class="koka-note-hit"> 高亮锚点。 */
export function wrapRange(range: Range, noteId: string, kind: PreviewNoteKind, indexLabel?: string): HTMLElement[] {
  const root = range.commonAncestorContainer;
  const startRoot = root.nodeType === Node.TEXT_NODE ? root.parentNode : root;
  if (!startRoot) return [];
  const walker = document.createTreeWalker(startRoot, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!range.intersectsNode(node)) continue;
    const value = node.nodeValue ?? '';
    if (!value.trim()) continue;
    if (range.comparePoint(node, 0) > 0) continue;
    if (range.comparePoint(node, value.length) < 0) continue;
    nodes.push(node);
  }

  const marks: HTMLElement[] = [];
  for (let index = nodes.length - 1; index >= 0; index--) {
    const node = nodes[index]!;
    const value = node.nodeValue ?? '';
    let start = 0;
    let end = value.length;
    if (node === range.startContainer) start = range.startOffset;
    if (node === range.endContainer) end = range.endOffset;
    if (start >= end) continue;

    let target = node;
    if (end < (target.nodeValue?.length ?? 0)) target.splitText(end);
    if (start > 0) target = target.splitText(start);

    const mark = document.createElement('mark');
    mark.className = NOTE_HIT_CLASS;
    mark.dataset.noteId = noteId;
    mark.dataset.kind = kind;
    target.parentNode?.insertBefore(mark, target);
    mark.appendChild(target);
    marks.unshift(mark);
  }

  if (marks.length > 0 && indexLabel) {
    const lastMark = marks[marks.length - 1]!;
    const badge = document.createElement('sup');
    badge.className = 'koka-note-hit-index';
    badge.dataset.kind = kind;
    badge.dataset.noteId = noteId;
    badge.textContent = indexLabel;
    lastMark.insertAdjacentElement('afterend', badge);
  }

  return marks;
}

export interface DrawNoteLinesOptions {
  bufferPx?: number;
  viewport?: DOMRect | null;
  activeNoteId?: string | null;
  hoveredNoteId?: string | null;
  showAllLines?: boolean;
}

/** 在覆盖正文与右侧栏之间的 SVG 层绘制平滑贝塞尔连线。 */
export function drawNoteLines(
  svg: SVGSVGElement,
  layout: HTMLElement,
  anchors: NoteLineAnchor[],
  panel: HTMLElement | null,
  opts?: DrawNoteLinesOptions
): void {
  const NS = 'http://www.w3.org/2000/svg';
  while (svg.firstChild) svg.removeChild(svg.firstChild);

  const layoutRect = layout.getBoundingClientRect();
  const width = Math.max(layout.clientWidth, Math.round(layoutRect.width));
  const height = Math.max(layout.clientHeight, Math.round(layoutRect.height));
  if (width <= 0 || height <= 0) return;

  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

  const buffer = opts?.bufferPx ?? 32;
  const panelRect = panel?.getBoundingClientRect() ?? null;
  const viewport = opts?.viewport ?? null;
  const activeId = opts?.activeNoteId ?? null;
  const hoveredId = opts?.hoveredNoteId ?? null;
  const showAll = opts?.showAllLines ?? false;

  // 选出需绘制的锚点；激活/悬停项排到最后，保证在 SVG 最顶层渲染
  const ordered = [...anchors].sort((a, b) => {
    const pa = a.id === hoveredId ? 2 : a.id === activeId ? 1 : 0;
    const pb = b.id === hoveredId ? 2 : b.id === activeId ? 1 : 0;
    return pa - pb;
  });

  for (const anchor of ordered) {
    const isFocused = anchor.id === activeId || anchor.id === hoveredId;
    if (!showAll && !isFocused) continue;

    const cardRect = anchor.card.getBoundingClientRect();
    if (!cardRect.height) continue;
    if (panelRect && (cardRect.bottom < panelRect.top - buffer || cardRect.top > panelRect.bottom + buffer)) {
      continue;
    }
    if (cardRect.bottom < layoutRect.top - buffer || cardRect.top > layoutRect.bottom + buffer) {
      continue;
    }

    const mark = anchor.marks[anchor.marks.length - 1];
    if (!mark && !anchor.measure) continue;

    let markRect: DOMRect | null = null;
    try {
      markRect = anchor.measure ? anchor.measure() : mark!.getBoundingClientRect();
    } catch {
      markRect = null;
    }
    if (!markRect || (!markRect.width && !markRect.height)) continue;
    if (viewport && (markRect.bottom < viewport.top - 8 || markRect.top > viewport.bottom + 8)) {
      continue;
    }

    const x1 = markRect.right - layoutRect.left;
    const y1 = anchor.position
      ? markRect.bottom - 2 - layoutRect.top
      : markRect.top + markRect.height / 2 - layoutRect.top;
    const x2 = cardRect.left - layoutRect.left - 4;
    const y2 = cardRect.top + Math.min(26, cardRect.height / 2) - layoutRect.top;
    if (x2 <= x1 + 8) continue;

    const dx = Math.max(28, Math.min(92, (x2 - x1) * 0.42));
    const state = anchor.id === hoveredId ? 'hover' : anchor.id === activeId ? 'active' : 'normal';

    const path = document.createElementNS(NS, 'path');
    path.setAttribute('class', 'koka-note-line');
    path.dataset.kind = anchor.kind;
    path.dataset.noteId = anchor.id;
    path.dataset.state = state;
    path.setAttribute(
      'd',
      `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`
    );
    svg.appendChild(path);

    const startDot = document.createElementNS(NS, 'circle');
    startDot.setAttribute('class', 'koka-note-dot');
    startDot.dataset.kind = anchor.kind;
    startDot.dataset.state = state;
    startDot.setAttribute('cx', x1.toFixed(1));
    startDot.setAttribute('cy', y1.toFixed(1));
    startDot.setAttribute('r', isFocused ? '3.4' : '2.6');
    svg.appendChild(startDot);

    const endDot = document.createElementNS(NS, 'circle');
    endDot.setAttribute('class', 'koka-note-dot');
    endDot.dataset.kind = anchor.kind;
    endDot.dataset.state = state;
    endDot.setAttribute('cx', x2.toFixed(1));
    endDot.setAttribute('cy', y2.toFixed(1));
    endDot.setAttribute('r', isFocused ? '3.0' : '2.2');
    svg.appendChild(endDot);
  }
}
