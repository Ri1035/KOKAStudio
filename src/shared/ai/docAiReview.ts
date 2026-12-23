import type { StudioChatMessage } from './studioAiClient';

export type DocReviewSuggestionKind = 'question' | 'disagreement' | 'tip' | 'annotation';

export interface DocReviewSuggestion {
  id: string;
  kind: DocReviewSuggestionKind;
  quote?: string;
  text: string;
}

export interface DocReviewPreset {
  id: 'comprehensive' | 'bugs_and_gaps' | 'polish_and_structure' | 'custom';
  label: string;
  shortLabel: string;
  description: string;
  prompt: string;
}

export const DOC_REVIEW_PRESETS: DocReviewPreset[] = [
  {
    id: 'comprehensive',
    label: '全面逻辑与表述审校',
    shortLabel: '全面审校',
    description: '通读全文，综合检查逻辑漏洞、概念歧义、结构衔接与表述清晰度。',
    prompt:
      '请对本文档进行全面逻辑与表述审校：重点检查推理跳跃、定义不清、前后口径不一致以及可提升表达效率的段落。'
  },
  {
    id: 'bugs_and_gaps',
    label: '查漏洞与分歧点',
    shortLabel: '查漏洞分歧',
    description: '聚焦逻辑矛盾、边界缺失、隐含假设与潜在争议点。',
    prompt:
      '请严格以挑刺与风险审查视角审阅本文档，专门找出逻辑漏洞、边界遗漏、前提假设不清、前后冲突或可能引起分歧的关键点。'
  },
  {
    id: 'polish_and_structure',
    label: '润色与结构建议',
    shortLabel: '润色与结构',
    description: '聚焦段落节奏、层级组织、精简冗长表述与增强可读性。',
    prompt:
      '请从文档结构、层次衔接与语言精炼度出发提出润色与重组建议，尽量给出可直接替换或参考的改写方向。'
  },
  {
    id: 'custom',
    label: '自由提问',
    shortLabel: '自由提问',
    description: '输入任意自定义审稿指令或特定问题，定向审阅文档内容。',
    prompt: ''
  }
];

const VALID_KINDS = new Set<DocReviewSuggestionKind>([
  'question',
  'disagreement',
  'tip',
  'annotation'
]);

const MAX_REVIEW_DOC_CHARS = 24000;

export function buildDocReviewMessages(
  docTitle: string,
  markdown: string,
  focusPrompt: string
): StudioChatMessage[] {
  const safeTitle = docTitle.trim() || '未命名文档';
  const safeFocus =
    focusPrompt.trim() || DOC_REVIEW_PRESETS[0].prompt;
  const rawDoc = markdown.replace(/\r\n?/g, '\n').trim();
  const truncated = rawDoc.length > MAX_REVIEW_DOC_CHARS;
  const body = truncated
    ? `${rawDoc.slice(0, MAX_REVIEW_DOC_CHARS)}\n\n[注：文档超过 ${MAX_REVIEW_DOC_CHARS} 字，已截断尾部内容]`
    : rawDoc;

  const systemPrompt = [
    '你是一名严谨的中文文档审稿与协作编辑助手，负责帮助作者发现文档中的问题并给出可落地的结构化批注建议。',
    '',
    '请严格按照以下规范输出审稿结果：',
    '1. 先用 1~2 句话简要概括总体评价，随后输出一个 ```json 代码块，内容为 JSON 数组，每项包含字段：',
    '   - `kind`: 只能是 `"question"`（疑点/需确认）、`"disagreement"`（漏洞/矛盾/分歧）、`"tip"`（润色/结构优化建议）、`"annotation"`（局部批注备注）之一；',
    '   - `quote`: 可选，从文档正文中原样复制的 8~60 字连续片段（严禁改写或拼凑，用于精准正文高亮与连线定位）；',
    '   - `text`: 具体、简洁、可执行的中文审稿建议（不要包含 `Agent:` 前缀）。',
    '2. 若有整体性建议且无特定原文片段，可省略 `quote` 字段。',
    '3. 控制在 3~8 条高信息密度建议，避免空泛套话与重复条目。',
    '4. 严禁编造原文中不存在的句子放入 `quote`。'
  ].join('\n');

  const userPrompt = [
    `【文档标题】${safeTitle}`,
    `【审稿焦点与指令】${safeFocus}`,
    '',
    '【文档正文】',
    body || '（文档当前为空）'
  ].join('\n');

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt }
  ];
}

