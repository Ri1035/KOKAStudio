/**
 * 画布智能排版与多选对齐分布引擎（M65）。
 *
 * 调研与设计原则（React Flow + Dagre / Miro / Obsidian Canvas）：
 * - 零新增依赖：直接复用项目既有 `@dagrejs/dagre` 与 `timeline-date.ts` 公历算术；
 * - 优先取 React Flow 实测尺寸（`node.measured`），回退 `data.size` 与按类型默认尺寸；
 * - Dagre 中心坐标统一换算为 React Flow 左上角 `(x - w/2, y - h/2)`；
 * - 局部选中排版（`selectedIds.size >= 2`）只移动选中节点并锚定选区原左上角，不牵动其余卡片；
 * - 所有函数均为纯函数，返回 `{ [nodeId]: { x, y } }` 坐标补丁，由调用方包在单次 `pushHistory()` 原子撤销事务里。
 */
import dagre from '@dagrejs/dagre'
import { daysFromCivil, parseTimelineDate } from './timeline-date'
import type { CanvasFlowEdge, CanvasIndexNode } from './types'

export type CanvasAlignMode =
  | 'left'
  | 'center-x'
  | 'right'
  | 'top'
  | 'center-y'
  | 'bottom'

export type CanvasDistributeAxis = 'x' | 'y'

export type CanvasArrangePreset = 'dagre-lr' | 'dagre-tb' | 'chronological' | 'grid'

export interface NodeBox {
  id: string
  x: number
  y: number
  w: number
  h: number
}

export type PositionPatchMap = Record<string, { x: number; y: number }>

const DEFAULT_SIZE_BY_TYPE: Record<string, { w: number; h: number }> = {
  canvasEntity: { w: 224, h: 168 },
  canvasChapter: { w: 210, h: 96 },
  canvasNote: { w: 220, h: 140 },
  canvasView: { w: 320, h: 220 },
  canvasTimeline: { w: 680, h: 240 },
}

/** 读取节点实际宽高：React Flow measured 优先，其次 data.size，最后按类型回退。 */
export function estimateNodeSize(node: CanvasIndexNode): { w: number; h: number } {
  const measuredW = node.measured?.width
  const measuredH = node.measured?.height
  if (
    typeof measuredW === 'number' &&
    Number.isFinite(measuredW) &&
    measuredW > 20 &&
    typeof measuredH === 'number' &&
    Number.isFinite(measuredH) &&
    measuredH > 20
  ) {
    return { w: Math.round(measuredW), h: Math.round(measuredH) }
  }
  const dataSize =
    node.type === 'canvasEntity' || node.type === 'canvasTimeline'
      ? node.data.size
      : undefined
  if (
    dataSize &&
    Number.isFinite(dataSize.w) &&
    dataSize.w > 20 &&
    Number.isFinite(dataSize.h) &&
    dataSize.h > 20
  ) {
    return { w: Math.round(dataSize.w), h: Math.round(dataSize.h) }
  }
  return DEFAULT_SIZE_BY_TYPE[node.type ?? 'canvasEntity'] ?? { w: 224, h: 160 }
}

function toBox(node: CanvasIndexNode): NodeBox {
  const { w, h } = estimateNodeSize(node)
  return { id: node.id, x: node.position.x, y: node.position.y, w, h }
}

function pickTargets(
  nodes: readonly CanvasIndexNode[],
  selectedIds?: ReadonlySet<string>,
  excludeTimelinesWhenAll = false,
): { targets: CanvasIndexNode[]; timelines: CanvasIndexNode[]; isPartial: boolean } {
  const selected =
    selectedIds && selectedIds.size >= 2
      ? nodes.filter((node) => selectedIds.has(node.id))
      : []
  if (selected.length >= 2) {
    return { targets: selected, timelines: [], isPartial: true }
  }
  if (excludeTimelinesWhenAll) {
    return {
      targets: nodes.filter((node) => node.type !== 'canvasTimeline'),
      timelines: nodes.filter((node) => node.type === 'canvasTimeline'),
      isPartial: false,
    }
  }
  return { targets: [...nodes], timelines: [], isPartial: false }
}

function boundingAnchor(boxes: readonly NodeBox[]): { minX: number; minY: number } {
  let minX = Infinity
  let minY = Infinity
  for (const box of boxes) {
    if (box.x < minX) minX = box.x
    if (box.y < minY) minY = box.y
  }
  return {
    minX: Number.isFinite(minX) ? Math.round(minX) : 0,
    minY: Number.isFinite(minY) ? Math.round(minY) : 0,
  }
}

