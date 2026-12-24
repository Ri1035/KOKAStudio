import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEV_STATUS_META,
  NODE_TYPE_META,
  type ProjectData,
  type TableBlock
} from '@studio/workspaces/game/types/schema';
import { computeTraceSets, findReferencingPortals } from '@studio/workspaces/game/utils/graphAnalysis';
import { buildCanvasSvg } from '@studio/workspaces/game/utils/canvasVisualExporter';
import { buildGroupedDesignDocMarkdown } from '@studio/workspaces/game/utils/markdownExporter';
import { computeTableSyncDiff, parseEngineFileToTable } from '@studio/workspaces/game/utils/tableDataCodec';
import { useProjectStore } from '@studio/workspaces/game/store/useProjectStore';
import {
  collectHeadings,
  parsePreviewNotes,
  stripNoteBlocksForReading
} from '@studio/workspaces/doc/core/notes';
import {
  appendReply,
  deleteBlock,
  insertNoteBlock,
  moveBlock,
  replyAndReplace,
  toggleReplyAccepted
} from '@studio/workspaces/doc/core/blockEdit';
import { resolveRelativeDocAssetPath } from '@studio/workspaces/doc/core/docAssets';
import {
  buildAnnotatedHtml,
  buildZip,
  collectLocalImages,
  placeholderImages,
  resolveLocalImage,
  restoreImagePlaceholders
} from '@studio/workspaces/doc/core/exportMd';
import { renderReadingMarkdown } from '@studio/workspaces/doc/core/markdownRender';
import { countMarkdown } from '@studio/shared/editor/wordCount';
import { LIGHT_NOVEL_MODE } from '@studio/workspaces/novel/lib/feature-flags';
import { scanVault } from '@studio/workspaces/novel/lib/vault/scan';
import { applyDocumentBodies } from '@studio/workspaces/novel/lib/vault/markdown-bridge';
import { buildReferenceGraph, type ReferenceEntity } from '@studio/workspaces/novel/features/references/reference-index';
import { buildEpubEntries } from '@studio/workspaces/novel/features/novel/epub';
import { useStudioStore } from '@studio/shared/shell/studioStore';
import {
  _resetQuitBarrierForTests,
  flushAllWorkspaces,
  registerWorkspaceFlushHandler
} from '@studio/shared/shell/quitBarrier';

const EXAMPLES_DIR = path.resolve(__dirname, '../../examples');

function walkMd(rootDir: string, cur = rootDir): Array<{ relPath: string; content: string; size: number; mtimeMs: number }> {
  const out: Array<{ relPath: string; content: string; size: number; mtimeMs: number }> = [];
  for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(cur, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkMd(rootDir, full));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      const stat = fs.statSync(full);
      out.push({
        relPath: path.relative(rootDir, full).replace(/\\/g, '/'),
        content: fs.readFileSync(full, 'utf8'),
        size: stat.size,
        mtimeMs: Math.round(stat.mtimeMs)
      });
    }
  }
  return out;
}