function cleanText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/^Agent\s*[:：]\s*/i, '')
    .trim();
}

function cleanQuote(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value
    .replace(/\r\n?/g, '\n')
    .replace(/^原文\s*[:：]\s*/, '')
    .trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeJsonKind(value: unknown): DocReviewSuggestionKind | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase() as DocReviewSuggestionKind;
  return VALID_KINDS.has(normalized) ? normalized : null;
}

interface RawSuggestionCandidate {
  kind: DocReviewSuggestionKind;
  quote?: string;
  text: string;
}

function extractCandidatesFromParsedJson(parsed: unknown): RawSuggestionCandidate[] {
  let list: unknown[] = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.suggestions)) {
      list = obj.suggestions;
    } else if (Array.isArray(obj.items)) {
      list = obj.items;
    } else if (Array.isArray(obj.notes)) {
      list = obj.notes;
    }
  }

  const results: RawSuggestionCandidate[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const kind = normalizeJsonKind(rec.kind ?? rec.type);
    if (!kind) continue;
    const text = cleanText(rec.text ?? rec.comment ?? rec.suggestion ?? rec.content);
    if (!text) continue;
    const quote = cleanQuote(rec.quote ?? rec.excerpt ?? rec.original);
    results.push({ kind, quote, text });
  }
  return results;
}

function tryParseJsonString(jsonText: string): RawSuggestionCandidate[] {
  try {
    const parsed: unknown = JSON.parse(jsonText);
    return extractCandidatesFromParsedJson(parsed);
  } catch {
    return [];
  }
}

function parseFromJsonFences(raw: string): RawSuggestionCandidate[] {
  const fenceRe = /```(?:json|JSON)?\s*\n?([\s\S]*?)```/g;
  const collected: RawSuggestionCandidate[] = [];
  let match: RegExpExecArray | null;
  while ((match = fenceRe.exec(raw)) !== null) {
    const body = match[1]?.trim();
    if (!body) continue;
    const items = tryParseJsonString(body);
    if (items.length > 0) {
      collected.push(...items);
    }
  }
  return collected;
}

/**
 * 括号深度扫描，从混合文本中提取裸 JSON 数组或含 suggestions 字段的 JSON 对象。
 */
function parseFromBareJson(raw: string): RawSuggestionCandidate[] {
  const trimmed = raw.trim();
  const direct = tryParseJsonString(trimmed);
  if (direct.length > 0) return direct;

  const collected: RawSuggestionCandidate[] = [];
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch !== '[' && ch !== '{') {
      i++;
      continue;
    }
    const openChar = ch;
    const closeChar = ch === '[' ? ']' : '}';
    let depth = 0;
    let inString = false;
    let escaped = false;
    let endIdx = -1;

    for (let j = i; j < raw.length; j++) {
      const c = raw[j]!;
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (c === '\\') {
          escaped = true;
        } else if (c === '"') {
          inString = false;
        }
        continue;
      }
      if (c === '"') {
        inString = true;
      } else if (c === openChar) {
        depth++;
      } else if (c === closeChar) {
        depth--;
        if (depth === 0) {
          endIdx = j;
          break;
        }
      }
    }

    if (endIdx > i) {
      const slice = raw.slice(i, endIdx + 1);
      const items = tryParseJsonString(slice);
      if (items.length > 0) {
        collected.push(...items);
        i = endIdx + 1;
        continue;
      }
    }
    i++;
  }
  return collected;
}