function placeTimelinesBelow(
  timelines: readonly CanvasIndexNode[],
  patch: PositionPatchMap,
  placedBoxes: readonly NodeBox[],
  anchorX: number,
  anchorY: number,
): void {
  if (timelines.length === 0) return
  let minX = anchorX
  let maxX = anchorX
  let maxBottom = anchorY
  if (placedBoxes.length > 0) {
    minX = Infinity
    maxX = -Infinity
    maxBottom = -Infinity
    for (const box of placedBoxes) {
      const pos = patch[box.id] ?? { x: box.x, y: box.y }
      minX = Math.min(minX, pos.x)
      maxX = Math.max(maxX, pos.x + box.w)
      maxBottom = Math.max(maxBottom, pos.y + box.h)
    }
  }
  const centerX = (minX + maxX) / 2
  let cursorY = placedBoxes.length > 0 ? Math.round(maxBottom + 64) : anchorY
  for (const tl of timelines) {
    const size = estimateNodeSize(tl)
    patch[tl.id] = {
      x: Math.round(placedBoxes.length > 0 ? centerX - size.w / 2 : anchorX),
      y: cursorY,
    }
    cursorY += size.h + 40
  }
}

/**
 * 1) 连线层次排版（Dagre）：按连线方向自动展开为左右（LR）或上下（TB）结构。
 */
export function arrangeNodesDagre(
  nodes: readonly CanvasIndexNode[],
  edges: readonly CanvasFlowEdge[],
  options: { direction: 'LR' | 'TB'; selectedIds?: ReadonlySet<string> },
): PositionPatchMap {
  const { targets, timelines } = pickTargets(nodes, options.selectedIds, true)
  const patch: PositionPatchMap = {}
  if (targets.length === 0) return patch

  const boxes = targets.map(toBox)
  const { minX: anchorX, minY: anchorY } = boundingAnchor(boxes)
  const targetIdSet = new Set(targets.map((n) => n.id))

  const graph = new dagre.graphlib.Graph()
  graph.setDefaultEdgeLabel(() => ({}))
  graph.setGraph({
    rankdir: options.direction,
    nodesep: 48,
    ranksep: 88,
    edgesep: 24,
    marginx: 0,
    marginy: 0,
  })

  for (const box of boxes) {
    graph.setNode(box.id, { width: box.w, height: box.h })
  }

  for (const edge of edges) {
    if (edge.data?.kind === 'timeline') continue
    if (edge.source === edge.target) continue
    if (targetIdSet.has(edge.source) && targetIdSet.has(edge.target)) {
      graph.setEdge(edge.source, edge.target)
    }
  }

  dagre.layout(graph)

  // Dagre 中心点 → React Flow 左上角，再平移对齐原选区锚点
  let rawMinX = Infinity
  let rawMinY = Infinity
  const rawPositions = new Map<string, { x: number; y: number }>()
  for (const box of boxes) {
    const pos = graph.node(box.id) as { x: number; y: number } | undefined
    const x = pos ? pos.x - box.w / 2 : box.x
    const y = pos ? pos.y - box.h / 2 : box.y
    rawPositions.set(box.id, { x, y })
    if (x < rawMinX) rawMinX = x
    if (y < rawMinY) rawMinY = y
  }
  const shiftX = Number.isFinite(rawMinX) ? anchorX - rawMinX : 0
  const shiftY = Number.isFinite(rawMinY) ? anchorY - rawMinY : 0

  for (const box of boxes) {
    const raw = rawPositions.get(box.id)!
    patch[box.id] = {
      x: Math.round(raw.x + shiftX),
      y: Math.round(raw.y + shiftY),
    }
  }

  placeTimelinesBelow(timelines, patch, boxes, anchorX, anchorY)
  return patch
}

function resolveNodeDateDayNum(
  node: CanvasIndexNode,
  bindingDaysByNode: ReadonlyMap<string, number>,
  eventDatesById?: ReadonlyMap<number, string>,
): number | null {
  if (node.type === 'canvasEntity' && node.data.ref.entityType === 'event') {
    const time =
      eventDatesById?.get(node.data.ref.entityId) ??
      node.data.snapshot.fields?.time ??
      node.data.snapshot.subtitle
    const parts = parseTimelineDate(time)
    if (parts) return daysFromCivil(parts)
  }
  const bound = bindingDaysByNode.get(node.id)
  if (bound !== undefined) return bound
  return null
}

