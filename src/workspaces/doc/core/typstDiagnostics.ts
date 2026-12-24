/**
 * Typst 编译诊断解析器与源码行号定位辅助工具：
 * 解析 typst CLI 标准错误/告警格式（含 unicode box `┌─ file:line:col` 与单行 `--> file:line:col`），
 * 支持点击诊断直接跳转到源码精确行/列并高亮。
 */

export interface TypstDiagnostic {
  severity: 'error' | 'warning';
  message: string;
  file?: string;
  line: number;
  column: number;
  hint?: string;
}

const HEADER_RE = /^(error|warning):\s*(.+)$/i;
const BOX_LOC_RE = /^\s*(?:┌─|-->|at)\s+(.+?):(\d+):(\d+)\s*$/;
const INLINE_LOC_RE = /^(error|warning):\s*(.+?):(\d+):(\d+):\s*(.+)$/i;
const HINT_RE = /^\s*(?:=\s*hint|help|hint):\s*(.+)$/i;

/** 从 typst CLI 原始 stderr 文本中提取结构化诊断列表（按出现顺序去重）。 */
export function parseTypstDiagnostics(rawOutput: string | null | undefined): TypstDiagnostic[] {
  if (!rawOutput) return [];
  const lines = rawOutput.replace(/\r\n/g, '\n').split('\n');
  const results: TypstDiagnostic[] = [];
  let pending: { severity: 'error' | 'warning'; message: string; hint?: string } | null = null;
  let lastCreated: TypstDiagnostic | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    const inlineMatch = INLINE_LOC_RE.exec(line);
    if (inlineMatch) {
      const item: TypstDiagnostic = {
        severity: inlineMatch[1]!.toLowerCase() === 'warning' ? 'warning' : 'error',
        file: inlineMatch[2]!.trim(),
        line: Math.max(1, Number(inlineMatch[3])),
        column: Math.max(1, Number(inlineMatch[4])),
        message: inlineMatch[5]!.trim()
      };
      results.push(item);
      lastCreated = item;
      pending = null;
      continue;
    }

    const headerMatch = HEADER_RE.exec(line);
    if (headerMatch) {
      pending = {
        severity: headerMatch[1]!.toLowerCase() === 'warning' ? 'warning' : 'error',
        message: headerMatch[2]!.trim()
      };
      lastCreated = null;
      continue;
    }

    const locMatch = BOX_LOC_RE.exec(line);
    if (locMatch) {
      const item: TypstDiagnostic = {
        severity: pending?.severity ?? 'error',
        message: pending?.message ?? 'Typst 编译错误',
        file: locMatch[1]!.trim(),
        line: Math.max(1, Number(locMatch[2])),
        column: Math.max(1, Number(locMatch[3])),
        hint: pending?.hint
      };
      results.push(item);
      lastCreated = item;
      pending = null;
      continue;
    }

    const hintMatch = HINT_RE.exec(line);
    if (hintMatch) {
      const hintText = hintMatch[1]!.trim();
      if (lastCreated) {
        lastCreated.hint = lastCreated.hint ? `${lastCreated.hint}；${hintText}` : hintText;
      } else if (pending) {
        pending.hint = pending.hint ? `${pending.hint}；${hintText}` : hintText;
      }
    }
  }

  return results;
}

/** 根据 1-based 行号与列号计算文本区中的字符选区范围（整行高亮，便于直观定位）。 */
export function lineColumnToOffset(
  source: string,
  lineNumber: number,
  columnNumber = 1
): { start: number; end: number; lineStart: number; lineEnd: number } {
  const safeLine = Math.max(1, Math.floor(lineNumber));
  const safeCol = Math.max(1, Math.floor(columnNumber));
  let currentLine = 1;
  let lineStart = 0;

  for (let i = 0; i < source.length && currentLine < safeLine; i++) {
    if (source[i] === '\n') {
      currentLine += 1;
      lineStart = i + 1;
    }
  }

  let lineEnd = source.indexOf('\n', lineStart);
  if (lineEnd === -1) lineEnd = source.length;
  const start = Math.min(lineEnd, lineStart + Math.max(0, safeCol - 1));
  const end = lineEnd > start ? lineEnd : lineEnd;
  return { start, end, lineStart, lineEnd };
}
