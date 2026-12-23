import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildNoteIndex,
  collectHeadings,
  findQuoteRange,
  parsePreviewNotes,
  stripNoteBlocksForReading,
  wrapRange
} from '@studio/workspaces/doc/core/notes';
import { renderReadingMarkdown } from '@studio/workspaces/doc/core/markdownRender';

describe('文档批注解析、大纲收集与阅读态剥离 (notes.ts)', () => {
  it('解析四类标准批注、旧提示/旧批注标记，并跳过代码围栏', () => {
    const markdown = [
      '# 标题',
      '',
      '这是原文。',
      '',
      '> ❓ 需要确认',
      '>',
      '> 原文：这是原文。',
      '',
      '> ⁉️ 有分歧',
      '>',
      '> 原文：这是原文。',
      '',
      '> 💬 Agent: 已经补上',
      '',
      '> [!TIP] 提示同行正文',
      '',
      '> 💡 旧提示',
      '>',
      '> 原文：这是原文。',
      '',
      '> 🖍️ 旧高亮批注',
      '',
      '> ❝ 另一种旧批注标记',
      '',
      '```md',
      '> ❓ 代码块里的引用不是批注',
      '```',
      '',
      '~~~markdown',
      '> ⁉️ 波浪线围栏内同样跳过',
      '~~~',
      ''
    ].join('\n');

    const notes = parsePreviewNotes(markdown);
    expect(notes).toHaveLength(7);

    expect(notes[0]?.kind).toBe('question');
    expect(notes[0]?.kindLabel).toBe('问题');
    expect(notes[1]?.kind).toBe('disagreement');
    expect(notes[1]?.kindLabel).toBe('分歧');
    expect(notes[2]?.kind).toBe('answer');
    expect(notes[2]?.author).toBe('Agent');
    expect(notes[2]?.text).toBe('已经补上');
    expect(notes[3]?.kind).toBe('tip');
    expect(notes[3]?.text).toBe('提示同行正文');
    expect(notes[4]?.kind).toBe('tip');
    expect(notes[4]?.text).toBe('旧提示');
    expect(notes[5]?.kind).toBe('annotation');
    expect(notes[6]?.kind).toBe('annotation');

    expect(notes.some((n) => n.text.includes('代码块里') || n.text.includes('波浪线'))).toBe(false);
    expect(notes[0]?.quoteOccurrence).toBe(0);
    expect(notes[1]?.quoteOccurrence).toBe(1);
    expect(notes[4]?.quoteOccurrence).toBe(2);
    expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length);
  });

  it('正确解析多条回复线程、Agent 作者前缀与 ✅ 采纳状态', () => {
    const markdown = [
      '> ❓ 问题正文',
      '>',
      '> 原文：某段关键文字',
      '>',
      '> 💬 Agent：第一条全角冒号回复',
      '> 补充说明第二行',
      '>',
      '> 💬 ✅ Agent: 第二条已采纳回复',
      '> ✅ 💬 第三条前置勾选采纳'
    ].join('\n');

    const notes = parsePreviewNotes(markdown);
    expect(notes).toHaveLength(1);
    const replies = notes[0]!.replies;
    expect(replies).toHaveLength(3);
    expect(replies[0]).toEqual({
      author: 'Agent',
      text: '第一条全角冒号回复\n补充说明第二行',
      accepted: false
    });
    expect(replies[1]).toEqual({
      author: 'Agent',
      text: '第二条已采纳回复',
      accepted: true
    });
    expect(replies[2]).toEqual({
      author: '',
      text: '第三条前置勾选采纳',
      accepted: true
    });
  });

  it('精准区分真 YAML frontmatter 与顶部 --- 装饰线，并兼容 CRLF', () => {
    const withFrontmatter = parsePreviewNotes(
      [
        '---',
        'title: 带 frontmatter',
        'tags: [测试]',
        '---',
        '# 标题',
        '',
        '正文。',
        '',
        '> ❓ 批注一',
        '',
        '> ❓ 批注二'
      ].join('\n')
    );
    expect(withFrontmatter).toHaveLength(2);
    expect(withFrontmatter[0]?.line).toBe(5);
    expect(withFrontmatter[1]?.line).toBe(7);

    const decorative = parsePreviewNotes(
      [
        '---',
        '# 顶部装饰线',
        '这是第一段。',
        '',
        '---',
        '这是第二段。',
        '',
        '> ❓ 无原文批注'
      ].join('\n')
    );
    expect(decorative).toHaveLength(1);
    expect(decorative[0]?.line).toBe(8);

    const crlfFrontmatter = parsePreviewNotes('---\r\ntitle: x\r\n---\r\n\r\n# H\r\n\r\n> ❓ 问题\r\n');
    expect(crlfFrontmatter).toHaveLength(1);
    expect(crlfFrontmatter[0]?.line).toBe(4);
  });

  it('collectHeadings 剥离行内 Markdown 语法但保留 C# 等标题中的 #，跳过代码块与 frontmatter', () => {
    const md = [
      '---',
      'title: meta',
      '---',
      '## **加粗** 与 [链接](https://example.com)',
      '### `代码` 标题',
      '## 收尾哈希 ##',
      '### C# 入门',
      '```bash',
      '# 代码块注释不是标题',
      '```',
      '# 含 ![图示](a.png) 的标题'
    ].join('\n');

    const headings = collectHeadings(md);
    expect(headings.map((h) => h.text)).toEqual([
      '加粗 与 链接',
      '代码 标题',
      '收尾哈希',
      'C# 入门',
      '含 图示 的标题'
    ]);
    expect(headings[0]?.line).toBe(1);
    expect(headings[0]?.level).toBe(2);
    expect(headings[3]?.line).toBe(4);
    expect(headings[4]?.line).toBe(8);
  });

  it('stripNoteBlocksForReading 仅剥离批注块、原样保留普通引用块并保持精确行号映射', () => {
    const md = [
      '---',
      'title: 阅读剥离测试',
      '---',
      '# 第一章',
      '',
      '正文段落一。',
      '',
      '> 普通名人名言引用，阅读态应原样保留。',
      '',
      '> ❓ 这是一条问题批注',
      '>',
      '> 原文：正文段落一。',
      '',
      '```md',
      '> ❓ 围栏里的示例不能被剥离',
      '```',
      '',
      '## 第二章',
      '',
      '正文段落二。'
    ].join('\n');

    const res = stripNoteBlocksForReading(md);
    expect(res.frontmatter).toBe('title: 阅读剥离测试');
    expect(res.strippedRanges).toEqual([{ startLine: 7, endLine: 9, kind: 'question' }]);
    expect(res.markdown).toContain('> 普通名人名言引用，阅读态应原样保留。');
    expect(res.markdown).toContain('> ❓ 围栏里的示例不能被剥离');
    expect(res.markdown).not.toContain('这是一条问题批注');

    const outLines = res.markdown.split('\n');
    const h2Idx = outLines.findIndex((l) => l === '## 第二章');
    expect(h2Idx).toBeGreaterThan(0);
    // 原始正文第 15 行为 `## 第二章`（跳过 3 行 frontmatter 后）
    const origHeadings = collectHeadings(md);
    expect(res.lineMap[h2Idx]).toBe(origHeadings[1]?.line);

    const html = renderReadingMarkdown(res.markdown, res.lineMap);
    expect(html).toContain(`data-heading-line="${origHeadings[1]?.line}"`);
  });

  it('按类型独立编号并支持跨节点 DOM 原文高亮定位', () => {
    const md = [
      '一段包含 **加粗关键词** 的正文，以及再次出现的加粗关键词。',
      '',
      '> ❓ 第一条问题',
      '>',
      '> 原文：包含 加粗关键词',
      '',
      '> ⁉️ 第一条分歧',
      '',
      '> ❓ 第二条问题'
    ].join('\n');

    const notes = parsePreviewNotes(md);
    const indexMap = buildNoteIndex(notes);
    expect(indexMap.get(notes[0]!.id)).toBe(1);
    expect(indexMap.get(notes[1]!.id)).toBe(1);
    expect(indexMap.get(notes[2]!.id)).toBe(2);

    const container = document.createElement('div');
    const stripped = stripNoteBlocksForReading(md);
    container.innerHTML = renderReadingMarkdown(stripped.markdown, stripped.lineMap);
    const range = findQuoteRange(container, '包含 加粗关键词', 0);
    expect(range).not.toBeNull();
    const marks = wrapRange(range!, notes[0]!.id, 'question', '1');
    expect(marks.length).toBeGreaterThan(0);
    expect(container.querySelectorAll('mark.koka-note-hit[data-kind="question"]').length).toBe(marks.length);
  });

  it('doc.css 完整包含五类批注配色、正文高亮、卡片与 SVG 连线样式规则', () => {
    const cssPath = resolve(process.cwd(), 'src/workspaces/doc/doc.css');
    const css = readFileSync(cssPath, 'utf8');

    for (const kind of ['question', 'disagreement', 'answer', 'tip', 'annotation'] as const) {
      expect(css).toContain(`.koka-note-card[data-kind='${kind}']`);
      expect(css).toContain(`.koka-note-line[data-kind='${kind}']`);
      if (kind === 'question') {
        expect(/\.md mark\.koka-note-hit \{[^}]*rgba\(224, 82, 82, 0\.14\)/.test(css)).toBe(true);
      } else {
        expect(css).toContain(`.md mark.koka-note-hit[data-kind='${kind}']`);
      }
    }
    expect(css).toContain('#d64545');
    expect(css).toContain('#3b82f6');
    expect(css).toContain('#6b7280');
    expect(css).toContain('#c99700');
    expect(css).toContain('#a855f7');
  });

  it('普通无标记引用块不进入侧边批注列表，且 blockIndex 与 parseBlocks 严格对齐', () => {
    const md = [
      '# 混合引用测试',
      '',
      '> 普通引用零号块',
      '',
      '> ❓ 第一个真实批注（blockIndex 应为 1）',
      '',
      '> 普通引用二号块',
      '',
      '> [!TIP]',
      '> 第二个真实批注（blockIndex 应为 3）'
    ].join('\n');

    const notes = parsePreviewNotes(md);
    expect(notes).toHaveLength(2);
    expect(notes[0]?.blockIndex).toBe(1);
    expect(notes[1]?.blockIndex).toBe(3);
  });

  it('支持回答块自身前置与中置 ✅ 采纳标记解析', () => {
    const md = [
      '> ✅ 💬 前置采纳回答',
      '',
      '> 💬 ✅ Agent: 中置采纳回答'
    ].join('\n');

    const notes = parsePreviewNotes(md);
    expect(notes).toHaveLength(2);
    expect(notes[0]?.kind).toBe('answer');
    expect(notes[0]?.accepted).toBe(true);
    expect(notes[0]?.text).toBe('前置采纳回答');
    expect(notes[1]?.kind).toBe('answer');
    expect(notes[1]?.accepted).toBe(true);
    expect(notes[1]?.author).toBe('Agent');
    expect(notes[1]?.text).toBe('中置采纳回答');
  });

  it('findQuoteRange 原文重复多处且越界时返回 null 拒绝误锚，仅唯一残留时安全回退', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p>重复词 出现一次，重复词 出现两次。</p>';
    expect(findQuoteRange(root, '重复词', 0)).not.toBeNull();
    expect(findQuoteRange(root, '重复词', 1)).not.toBeNull();
    expect(findQuoteRange(root, '重复词', 2)).toBeNull();

    const single = document.createElement('div');
    single.innerHTML = '<p>唯一原文段落。</p>';
    expect(findQuoteRange(single, '唯一原文', 2)).not.toBeNull();
  });
});
