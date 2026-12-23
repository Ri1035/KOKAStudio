import type { Edge, Node } from '@xyflow/react'
import type { TimelinePlacement, Worldline } from './timeline-model'
import type { ChapterWorkflow } from './writing-workflow'
import type { TimelineScale } from './timeline-date'

export type CanvasEntityType = 'character' | 'event' | 'country' | 'world'

export interface CanvasEntityRef {
  entityType: CanvasEntityType
  entityId: number
  /** Tauri 笔记库中的稳定相对路径；浏览器 Mock 下为空 */
  relPath?: string
}

export interface CanvasEntitySnapshot {
  label: string
  subtitle?: string
  imageUrl?: string
  imageKind: 'avatar' | 'flag' | 'header' | 'cover'
  /** 可供 field cell 绑定的实体字段（M7） */
  fields?: Record<string, string>
  /** 标签（M7 tags cell） */
  tags?: string[]
}

export interface CanvasEntityItem {
  ref: CanvasEntityRef
  snapshot: CanvasEntitySnapshot
}

export type CardCellKind = 'image' | 'text' | 'field' | 'tags'

export interface CardCell {
  id: string
  kind: CardCellKind
  /** kind=field 时绑定的实体字段名 */
  field?: string
  /** kind=text 时的静态文本 */
  text?: string
}

export interface CardRow {
  id: string
  mode: 'merged' | 'split'
  /** split 时列数不设上限；merged 时忽略 cells 数量按 1 格渲染 */
  cells: CardCell[]
}

export interface CardLayout {
  header: { image: boolean; title: boolean; summary: boolean }
  /** 行数不设上限 */
  rows: CardRow[]
}

/** 时间轴绑定标记（画布节点内渲染，不持久化） */
export interface CanvasTimelineBinding {
  edgeId: string
  nodeId: string
  /** 绑定日期（YYYY[-MM[-DD]]）—— 真源 */
  date: string
  /** 结束日期：有时间段时画成条 */
  endDate?: string
  /** 渲染派生：起止位置 0–1 */
  t: number
  tEnd?: number
  color: string
  label?: string
}

/** 时间轴徽标：绑定时写入；世界线删除后按 worldlineId 清理。 */
export interface CanvasTimeBadge {
  /** 0–1 的轴内位置（由 date / year 派生） */
  t: number
  /** 精确年份（旧数据） */
  year?: number
  /** 绑定日期（新数据真源） */
  date?: string
  color: string
  /** 显示文案 */
  label?: string
  worldlineId?: string
  /** 画布时间轴绑定的边 id；删边时按它清徽标 */
  timelineEdgeId?: string
}

export interface CanvasEntityNodeData extends Record<string, unknown> {
  ref: CanvasEntityRef
  snapshot: CanvasEntitySnapshot
  unavailable?: boolean
  onOpen?: () => void
  /** 卡片排版（M7）；缺省用简单视图 */
  layout?: CardLayout
  /** 内容缩放（M7） */
  scale?: number
  /** 折叠只留头部 */
  collapsed?: boolean
  /** 外框尺寸（resize） */
  size?: { w: number; h: number }
  /** resize 回调（不持久化） */
  onResize?: (w: number, h: number) => void
  /** 时间轴徽标（M10；单条绑定，兼容旧数据） */
  timeBadge?: CanvasTimeBadge
  /** 全部时间绑定徽标：同一张卡可以绑多条线，顺序按日期 */
  timeBadges?: CanvasTimeBadge[]
  /** scrub 时淡化（不持久化） */
  dimmed?: boolean
}

export interface CanvasNoteNodeData extends Record<string, unknown> {
  text: string
  onChange: (text: string) => void
  onRemove: () => void
  timeBadge?: CanvasTimeBadge
  timeBadges?: CanvasTimeBadge[]
  dimmed?: boolean
}

export type CanvasEntityNode = Node<CanvasEntityNodeData, 'canvasEntity'>
export type CanvasNoteNode = Node<CanvasNoteNodeData, 'canvasNote'>

