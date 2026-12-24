import { describe, expect, it } from 'vitest';
import { countMarkdown } from '@studio/shared/editor/wordCount';
import {
  buildAnnotatedHtml,
  buildZip,
  collectLocalImages,
  placeholderImages,
  resolveLocalImage,
  restoreImagePlaceholders
} from '@studio/workspaces/doc/core/exportMd';
import { parsePreviewNotes } from '@studio/workspaces/doc/core/notes';
import { docAdapter } from '@studio/workspaces/doc/adapters/docAdapter';

/** 只读测试解包器：按 ZIP 中央目录校验头部签名并提取原始条目字节。 */
function unzipStore(bytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  const count = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  const out = new Map<string, Uint8Array>();
  const decoder = new TextDecoder();

  for (let i = 0; i < count; i++) {
    expect(view.getUint32(offset, true)).toBe(0x02014b50);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const size = view.getUint32(offset + 24, true);

    expect(view.getUint32(localOffset, true)).toBe(0x04034b50);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localNameLength + localExtraLength;
    out.set(name, bytes.subarray(start, start + size));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return out;
}

describe('Markdown 图片占位、ZIP 打包与自包含 HTML 导出 (exportMd.ts)', () => {
  it('placeholderImages 正确转换独占行、行内与引用式图片，跳过代码围栏', () => {
    expect(placeholderImages('前文\n\n![截图](assets/a.png)\n\n后文')).toBe(
      '前文\n\n> 🖼 图片 1：截图（assets/a.png）\n\n后文'
    );
    expect(placeholderImages('看这张〔图〕![示意](assets/b.png)就行')).toBe(
      '看这张〔图〕〔图片 1：示意〕就行'
    );
    expect(placeholderImages('![一](a.png)\n\n![二](b.png)\n\n文字 ![三](c.png)')).toBe(
      '> 🖼 图片 1：一（a.png）\n\n> 🖼 图片 2：二（b.png）\n\n文字 〔图片 3：三〕'
    );
    expect(placeholderImages('![](a.png)')).toBe('> 🖼 图片 1：图片（a.png）');
    expect(placeholderImages('```md\n![截图](a.png)\n```')).toBe('```md\n![截图](a.png)\n```');
    expect(placeholderImages('![截图](a.png "标题")')).toBe('> 🖼 图片 1：截图（a.png）');
    expect(placeholderImages('  ![截图](a.png)  ')).toBe('  > 🖼 图片 1：截图（a.png）');
    expect(placeholderImages('见 ![示意][r1]，定义在文末 [r1]: a.png')).toBe(
      '见 〔图片 1：示意〕，定义在文末 [r1]: a.png'
    );
    expect(placeholderImages('![图](assets/8f3a1c-截图.png)')).toBe(
      '> 🖼 图片 1：图（assets/8f3a1c-截图.png）'
    );
  });

  it('restoreImagePlaceholders 完整还原整行占位并支持导出-导入无损往返', () => {
    expect(restoreImagePlaceholders('> 🖼 图片 1：截图（assets/a.png）')).toBe('![截图](assets/a.png)');
    expect(restoreImagePlaceholders('> 🖼 图片 1：截图（一）（assets/a.png）')).toBe(
      '![截图（一）](assets/a.png)'
    );
    expect(restoreImagePlaceholders('  > 🖼 图片 1：截图（a.png）')).toBe('  ![截图](a.png)');
    expect(restoreImagePlaceholders('> 🖼 图片 1：截图（）')).toBe('> 🖼 图片 1：截图（）');
    expect(restoreImagePlaceholders('文字〔图片 1：示意〕')).toBe('文字〔图片 1：示意〕');
    expect(restoreImagePlaceholders('```md\n> 🖼 图片 1：截图（a.png）\n```')).toBe(
      '```md\n> 🖼 图片 1：截图（a.png）\n```'
    );

    const origin = '前文\n\n![截图](assets/a.png)\n\n后文';
    expect(restoreImagePlaceholders(placeholderImages(origin))).toBe(origin);
  });

  it('buildZip 生成合法 store ZIP 头部并完整保留 UTF-8 中文文件名与原始字节', () => {
    const mdBytes = new TextEncoder().encode('# 标题\n\n![图](assets/a.png)\n');
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const zip = buildZip(
      [
        { name: '论文.md', data: mdBytes },
        { name: 'assets/截图 1.png', data: pngBytes }
      ],
      new Date(2026, 10, 6, 12, 0, 0)
    );

    const packed = unzipStore(zip);
    expect(packed.size).toBe(2);
    expect(new TextDecoder().decode(packed.get('论文.md'))).toBe('# 标题\n\n![图](assets/a.png)\n');
    expect(Array.from(packed.get('assets/截图 1.png') ?? [])).toEqual(Array.from(pngBytes));
  });

  it('collectLocalImages 与 resolveLocalImage 安全收集并去重本地图片引用', () => {
    const collected = collectLocalImages(
      '![a](assets/a.png)\n![b](assets/a.png)\n![c](https://x.com/y.png)\n![d](assets/%E5%9B%BE.png)\n![e](../up.png)\n![f](../../../escape.png)',
      'vault/sub/doc.md'
    );
    expect(collected.images).toHaveLength(3);
    expect(collected.skipped).toEqual(['../../../escape.png']);
    expect(collected.images[1]).toEqual({
      name: 'assets/图.png',
      wire: 'vault/sub/assets/图.png'
    });
    expect(collected.images[2]).toEqual({
      name: 'vault/up.png',
      wire: 'vault/up.png'
    });

    expect(resolveLocalImage('vault/sub/doc.md', '/assets/a.png')).toBeNull();
    expect(resolveLocalImage('doc.md', '../a.png')).toBeNull();
    expect(resolveLocalImage('vault/doc.md', '../../a.png')).toBeNull();
    expect(resolveLocalImage('vault/doc.md', '../a.png')).toEqual({
      name: 'a.png',
      wire: 'a.png'
    });
    expect(resolveLocalImage('vault/doc.md', '<assets/a.png?x=1#y>')?.name).toBe('assets/a.png');

    const refImages = collectLocalImages('![图示][r1]\n\n[r1]: assets/ref.png', 'vault/doc.md');
    expect(refImages.images[0]?.name).toBe('assets/ref.png');
    const shortcutImages = collectLocalImages('![shot]\n\n[shot]: assets/shot.png', 'vault/doc.md');
    expect(shortcutImages.images[0]?.name).toBe('assets/shot.png');
  });

  it('buildAnnotatedHtml 生成包含样式、正文、批注汇总与防 XSS 转义的自包含单文件 HTML', () => {
    const md = [
      '# 审稿文档',
      '',
      '这是一段正文。',
      '',
      '> ❓ 需要核对 <script>alert(1)</script>',
      '>',
      '> 原文：这是一段正文。',
      '>',
      '> 💬 ✅ Agent: 已完成校对'
    ].join('\n');
    const notes = parsePreviewNotes(md);
    const html = buildAnnotatedHtml('审稿 <标题>', '<h1>审稿文档</h1><p>这是一段正文。</p>', notes);

    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<style>');
    expect(html).toContain('审稿 &lt;标题&gt;');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('批注汇总（1）');
    expect(html).toContain('✅ 已采纳');
    expect(html).toContain('已完成校对');
  });
});

describe('Markdown 中英文混合字数统计 (wordCount.ts)', () => {
  it('准确统计中英文混排示例与各类边界输入', () => {
    const demo = [
      '# 项目周报',
      '',
      '本周完成 **3** 项任务，详见 [文档](https://example.com)。',
      'The quick brown fox jumps over the lazy dog.'
    ].join('\n');

    expect(countMarkdown(demo)).toEqual({
      lines: 4,
      chineseChars: 15,
      englishWords: 9,
      characters: 94,
      totalWords: 24
    });

    expect(countMarkdown('')).toEqual({
      lines: 0,
      chineseChars: 0,
      englishWords: 0,
      characters: 0,
      totalWords: 0
    });
    expect(countMarkdown('a')).toEqual({
      lines: 1,
      chineseChars: 0,
      englishWords: 1,
      characters: 1,
      totalWords: 1
    });
    expect(countMarkdown('a\n')).toEqual({
      lines: 2,
      chineseChars: 0,
      englishWords: 1,
      characters: 1,
      totalWords: 1
    });
    expect(countMarkdown('第一行\r\n第二行')).toEqual({
      lines: 2,
      chineseChars: 6,
      englishWords: 0,
      characters: 6,
      totalWords: 6
    });
    expect(countMarkdown('你好，世界。')).toEqual({
      lines: 1,
      chineseChars: 4,
      englishWords: 0,
      characters: 6,
      totalWords: 4
    });
  });

  it('剥离链接地址与裸 URL，正确处理撇号/连字符/数字/emoji 码点与代码块', () => {
    expect(countMarkdown('[文档](https://example.com/path)')).toEqual({
      lines: 1,
      chineseChars: 2,
      englishWords: 0,
      characters: 30,
      totalWords: 2
    });
    expect(countMarkdown('see https://a.com/b now')).toEqual({
      lines: 1,
      chineseChars: 0,
      englishWords: 2,
      characters: 23,
      totalWords: 2
    });
    expect(countMarkdown("don't stop GPT-4")).toEqual({
      lines: 1,
      chineseChars: 0,
      englishWords: 3,
      characters: 16,
      totalWords: 3
    });
    expect(countMarkdown('don\u2019t')).toEqual({
      lines: 1,
      chineseChars: 0,
      englishWords: 1,
      characters: 5,
      totalWords: 1
    });
    expect(countMarkdown('2026 11 05')).toEqual({
      lines: 1,
      chineseChars: 0,
      englishWords: 0,
      characters: 10,
      totalWords: 0
    });
    expect(countMarkdown('👨‍👩‍👧 好')).toEqual({
      lines: 1,
      chineseChars: 1,
      englishWords: 0,
      characters: 7,
      totalWords: 1
    });
    expect(countMarkdown('```js\nconst x = 1;\n```')).toEqual({
      lines: 3,
      chineseChars: 0,
      englishWords: 3,
      characters: 20,
      totalWords: 3
    });
    expect(countMarkdown('㐀ひらがなa　b')).toEqual({
      lines: 1,
      chineseChars: 0,
      englishWords: 2,
      characters: 8,
      totalWords: 2
    });
  });

  it('150KB 量级大文档统计耗时低于 120ms', () => {
    const big = '中文测试 English words 混排。\n'.repeat(5000);
    const started = performance.now();
    const res = countMarkdown(big);
    const cost = performance.now() - started;
    expect(res.chineseChars).toBe(30000);
    expect(res.englishWords).toBe(10000);
    expect(cost).toBeLessThan(120);
  });
});

describe('内置示范文档库与适配器本地流程 (docAdapter.ts)', () => {
  it('默认开箱提供 4 篇中文示范文档（含使用指南）且批注示范篇含五类批注样本', async () => {
    docAdapter.resetDemoVault();
    const tree = await docAdapter.listTree(null);
    expect(tree.map((n) => n.name)).toEqual([
      '00-使用指南.md',
      '01-批注审稿示范.md',
      '02-世界观设定初稿.md',
      '03-Typst论文样章.typ'
    ]);

    const demoDoc = await docAdapter.readFile(null, '01-批注审稿示范.md');
    const notes = parsePreviewNotes(demoDoc.content);
    expect(notes.length).toBeGreaterThanOrEqual(5);
    const kinds = new Set(notes.map((n) => n.kind));
    expect(kinds.has('question')).toBe(true);
    expect(kinds.has('disagreement')).toBe(true);
    expect(kinds.has('answer')).toBe(true);
    expect(kinds.has('tip')).toBe(true);
    expect(kinds.has('annotation')).toBe(true);
  });

  it('示范库支持新建、保存冲突检测、强制覆盖、重命名、删除与本地快照恢复', async () => {
    docAdapter.resetDemoVault();
    const created = await docAdapter.createFile(null, 'notes/新审稿.md', '# 新稿\n\n第一版');
    expect(created.relPath).toBe('notes/新审稿.md');

    // 传入过期 mtime 触发乐观并发冲突
    const conflict = await docAdapter.saveFile(null, 'notes/新审稿.md', '# 冲突写入', created.mtimeMs - 10);
    expect(conflict.conflict).toBe(true);
    expect(conflict.currentContent).toContain('第一版');

    // 精确 mtime 保存成功并提交示范快照
    const saved = await docAdapter.saveFile(null, 'notes/新审稿.md', '# 新稿\n\n第二版', created.mtimeMs);
    expect(saved.conflict).toBe(false);
    const commitRes = await docAdapter.gitCommit(null, '保存第二版');
    expect(commitRes.ok).toBe(true);

    // 继续改写后从快照恢复
    await docAdapter.saveFile(null, 'notes/新审稿.md', '# 新稿\n\n第三版', null);
    const log = await docAdapter.gitLog(null, 'notes/新审稿.md', 5);
    expect(log[0]?.message).toBe('保存第二版');
    const restored = await docAdapter.gitRestoreFile(null, 'notes/新审稿.md', log[0]!.hash);
    expect(restored.content).toContain('第二版');

    // 重命名与删除
    const renamed = await docAdapter.renameFile(null, 'notes/新审稿.md', 'notes/已归档.md');
    expect(renamed).toBe('notes/已归档.md');
    await docAdapter.deleteFile(null, 'notes/已归档.md');
    await expect(docAdapter.readFile(null, 'notes/已归档.md')).rejects.toThrow();
    docAdapter.resetDemoVault();
  });
});
