/**
 * 画布内实时检索与按类型聚光灯筛选纯模型（M66）。
 *
 * 调研范式（Obsidian Canvas / React Flow / Miro Spotlight）：
 * - 命中节点保持 100% 清晰，未命中节点在显示层降透明而非隐藏，保留空间位置记忆；
 * - 支持空格分隔多关键词 AND 匹配（忽略大小写），覆盖实体、章节、便签、时间轴与视图卡；
 * - 命中列表按自上而下、从左到右阅读顺序排序，便于 Enter / Shift+Enter 顺逆轮询定位。
 */
import { VIEW_LABELS, type CanvasIndexNode } from './types'

export type CanvasNodeFilterKind =
  | 'all'
  | 'character'
  | 'event'
  | 'chapter'
  | 'note'
  | 'timeline'
  | 'other'

export const CANVAS_FILTER_OPTIONS: ReadonlyArray<{
  id: CanvasNodeFilterKind
  label: string
}> = [
  { id: 'all', label: '全部' },
  { id: 'character', label: '角色' },
  { id: 'event', label: '事件' },
  { id: 'chapter', label: '章节' },
  { id: 'note', label: '便签' },
  { id: 'timeline', label: '时间轴' },
  { id: 'other', label: '其他' },
]

export interface CanvasSearchResult {
  /** 是否处于搜索/类型筛选激活态（全空且 kind === 'all' 时为 false） */
  active: boolean
  /** 按阅读序排列的命中节点 id 列表 */
  matchedIds: string[]
  matchedSet: ReadonlySet<string>
  /** 当前画板各类型节点总数（用于筛选芯片计数） */
  countsByKind: Record<CanvasNodeFilterKind, number>
}

export function nodeFilterKindOf(
  node: CanvasIndexNode,
): Exclude<CanvasNodeFilterKind, 'all'> {
  if (node.type === 'canvasEntity') {
    const et = node.data.ref.entityType
    if (et === 'character') return 'character'
    if (et === 'event') return 'event'
    return 'other'
  }
  if (node.type === 'canvasChapter') return 'chapter'
  if (node.type === 'canvasNote') return 'note'
  if (node.type === 'canvasTimeline') return 'timeline'
  return 'other'
}

export function searchableTextOfNode(node: CanvasIndexNode): string {
  const parts: string[] = []
  if (node.type === 'canvasEntity') {
    const snap = node.data.snapshot
    parts.push(snap.label)
    if (snap.subtitle) parts.push(snap.subtitle)
    if (snap.fields) {
      for (const value of Object.values(snap.fields)) {
        if (value) parts.push(value)
      }
    }
    if (snap.tags && snap.tags.length > 0) parts.push(snap.tags.join(' '))
  } else if (node.type === 'canvasChapter') {
    parts.push(node.data.title)
  } else if (node.type === 'canvasNote') {
    parts.push(node.data.text)
  } else if (node.type === 'canvasTimeline') {
    parts.push('时间轴', '年表')
    parts.push(node.data.startDate ?? String(node.data.startYear))
    parts.push(node.data.endDate ?? String(node.data.endYear))
  } else if (node.type === 'canvasView') {
    parts.push(VIEW_LABELS[node.data.view] ?? node.data.view)
  }
  return parts.join(' ').toLowerCase()
}

export function matchCanvasNodes(
  nodes: readonly CanvasIndexNode[],
  filter: { query: string; kind: CanvasNodeFilterKind },
): CanvasSearchResult {
  const countsByKind: Record<CanvasNodeFilterKind, number> = {
    all: nodes.length,
    character: 0,
    event: 0,
    chapter: 0,
    note: 0,
    timeline: 0,
    other: 0,
  }
  for (const node of nodes) {
    countsByKind[nodeFilterKindOf(node)] += 1
  }

  const tokens = filter.query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0)
  const active = tokens.length > 0 || filter.kind !== 'all'

  if (!active) {
    return {
      active: false,
      matchedIds: [],
      matchedSet: new Set<string>(),
      countsByKind,
    }
  }

  const hits: CanvasIndexNode[] = []
  for (const node of nodes) {
    if (filter.kind !== 'all' && nodeFilterKindOf(node) !== filter.kind) continue
    if (tokens.length > 0) {
      const hay = searchableTextOfNode(node)
      if (!tokens.every((token) => hay.includes(token))) continue
    }
    hits.push(node)
  }

  // 按视觉阅读顺序排好（先粗行再从左到右），Enter 轮询跳转更自然
  hits.sort(
    (a, b) =>
      Math.round(a.position.y / 120) - Math.round(b.position.y / 120) ||
      a.position.x - b.position.x ||
      a.id.localeCompare(b.id),
  )

  const matchedIds = hits.map((node) => node.id)
  return {
    active: true,
    matchedIds,
    matchedSet: new Set(matchedIds),
    countsByKind,
  }
}