export type CanvasViewKind = 'table' | 'album' | 'timeline' | 'relations'

export const VIEW_LABELS: Record<CanvasViewKind, string> = {
  table: '表格',
  album: '相册',
  timeline: '时间线',
  relations: '关系图',
}

export interface CanvasViewNodeData extends Record<string, unknown> {
  view: CanvasViewKind
  onOpen?: () => void
  timeBadge?: CanvasTimeBadge
  timeBadges?: CanvasTimeBadge[]
  dimmed?: boolean
}

export type CanvasViewNode = Node<CanvasViewNodeData, 'canvasView'>

export interface CanvasChapterNodeData extends Record<string, unknown> {
  entryId: number
  title: string
  onOpen?: () => void
  timeBadge?: CanvasTimeBadge
  timeBadges?: CanvasTimeBadge[]
  dimmed?: boolean
  workflow?: ChapterWorkflow
}

export type CanvasChapterNode = Node<CanvasChapterNodeData, 'canvasChapter'>

export type CanvasTimelineDisplayMode = 'axis' | 'chronicle' | 'lanes'

export interface CanvasTimelineNodeData extends Record<string, unknown> {
  /** 旧字段：仅用于迁移与兼容；新逻辑以 startDate / endDate 为准 */
  startYear: number
  endYear: number
  /** 时间轴起止日期（YYYY[-MM[-DD]]） */
  startDate?: string
  endDate?: string
  /** 刻度精度；auto 按跨度自动选 */
  scale?: TimelineScale
  /** 吸附天数（1 = 精确到日） */
  snapDays?: number
  /** 每隔几个刻度显示标签（仅作密度提示） */
  labelEvery?: number
  /** 节点强调色（CSS 变量或色值） */
  accent?: string
  /** 画布内展示形态：横轴 / 年表 / 多轨（缺省 = axis，兼容旧画板） */
  displayMode?: CanvasTimelineDisplayMode
  /** 同一卡片是否允许多条时间绑定（默认是；旧字段只作兼容） */
  allowMultiple?: boolean
  size?: { w: number; h: number }
  /** 当前时间轴上的绑定标记（由 CanvasIndexView 从边派生） */
  bindings?: CanvasTimelineBinding[]
  /** 事件标记点的自定义颜色（键 = `kind:id`，只影响这条画布时间线） */
  eventColors?: Record<string, string>
  onResize?: (w: number, h: number) => void
  /** 切换画布内展示形态 */
  onChangeDisplayMode?: (mode: CanvasTimelineDisplayMode) => void
  /** 点击年表/多轨里的真实事件直接打开编辑器 */
  onOpenEvent?: (eventId: number) => void
  /** 点击绑定条目聚焦画布来源卡片 */
  onFocusNode?: (nodeId: string) => void
  /** 打开全屏精调 */
  onOpenStudio?: () => void
  /** 拖动标记：只移动日期，起点由外部记一次历史 */
  onBeginBindingDrag?: () => void
  onMoveBinding?: (edgeId: string, date: string) => void
  onSelectBinding?: (edgeId: string) => void
}

export type CanvasTimelineNode = Node<CanvasTimelineNodeData, 'canvasTimeline'>

export type CanvasIndexNode =
  | CanvasEntityNode
  | CanvasNoteNode
  | CanvasViewNode
  | CanvasChapterNode
  | CanvasTimelineNode

export interface CanvasPosition {
  x: number
  y: number
}

export interface CanvasViewport {
  x: number
  y: number
  zoom: number
}

