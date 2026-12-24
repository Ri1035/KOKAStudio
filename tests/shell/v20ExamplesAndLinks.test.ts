import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parsePreviewNotes, stripNoteBlocksForReading } from '../../src/workspaces/doc/core/notes';
import { renderReadingMarkdown } from '../../src/workspaces/doc/core/markdownRender';
import { resolveDocImageSrc } from '../../src/workspaces/doc/core/docAssets';
import { scanVault } from '../../src/workspaces/novel/lib/vault/scan';
import { applyDocumentBodies } from '../../src/workspaces/novel/lib/vault/markdown-bridge';
import { buildReferenceGraph, type ReferenceEntity } from '../../src/workspaces/novel/features/references/reference-index';
import { parseAnnotations } from '../../src/workspaces/novel/features/map/annotations';

function walkMarkdownFiles(rootDir: string, currentDir = rootDir): Array<{ relPath: string; content: string; size: number; mtimeMs: number }> {
  const out: Array<{ relPath: string; content: string; size: number; mtimeMs: number }> = [];
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkMarkdownFiles(rootDir, full));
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

describe('KOKAStudio v2.0 随包全功能示例目录与三工作台内部联动校验', () => {
  const rootDir = process.cwd();
  const examplesDir = path.join(rootDir, 'examples');

  it('examples/ 随包小说创作全功能示例可被 scanVault 零异常直读且 13 大核心模块联动全通', () => {
    const novelDir = path.join(examplesDir, '小说创作-全功能示例');
    expect(fs.existsSync(path.join(novelDir, 'oc-studio.json'))).toBe(true);

    const marker = fs.readFileSync(path.join(novelDir, 'oc-studio.json'), 'utf8');
    const files = walkMarkdownFiles(novelDir);
    const scan = scanVault({ root: novelDir, files, marker });
    applyDocumentBodies(scan);

    expect(scan.report.unparsedFrontmatter).toEqual([]);
    expect(scan.report.emptyFiles).toEqual([]);
    expect(scan.dataset.characters.length).toBe(5);
    expect(scan.dataset.countries.length).toBe(2);
    expect(scan.dataset.events.length).toBe(11);
    expect(scan.dataset.periods.length).toBe(3);
    expect(scan.dataset.tags.length).toBe(6);

    // 世界地图实体、底图、政治标注与 10 个跨实体地图锚点全部完整
    const mapEntry = scan.dataset.worldEntries.find(w => w.entity.category === '地图')?.entity;
    expect(mapEntry).toBeDefined();
    expect(mapEntry?.title).toBe('纸上港海湾全图');
    expect(mapEntry?.mapImage).toBe('.ocstudio/maps/纸上港海湾全图.svg');
    expect(fs.existsSync(path.join(novelDir, mapEntry!.mapImage!))).toBe(true);
    const annotations = parseAnnotations(mapEntry?.mapAnnotations);
    expect(annotations.filter(a => a.kind === 'border').length).toBe(2);
    expect(annotations.filter(a => a.kind === 'road').length).toBe(2);

    const anchoredCount =
      scan.dataset.countries.filter(c => c.entity.mapPosition && c.entity.mapId === '纸上港海湾全图').length +
      scan.dataset.events.filter(e => e.entity.mapPosition && e.entity.mapId === '纸上港海湾全图').length +
      scan.dataset.worldEntries.filter(w => w.entity.mapPosition && w.entity.mapId === '纸上港海湾全图').length;
    expect(anchoredCount).toBeGreaterThanOrEqual(10);

    // 长篇小说树（1 书 + 3 卷 + 10 章），全部 10 章均显式绑定关联事件
    const novelEntries = scan.dataset.worldEntries.filter(w => w.entity.category === '小说').map(w => w.entity);
    expect(novelEntries.length).toBe(14);
    const chapters = novelEntries.filter(w => Boolean(w.chapterOutline));
    expect(chapters.length).toBe(10);
    for (const ch of chapters) {
      expect((ch.linkedEventIds ?? []).length).toBeGreaterThanOrEqual(1);
    }

    // 校验所有磁盘配图均真实存在（0 裂图）
    const referencedImages = new Set<string>();
    for (const c of scan.dataset.characters.map(x => x.entity)) {
      if (c.avatarUrl) referencedImages.add(c.avatarUrl);
      if (c.headerUrl) referencedImages.add(c.headerUrl);
      for (const g of c.gallery ?? []) referencedImages.add(g.url);
    }
    for (const country of scan.dataset.countries.map(x => x.entity)) {
      if (country.flagUrl) referencedImages.add(country.flagUrl);
      if (country.headerUrl) referencedImages.add(country.headerUrl);
    }
    for (const ev of scan.dataset.events.map(x => x.entity)) {
      if (ev.headerUrl) referencedImages.add(ev.headerUrl);
    }
    expect(referencedImages.size).toBeGreaterThanOrEqual(20);
    for (const rel of referencedImages) {
      expect(fs.existsSync(path.join(novelDir, rel)), `缺少示例配图: ${rel}`).toBe(true);
    }

    // 全局引用图（含正文内链与结构化关联）：零悬空坏链
    const refEntities: ReferenceEntity[] = [
      ...scan.dataset.characters.map(x => ({
        kind: 'character' as const,
        id: x.entity.id,
        title: x.entity.name,
        body: x.entity.document,
        extraRefs: [
          ...(x.entity.countryId ? [{ kind: 'country' as const, id: x.entity.countryId, via: 'relation' as const }] : []),
          ...(x.entity.relatedCharacters ?? [])
            .filter((r): r is typeof r & { characterId: number } => typeof r.characterId === 'number')
            .map(r => ({ kind: 'character' as const, id: r.characterId, via: 'relation' as const }))
        ]
      })),
      ...scan.dataset.countries.map(x => ({
        kind: 'country' as const,
        id: x.entity.id,
        title: x.entity.name,
        body: x.entity.document
      })),
      ...scan.dataset.events.map(x => ({
        kind: 'event' as const,
        id: x.entity.id,
        title: x.entity.title,
        body: x.entity.document,
        extraRefs: [
          ...(x.entity.characters ?? []).map(id => ({ kind: 'character' as const, id, via: 'participant' as const })),
          ...(x.entity.countries ?? []).map(id => ({ kind: 'country' as const, id, via: 'participant' as const }))
        ]
      })),
      ...scan.dataset.worldEntries.map(x => ({
        kind: 'world' as const,
        id: x.entity.id,
        title: x.entity.title,
        body: x.entity.content,
        extraRefs: (x.entity.linkedEventIds ?? []).map(id => ({ kind: 'event' as const, id, via: 'relation' as const }))
      }))
    ];
    const refGraph = buildReferenceGraph(refEntities);
    expect(refGraph.unresolved).toBe(0);
    expect(refGraph.nodes.size).toBeGreaterThanOrEqual(35);

    // 校验 .ocstudio 随库元数据（5 世界线 / 2 自由画布 / 灵感 / 写作进度）
    const worldlines = JSON.parse(fs.readFileSync(path.join(novelDir, '.ocstudio/worldlines.json'), 'utf8')) as {
      worldlines: Array<{ id: string }>;
    };
    expect(worldlines.worldlines.length).toBe(5);
    const canvases = JSON.parse(fs.readFileSync(path.join(novelDir, '.ocstudio/canvases.json'), 'utf8')) as {
      boards: Array<{ id: string; nodes: Array<{ kind: string; entityTitle?: string }> }>;
    };
    expect(canvases.boards.length).toBe(2);
    const allEntityTitles = new Set([
      ...scan.dataset.characters.map(x => x.entity.name),
      ...scan.dataset.countries.map(x => x.entity.name),
      ...scan.dataset.events.map(x => x.entity.title),
      ...scan.dataset.worldEntries.map(x => x.entity.title)
    ]);
    for (const board of canvases.boards) {
      for (const n of board.nodes) {
        if (n.kind === 'entity' && n.entityTitle) {
          expect(allEntityTitles.has(n.entityTitle), `画布引用了不存在的实体: ${n.entityTitle}`).toBe(true);
        }
      }
    }
  });

  it('examples/ 随包文档批注全功能示例覆盖五色批注、Typst、多级子目录与相对路径图片解析', () => {
    const docDir = path.join(examplesDir, '文档批注-全功能示例');
    const handbookPath = path.join(docDir, '00-全功能交互手册.md');
    const subDocPath = path.join(docDir, '修订档案/04-版本审校与冲突处理演练.md');
    const typstPath = path.join(docDir, '03-学术论文Typst实战.typ');

    expect(fs.existsSync(handbookPath)).toBe(true);
    expect(fs.existsSync(subDocPath)).toBe(true);
    expect(fs.existsSync(typstPath)).toBe(true);
    expect(fs.existsSync(path.join(docDir, 'assets/doc-workflow.svg'))).toBe(true);
    expect(fs.existsSync(path.join(docDir, 'assets/studio-arch.svg'))).toBe(true);

    const handbookMd = fs.readFileSync(handbookPath, 'utf8');
    const notes = parsePreviewNotes(handbookMd);
    const kinds = new Set(notes.map(n => n.kind));
    expect(kinds.has('question')).toBe(true);
    expect(kinds.has('disagreement')).toBe(true);
    expect(kinds.has('tip')).toBe(true);
    expect(kinds.has('annotation')).toBe(true);
    // 确认包含无原文独立批注，且代码块内的示例批注未被误解析
    expect(notes.some(n => !n.quote)).toBe(true);
    expect(notes.some(n => n.text.includes('代码块里的批注示例'))).toBe(false);

    // 验证阅读态图片路径解析器（根文档 & 子目录 ../assets/ 相对路径）
    const stripped = stripNoteBlocksForReading(handbookMd);
    const html = renderReadingMarkdown(stripped.markdown, stripped.lineMap, raw =>
      resolveDocImageSrc(raw, null, '00-全功能交互手册.md')
    );
    expect(html).toContain('data-raw-src="assets/doc-workflow.svg"');
    expect(html).toContain('data:image/svg+xml;charset=utf-8,');

    const subResolved = resolveDocImageSrc(
      '../assets/doc-workflow.svg',
      null,
      '修订档案/04-版本审校与冲突处理演练.md'
    );
    expect(subResolved.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
  });

  it('examples/ 随包游戏构建全功能示例具备双画布、本地图片块与外部 CSV 数值表绑定', () => {
    const gameDir = path.join(examplesDir, '游戏构建-全功能示例');
    const project = JSON.parse(fs.readFileSync(path.join(gameDir, 'project.json'), 'utf8')) as {
      canvases: Array<{
        id: string;
        nodes: Array<{
          type?: string;
          data?: {
            blocks?: Array<{
              kind: string;
              assetPath?: string;
              fileBinding?: { filePath: string; format: string };
            }>;
          };
        }>;
      }>;
    };

    expect(project.canvases.length).toBe(2);
    const allBlocks = project.canvases.flatMap(c => c.nodes.flatMap(n => n.data?.blocks ?? []));
    const imgBlock = allBlocks.find(b => b.kind === 'image');
    const extTableBlock = allBlocks.find(b => b.kind === 'table' && b.fileBinding);
    expect(imgBlock?.assetPath).toBe('assets/battle-loop.svg');
    expect(fs.existsSync(path.join(gameDir, imgBlock!.assetPath!))).toBe(true);
    expect(extTableBlock?.fileBinding?.filePath).toBe('tables/unit_stats.csv');
    expect(fs.existsSync(path.join(gameDir, extTableBlock!.fileBinding!.filePath))).toBe(true);
    expect(fs.existsSync(path.join(gameDir, 'exports/01_战斗系统策划导出示范.md'))).toBe(true);
  });
});
