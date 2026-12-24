/**
 * 游戏构建画布高清可视化导出器：
 * - buildCanvasSvg：脱离当前视口缩放裁切，按真实画布坐标生成无损高清 SVG 矢量图
 * - renderCanvasPngBytes：将高清 SVG 以 2x 倍率栅格化为高清 PNG 长图字节流
 */
import {
  DEV_STATUS_META,
  NODE_TYPE_META,
  type CanvasPage,
  type GameNode
} from '../types/schema';
import { isGroupNode } from './groupUtils';

export interface CanvasVisualExportOptions {
  projectName?: string;
  theme?: 'dark' | 'light';
  scale?: number;
  padding?: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateText(value: string, maxChars: number): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 1))}…`;
}

function measureNodeRect(node: GameNode, nodeMap: Map<string, GameNode>): Rect {
  let absX = node.position?.x ?? 0;
  let absY = node.position?.y ?? 0;
  let parentId = node.parentId;
  let guard = 0;
  while (parentId && guard < 16) {
    const parent = nodeMap.get(parentId);
    if (!parent) break;
    absX += parent.position?.x ?? 0;
    absY += parent.position?.y ?? 0;
    parentId = parent.parentId;
    guard += 1;
  }

  const styleW = typeof node.style?.width === 'number' ? node.style.width : undefined;
  const styleH = typeof node.style?.height === 'number' ? node.style.height : undefined;
  if (isGroupNode(node)) {
    return {
      x: absX,
      y: absY,
      w: Math.max(260, node.width ?? styleW ?? 480),
      h: Math.max(180, node.height ?? styleH ?? 320)
    };
  }
  const blockCount = node.data.blocks?.length ?? 0;
  const estimatedH = Math.min(280, Math.max(112, 88 + blockCount * 24));
  return {
    x: absX,
    y: absY,
    w: Math.max(220, node.width ?? styleW ?? 268),
    h: Math.max(108, node.height ?? styleH ?? estimatedH)
  };
}

function summarizeNodeBlocks(node: GameNode): string[] {
  const lines: string[] = [];
  for (const block of node.data.blocks ?? []) {
    if (lines.length >= 3) break;
    if (block.kind === 'markdown') {
      const plain = block.content
        .replace(/[#>*`~\[\]()]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const label = block.title ? `${block.title}：${plain}` : plain;
      if (label) lines.push(truncateText(label, 34));
    } else if (block.kind === 'table') {
      lines.push(
        truncateText(
          `[数值表] ${block.title || '数据表'}（${block.rows.length} 行 × ${block.columns.length} 列）`,
          34
        )
      );
    } else if (block.kind === 'image') {
      lines.push(truncateText(`[图片] ${block.description || block.filename || '本地配图'}`, 34));
    }
  }
  if (lines.length === 0 && node.data.portalTarget) {
    lines.push('跨画布代理传送门节点');
  }
  return lines;
}

