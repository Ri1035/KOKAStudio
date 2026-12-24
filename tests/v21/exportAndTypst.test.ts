import { describe, expect, it } from 'vitest';
import { buildEpubEntries } from '@/features/novel/epub';
import { buildDocxParts } from '@/features/novel/docx';
import { applyChapterOutlines, toMarkdown, type NovelExportChapter } from '@/features/novel/export';
import { novelPageDoc } from '@/features/novel/preview-doc';
import { buildCanvasSvg } from '../../src/workspaces/game/utils/canvasVisualExporter';
import { buildGroupedDesignDocMarkdown } from '../../src/workspaces/game/utils/markdownExporter';
import type { CanvasPage, ProjectData } from '../../src/workspaces/game/types/schema';
import { buildAnnotatedHtml } from '../../src/workspaces/doc/core/exportMd';
import { parsePreviewNotes } from '../../src/workspaces/doc/core/notes';
import { lineColumnToOffset, parseTypstDiagnostics } from '../../src/workspaces/doc/core/typstDiagnostics';

describe('v2.1 高保真多格式导出与排版深化', () => {
  const sampleChapters: NovelExportChapter[] = [
    {
      title: '第一卷·潮水记得',
      depth: 1,
      text: '卷首导语。'
    },
    {
      title: '第一章·没有名字的船',
      depth: 2,
      outline: '沈砚在码头查出空白船籍，并与顾潮生初次碰面。',
      text: '雾色压低了北堤。\n\n**关键线索**：空白船籍上没有签发人。',
      images: ['attachments/harbor.png']
    }
  ];

  const fakePngAsset = {
    src: 'attachments/harbor.png',
    fileName: 'image1.png',
    ext: 'png' as const,
    widthPx: 640,
    heightPx: 400,
    bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  };

  it('小说 EPUB 3.0 导出符合 OCF 规范（首条目无压缩 mimetype + nav/ncx 双目录 + 封面 + 大纲 + 嵌图）', () => {
    const entries = buildEpubEntries(sampleChapters, {
      title: '纸上港',
      author: 'KOKA',
      synopsis: '一座靠删去记忆维持航线的港城。',
      coverSrc: 'attachments/harbor.png',
      assets: { 'attachments/harbor.png': fakePngAsset },
      includeCover: true,
      includeToc: true,
      includeOutline: true,
      markdown: true,
      bookId: 'urn:uuid:test-paper-harbor',
      modifiedIso: '2026-12-24T10:00:00Z'
    });

    expect(entries[0]?.name).toBe('mimetype');
    expect(entries[0]?.data).toBe('application/epub+zip');

    const byName = new Map(entries.map((entry) => [entry.name, entry.data]));
    expect(byName.has('META-INF/container.xml')).toBe(true);
    expect(byName.has('OEBPS/content.opf')).toBe(true);
    expect(byName.has('OEBPS/nav.xhtml')).toBe(true);
    expect(byName.has('OEBPS/toc.ncx')).toBe(true);
    expect(byName.has('OEBPS/cover.xhtml')).toBe(true);
    expect(byName.has('OEBPS/titlepage.xhtml')).toBe(true);
    expect(byName.has('OEBPS/toc.xhtml')).toBe(true);
    expect(byName.has('OEBPS/images/cover.png')).toBe(true);

    const ch2 = String(byName.get('OEBPS/chapter-0002.xhtml') ?? '');
    expect(ch2).toContain('第一章·没有名字的船');
    expect(ch2).toContain('沈砚在码头查出空白船籍');
    expect(ch2).toContain('<strong>关键线索</strong>');
  });

  it('小说 Word (.docx) 支持目录页、大纲摘要与卷章分页开关，且预览模型同步反映', () => {
    const parts = buildDocxParts(sampleChapters, {
      title: '纸上港',
      author: 'KOKA',
      includeCover: true,
      includeToc: true,
      includeOutline: true,
      chapterPageBreak: true,
      markdown: true
    });
    expect(parts.documentXml).toContain('TocTitle');
    expect(parts.documentXml).toContain('TocItem1');
    expect(parts.documentXml).toContain('ChapterOutline');
    expect(parts.documentXml).toContain('沈砚在码头查出空白船籍');

    const preview = novelPageDoc({ title: '纸上港', author: 'KOKA' }, sampleChapters, {
      includeCover: true,
      includeToc: true,
      includeOutline: true
    });
    expect(preview.sections[0]?.entries.some((entry) => entry.id === 'toc')).toBe(true);
    expect(preview.sections[0]?.entries.some((entry) => (entry.text ?? '').includes('【章节大纲】'))).toBe(true);

    const withOutlines = applyChapterOutlines(sampleChapters, true);
    expect(withOutlines[1]?.text.startsWith('【章节大纲】')).toBe(true);
    const md = toMarkdown(sampleChapters, { title: '纸上港', includeToc: true, includeOutline: true });
    expect(md).toContain('## 目录');
    expect(md).toContain('> 大纲：沈砚在码头查出空白船籍');
  });

  it('游戏构建支持全画布无损矢量 SVG 导出与按分组框结构化策划书生成', () => {
    const canvas: CanvasPage = {
      id: 'c1',
      name: '核心战斗循环',
      nodes: [
        {
          id: 'g1',
          type: 'groupNode',
          position: { x: 40, y: 40 },
          width: 680,
          height: 360,
          data: {
            shortId: 'GRP-01',
            title: '战斗状态机分组',
            category: 'flow',
            status: 'in_progress',
            groupColor: '#6366f1',
            blocks: [],
            ports: [],
            updatedAt: '2026-12-24T00:00:00Z'
          }
        },
        {
          id: 'n1',
          type: 'gameNode',
          parentId: 'g1',
          position: { x: 40, y: 80 },
          data: {
            shortId: 'MECH-01',
            title: '受击硬直与霸体',
            category: 'mechanic',
            status: 'done',
            locked: true,
            blocks: [
              { id: 'b1', kind: 'markdown', title: '判定规则', content: '韧性归零触发 0.6s 硬直。' }
            ],
            ports: [],
            updatedAt: '2026-12-24T00:00:00Z'
          }
        },
        {
          id: 'n2',
          type: 'gameNode',
          position: { x: 820, y: 120 },
          data: {
            shortId: 'DATA-01',
            title: '角色战斗属性表',
            category: 'data_table',
            status: 'draft',
            blocks: [
              { id: 'b2', kind: 'table', title: '基础属性', columns: ['职业', '生命'], rows: [['剑士', '1200']] }
            ],
            ports: [],
            updatedAt: '2026-12-24T00:00:00Z'
          }
        }
      ],
      edges: [{ id: 'e1', source: 'n1', target: 'n2', label: '读取韧性系数' }]
    };

    const project: ProjectData = {
      name: '深渊战纪',
      version: '3.0',
      activeCanvasId: 'c1',
      canvases: [canvas],
      updatedAt: '2026-12-24T00:00:00Z'
    };

    const { svg, width, height } = buildCanvasSvg(canvas, { projectName: project.name, theme: 'light' });
    expect(width).toBeGreaterThanOrEqual(960);
    expect(height).toBeGreaterThanOrEqual(560);
    expect(svg).toContain('<svg');
    expect(svg).toContain('战斗状态机分组');
    expect(svg).toContain('MECH-01');
    expect(svg).toContain('受击硬直与霸体 [红线]');
    expect(svg).toContain('读取韧性系数');

    const doc = buildGroupedDesignDocMarkdown(project, { exportedAt: '2026-12-24T10:00:00Z' });
    expect(doc).toContain('# 深渊战纪 — 结构化策划说明书');
    expect(doc).toContain('## 策划进度总览');
    expect(doc).toContain('### 1.1 分组：战斗状态机分组');
    expect(doc).toContain('### 1.2 独立模块');
    expect(doc).toContain('| 剑士 | 1200 |');
  });

  it('文档批注 HTML 导出支持浅色 / 暗黑 / 印刷纸张三套主题与离线切肤栏', () => {
    const md = '# 评审稿\n\n这里是核心段落。\n\n> ❓ 是否确认上线排期？\n>\n> 原文：核心段落';
    const notes = parsePreviewNotes(md);
    for (const theme of ['light', 'dark', 'paper'] as const) {
      const html = buildAnnotatedHtml('评审稿', '<p>这里是核心段落。</p>', notes, { theme });
      expect(html).toContain(`data-theme="${theme}"`);
      expect(html).toContain(`data-set-theme="${theme}" data-active="true"`);
      expect(html).toContain('break-inside: avoid');
    }
  });

  it('Typst 编译错误解析器精准提取多条错误/警告的行列号与建议并计算源码偏移', () => {
    const stderr = [
      'error: unclosed delimiter',
      '  ┌─ paper.typ:12:8',
      '  │',
      '12 │ #text(weight: "bold"[未闭合',
      '  │        ^',
      '  = hint: check matching parentheses',
      '',
      'warning: unknown font family: MissingFont',
      '  ┌─ paper.typ:3:10'
    ].join('\n');

    const diags = parseTypstDiagnostics(stderr);
    expect(diags).toHaveLength(2);
    expect(diags[0]).toMatchObject({
      severity: 'error',
      file: 'paper.typ',
      line: 12,
      column: 8,
      message: 'unclosed delimiter',
      hint: 'check matching parentheses'
    });
    expect(diags[1]).toMatchObject({
      severity: 'warning',
      file: 'paper.typ',
      line: 3,
      column: 10
    });

    const source = 'line1\nline2\n#text(weight: "bold")\nline4';
    const pos = lineColumnToOffset(source, 3, 7);
    expect(source.slice(pos.start, pos.end)).toBe('weight: "bold")');
  });
});