function detectMarkdownQuoteKind(firstLine: string): { kind: DocReviewSuggestionKind; rest: string } | null {
  const cleaned = firstLine.replace(/^(?:✅|🚫)\s*/u, '').trim();
  const markers: ReadonlyArray<readonly [string, DocReviewSuggestionKind]> = [
    ['⁉️', 'disagreement'],
    ['❓', 'question'],
    ['[!TIP]', 'tip'],
    ['💡', 'tip'],
    ['✦', 'tip'],
    ['💬', 'annotation'],
    ['🖍️', 'annotation'],
    ['❝', 'annotation']
  ];
  for (const [marker, kind] of markers) {
    if (cleaned.startsWith(marker)) {
      return { kind, rest: cleaned.slice(marker.length).trim() };
    }
  }
  return null;
}

function parseFromMarkdownBlockquotes(raw: string): RawSuggestionCandidate[] {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const results: RawSuggestionCandidate[] = [];
  let fence: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const fenceMatch = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (fenceMatch) {
      const mark = fenceMatch[1]![0]!;
      if (!fence) fence = mark;
      else if (fence === mark) fence = null;
      continue;
    }
    if (fence) continue;
    if (!line.trimStart().startsWith('>')) continue;

    const quoted: string[] = [];
    while (i < lines.length && lines[i]!.trimStart().startsWith('>')) {
      quoted.push(lines[i]!.trimStart().replace(/^>\s?/, ''));
      i++;
    }
    i--;

    const firstNonEmptyIdx = quoted.findIndex(l => l.trim().length > 0);
    if (firstNonEmptyIdx < 0) continue;

    const detected = detectMarkdownQuoteKind(quoted[firstNonEmptyIdx]!);
    if (!detected) continue;

    const bodyLines: string[] = [];
    let quote: string | undefined;

    if (detected.rest) {
      if (/^原文\s*[:：]/.test(detected.rest)) {
        quote = cleanQuote(detected.rest);
      } else {
        bodyLines.push(detected.rest);
      }
    }

    for (let k = firstNonEmptyIdx + 1; k < quoted.length; k++) {
      const cur = quoted[k]!.trim();
      if (!cur) continue;
      if (/^原文\s*[:：]/.test(cur)) {
        quote = cleanQuote(cur);
        continue;
      }
      bodyLines.push(quoted[k]!);
    }

    const text = cleanText(bodyLines.join('\n'));
    if (!text) continue;
    results.push({ kind: detected.kind, quote, text });
  }

  return results;
}

function finalizeSuggestions(candidates: RawSuggestionCandidate[]): DocReviewSuggestion[] {
  const seen = new Set<string>();
  const finalList: DocReviewSuggestion[] = [];

  for (const item of candidates) {
    if (!VALID_KINDS.has(item.kind)) continue;
    const text = cleanText(item.text);
    if (!text) continue;
    const quote = cleanQuote(item.quote);
    const dedupKey = `${item.kind}::${(quote ?? '').replace(/\s+/g, ' ')}::${text.replace(/\s+/g, ' ')}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    finalList.push({
      id: `ai-review-${finalList.length + 1}`,
      kind: item.kind,
      ...(quote ? { quote } : {}),
      text
    });
  }

  return finalList;
}

/**
 * 高容错 AI 审稿建议解析器：
 * 依次尝试解析 ```json 围栏 -> 裸 JSON 数组 -> Markdown 标准引用批注块，
 * 自动清理空条目、去重并过滤非法建议类型。
 */
export function parseAiReviewSuggestions(rawText: string): DocReviewSuggestion[] {
  if (!rawText || typeof rawText !== 'string' || !rawText.trim()) {
    return [];
  }

  const fromFences = parseFromJsonFences(rawText);
  if (fromFences.length > 0) {
    return finalizeSuggestions(fromFences);
  }

  const fromBare = parseFromBareJson(rawText);
  if (fromBare.length > 0) {
    return finalizeSuggestions(fromBare);
  }

  const fromQuotes = parseFromMarkdownBlockquotes(rawText);
  return finalizeSuggestions(fromQuotes);
}
