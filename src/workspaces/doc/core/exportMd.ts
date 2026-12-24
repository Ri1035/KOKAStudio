/**
 * 文档批注导出纯逻辑模块：
 * - placeholderImages / restoreImagePlaceholders：Markdown 图片占位与往返还原
 * - buildZip：零依赖 store 模式 ZIP 打包器
 * - resolveLocalImage / collectLocalImages：相对本地图片路径安全收集
 * - buildAnnotatedHtml：生成自包含单文件 HTML（内置排版样式与侧边/文末批注汇总）
 */

import { NOTE_KIND_META, type PreviewNote } from './notes';

/**
 * 将 Markdown 中的图片替换为编号占位提示（跳过代码围栏）。
 * 独占一行的图片转为引用块，行内与引用式图片转为方括号标记。
 */
export function placeholderImages(markdown: string): string {
  let seq = 0;
  let fence = '';
  const whole = /^(\s*)!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)\s*$/;
  const inline = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  const reference = /!\[([^\]]*)\]\[[^\]]*\]/g;
  return markdown
    .split('\n')
    .map((line) => {
      const marker = /^\s*(```+|~~~+)/.exec(line);
      if (marker) {
        if (!fence) fence = marker[1]!;
        else if (line.trim().startsWith(fence)) fence = '';
        return line;
      }
      if (fence) return line;
      const one = whole.exec(line);
      if (one) {
        seq += 1;
        const alt = one[2]?.trim() || '图片';
        return `${one[1]}> 🖼 图片 ${seq}：${alt}（${one[3]}）`;
      }
      return line
        .replace(inline, (_all, alt: string) => {
          seq += 1;
          return `〔图片 ${seq}：${alt?.trim() || '图片'}〕`;
        })
        .replace(reference, (_all, alt: string) => {
          seq += 1;
          return `〔图片 ${seq}：${alt?.trim() || '图片'}〕`;
        });
    })
    .join('\n');
}

/**
 * 将独占一行的图片占位还原回标准 Markdown 图片语法（跳过代码围栏）。
 */
export function restoreImagePlaceholders(markdown: string): string {
  let fence = '';
  const whole = /^(\s*)> 🖼 图片 \d+：(.+)（(.+)）\s*$/;
  return markdown
    .split('\n')
    .map((line) => {
      const marker = /^\s*(```+|~~~+)/.exec(line);
      if (marker) {
        if (!fence) fence = marker[1]!;
        else if (line.trim().startsWith(fence)) fence = '';
        return line;
      }
      if (fence) return line;
      const one = whole.exec(line);
      if (!one) return line;
      const alt = one[2]?.trim() || '图片';
      const src = one[3]?.trim() ?? '';
      if (!src) return line;
      return `${one[1]}![${alt}](${src})`;
    })
    .join('\n');
}

export interface ZipFile {
  name: string;
  data: Uint8Array;
}

export interface LocalImageRef {
  name: string;
  wire: string;
}

let crcTable: Uint32Array | null = null;

function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let value = i;
      for (let bit = 0; bit < 8; bit++) {
        value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      }
      crcTable[i] = value >>> 0;
    }
  }
  let value = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    value = crcTable[(value ^ bytes[i]!) & 0xff]! ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
}

function dosTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear());
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  };
}

/** 零依赖 ZIP 打包器（store 不压缩模式，UTF-8 文件名标记）。 */
export function buildZip(files: ZipFile[], now = new Date()): Uint8Array {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  const stamp = dosTime(now);
  let offset = 0;

  for (const file of files) {
    const name = encoder.encode(file.name.replace(/\\/g, '/'));
    const data = file.data;
    const crc = crc32(data);

    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, stamp.time, true);
    lv.setUint16(12, stamp.date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);

    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, stamp.time, true);
    cv.setUint16(14, stamp.date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cen.set(name, 46);

    parts.push(local, data);
    central.push(cen);
    offset += local.length + data.length;
  }

  const centralSize = central.reduce((sum, item) => sum + item.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((sum, item) => sum + item.length, 0));
  let position = 0;
  for (const item of all) {
    out.set(item, position);
    position += item.length;
  }
  return out;
}

