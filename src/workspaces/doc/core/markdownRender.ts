/**
 * 阅读态 Markdown 渲染器（markdown-it + highlight.js + katex）。
 *
 * 结合 stripNoteBlocksForReading() 提供的 lineMap，为所有块级元素注入
 * 精准的 `data-line`（原始正文 1-based 行号），确保大纲定位与无原文批注锚点零偏移。
 */

import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js';
import katex from 'katex';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

type MarkdownItInstance = InstanceType<typeof MarkdownIt>;

/** 轻量 KaTeX 行内/块级公式插件（兼容 `$...$` 与 `$$...$$`）。 */
function katexMathPlugin(md: MarkdownItInstance): void {
  // 块级公式 $$ ... $$
  md.block.ruler.after('blockquote', 'math_block', (state, startLine, endLine, silent) => {
    const pos = state.bMarks[startLine]! + state.tShift[startLine]!;
    const max = state.eMarks[startLine]!;
    const firstLine = state.src.slice(pos, max);
    if (!firstLine.startsWith('$$')) return false;
    if (silent) return true;

    const restFirst = firstLine.slice(2).trim();
    if (restFirst.endsWith('$$') && restFirst.length > 2) {
      const token = state.push('math_block', 'div', 0);
      token.block = true;
      token.content = restFirst.slice(0, -2).trim();
      token.map = [startLine, startLine + 1];
      state.line = startLine + 1;
      return true;
    }

    let nextLine = startLine + 1;
    let found = false;
    while (nextLine < endLine) {
      const lPos = state.bMarks[nextLine]! + state.tShift[nextLine]!;
      const lMax = state.eMarks[nextLine]!;
      if (state.src.slice(lPos, lMax).trim() === '$$') {
        found = true;
        break;
      }
      nextLine++;
    }
    if (!found) return false;

    const content = state.getLines(startLine + 1, nextLine, state.tShift[startLine]!, false).trim();
    const token = state.push('math_block', 'div', 0);
    token.block = true;
    token.content = content;
    token.map = [startLine, nextLine + 1];
    state.line = nextLine + 1;
    return true;
  });

  // 行内公式 $...$（避开 \$、双 $$ 以及紧跟空格的价格写法）
  md.inline.ruler.after('escape', 'math_inline', (state, silent) => {
    const src = state.src;
    const start = state.pos;
    if (src[start] !== '$' || src[start + 1] === '$') return false;
    if (start > 0 && src[start - 1] === '\\') return false;

    const afterOpen = src[start + 1];
    if (!afterOpen || afterOpen === ' ' || afterOpen === '\t' || afterOpen === '\n') return false;

    let close = start + 1;
    while (close < state.posMax) {
      if (src[close] === '$' && src[close - 1] !== '\\') {
        break;
      }
      if (src[close] === '\n') return false;
      close++;
    }
    if (close >= state.posMax || close === start + 1) return false;
    if (src[close - 1] === ' ' || src[close - 1] === '\t') return false;
    // 紧跟数字视为货币（如 $5 与 $10）
    if (/^\d/.test(src.slice(close + 1))) return false;

    if (!silent) {
      const token = state.push('math_inline', 'span', 0);
      token.content = src.slice(start + 1, close);
    }
    state.pos = close + 1;
    return true;
  });

  md.renderer.rules.math_inline = (tokens, idx) => {
    const tex = tokens[idx]!.content;
    try {
      return katex.renderToString(tex, { throwOnError: false, displayMode: false });
    } catch {
      return `<code class="koka-math-fallback">${escapeHtml(tex)}</code>`;
    }
  };

  md.renderer.rules.math_block = (tokens, idx) => {
    const tex = tokens[idx]!.content;
    const lineAttr = tokens[idx]!.attrGet('data-line');
    const attrStr = lineAttr != null ? ` data-line="${escapeHtml(String(lineAttr))}"` : '';
    try {
      const rendered = katex.renderToString(tex, { throwOnError: false, displayMode: true });
      return `<div class="koka-math-block"${attrStr}>${rendered}</div>\n`;
    } catch {
      return `<pre class="koka-math-fallback"${attrStr}><code>${escapeHtml(tex)}</code></pre>\n`;
    }
  };
}