export type CanvasBoardNode =
  | {
      kind: 'entity'
      id: string
      position: CanvasPosition
      ref: CanvasEntityRef
      snapshot: CanvasEntitySnapshot
      layout?: CardLayout
      scale?: number
      collapsed?: boolean
      size?: { w: number; h: number }
      timeBadge?: CanvasTimeBadge
    }
  | {
      kind: 'note'
      id: string
      position: CanvasPosition
      text: string
    }
  | {
      kind: 'view'
      id: string
      position: CanvasPosition
      view: CanvasViewKind
    }
  | {
      kind: 'chapter'
      id: string
      position: CanvasPosition
      entryId: number
      title: string
      workflow?: ChapterWorkflow
    }
  | {
      kind: 'timeline'
      id: string
      position: CanvasPosition
      startYear: number
      endYear: number
      startDate?: string
      endDate?: string
      scale?: TimelineScale
      snapDays?: number
      labelEvery?: number
      accent?: string
      displayMode?: CanvasTimelineDisplayMode
      allowMultiple?: boolean
      eventColors?: Record<string, string>
      size?: { w: number; h: number }
    }

export type CanvasEdgeKind =
  | 'cause'
  | 'foreshadow'
  | 'parallel'
  | 'contrast'
  | 'reference'
  | 'custom'
  | 'timeline'

export const EDGE_KINDS: { value: CanvasEdgeKind; label: string; color: string }[] = [
  { value: 'cause', label: '因果', color: 'var(--oc-accent-1)' },
  { value: 'foreshadow', label: '伏笔', color: 'var(--oc-accent-3)' },
  { value: 'parallel', label: '平行', color: 'var(--oc-accent-5)' },
  { value: 'contrast', label: '对照', color: 'var(--oc-accent-7)' },
  { value: 'reference', label: '引用', color: 'var(--oc-accent-9)' },
  { value: 'custom', label: '自定义', color: 'var(--oc-accent-12)' },
  { value: 'timeline', label: '时间', color: 'var(--oc-accent-4)' },
]

export type CanvasLineStyle = 'solid' | 'dashed' | 'dotted'
export type CanvasEdgeArrow = 'none' | 'forward' | 'reverse' | 'both'
export type CanvasEdgeRouting = 'curve' | 'straight' | 'orthogonal'

export interface CanvasEdgeData extends Record<string, unknown> {
  kind: CanvasEdgeKind
  label?: string
  /** 显示层焦点淡化；不持久化 */
  dimmed?: boolean
  /** 线条样式；缺省按类型（时间线虚线，其余实线） */
  lineStyle?: CanvasLineStyle
  /** 线宽；1–3，缺省按类型 */
  width?: number
  /** 箭头方向；缺省正向（时间线无箭头） */
  arrow?: CanvasEdgeArrow
  /** 走线方式；缺省曲线 */
  routing?: CanvasEdgeRouting
  /** 时间轴绑定日期（新数据真源，YYYY[-MM[-DD]]） */
  date?: string
  /** 时间轴绑定结束日期；有时间段时画成条 */
  endDate?: string
  /** 绑定颜色（CSS 变量或色值）；缺省走时间轴强调色 */
  color?: string
  /** 时间轴绑定年份（旧数据真源） */
  year?: number
  /** 旧数据的时间轴位置（0–1）；加载时迁移成 date */
  t?: number
}

export type CanvasFlowEdge = Edge<CanvasEdgeData>

export interface CanvasBoardEdge {
  id: string
  source: string
  target: string
  sourceHandle?: string | null
  targetHandle?: string | null
  data: CanvasEdgeData
}

export interface CanvasBoard {
  schemaVersion: 1
  id: string
  workspaceKey: string
  name: string
  createdAt: number
  updatedAt: number
  viewport: CanvasViewport
  nodes: CanvasBoardNode[]
  edges: CanvasBoardEdge[]
  worldlines: Worldline[]
  placements: TimelinePlacement[]
}

export function canvasEntityKey(ref: CanvasEntityRef): string {
  return `${ref.entityType}:${ref.entityId}`
}

export const CANVAS_ENTITY_LABEL: Record<CanvasEntityType, string> = {
  character: '角色',
  event: '事件',
  country: '国家',
  world: '词条',
}