/** 解析相对文档路径的本地图片引用（支持子目录合法 `../assets/...`，拒绝外链、绝对路径与越出工作区根目录的 `..`）。 */
export function resolveLocalImage(docPath: string, ref: string): LocalImageRef | null {
  let raw = ref.trim();
  if (raw.startsWith('<') && raw.endsWith('>')) raw = raw.slice(1, -1);
  raw = raw.split('#')[0]!.split('?')[0]!;
  try {
    raw = decodeURIComponent(raw);
  } catch {
    // 非法 URI 编码保留原样
  }
  if (!raw) return null;
  const normalized = raw.replace(/\\/g, '/');
  if (/^[a-z][a-z0-9+.-]*:/i.test(normalized) || normalized.startsWith('//') || normalized.startsWith('/')) {
    return null;
  }

  const baseSegments = docPath.replace(/\\/g, '/').split('/').slice(0, -1).filter(Boolean);
  const resolved = [...baseSegments];
  for (const part of normalized.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (resolved.length === 0) return null;
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  if (resolved.length === 0) return null;
  const wire = resolved.join('/');
  const cleanDirect = normalized.split('/').filter((item) => item && item !== '.');
  const name = cleanDirect.includes('..') ? wire : cleanDirect.join('/');
  return { name, wire };
}

/** 从 Markdown 收集可打包的本地图片引用（自动去重并跳过代码围栏与外链）。 */
export function collectLocalImages(
  markdown: string,
  docPath: string
): { images: LocalImageRef[]; skipped: string[] } {
  const images: LocalImageRef[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();
  const definitions = new Map<string, string>();
  let fence = '';

  for (const line of markdown.split('\n')) {
    const marker = /^\s*(```+|~~~+)/.exec(line);
    if (marker) {
      if (!fence) fence = marker[1]!;
      else if (line.trim().startsWith(fence)) fence = '';
      continue;
    }
    if (fence) continue;
    const definition = /^\s{0,3}\[([^\]]+)\]:\s*(<[^>]+>|\S+)/.exec(line);
    if (definition) definitions.set(definition[1]!.trim().toLowerCase(), definition[2]!);
  }

  const add = (ref: string) => {
    if (/^(https?:|data:|#)/i.test(ref) || ref.startsWith('//')) return;
    const image = resolveLocalImage(docPath, ref);
    if (!image) {
      skipped.push(ref);
      return;
    }
    if (seen.has(image.wire)) return;
    seen.add(image.wire);
    images.push(image);
  };

  fence = '';
  for (const line of markdown.split('\n')) {
    const marker = /^\s*(```+|~~~+)/.exec(line);
    if (marker) {
      if (!fence) fence = marker[1]!;
      else if (line.trim().startsWith(fence)) fence = '';
      continue;
    }
    if (fence) continue;
    for (const match of line.matchAll(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const ref = match[1] ?? '';
      if (!ref || /^(https?:|data:|#)/i.test(ref)) continue;
      add(ref);
    }
    for (const match of line.matchAll(/!\[([^\]]*)\]\[([^\]]*)\]/g)) {
      const id = (match[2] || match[1] || '').trim().toLowerCase();
      const ref = definitions.get(id);
      if (ref) add(ref);
    }
    for (const match of line.matchAll(/!\[([^\]]+)\](?![\[(])/g)) {
      const ref = definitions.get(match[1]!.trim().toLowerCase());
      if (ref) add(ref);
    }
  }
  return { images, skipped };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMultilineHtml(text: string): string {
  return escapeHtml(text).replace(/\n/g, '<br />');
}

export type AnnotatedHtmlTheme = 'light' | 'dark' | 'paper';

export interface AnnotatedHtmlOptions {
  theme?: AnnotatedHtmlTheme;
}

/**
 * 生成自包含单文件 HTML（内嵌亮/暗/印刷纸张三套主题、离线换肤栏、正文渲染区与批注汇总）。
 */
export function buildAnnotatedHtml(
  title: string,
  renderedBodyHtml: string,
  notes: PreviewNote[],
  options: AnnotatedHtmlOptions = {}
): string {
  const theme: AnnotatedHtmlTheme = options.theme ?? 'light';
  const safeTitle = escapeHtml(title || '未命名文档');
  const exportDate = new Date().toLocaleString('zh-CN', { hour12: false });

  const kindCounts = new Map<string, number>();
  for (const note of notes) {
    kindCounts.set(note.kind, (kindCounts.get(note.kind) ?? 0) + 1);
  }

  const summaryChips = (['question', 'disagreement', 'answer', 'tip', 'annotation'] as const)
    .filter((k) => (kindCounts.get(k) ?? 0) > 0)
    .map((k) => {
      const meta = NOTE_KIND_META[k];
      return `<span class="chip" style="border-color:${meta.color};color:${meta.color}">${meta.glyph} ${meta.shortLabel} ${kindCounts.get(k)}</span>`;
    })
    .join('');

  const noteCardsHtml =
    notes.length === 0
      ? `<div class="empty-notes">本文档暂无批注记录。</div>`
      : notes
          .map((note, idx) => {
            const meta = NOTE_KIND_META[note.kind];
            const authorBadge = note.author
              ? `<span class="author-badge">${escapeHtml(note.author)}</span>`
              : '';
            const acceptedBadge = note.accepted ? `<span class="accepted-badge">✅ 已采纳</span>` : '';
            const quoteHtml = note.quote
              ? `<div class="note-quote">原文：${escapeHtml(note.quote)}</div>`
              : '';
            const repliesHtml =
              note.replies.length > 0
                ? `<div class="note-replies">${note.replies
                    .map(
                      (r) => `<div class="reply-item${r.accepted ? ' is-accepted' : ''}">
                        <div class="reply-meta">
                          <span>💬 ${r.author ? escapeHtml(r.author) : '回复'}</span>
                          ${r.accepted ? '<span class="accepted-badge">✅ 已采纳</span>' : ''}
                        </div>
                        <div class="reply-body">${formatMultilineHtml(r.text)}</div>
                      </div>`
                    )
                    .join('')}</div>`
                : '';

            return `<article class="note-card" data-kind="${note.kind}" style="border-left-color:${meta.color}">
              <header class="note-head">
                <span class="note-kind" style="color:${meta.color}">${meta.glyph} ${escapeHtml(note.kindLabel)} #${idx + 1}</span>
                ${authorBadge}
                ${acceptedBadge}
                <span class="note-line">L${note.line}</span>
              </header>
              ${quoteHtml}
              <div class="note-body">${formatMultilineHtml(note.text)}</div>
              ${repliesHtml}
            </article>`;
          })
          .join('\n');

  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="${theme}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle} · 文档批注导出</title>
  <style>
    :root, html[data-theme="light"] {
      --bg: #f8fafc;
      --surface: #ffffff;
      --surface-alt: #f1f5f9;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #64748b;
      --accent: #4f46e5;
      --code-bg: #0f172a;
      --code-text: #e2e8f0;
      --inline-code-bg: rgba(79, 70, 229, 0.1);
      --inline-code-text: #4338ca;
      --quote-bg: #f8fafc;
      --quote-border: #cbd5e1;
      --body-font: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    }
    html[data-theme="dark"] {
      --bg: #0d1117;
      --surface: #161b22;
      --surface-alt: #1f2733;
      --border: #2a3446;
      --text: #e6edf3;
      --muted: #94a3b8;
      --accent: #818cf8;
      --code-bg: #090d13;
      --code-text: #e2e8f0;
      --inline-code-bg: rgba(129, 140, 248, 0.16);
      --inline-code-text: #c7d2fe;
      --quote-bg: #111827;
      --quote-border: #334155;
      --body-font: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    }
    html[data-theme="paper"] {
      --bg: #efeae0;
      --surface: #faf7f0;
      --surface-alt: #f2ede2;
      --border: #ddd5c6;
      --text: #27221b;
      --muted: #665e52;
      --accent: #7c4d25;
      --code-bg: #2b2620;
      --code-text: #f3ede2;
      --inline-code-bg: rgba(124, 77, 37, 0.12);
      --inline-code-text: #6a3e1a;
      --quote-bg: #f4efe4;
      --quote-border: #c5b9a5;
      --body-font: "Songti SC", "Noto Serif CJK SC", "Source Han Serif CN", Georgia, "Microsoft YaHei", serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--text);
      font-family: var(--body-font);
      line-height: 1.78;
      transition: background-color 0.2s ease, color 0.2s ease;
    }
    .page-header {
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      padding: 16px 32px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .page-title {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
    }
    .page-meta {
      font-size: 12px;
      color: var(--muted);
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .theme-bar {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--surface-alt);
    }
    .theme-btn {
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 11px;
      font-weight: 600;
      padding: 3px 9px;
      border-radius: 999px;
      cursor: pointer;
    }
    .theme-btn[data-active="true"] {
      background: var(--accent);
      color: #ffffff;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--border);
      font-size: 12px;
      font-weight: 600;
      background: var(--surface);
    }
    .layout {
      max-width: 1280px;
      margin: 24px auto;
      padding: 0 24px 48px;
      display: grid;
      grid-template-columns: minmax(0, 1fr) 360px;
      gap: 24px;
      align-items: start;
    }
    @media (max-width: 960px) {
      .layout { grid-template-columns: 1fr; }
    }
    .doc-body {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 32px 36px;
      box-shadow: 0 4px 20px rgba(15, 23, 42, 0.04);
      overflow-wrap: break-word;
    }
    .doc-body h1, .doc-body h2, .doc-body h3 { line-height: 1.35; margin-top: 1.5em; margin-bottom: 0.6em; }
    .doc-body h1 { font-size: 1.8em; border-bottom: 1px solid var(--border); padding-bottom: 0.3em; margin-top: 0; }
    .doc-body h2 { font-size: 1.4em; }
    .doc-body h3 { font-size: 1.15em; }
    .doc-body blockquote {
      margin: 1em 0;
      padding: 8px 16px;
      border-left: 3px solid var(--accent);
      background: var(--surface-alt);
      border-radius: 0 8px 8px 0;
      color: var(--muted);
    }
    .doc-body pre {
      background: var(--code-bg);
      color: var(--code-text);
      padding: 14px 16px;
      border-radius: 10px;
      overflow-x: auto;
      font-size: 13px;
      line-height: 1.6;
    }
    .doc-body code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.9em;
    }
    .doc-body :not(pre) > code {
      background: var(--inline-code-bg);
      color: var(--inline-code-text);
      padding: 2px 6px;
      border-radius: 4px;
    }
    .doc-body table {
      width: 100%;
      border-collapse: collapse;
      margin: 16px 0;
      font-size: 14px;
    }
    .doc-body th, .doc-body td {
      border: 1px solid var(--border);
      padding: 8px 12px;
      text-align: left;
    }
    .doc-body th { background: var(--surface-alt); font-weight: 600; }
    .doc-body img { max-width: 100%; border-radius: 8px; }
    mark.koka-note-hit {
      background: rgba(224, 82, 82, 0.18);
      border-bottom: 2px solid #d64545;
      border-radius: 2px;
      padding: 0 2px;
      color: inherit;
    }
    mark.koka-note-hit[data-kind='disagreement'] { background: rgba(59, 130, 246, 0.18); border-bottom-color: #3b82f6; }
    mark.koka-note-hit[data-kind='answer'] { background: rgba(107, 114, 128, 0.18); border-bottom-color: #6b7280; }
    mark.koka-note-hit[data-kind='tip'] { background: rgba(201, 151, 0, 0.18); border-bottom-color: #c99700; }
    mark.koka-note-hit[data-kind='annotation'] { background: rgba(168, 85, 247, 0.18); border-bottom-color: #a855f7; }
    .notes-aside {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .notes-aside-title {
      font-size: 14px;
      font-weight: 700;
      color: var(--text);
      padding: 0 4px;
    }
    .note-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-left: 4px solid #d64545;
      border-radius: 10px;
      padding: 12px 14px;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.03);
      font-size: 13px;
      break-inside: avoid;
    }
    .note-head {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      margin-bottom: 6px;
    }
    .note-kind { font-weight: 700; font-size: 12px; }
    .note-line { margin-left: auto; font-size: 11px; color: var(--muted); font-family: monospace; }
    .author-badge {
      font-size: 11px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--inline-code-bg);
      color: var(--inline-code-text);
    }
    .accepted-badge {
      font-size: 11px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 999px;
      background: rgba(16, 185, 129, 0.16);
      color: #10b981;
    }
    .note-quote {
      font-size: 12px;
      color: var(--muted);
      background: var(--quote-bg);
      border-left: 2px solid var(--quote-border);
      padding: 4px 8px;
      border-radius: 4px;
      margin-bottom: 8px;
    }
    .note-body { white-space: normal; word-break: break-word; }
    .note-replies {
      margin-top: 10px;
      padding-top: 8px;
      border-top: 1px dashed var(--border);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .reply-item {
      background: var(--quote-bg);
      border-radius: 8px;
      padding: 8px 10px;
      font-size: 12px;
    }
    .reply-item.is-accepted {
      background: rgba(16, 185, 129, 0.08);
      border: 1px solid rgba(16, 185, 129, 0.28);
    }
    .reply-meta {
      display: flex;
      align-items: center;
      gap: 6px;
      font-weight: 600;
      color: var(--muted);
      margin-bottom: 4px;
    }
    .empty-notes {
      background: var(--surface);
      border: 1px dashed var(--border);
      border-radius: 10px;
      padding: 20px;
      text-align: center;
      font-size: 13px;
      color: var(--muted);
    }
    @media print {
      @page { margin: 16mm 14mm; }
      body { background: #ffffff !important; color: #111827 !important; }
      .page-header { border-bottom: 1px solid #cbd5e1; padding: 0 0 10px; background: transparent !important; }
      .theme-bar { display: none !important; }
      .layout { display: block; max-width: none; margin: 14px 0 0; padding: 0; }
      .doc-body { border: none; box-shadow: none; padding: 0; background: transparent !important; }
      .notes-aside { margin-top: 24px; page-break-before: auto; }
      .note-card { break-inside: avoid; background: #ffffff !important; border-color: #cbd5e1 !important; }
    }
  </style>
</head>
<body>
  <header class="page-header">
    <h1 class="page-title">${safeTitle}</h1>
    <div class="page-meta">
      <span>共 ${notes.length} 条批注</span>
      ${summaryChips}
      <span>导出时间：${escapeHtml(exportDate)}</span>
      <span class="theme-bar" role="group" aria-label="切换阅读版式">
        <button type="button" class="theme-btn" data-set-theme="light" data-active="${theme === 'light'}">浅色</button>
        <button type="button" class="theme-btn" data-set-theme="dark" data-active="${theme === 'dark'}">暗黑</button>
        <button type="button" class="theme-btn" data-set-theme="paper" data-active="${theme === 'paper'}">纸张</button>
        <button type="button" class="theme-btn" onclick="window.print()">打印</button>
      </span>
    </div>
  </header>
  <main class="layout">
    <article class="doc-body">${renderedBodyHtml}</article>
    <aside class="notes-aside">
      <div class="notes-aside-title">批注汇总（${notes.length}）</div>
      ${noteCardsHtml}
    </aside>
  </main>
  <script>
    (function () {
      var buttons = document.querySelectorAll('[data-set-theme]');
      buttons.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var next = btn.getAttribute('data-set-theme');
          if (!next) return;
          document.documentElement.setAttribute('data-theme', next);
          buttons.forEach(function (item) {
            item.setAttribute('data-active', item.getAttribute('data-set-theme') === next ? 'true' : 'false');
          });
        });
      });
    })();
  </script>
</body>
</html>`;
}
