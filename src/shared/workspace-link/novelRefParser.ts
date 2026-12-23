/**
 * `@novel:<名称>` 跨工作台只读引用解析器。
 *
 * 规则：
 * 1. 前缀字符不得为 ASCII 字母、数字、下划线或点号（避免误伤邮箱 `a@novel:x`）；
 * 2. 自动跳过 Markdown 围栏代码块（``` / ~~~）与行内反引号代码片段；
 * 3. 不干扰游戏构建已有的 `@FLOW-01`、`@DATA-03:row` 节点引用。
 */

export const NOVEL_REF_PREFIX = '@novel:';

/** 实体名称终止符之外的合法字符集（允许中文、字母、数字、下划线、连字符与中点 `·`） */
export const NOVEL_REF_NAME_BODY_SOURCE =
  `[^\\s,;:.!?()\\[\\]{}<>"'\`~*|\\\\/，；：、。！？（）【】《》「」『』“”‘’@]+`;

/** 供 Markdown 渲染器复用的行内 `@novel:<名称>` 匹配片段 */
export const NOVEL_REF_INLINE_REGEX_SOURCE =
  `(?<![A-Za-z0-9_.])@novel:${NOVEL_REF_NAME_BODY_SOURCE}`;

const PREFIX_BLOCK_CHAR_RE = /[A-Za-z0-9_.]/;
const NAME_HEAD_RE = new RegExp(`^${NOVEL_REF_NAME_BODY_SOURCE}`);
const FENCE_OPEN_RE = /^[ \t]{0,3}(`{3,}|~{3,})/;

export type NovelRefSegment =
  | { type: 'text'; text: string }
  | { type: 'novelRef'; name: string; raw: string };

/** 将实体名称规范格式化为 `@novel:<name>` 令牌 */
export function formatNovelRefToken(name: string): string {
  const cleaned = name.trim().replace(/^@novel:/, '').trim();
  return cleaned ? `${NOVEL_REF_PREFIX}${cleaned}` : '';
}

function findMatchingBackticks(text: string, fromIndex: number, tickLen: number): number {
  let i = fromIndex;
  while (i < text.length) {
    if (text[i] === '`') {
      let run = 0;
      while (i + run < text.length && text[i + run] === '`') {
        run += 1;
      }
      if (run === tickLen) {
        return i;
      }
      i += run;
      continue;
    }
    i += 1;
  }
  return -1;
}

function scanInlineChunk(
  chunk: string,
  pushText: (value: string) => void,
  pushRef: (name: string, raw: string) => void
): void {
  let i = 0;
  let plainStart = 0;

  const flushPlain = (end: number) => {
    if (end > plainStart) {
      pushText(chunk.slice(plainStart, end));
    }
  };

  while (i < chunk.length) {
    const ch = chunk[i];

    // 跳过行内反引号代码片段（支持多反引号成对闭合）
    if (ch === '`') {
      let tickLen = 0;
      while (i + tickLen < chunk.length && chunk[i + tickLen] === '`') {
        tickLen += 1;
      }
      const closeIdx = findMatchingBackticks(chunk, i + tickLen, tickLen);
      if (closeIdx !== -1) {
        i = closeIdx + tickLen;
        continue;
      }
      i += tickLen;
      continue;
    }

    // 检测 `@novel:<名称>`
    if (ch === '@' && chunk.startsWith(NOVEL_REF_PREFIX, i)) {
      const prevChar = i > 0 ? chunk[i - 1] : '';
      if (!prevChar || !PREFIX_BLOCK_CHAR_RE.test(prevChar)) {
        const afterPrefix = chunk.slice(i + NOVEL_REF_PREFIX.length);
        const nameMatch = NAME_HEAD_RE.exec(afterPrefix);
        if (nameMatch && nameMatch[0]) {
          const name = nameMatch[0];
          const raw = `${NOVEL_REF_PREFIX}${name}`;
          flushPlain(i);
          pushRef(name, raw);
          i += raw.length;
          plainStart = i;
          continue;
        }
      }
    }

    i += 1;
  }

  flushPlain(chunk.length);
}

/**
 * 将文本切分为普通文本片段与 `{ type: 'novelRef', name, raw }` 片段，
 * 供 React 安全渲染；完整保留原始文本且自动跳过围栏代码块与行内反引号。
 */
export function splitTextWithNovelRefs(text: string): NovelRefSegment[] {
  if (!text) return [];

  const segments: NovelRefSegment[] = [];
  const pushText = (value: string) => {
    if (!value) return;
    const prev = segments[segments.length - 1];
    if (prev && prev.type === 'text') {
      prev.text += value;
    } else {
      segments.push({ type: 'text', text: value });
    }
  };
  const pushRef = (name: string, raw: string) => {
    segments.push({ type: 'novelRef', name, raw });
  };

  let offset = 0;
  let plainChunkStart = 0;
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let fenceStart = 0;

  while (offset < text.length) {
    const nlIdx = text.indexOf('\n', offset);
    const lineEnd = nlIdx === -1 ? text.length : nlIdx + 1;
    const line = text.slice(offset, lineEnd);

    if (!inFence) {
      const openMatch = FENCE_OPEN_RE.exec(line);
      if (openMatch) {
        if (offset > plainChunkStart) {
          scanInlineChunk(text.slice(plainChunkStart, offset), pushText, pushRef);
        }
        inFence = true;
        fenceChar = openMatch[1][0];
        fenceLen = openMatch[1].length;
        fenceStart = offset;
      }
    } else {
      const trimmedEnd = line.replace(/\r?\n$/, '');
      const closeRe = new RegExp(`^[ \\t]{0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
      if (closeRe.test(trimmedEnd)) {
        pushText(text.slice(fenceStart, lineEnd));
        inFence = false;
        plainChunkStart = lineEnd;
      }
    }

    offset = lineEnd;
  }

  if (inFence) {
    pushText(text.slice(fenceStart));
  } else if (plainChunkStart < text.length) {
    scanInlineChunk(text.slice(plainChunkStart), pushText, pushRef);
  }

  return segments;
}

/**
 * 从 Markdown 文本中提取去重后的 `@novel:<名称>` 实体名列表（按首次出现顺序），
 * 自动忽略围栏代码块、行内反引号及邮箱形态字符串。
 */
export function extractNovelRefs(markdown: string): string[] {
  if (!markdown || !markdown.includes(NOVEL_REF_PREFIX)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const seg of splitTextWithNovelRefs(markdown)) {
    if (seg.type === 'novelRef' && !seen.has(seg.name)) {
      seen.add(seg.name);
      result.push(seg.name);
    }
  }
  return result;
}