/**
 * 2) 按时间顺序排版（编年流）：
 * - 有日期的事件卡 / 绑定卡片按精确公历天数从左到右分列，同日卡片按真实高度纵向叠放防重叠；
 * - 无日期的角色 / 设定 / 便签卡整齐排成上方参照区；
 * - 全板排版时时间轴节点自动码在编年流正下方。
 */
export function arrangeNodesChronological(
  nodes: readonly CanvasIndexNode[],
  edges: readonly CanvasFlowEdge[],
  options: {
    eventDatesById?: ReadonlyMap<number, string>
    selectedIds?: ReadonlySet<string>
  } = {},
): PositionPatchMap {
  const { targets, timelines } = pickTargets(nodes, options.selectedIds, true)
  const patch: PositionPatchMap = {}
  if (targets.length === 0) return patch

  const boxes = targets.map(toBox)
  const boxById = new Map(boxes.map((b) => [b.id, b]))
  const { minX: anchorX, minY: anchorY } = boundingAnchor(boxes)

  // 从时间轴绑定边提取每张卡片最早的绑定日期
  const bindingDaysByNode = new Map<string, number>()
  for (const edge of edges) {
    if (edge.data?.kind !== 'timeline') continue
    const dateStr = edge.data.date ?? (edge.data.year !== undefined ? String(edge.data.year) : undefined)
    const parts = parseTimelineDate(dateStr)
    if (!parts) continue
    const dayNum = daysFromCivil(parts)
    const prev = bindingDaysByNode.get(edge.source)
    if (prev === undefined || dayNum < prev) bindingDaysByNode.set(edge.source, dayNum)
  }

  const dated: Array<{ box: NodeBox; dayNum: number }> = []
  const undated: NodeBox[] = []
  for (const node of targets) {
    const box = boxById.get(node.id)!
    const dayNum = resolveNodeDateDayNum(node, bindingDaysByNode, options.eventDatesById)
    if (dayNum !== null) dated.push({ box, dayNum })
    else undated.push(box)
  }

  dated.sort((a, b) => a.dayNum - b.dayNum || a.box.y - b.box.y || a.box.x - b.box.x)
  undated.sort((a, b) => a.y - b.y || a.x - b.x)

  const COL_GAP = 56
  const ROW_GAP = 32
  const SECTION_GAP = 64

  // 若同时存在无日期卡与有日期卡，先在上方整齐铺开无日期参照卡
  let datedTopY = anchorY
  if (undated.length > 0) {
    const cols = Math.min(5, Math.max(2, Math.ceil(Math.sqrt(undated.length))))
    let cursorX = anchorX
    let cursorY = anchorY
    let rowMaxH = 0
    undated.forEach((box, idx) => {
      if (idx > 0 && idx % cols === 0) {
        cursorX = anchorX
        cursorY += rowMaxH + ROW_GAP
        rowMaxH = 0
      }
      patch[box.id] = { x: Math.round(cursorX), y: Math.round(cursorY) }
      cursorX += box.w + COL_GAP
      if (box.h > rowMaxH) rowMaxH = box.h
    })
    datedTopY = Math.round(cursorY + rowMaxH + SECTION_GAP)
  }

  // 有日期卡片按同一天归列，从左到右展开，同日纵向叠放
  const columns: Array<{ dayNum: number; items: NodeBox[] }> = []
  for (const item of dated) {
    const prev = columns[columns.length - 1]
    if (prev && prev.dayNum === item.dayNum) {
      prev.items.push(item.box)
    } else {
      columns.push({ dayNum: item.dayNum, items: [item.box] })
    }
  }

  let cursorX = anchorX
  for (const col of columns) {
    let cursorY = datedTopY
    let colMaxW = 0
    for (const box of col.items) {
      patch[box.id] = { x: Math.round(cursorX), y: Math.round(cursorY) }
      cursorY += box.h + ROW_GAP
      if (box.w > colMaxW) colMaxW = box.w
    }
    cursorX += colMaxW + COL_GAP
  }

  placeTimelinesBelow(timelines, patch, boxes, anchorX, anchorY)
  return patch
}

/**
 * 3) 整齐网格：按当前阅读顺序（先大致行再从左到右）排布成零重叠动态行高网格。
 */