describe('v2.4 三大工作台全功能与内部联动端到端自跑巡检', () => {
  it('工作台 A（游戏构建）：随包示例 Schema 100% 合规、分组/红线锁/跨画布传送门/外部 CSV 同步/导出/撤销全通', () => {
    const gameDir = path.join(EXAMPLES_DIR, '游戏构建-全功能示例');
    const rawProject = JSON.parse(
      fs.readFileSync(path.join(gameDir, 'project.json'), 'utf8')
    ) as ProjectData;

    expect(rawProject.canvases.length).toBe(2);

    // 校验所有节点字段、合法枚举、blocks/ports 数组完整性
    for (const canvas of rawProject.canvases) {
      for (const node of canvas.nodes) {
        expect(Array.isArray(node.data.blocks), `节点 ${node.id} 必须拥有 blocks 数组`).toBe(true);
        expect(Array.isArray(node.data.ports), `节点 ${node.id} 必须拥有 ports 数组`).toBe(true);
        expect(NODE_TYPE_META[node.data.category], `节点 ${node.id} category=${node.data.category} 非法`).toBeDefined();
        expect(DEV_STATUS_META[node.data.status], `节点 ${node.id} status=${node.data.status} 非法`).toBeDefined();
      }
    }

    // 校验跨画布传送门反向引用联动
    const portals = findReferencingPortals(rawProject, 'c_data', 'n_data_units');
    expect(portals.length).toBe(1);
    expect(portals[0]?.shortId).toBe('PORTAL-01');

    // 校验上下游依赖溯源联动
    const trace = computeTraceSets(rawProject.canvases[0]!.edges, 'n_mech_dmg');
    expect(trace.upstreamNodes.has('n_flow_battle')).toBe(true);
    expect(trace.downstreamNodes.has('n_rule_ai')).toBe(true);
    expect(trace.downstreamNodes.has('n_portal_units')).toBe(true);

    // 校验外部 CSV 双向绑定与真实磁盘文件 100% 同步一致
    const dataUnitsNode = rawProject.canvases[1]!.nodes.find((n) => n.id === 'n_data_units');
    const tableBlock = dataUnitsNode?.data.blocks.find((b): b is TableBlock => b.kind === 'table');
    expect(tableBlock?.fileBinding?.filePath).toBe('tables/unit_stats.csv');
    expect(tableBlock?.fileBinding?.format).toBe('csv');
    const csvDisk = fs.readFileSync(path.join(gameDir, tableBlock!.fileBinding!.filePath), 'utf8');
    const parsedCsv = parseEngineFileToTable(csvDisk, 'csv', tableBlock!.title);
    const diff = computeTableSyncDiff(
      { columns: tableBlock!.columns, rows: tableBlock!.rows },
      { columns: parsedCsv.columns, rows: parsedCsv.rows }
    );
    expect(diff.identical).toBe(true);

    // 校验 Store 载入、编辑与撤销/重做闭环
    const store = useProjectStore.getState();
    store.loadProjectData(rawProject, gameDir);
    const loadedTitle = useProjectStore.getState().project.canvases[0]!.nodes.find((n) => n.id === 'n_flow_battle')?.data.title;
    expect(loadedTitle).toBe('战斗主循环与战术暂停');
    store.pushHistory();
    store.updateNodeMeta('n_flow_battle', { title: '战斗主循环（自测临时修改）' });
    expect(
      useProjectStore.getState().project.canvases[0]!.nodes.find((n) => n.id === 'n_flow_battle')?.data.title
    ).toBe('战斗主循环（自测临时修改）');
    store.undo();
    expect(
      useProjectStore.getState().project.canvases[0]!.nodes.find((n) => n.id === 'n_flow_battle')?.data.title
    ).toBe('战斗主循环与战术暂停');
    store.redo();
    expect(
      useProjectStore.getState().project.canvases[0]!.nodes.find((n) => n.id === 'n_flow_battle')?.data.title
    ).toBe('战斗主循环（自测临时修改）');
    store.undo();

    // 校验高清 SVG 与分组策划书导出
    const svgOut = buildCanvasSvg(rawProject.canvases[0]!, { projectName: rawProject.name, theme: 'dark' });
    expect(svgOut.svg).toContain('<svg');
    expect(svgOut.svg).toContain('FLOW-01');
    expect(svgOut.svg).toContain('PORTAL-01');
    const designDoc = buildGroupedDesignDocMarkdown(rawProject);
    expect(designDoc).toContain('核心战斗循环与规则红线');
    expect(designDoc).toContain('DATA-01');
  });

  it('工作台 B（文档批注）：多级目录图片解析、批注全生命周期回写、三主题自包含 HTML 与 ZIP 导出全通', () => {
    const docDir = path.join(EXAMPLES_DIR, '文档批注-全功能示例');
    const guideMd = fs.readFileSync(path.join(docDir, '00-全功能交互手册.md'), 'utf8');
    const subDocRel = '修订档案/04-版本审校与冲突处理演练.md';
    const subDocMd = fs.readFileSync(path.join(docDir, subDocRel), 'utf8');

    // 大纲、五色批注解析与中英文字数统计
    const headings = collectHeadings(guideMd);
    expect(headings.length).toBeGreaterThanOrEqual(8);
    const notes = parsePreviewNotes(guideMd);
    expect(notes.length).toBeGreaterThanOrEqual(8);
    const stats = countMarkdown(guideMd);
    expect(stats.totalWords).toBeGreaterThan(500);

    // 子目录合法 ../assets/ 图片收集与越界拦截 + URL 编码中文路径解码
    const subLocal = resolveLocalImage(subDocRel, '../assets/doc-workflow.svg');
    expect(subLocal?.wire).toBe('assets/doc-workflow.svg');
    expect(resolveLocalImage(subDocRel, '../../escape.png')).toBeNull();
    expect(resolveRelativeDocAssetPath('assets/%E7%A4%BA%E4%BE%8B%201.png', '00-手册.md')).toBe('assets/示例 1.png');

    const collected = collectLocalImages(subDocMd, subDocRel);
    expect(collected.images.some((i) => i.wire === 'assets/doc-workflow.svg')).toBe(true);
    expect(collected.skipped.length).toBe(0);

    // 批注完整回写闭环：新建 → 追加回复 → 切换采纳 → 一键回复并替换原文 → 上下移 → 删除
    let doc = '# 测试标题\n\n第一段包含「待定方案」待评审。\n\n第二段包含「第二锚点」。\n';
    const inserted = insertNoteBlock(doc, {
      kind: 'question',
      text: '这个方案是否确认？',
      quote: '待定方案'
    });
    expect(inserted.markdown).toBeDefined();
    doc = inserted.markdown!;
    let parsed = parsePreviewNotes(doc);
    expect(parsed.length).toBe(1);

    const replied = appendReply(doc, parsed[0]!.blockIndex, '建议改为「最终定稿方案」');
    expect(replied.markdown).toBeDefined();
    doc = replied.markdown!;
    parsed = parsePreviewNotes(doc);
    expect(parsed[0]!.replies.length).toBe(1);

    const accepted = toggleReplyAccepted(doc, parsed[0]!.blockIndex, 1);
    expect(accepted.markdown).toBeDefined();
    doc = accepted.markdown!;
    parsed = parsePreviewNotes(doc);
    expect(parsed[0]!.replies[0]!.accepted).toBe(true);

    const replaced = replyAndReplace(doc, parsed[0]!.blockIndex, '已定稿方案');
    expect(replaced.markdown).toBeDefined();
    doc = replaced.markdown!;
    expect(doc).toContain('第一段包含「已定稿方案」待评审。');

    // 插入第二条批注并测试排序与删除
    const inserted2 = insertNoteBlock(doc, { kind: 'disagreement', text: '存在分歧', quote: '第二锚点' });
    doc = inserted2.markdown!;
    parsed = parsePreviewNotes(doc);
    expect(parsed.length).toBe(2);
    const moved = moveBlock(doc, parsed[1]!.blockIndex, 'up');
    expect(moved.markdown).toBeDefined();
    doc = moved.markdown!;
    parsed = parsePreviewNotes(doc);
    const deleted = deleteBlock(doc, parsed[0]!.blockIndex);
    expect(deleted.markdown).toBeDefined();
    expect(parsePreviewNotes(deleted.markdown!).length).toBe(1);

    // 图片占位导出往返还原 + 三主题自包含 HTML + ZIP 打包
    const ph = placeholderImages(guideMd);
    expect(ph).toContain('🖼 图片 1');
    expect(restoreImagePlaceholders(ph)).toBe(guideMd);

    const stripped = stripNoteBlocksForReading(guideMd);
    const bodyHtml = renderReadingMarkdown(stripped.markdown, stripped.lineMap);
    for (const theme of ['light', 'dark', 'paper'] as const) {
      const html = buildAnnotatedHtml('全功能交互手册', bodyHtml, notes, { theme });
      expect(html).toContain(`data-theme="${theme}"`);
      expect(html).toContain('文档批注导出');
    }
    const zipBytes = buildZip([{ name: 'guide.md', data: new TextEncoder().encode(guideMd) }]);
    expect(zipBytes[0]).toBe(0x50); // 'P'
    expect(zipBytes[1]).toBe(0x4b); // 'K'
  });

  it('工作台 C（小说创作）：保持轻小说精简模式、真实 Vault 全联动零断链与 EPUB 3.0 正文插图打包全通', () => {
    expect(LIGHT_NOVEL_MODE).toBe(true);

    const novelDir = path.join(EXAMPLES_DIR, '小说创作-全功能示例');
    const marker = fs.readFileSync(path.join(novelDir, 'oc-studio.json'), 'utf8');
    const files = walkMd(novelDir);
    const scan = scanVault({ root: novelDir, files, marker });
    applyDocumentBodies(scan);

    expect(scan.report.unparsedFrontmatter).toEqual([]);
    expect(scan.dataset.characters.length).toBe(5);
    expect(scan.dataset.events.length).toBe(11);
    const chapters = scan.dataset.worldEntries
      .map((w) => w.entity)
      .filter((w) => w.category === '小说' && Boolean(w.chapterOutline));
    expect(chapters.length).toBe(10);

    // 验证双向引用图无未解析坏链
    const entities: ReferenceEntity[] = [
      ...scan.dataset.characters.map((x) => ({
        kind: 'character' as const,
        id: x.entity.id,
        title: x.entity.name,
        body: x.entity.document
      })),
      ...scan.dataset.countries.map((x) => ({
        kind: 'country' as const,
        id: x.entity.id,
        title: x.entity.name,
        body: x.entity.document
      })),
      ...scan.dataset.events.map((x) => ({
        kind: 'event' as const,
        id: x.entity.id,
        title: x.entity.title,
        body: x.entity.document
      })),
      ...scan.dataset.worldEntries.map((x) => ({
        kind: 'world' as const,
        id: x.entity.id,
        title: x.entity.title,
        body: x.entity.content,
        extraRefs: (x.entity.linkedEventIds ?? []).map((id) => ({
          kind: 'event' as const,
          id,
          via: 'relation' as const
        }))
      }))
    ];
    const graph = buildReferenceGraph(entities);
    expect(graph.unresolved).toBe(0);

    // 验证 EPUB 3.0 正文内联图片注册与打包（即使 chapter.images 为空也能保留正文插图！）
    const fakePng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const epubEntries = buildEpubEntries(
      [
        {
          title: '第一章 雾中收信',
          depth: 2,
          outline: '沈砚收到来自明天的空白船籍信件。',
          text: '晨雾压低了海面。\n\n![测绘房插图](附件/demo.png)\n\n钟声慢了半拍。'
        }
      ],
      {
        title: '纸上港编年史',
        author: 'KOKA',
        includeCover: true,
        includeToc: true,
        includeOutline: true,
        assets: {
          '附件/demo.png': {
            src: '附件/demo.png',
            fileName: 'demo.png',
            ext: 'png',
            bytes: fakePng,
            widthPx: 640,
            heightPx: 480
          }
        }
      }
    );

    expect(epubEntries[0]?.name).toBe('mimetype');
    const chXhtml = epubEntries.find((e) => e.name === 'OEBPS/chapter-0001.xhtml');
    expect(typeof chXhtml?.data === 'string' ? chXhtml.data : '').toContain('images/img-001.png');
    expect(epubEntries.some((e) => e.name === 'OEBPS/images/img-001.png')).toBe(true);
  });

  it('底座外壳：三页切页保活与统一退出落盘屏障并行生效', async () => {
    const store = useStudioStore.getState();
    store.switchWorkspace('game');
    store.switchWorkspace('doc');
    store.switchWorkspace('novel');
    const visited = useStudioStore.getState().visitedWorkspaces;
    expect(visited.game).toBe(true);
    expect(visited.doc).toBe(true);
    expect(visited.novel).toBe(true);

    _resetQuitBarrierForTests();
    const order: string[] = [];
    const u1 = registerWorkspaceFlushHandler('game', async () => {
      order.push('game');
    });
    const u2 = registerWorkspaceFlushHandler('doc', async () => {
      order.push('doc');
    });
    const u3 = registerWorkspaceFlushHandler('novel', async () => {
      order.push('novel');
    });
    try {
      const res = await flushAllWorkspaces(1000);
      expect(res.timedOut).toBe(false);
      expect(res.failed).toEqual([]);
      expect(new Set(order)).toEqual(new Set(['game', 'doc', 'novel']));
    } finally {
      u1();
      u2();
      u3();
      _resetQuitBarrierForTests();
    }
  });
});