/** 将 GFM 任务列表项 `- [ ]` / `- [x]` 转为美观只读复选框。 */
function taskListPlugin(md: MarkdownItInstance): void {
  md.core.ruler.after('inline', 'koka_task_list', (state) => {
    const tokens = state.tokens;
    for (let i = 2; i < tokens.length; i++) {
      const inlineToken = tokens[i]!;
      const pOpen = tokens[i - 1]!;
      const liOpen = tokens[i - 2]!;
      if (inlineToken.type !== 'inline' || pOpen.type !== 'paragraph_open' || liOpen.type !== 'list_item_open') {
        continue;
      }
      const match = /^\[([ xX])\]\s+/.exec(inlineToken.content);
      if (!match) continue;
      const checked = match[1]!.toLowerCase() === 'x';
      inlineToken.content = inlineToken.content.slice(match[0].length);
      if (inlineToken.children && inlineToken.children.length > 0) {
        const firstChild = inlineToken.children[0]!;
        if (firstChild.type === 'text') {
          firstChild.content = firstChild.content.replace(/^\[([ xX])\]\s+/, '');
        }
        const checkbox = new state.Token('html_inline', '', 0);
        checkbox.content = `<span class="koka-task-box${checked ? ' is-checked' : ''}" aria-hidden="true">${checked ? '✓' : ''}</span>`;
        inlineToken.children.unshift(checkbox);
      }
      liOpen.attrJoin('class', checked ? 'koka-task-item is-checked' : 'koka-task-item');
    }
  });
}

let cachedMd: MarkdownItInstance | null = null;

function getMarkdownRenderer(): MarkdownItInstance {
  if (cachedMd) return cachedMd;
  const md = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: false
  });

  // 自定义代码围栏渲染，确保外层 <pre> 携带精确的 data-line 属性并应用 highlight.js 语法高亮
  md.renderer.rules.fence = (tokens, idx) => {
    const token = tokens[idx]!;
    const info = token.info ? token.info.trim() : '';
    const lang = info ? info.split(/\s+/g)[0]! : '';
    const lineAttr = token.attrGet('data-line');
    const attrStr = lineAttr != null ? ` data-line="${escapeHtml(String(lineAttr))}"` : '';
    const code = token.content;

    let highlighted = escapeHtml(code);
    let langClass = '';
    if (lang) {
      langClass = ` class="language-${escapeHtml(lang)}"`;
      if (hljs.getLanguage(lang)) {
        try {
          highlighted = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
        } catch {
          highlighted = escapeHtml(code);
        }
      }
    }
    const langBadge = lang ? `<span class="koka-code-lang">${escapeHtml(lang)}</span>` : '';
    return `<pre class="hljs koka-code-block"${attrStr}>${langBadge}<code${langClass}>${highlighted}</code></pre>\n`;
  };

  md.use(katexMathPlugin);
  md.use(taskListPlugin);

  // 外链在新标签页安全打开
  const defaultLinkOpen =
    md.renderer.rules.link_open ??
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx]!;
    token.attrSet('target', '_blank');
    token.attrSet('rel', 'noopener noreferrer');
    return defaultLinkOpen(tokens, idx, options, env, self);
  };

  // 本地相对路径图片动态解析为可渲染 URL（桌面端 asset:// 或示范库内联资源），并保留 data-raw-src
  const defaultImageRule =
    md.renderer.rules.image ??
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx]!;
    const rawSrc = String(token.attrGet('src') ?? '');
    const resolver = (env as { resolveImageSrc?: (src: string) => string } | undefined)
      ?.resolveImageSrc;
    if (rawSrc && resolver) {
      token.attrSet('data-raw-src', rawSrc);
      const resolved = resolver(rawSrc);
      if (resolved) {
        token.attrSet('src', resolved);
      }
    }
    token.attrSet('loading', 'lazy');
    return defaultImageRule(tokens, idx, options, env, self);
  };

  // 为所有带源码映射的块级 token 注入 data-line（使用 env.lineMap 还原真实正文 1-based 行号）
  md.core.ruler.after('koka_task_list', 'koka_inject_line_attrs', (state) => {
    const env = state.env as { lineMap?: number[] } | undefined;
    const lineMap = env?.lineMap;
    for (const token of state.tokens) {
      if (!token.map) continue;
      const mappedLine = lineMap?.[token.map[0]] ?? token.map[0] + 1;
      if (
        token.type === 'heading_open' ||
        token.type === 'paragraph_open' ||
        token.type === 'blockquote_open' ||
        token.type === 'bullet_list_open' ||
        token.type === 'ordered_list_open' ||
        token.type === 'list_item_open' ||
        token.type === 'table_open' ||
        token.type === 'hr' ||
        token.type === 'fence' ||
        token.type === 'code_block' ||
        token.type === 'math_block'
      ) {
        token.attrSet('data-line', String(mappedLine));
        if (token.type === 'heading_open') {
          token.attrSet('data-heading-line', String(mappedLine));
        }
      }
    }
  });

  cachedMd = md;
  return md;
}

/** 渲染已剥离批注块的阅读正文 HTML，并注入原始正文行号 `data-line` 与本地图片 URL 解析。 */
export function renderReadingMarkdown(
  strippedMarkdown: string,
  lineMap?: number[],
  resolveImageSrc?: (rawSrc: string) => string
): string {
  const md = getMarkdownRenderer();
  return md.render(strippedMarkdown, { lineMap, resolveImageSrc });
}