export function arrangeNodesGrid(
  nodes: readonly CanvasIndexNode[],
  options: { selectedIds?: ReadonlySet<string>; maxColumns?: number } = {},
): PositionPatchMap {
  const { targets, timelines } = pickTargets(nodes, options.selectedIds, true)
  const patch: PositionPatchMap = {}
  if (targets.length === 0) return patch

  const boxes = targets.map(toBox)
  const { minX: anchorX, minY: anchorY } = boundingAnchor(boxes)
  const ordered = [...boxes].sort(
    (a, b) => Math.round(a.y / 80) - Math.round(b.y / 80) || a.x - b.x,
  )

  const maxCols = options.maxColumns ?? 5
  const cols = Math.min(maxCols, Math.max(1, Math.ceil(Math.sqrt(ordered.length))))
  const COL_GAP = 40
  const ROW_GAP = 36

  // 逐列算最大宽度以对齐列左边线
  const colWidths = new Array<number>(cols).fill(0)
  ordered.forEach((box, idx) => {
    const c = idx % cols
    if (box.w > colWidths[c]) colWidths[c] = box.w
  })
  const colLefts = new Array<number>(cols).fill(anchorX)
  for (let c = 1; c < cols; c++) {
    colLefts[c] = colLefts[c - 1] + colWidths[c - 1] + COL_GAP
  }

  let cursorY = anchorY
  for (let rowStart = 0; rowStart < ordered.length; rowStart += cols) {
    const slice = ordered.slice(rowStart, rowStart + cols)
    let rowMaxH = 0
    slice.forEach((box, colIdx) => {
      patch[box.id] = { x: Math.round(colLefts[colIdx]), y: Math.round(cursorY) }
      if (box.h > rowMaxH) rowMaxH = box.h
    })
    cursorY += rowMaxH + ROW_GAP
  }

  placeTimelinesBelow(timelines, patch, boxes, anchorX, anchorY)
  return patch
}

/**
 * 4) 多选 6 向对齐（至少选中 2 个节点生效）。
 */
export function alignNodes(
  nodes: readonly CanvasIndexNode[],
  selectedIds: ReadonlySet<string>,
  mode: CanvasAlignMode,
): PositionPatchMap {
  const targets = nodes.filter((node) => selectedIds.has(node.id)).map(toBox)
  const patch: PositionPatchMap = {}
  if (targets.length < 2) return patch

  const minX = Math.min(...targets.map((b) => b.x))
  const maxRight = Math.max(...targets.map((b) => b.x + b.w))
  const minY = Math.min(...targets.map((b) => b.y))
  const maxBottom = Math.max(...targets.map((b) => b.y + b.h))
  const midX = (minX + maxRight) / 2
  const midY = (minY + maxBottom) / 2

  for (const box of targets) {
    let x = box.x
    let y = box.y
    switch (mode) {
      case 'left':
        x = minX
        break
      case 'center-x':
        x = midX - box.w / 2
        break
      case 'right':
        x = maxRight - box.w
        break
      case 'top':
        y = minY
        break
      case 'center-y':
        y = midY - box.h / 2
        break
      case 'bottom':
        y = maxBottom - box.h
        break
    }
    patch[box.id] = { x: Math.round(x), y: Math.round(y) }
  }
  return patch
}

/**
 * 5) 多选水平 / 垂直等距分布（保持首尾锚定，至少选中 3 个节点生效）。
 */
export function distributeNodes(
  nodes: readonly CanvasIndexNode[],
  selectedIds: ReadonlySet<string>,
  axis: CanvasDistributeAxis,
): PositionPatchMap {
  const targets = nodes.filter((node) => selectedIds.has(node.id)).map(toBox)
  const patch: PositionPatchMap = {}
  if (targets.length < 3) return patch

  if (axis === 'x') {
    const sorted = [...targets].sort((a, b) => a.x - b.x || a.y - b.y)
    const first = sorted[0]
    const last = sorted[sorted.length - 1]
    const totalSpan = last.x + last.w - first.x
    const sumWidth = sorted.reduce((acc, b) => acc + b.w, 0)
    const gap = (totalSpan - sumWidth) / (sorted.length - 1)
    let cursor = first.x
    for (const box of sorted) {
      patch[box.id] = { x: Math.round(cursor), y: Math.round(box.y) }
      cursor += box.w + gap
    }
    return patch
  }

  const sorted = [...targets].sort((a, b) => a.y - b.y || a.x - b.x)
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  const totalSpan = last.y + last.h - first.y
  const sumHeight = sorted.reduce((acc, b) => acc + b.h, 0)
  const gap = (totalSpan - sumHeight) / (sorted.length - 1)
  let cursor = first.y
  for (const box of sorted) {
    patch[box.id] = { x: Math.round(box.x), y: Math.round(cursor) }
    cursor += box.h + gap
  }
  return patch
}