/** 将整张游戏画布按真实绝对坐标导出为高清无损矢量 SVG 字符串。 */
export function buildCanvasSvg(
  canvas: CanvasPage,
  options: CanvasVisualExportOptions = {}
): { svg: string; width: number; height: number } {
  const dark = options.theme !== 'light';
  const padding = options.padding ?? 64;
  const headerH = 64;
  const palette = dark
    ? {
        bg: '#0d1117',
        grid: '#1e293b',
        cardBg: '#161b22',
        cardBorder: '#334155',
        groupBg: 'rgba(99, 102, 241, 0.08)',
        groupBorder: '#475569',
        textMain: '#f1f5f9',
        textMuted: '#94a3b8',
        textFaint: '#64748b',
        edge: '#64748b',
        badgeBg: '#0f172a'
      }
    : {
        bg: '#f8fafc',
        grid: '#e2e8f0',
        cardBg: '#ffffff',
        cardBorder: '#cbd5e1',
        groupBg: 'rgba(79, 70, 229, 0.06)',
        groupBorder: '#94a3b8',
        textMain: '#0f172a',
        textMuted: '#475569',
        textFaint: '#94a3b8',
        edge: '#64748b',
        badgeBg: '#f1f5f9'
      };

  const nodeMap = new Map<string, GameNode>(canvas.nodes.map(n => [n.id, n]));
  const rectMap = new Map<string, Rect>();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of canvas.nodes) {
    const r = measureNodeRect(node, nodeMap);
    rectMap.set(node.id, r);
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.w);
    maxY = Math.max(maxY, r.y + r.h);
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 880;
    maxY = 480;
  }

  const width = Math.max(960, Math.ceil(maxX - minX + padding * 2));
  const height = Math.max(560, Math.ceil(maxY - minY + padding * 2 + headerH));
  const offsetX = padding - minX;
  const offsetY = padding + headerH - minY;

  const groupNodes = canvas.nodes.filter(isGroupNode);
  const contentNodes = canvas.nodes.filter(n => !isGroupNode(n));

  const groupMarkup = groupNodes
    .map(group => {
      const r = rectMap.get(group.id)!;
      const gx = r.x + offsetX;
      const gy = r.y + offsetY;
      const accent = group.data.groupColor || '#6366f1';
      return `<g data-group-id="${escapeXml(group.id)}">
  <rect x="${gx}" y="${gy}" width="${r.w}" height="${r.h}" rx="14" fill="${palette.groupBg}" stroke="${escapeXml(accent)}" stroke-opacity="0.55" stroke-width="2" stroke-dasharray="8 5" />
  <rect x="${gx + 14}" y="${gy + 12}" width="${Math.min(r.w - 28, Math.max(120, group.data.title.length * 14 + 34))}" height="26" rx="8" fill="${escapeXml(accent)}" fill-opacity="0.18" />
  <text x="${gx + 24}" y="${gy + 29}" font-size="13" font-weight="700" fill="${palette.textMain}">${escapeXml(truncateText(group.data.title, 28))}</text>
</g>`;
    })
    .join('\n');

  const edgeMarkup = canvas.edges
    .map(edge => {
      const src = rectMap.get(edge.source);
      const dst = rectMap.get(edge.target);
      if (!src || !dst) return '';
      const sx = src.x + offsetX + src.w;
      const sy = src.y + offsetY + src.h / 2;
      const tx = dst.x + offsetX;
      const ty = dst.y + offsetY + dst.h / 2;
      const dx = Math.max(60, Math.abs(tx - sx) * 0.45);
      const path = `M ${sx} ${sy} C ${sx + dx} ${sy}, ${tx - dx} ${ty}, ${tx} ${ty}`;
      const mx = (sx + tx) / 2;
      const my = (sy + ty) / 2;
      const label = typeof edge.label === 'string' && edge.label.trim() ? edge.label.trim() : '';
      return `<g data-edge-id="${escapeXml(edge.id)}">
  <path d="${path}" fill="none" stroke="${palette.edge}" stroke-width="2" marker-end="url(#koka-arrow)" />
  ${
    label
      ? `<rect x="${mx - Math.min(80, label.length * 6 + 12)}" y="${my - 11}" width="${Math.min(160, label.length * 12 + 24)}" height="22" rx="11" fill="${palette.cardBg}" stroke="${palette.cardBorder}" />
  <text x="${mx}" y="${my + 4}" text-anchor="middle" font-size="11" fill="${palette.textMuted}">${escapeXml(truncateText(label, 16))}</text>`
      : ''
  }
</g>`;
    })
    .filter(Boolean)
    .join('\n');

  const nodeMarkup = contentNodes
    .map(node => {
      const r = rectMap.get(node.id)!;
      const nx = r.x + offsetX;
      const ny = r.y + offsetY;
      const accent = NODE_TYPE_META[node.data.category]?.color ?? '#6366f1';
      const typeLabel = NODE_TYPE_META[node.data.category]?.label ?? node.data.category;
      const statusLabel = DEV_STATUS_META[node.data.status]?.label ?? node.data.status;
      const summaries = summarizeNodeBlocks(node);
      const summaryLines = summaries
        .map(
          (line, idx) =>
            `<text x="${nx + 14}" y="${ny + 74 + idx * 18}" font-size="11.5" fill="${palette.textMuted}">${escapeXml(line)}</text>`
        )
        .join('\n  ');
      const lockMark = node.data.locked ? ' [红线]' : '';
      return `<g data-node-id="${escapeXml(node.data.shortId)}">
  <rect x="${nx}" y="${ny}" width="${r.w}" height="${r.h}" rx="12" fill="${palette.cardBg}" stroke="${palette.cardBorder}" stroke-width="1.5" />
  <rect x="${nx}" y="${ny}" width="${r.w}" height="6" rx="3" fill="${accent}" />
  <rect x="${nx + 12}" y="${ny + 14}" width="${Math.max(54, node.data.shortId.length * 7.5 + 14)}" height="20" rx="6" fill="${palette.badgeBg}" stroke="${accent}" stroke-opacity="0.5" />
  <text x="${nx + 19}" y="${ny + 28}" font-size="11" font-family="Consolas, monospace" font-weight="700" fill="${accent}">${escapeXml(node.data.shortId)}</text>
  <text x="${nx + r.w - 12}" y="${ny + 28}" text-anchor="end" font-size="10.5" fill="${palette.textFaint}">${escapeXml(`${typeLabel} · ${statusLabel}`)}</text>
  <text x="${nx + 14}" y="${ny + 52}" font-size="14" font-weight="700" fill="${palette.textMain}">${escapeXml(truncateText(`${node.data.title}${lockMark}`, 24))}</text>
  ${summaryLines}
</g>`;
    })
    .join('\n');

  const heading = options.projectName
    ? `${options.projectName} · ${canvas.name}`
    : canvas.name;
  const stats = `分组 ${groupNodes.length} · 节点 ${contentNodes.length} · 连线 ${canvas.edges.length}`;

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <pattern id="koka-grid" width="28" height="28" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.2" fill="${palette.grid}" />
    </pattern>
    <marker id="koka-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="${palette.edge}" />
    </marker>
    <style>
      text { font-family: "PingFang SC", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    </style>
  </defs>
  <rect width="${width}" height="${height}" fill="${palette.bg}" />
  <rect width="${width}" height="${height}" fill="url(#koka-grid)" />
  <rect x="0" y="0" width="${width}" height="${headerH}" fill="${palette.cardBg}" stroke="${palette.cardBorder}" />
  <text x="24" y="30" font-size="18" font-weight="700" fill="${palette.textMain}">${escapeXml(heading)}</text>
  <text x="24" y="50" font-size="12" fill="${palette.textMuted}">${escapeXml(stats)}</text>
  <text x="${width - 24}" y="38" text-anchor="end" font-size="12" fill="${palette.textFaint}">KOKAStudio 游戏构建画布导出</text>
  ${groupMarkup}
  ${edgeMarkup}
  ${nodeMarkup}
</svg>`;

  return { svg, width, height };
}

/** 将高清矢量画布 SVG 栅格化为 2x 高清 PNG 长图字节流。 */
export async function renderCanvasPngBytes(
  canvas: CanvasPage,
  options: CanvasVisualExportOptions = {}
): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const { svg, width, height } = buildCanvasSvg(canvas, options);
  const scale = Math.min(2, Math.max(1, options.scale ?? 2));
  const maxDim = 8192;
  const effectiveScale = Math.min(scale, maxDim / Math.max(width, height, 1));
  const outW = Math.max(1, Math.round(width * effectiveScale));
  const outH = Math.max(1, Math.round(height * effectiveScale));

  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('画布矢量图栅格化失败'));
      el.src = url;
    });
    const elCanvas = document.createElement('canvas');
    elCanvas.width = outW;
    elCanvas.height = outH;
    const ctx = elCanvas.getContext('2d');
    if (!ctx) throw new Error('无法初始化离屏绘图上下文');
    ctx.scale(effectiveScale, effectiveScale);
    ctx.drawImage(img, 0, 0, width, height);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      elCanvas.toBlob(
        blob => (blob ? resolve(blob) : reject(new Error('生成 PNG 图像失败'))),
        'image/png'
      );
    });
    return {
      bytes: new Uint8Array(await pngBlob.arrayBuffer()),
      width: outW,
      height: outH
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
