'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { isNovelInteractionActive } from '@/lib/studio-bridge'
import {
  Background,
  BackgroundVariant,
  MiniMap,
  ReactFlow,
  reconnectEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type OnMove,
  type ReactFlowInstance,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Focus,
  Layers,
  LayoutGrid,
  Library,
  Minus,
  Plus,
  Redo2,
  Search,
  StickyNote,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { useDevice } from '@/lib/use-device'
import { saveBlobToDisk } from '@/lib/image-service'
import { isSectionHidden } from '@/lib/feature-flags'
import { PointMenu, type PointMenuItem } from '@/components/shared/menu/PointMenu'
import { ColorField } from '@/components/shared/ColorField'
import { CANVAS_LINE_COLORS } from './line-colors'
import { Tip } from '@/components/ui/tooltip'
import { CENTER_STATE, CHIP, CHIP_ON, BTN_DANGER, FLOAT_SHADOW, ICON_BTN, INPUT_BOX, PANEL_SOLID, ROUND_CONTROL, ROUND_ITEM } from '@/lib/ui-tokens'
import { NODE_SIZE } from '@/features/relations/layout'
import { CanvasEntityNode as CanvasEntityNodeComponent } from './components/CanvasEntityNode'
import { CanvasNoteNode as CanvasNoteNodeComponent } from './components/CanvasNoteNode'
import { CanvasLayoutEditor } from './components/CanvasLayoutEditor'
import { CanvasEdge } from './components/CanvasEdge'
import { CanvasViewNode as CanvasViewNodeComponent } from './components/CanvasViewNode'
import { CanvasChapterNode as CanvasChapterNodeComponent } from './components/CanvasChapterNode'
import { CanvasTimelineNode as CanvasTimelineNodeComponent } from './components/CanvasTimelineNode'
import { CanvasTimelineEditor, type TimelineRow } from './components/CanvasTimelineEditor'
import { CanvasChronicleDrawer } from './components/CanvasChronicleDrawer'
import { CanvasWorkflowPanel } from './components/CanvasWorkflowPanel'
import { defaultLayoutFor } from './card-layout'
import type { ChapterWorkflow } from './writing-workflow'
import {
  defaultWorldlines,
  timeBadgesByNode,
  type TimelinePlacement,
  type Worldline,
} from './timeline-model'
import {
  deriveTimelineRange,
  timelineBadgeForEdge,
  timelineDatesOf,
  timelineTFromHandle,
} from './timeline-axis'
import {
  civilFromDays,
  daysFromCivil,
  formatTimelineDate,
  parseTimelineDate,
  timelineDateAtT,
  timelineDateLabel,
  timelineDateRangeFromValues,
} from './timeline-date'
import { createRelationBetween } from '@/features/relations'
import { createEntry } from '@/features/world/services'
import { updateEvent } from '@/features/events/services'
import { notifyDataUpdated } from '@/lib/data-events'
import type { WorldFormData } from '@/features/world/types'
import { useNavigation } from '@/components/layout/NavigationContext'
import { useNavigationSource } from '@/components/layout/NavigationSourceContext'
import { selectViewEntity } from '@/lib/view-selection'
import { useCanvasIndex } from './useCanvasIndex'
import { useCanvasHistory, type CanvasHistorySnapshot } from './useCanvasHistory'
import { canvasFocusIds } from './canvas-focus'
import {
  CANVAS_FILTER_OPTIONS,
  matchCanvasNodes,
  type CanvasNodeFilterKind,
} from './canvas-search'
import {
  alignNodes,
  arrangeNodesChronological,
  arrangeNodesDagre,
  arrangeNodesGrid,
  distributeNodes,
  type CanvasAlignMode,
  type CanvasArrangePreset,
  type CanvasDistributeAxis,
  type PositionPatchMap,
} from './canvas-arrange'
import { resolveCanvasEntity, canvasRelPath, loadNovelChapters } from './entity-refs'
import { seedDemoProject } from './demo-project'
import {
  createEmptyBoard,
  deserializeCanvasNodes,
  deserializeCanvasEdges,
  parseBoardJSON,
  serializeCanvasNodes,
  serializeCanvasEdges,
} from './board-model'
import {
  CANVAS_BOARD_INSTALLED_EVENT,
  currentCanvasWorkspaceKey,
  deleteCanvasBoard,
  ensureCanvasBoard,
  getCanvasBoard,
  listCanvasBoards,
  saveCanvasBoard,
} from './storage'
import {
  CANVAS_ENTITY_LABEL,
  canvasEntityKey,
  EDGE_KINDS,
  VIEW_LABELS,
  type CanvasBoard,
  type CanvasEntityItem,
  type CanvasEntityNode,
  type CanvasEntityNodeData,
  type CanvasEntityRef,
  type CanvasFlowEdge,
  type CanvasEdgeKind,
  type CanvasEdgeData,
  type CanvasIndexNode,
  type CanvasNoteNode,
  type CanvasViewKind,
  type CanvasViewNode,
  type CanvasChapterNode,
  type CanvasTimeBadge,
  type CanvasTimelineBinding,
  type CanvasTimelineDisplayMode,
  type CanvasTimelineNode,
} from './types'

const nodeTypes = {
  canvasEntity: CanvasEntityNodeComponent,
  canvasNote: CanvasNoteNodeComponent,
  canvasView: CanvasViewNodeComponent,
  canvasChapter: CanvasChapterNodeComponent,
  canvasTimeline: CanvasTimelineNodeComponent,
}

const edgeTypes = {
  canvasEdge: CanvasEdge,
}
const MIN_ZOOM = 0.1
const MAX_ZOOM = 2
const MINI_MAP_SIZE = { width: 150, height: 104 }

/** 时间轴检查器里显示哪张卡片；不写进持久化数据 */
function canvasNodeTitle(node: CanvasIndexNode): string {
  if (node.type === 'canvasEntity') return node.data.snapshot.label || '未命名'
  if (node.type === 'canvasNote') return node.data.text.split('\n')[0].trim().slice(0, 20) || '便签'
  if (node.type === 'canvasChapter') return node.data.title || '章节'
  if (node.type === 'canvasView') return VIEW_LABELS[node.data.view]
  return '时间轴'
}

/**
 * 画布节点 id。**不要用自增序号**：组件重挂载后序号从 0 重排，
 * 会和已保存的 `note-0` / `view-table-0` 撞 id（React Flow 会错乱）。
 */
function newCanvasNodeId(prefix: string): string {
  const uuid = globalThis.crypto?.randomUUID?.()
  if (uuid) return `${prefix}-${uuid}`
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** 日期平移；解析不出来就原样返回。 */
function shiftTimelineDate(date: string, deltaDays: number): string {
  const parts = parseTimelineDate(date)
  if (!parts) return date
  return formatTimelineDate(civilFromDays(daysFromCivil(parts) + deltaDays), 2)
}

/** 这个标签是不是系统自动生成的（年份 / 日期文案），是就允许跟着日期更新。 */
function isAutoTimelineLabel(label: string | undefined, date: string | undefined): boolean {
  if (!label) return true
  if (/^-?\d+年$/.test(label)) return true
  return date !== undefined && label === timelineDateLabel(date)
}

/** 同一张卡的多条时间绑定：按日期升序，同一天按边 id 稳定排序。 */
function compareTimeBadges(a: CanvasTimeBadge, b: CanvasTimeBadge): number {
  const left = a.date ?? String(a.year ?? Number.MAX_SAFE_INTEGER)
  const right = b.date ?? String(b.year ?? Number.MAX_SAFE_INTEGER)
  if (left !== right) return left.localeCompare(right)
  return (a.timelineEdgeId ?? '').localeCompare(b.timelineEdgeId ?? '')
}

interface CanvasIndexViewProps {
  visible?: boolean
  onNavigateToCharacter?: (id: number) => void
  onNavigateToEvent?: (id: number) => void
  onNavigateToCountry?: (id: number) => void
  onNavigateToWorld?: (id: number) => void
  /** 章节卡：小说章节也是 worldEntries，必须走小说路由，不能当世界观词条 */
  onNavigateToChapter?: (id: number) => void
}

/**
 * 个人画布：自由实体索引板。
 * P3 起使用独立 IndexedDB 持久化；不写实体、不写 graphPosition、不建立关系。
 */
export function CanvasIndexView({
  visible,
  onNavigateToCharacter,
  onNavigateToEvent,
  onNavigateToCountry,
  onNavigateToWorld,
  onNavigateToChapter,
}: CanvasIndexViewProps) {
  const { entities, loading, error, refresh } = useCanvasIndex(visible ?? false)
  const { isMobile } = useDevice()
  const { setActiveItem } = useNavigation()
  const { setSource } = useNavigationSource()
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasIndexNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<CanvasFlowEdge>([])
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [boardPanelOpen, setBoardPanelOpen] = useState(false)
  const [arrangeOpen, setArrangeOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchKind, setSearchKind] = useState<CanvasNodeFilterKind>('all')
  const [searchIndex, setSearchIndex] = useState(0)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  // 左侧浮层同一坐标：所有入口统一走 open*，保证同时只开一个
  const openLibrary = useCallback(() => {
    setLibraryOpen(true)
    setBoardPanelOpen(false)
    setArrangeOpen(false)
    setSearchOpen(false)
  }, [])
  const openBoardPanel = useCallback(() => {
    setBoardPanelOpen(true)
    setLibraryOpen(false)
    setArrangeOpen(false)
    setSearchOpen(false)
  }, [])
  const openSearchPanel = useCallback(() => {
    setLibraryOpen(false)
    setBoardPanelOpen(false)
    setArrangeOpen(false)
    setSearchOpen(true)
    requestAnimationFrame(() => {
      searchInputRef.current?.focus()
      searchInputRef.current?.select()
    })
  }, [])
  const closeSearchPanel = useCallback(() => {
    setSearchOpen(false)
    setSearchQuery('')
    setSearchKind('all')
    setSearchIndex(0)
  }, [])
  const toggleLibrary = useCallback(() => {
    if (libraryOpen) setLibraryOpen(false)
    else openLibrary()
  }, [libraryOpen, openLibrary])
  const toggleBoardPanel = useCallback(() => {
    if (boardPanelOpen) setBoardPanelOpen(false)
    else openBoardPanel()
  }, [boardPanelOpen, openBoardPanel])
  const [boards, setBoards] = useState<CanvasBoard[]>([])
  const [currentBoard, setCurrentBoard] = useState<CanvasBoard | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [pendingBoardDelete, setPendingBoardDelete] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [zoom, setZoom] = useState(1)
  const rfRef = useRef<ReactFlowInstance<CanvasIndexNode, CanvasFlowEdge> | null>(null)
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const currentBoardRef = useRef<CanvasBoard | null>(null)
  const hydratedRef = useRef(false)
  const saveTimerRef = useRef<number | null>(null)
  const importInputRef = useRef<HTMLInputElement | null>(null)
  const navigateRef = useRef({
    onNavigateToCharacter,
    onNavigateToEvent,
    onNavigateToCountry,
    onNavigateToWorld,
    onNavigateToChapter,
  })
  navigateRef.current = {
    onNavigateToCharacter,
    onNavigateToEvent,
    onNavigateToCountry,
    onNavigateToWorld,
    onNavigateToChapter,
  }
  const nodesRef = useRef(nodes)
  nodesRef.current = nodes
  const edgesRef = useRef(edges)
  edgesRef.current = edges

  /*
   * 选中焦点只活在显示层：
   * - 不写回 nodes / edges state，不进入 board 序列化；
   * - 选中节点 + 直接邻接保持原样，其余节点 30%、非邻接边 12%；
   * - 无选中时直接返回原数组，避免每帧克隆 44 个节点。
   */
  const selectedNodeIds = useMemo(
    () => new Set(nodes.filter((node) => node.selected).map((node) => node.id)),
    [nodes],
  )

  const canvasFocus = useMemo(
    () => canvasFocusIds(selectedNodeIds, edges),
    [selectedNodeIds, edges],
  )

  const searchMatch = useMemo(
    () => matchCanvasNodes(nodes, { query: searchQuery, kind: searchKind }),
    [nodes, searchQuery, searchKind],
  )

  const activeSearchIdx =
    searchMatch.matchedIds.length > 0
      ? ((searchIndex % searchMatch.matchedIds.length) + searchMatch.matchedIds.length) %
        searchMatch.matchedIds.length
      : 0

  const focusSearchHit = useCallback(
    (targetIdx: number) => {
      const hits = searchMatch.matchedIds
      if (hits.length === 0) return
      const normalized = ((targetIdx % hits.length) + hits.length) % hits.length
      const hitId = hits[normalized]
      setSearchIndex(normalized)
      setNodes((prev) => prev.map((node) => ({ ...node, selected: node.id === hitId }) as CanvasIndexNode))
      rfRef.current?.fitView({
        nodes: [{ id: hitId }],
        padding: 0.45,
        maxZoom: 1.15,
        duration: 220,
      })
    },
    [searchMatch.matchedIds, setNodes],
  )

  const displayNodes = useMemo(() => {
    if (searchMatch.active) {
      return nodes.map((node) => {
        const dimmed = !searchMatch.matchedSet.has(node.id) || Boolean(node.data.dimmed)
        if (dimmed === Boolean(node.data.dimmed)) return node
        return { ...node, data: { ...node.data, dimmed } } as CanvasIndexNode
      })
    }
    if (!canvasFocus) return nodes
    return nodes.map((node) => {
      const dimmed = !canvasFocus.has(node.id) || Boolean(node.data.dimmed)
      if (dimmed === Boolean(node.data.dimmed)) return node
      return { ...node, data: { ...node.data, dimmed } } as CanvasIndexNode
    })
  }, [nodes, canvasFocus, searchMatch])

  const displayEdges = useMemo(() => {
    if (searchMatch.active) {
      return edges.map((edge) => {
        const active =
          searchMatch.matchedSet.has(edge.source) || searchMatch.matchedSet.has(edge.target)
        return active ? edge : ({ ...edge, data: { ...edge.data, dimmed: true } } as CanvasFlowEdge)
      })
    }
    if (!canvasFocus) return edges
    return edges.map((edge) => {
      // 只高亮直接连着「当前选中节点」的边；两个邻居之间的三角边应保持淡化
      const active = selectedNodeIds.has(edge.source) || selectedNodeIds.has(edge.target)
      return active ? edge : ({ ...edge, data: { ...edge.data, dimmed: true } } as CanvasFlowEdge)
    })
  }, [edges, canvasFocus, selectedNodeIds, searchMatch])
  const [contextMenu, setContextMenu] = useState<{
    at: { x: number; y: number }
    kind: 'pane' | 'node' | 'selection' | 'edge'
    nodeId?: string
    edgeId?: string
  } | null>(null)
  const [layoutEditId, setLayoutEditId] = useState<string | null>(null)
  const [edgeEditId, setEdgeEditId] = useState<string | null>(null)
  const [timelineStudioId, setTimelineStudioId] = useState<string | null>(null)
  const [chronicleDrawerOpen, setChronicleDrawerOpen] = useState(false)
  const [workflowEditId, setWorkflowEditId] = useState<string | null>(null)
  const [worldlines, setWorldlines] = useState<Worldline[]>([])
  const [placements, setPlacements] = useState<TimelinePlacement[]>([])
  const [chapters, setChapters] = useState<{ id: number; title: string }[]>([])
  const worldlinesRef = useRef(worldlines)
  worldlinesRef.current = worldlines
  const placementsRef = useRef(placements)
  placementsRef.current = placements

  const getSnapshot = useCallback<() => CanvasHistorySnapshot>(
    () => ({
      nodes: nodesRef.current,
      edges: edgesRef.current,
      worldlines: worldlinesRef.current,
      placements: placementsRef.current,
    }),
    [],
  )
  const restoreSnapshot = useCallback(
    (snapshot: CanvasHistorySnapshot) => {
      setNodes(snapshot.nodes)
      setEdges(snapshot.edges)
      setWorldlines(snapshot.worldlines)
      setPlacements(snapshot.placements)
    },
    [setNodes, setEdges],
  )
  const history = useCanvasHistory(getSnapshot, restoreSnapshot)
  // 解构出稳定引用再进依赖数组：history 对象每次渲染都是新的，
  // 直接写 `[history]` 会让下游 useCallback / useEffect 每帧重建（曾导致初始化死循环）。
  const {
    push: pushHistory,
    undo: undoHistory,
    redo: redoHistory,
    reset: resetHistory,
  } = history

  const visibleEntities = useMemo(
    () => (isSectionHidden('世界观')
      ? entities.filter((item) => item.ref.entityType !== 'world')
      : entities),
    [entities],
  )

  const filteredEntities = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return visibleEntities
    return visibleEntities.filter((item) => {
      const label = item.snapshot.label.toLowerCase()
      const subtitle = (item.snapshot.subtitle ?? '').toLowerCase()
      return label.includes(keyword) || subtitle.includes(keyword)
    })
  }, [visibleEntities, query])

  const timelineStudio = useMemo(() => {
    if (!timelineStudioId) return null
    const node = nodes.find((item) => item.id === timelineStudioId && item.type === 'canvasTimeline')
    if (!node || node.type !== 'canvasTimeline') return null
    const accent = node.data.accent ?? 'var(--oc-accent-4)'
    const rows: TimelineRow[] = edges
      .filter((edge) => edge.target === node.id && edge.data?.kind === 'timeline')
      .map((edge) => {
        const badge = timelineBadgeForEdge(edge, node)
        const source = nodes.find((item) => item.id === edge.source)
        return {
          edgeId: edge.id,
          nodeId: edge.source,
          title: source ? canvasNodeTitle(source) : '卡片',
          date: badge?.date ?? node.data.startDate ?? String(node.data.startYear),
          endDate: typeof edge.data?.endDate === 'string' ? edge.data.endDate : undefined,
          color: badge?.color ?? accent,
          entityId: source?.type === 'canvasEntity' ? source.data.ref.entityId : undefined,
          kind: source?.type === 'canvasEntity'
            ? source.data.ref.entityType
            : source?.type === 'canvasNote'
              ? 'note'
              : source?.type === 'canvasView'
                ? 'view'
                : source?.type === 'canvasChapter'
                  ? 'chapter'
                  : 'card',
        }
      })
      .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'zh-Hans'))
    return { node, rows }
  }, [timelineStudioId, nodes, edges])

  const openEntity = useCallback((ref: CanvasEntityRef) => {
    const props = navigateRef.current
    if (ref.entityType === 'character') props.onNavigateToCharacter?.(ref.entityId)
    else if (ref.entityType === 'event') props.onNavigateToEvent?.(ref.entityId)
    else if (ref.entityType === 'country') props.onNavigateToCountry?.(ref.entityId)
    else if (ref.entityType === 'world') props.onNavigateToWorld?.(ref.entityId)
  }, [])

  const openView = useCallback(
    (view: CanvasViewKind) => {
      setSource('canvas')
      setActiveItem(VIEW_LABELS[view])
    },
    [setSource, setActiveItem],
  )

  const locateEventInTimeline = useCallback(
    (eventId: number) => {
      selectViewEntity('event', eventId, 'canvas')
      openView('timeline')
    },
    [openView],
  )

  const eventDatesById = useMemo(() => {
    const map = new Map<number, string>()
    for (const item of entities) {
      if (item.ref.entityType !== 'event') continue
      const time = item.snapshot.fields?.time ?? item.snapshot.subtitle
      if (time) map.set(item.ref.entityId, time)
    }
    return map
  }, [entities])

  const applyPositionPatch = useCallback(
    (patch: PositionPatchMap, label: string, shouldFit: boolean) => {
      const movedIds = Object.keys(patch)
      if (movedIds.length === 0) return
      pushHistory()
      setNodes((prev) =>
        prev.map((node) => {
          const next = patch[node.id]
          return next ? ({ ...node, position: next } as CanvasIndexNode) : node
        }),
      )
      setArrangeOpen(false)
      if (shouldFit) {
        requestAnimationFrame(() => {
          rfRef.current?.fitView({ padding: 0.16, duration: 240 })
        })
      }
      toast.success(`${label}（Ctrl+Z 可撤销）`)
    },
    [pushHistory, setNodes],
  )

  const runArrange = useCallback(
    (preset: CanvasArrangePreset) => {
      const currentNodes = nodesRef.current
      const currentEdges = edgesRef.current
      const sel = new Set(currentNodes.filter((n) => n.selected).map((n) => n.id))
      const isPartial = sel.size >= 2
      const selectedIds = isPartial ? sel : undefined
      let patch: PositionPatchMap = {}
      let label = ''
      if (preset === 'dagre-lr') {
        patch = arrangeNodesDagre(currentNodes, currentEdges, { direction: 'LR', selectedIds })
        label = isPartial ? `已按连线整理选中 ${sel.size} 张卡` : '已按连线层次整理（左右）'
      } else if (preset === 'dagre-tb') {
        patch = arrangeNodesDagre(currentNodes, currentEdges, { direction: 'TB', selectedIds })
        label = isPartial ? `已按连线整理选中 ${sel.size} 张卡` : '已按连线层次整理（上下）'
      } else if (preset === 'chronological') {
        patch = arrangeNodesChronological(currentNodes, currentEdges, { eventDatesById, selectedIds })
        label = isPartial ? `已按时间顺序排布选中 ${sel.size} 张卡` : '已按时间顺序排布画布'
      } else {
        patch = arrangeNodesGrid(currentNodes, { selectedIds })
        label = isPartial ? `已按网格整理选中 ${sel.size} 张卡` : '已按整齐网格整理画布'
      }
      applyPositionPatch(patch, label, !isPartial)
    },
    [eventDatesById, applyPositionPatch],
  )

  const runAlign = useCallback(
    (mode: CanvasAlignMode) => {
      const currentNodes = nodesRef.current
      const sel = new Set(currentNodes.filter((n) => n.selected).map((n) => n.id))
      if (sel.size < 2) {
        toast.info('请先框选或按住 Shift 选中至少 2 张卡片')
        return
      }
      const labels: Record<CanvasAlignMode, string> = {
        left: '已左对齐',
        'center-x': '已水平居中对齐',
        right: '已右对齐',
        top: '已顶对齐',
        'center-y': '已垂直居中对齐',
        bottom: '已底对齐',
      }
      applyPositionPatch(alignNodes(currentNodes, sel, mode), labels[mode], false)
    },
    [applyPositionPatch],
  )

  const runDistribute = useCallback(
    (axis: CanvasDistributeAxis) => {
      const currentNodes = nodesRef.current
      const sel = new Set(currentNodes.filter((n) => n.selected).map((n) => n.id))
      if (sel.size < 3) {
        toast.info('等距分布需要选中至少 3 张卡片')
        return
      }
      applyPositionPatch(
        distributeNodes(currentNodes, sel, axis),
        axis === 'x' ? '已水平等距分布' : '已垂直等距分布',
        false,
      )
    },
    [applyPositionPatch],
  )

  const openChapter = useCallback(
    (entryId: number) => {
      setSource('canvas')
      if (navigateRef.current.onNavigateToChapter) {
        navigateRef.current.onNavigateToChapter(entryId)
      } else {
        navigateRef.current.onNavigateToWorld?.(entryId)
      }
    },
    [setSource],
  )

  const centerPosition = useCallback(() => {
    const rf = rfRef.current
    const wrapper = wrapperRef.current
    if (rf && wrapper) {
      const rect = wrapper.getBoundingClientRect()
      return rf.screenToFlowPosition({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      })
    }
    return { x: 0, y: 0 }
  }, [])

  /** 视口中心附近找空位：新卡不再叠在已有卡上（同尺寸按 0.8 倍避让） */
  const freePosition = useCallback(
    (w: number, h: number) => {
      const center = centerPosition()
      const base = { x: center.x - w / 2, y: center.y - h / 2 }
      for (let i = 0; i < 40; i += 1) {
        const next = { x: base.x + i * 28, y: base.y + i * 28 }
        const clash = nodesRef.current.some(
          (node) =>
            Math.abs(node.position.x - next.x) < w * 0.8 &&
            Math.abs(node.position.y - next.y) < h * 0.8,
        )
        if (!clash) return next
      }
      return base
    },
    [centerPosition],
  )

  const removeNode = useCallback(
    (id: string) => {
      pushHistory()
      setNodes((prev) => prev.filter((node) => node.id !== id))
      // 连线跟着节点一起走，不能留悬空边（持久化后会指向不存在的节点）
      setEdges((prev) => prev.filter((edge) => edge.source !== id && edge.target !== id))
    },
    [setNodes, setEdges, pushHistory],
  )

  const updateNote = useCallback(
    (id: string, text: string) => {
      setNodes((prev) =>
        prev.map((node) =>
          node.id === id && node.type === 'canvasNote'
            ? { ...node, data: { ...node.data, text } }
            : node,
        ),
      )
    },
    [setNodes],
  )

  const resizeNode = useCallback(
    (id: string, w: number, h: number) => {
      setNodes((prev) =>
        prev.map((node) =>
          node.id === id && node.type === 'canvasEntity'
            ? { ...node, data: { ...node.data, size: { w, h } } }
            : node,
        ),
      )
    },
    [setNodes],
  )

  const resizeTimelineNode = useCallback(
    (id: string, w: number, h: number) => {
      setNodes((prev) =>
        prev.map((node) =>
          node.id === id && node.type === 'canvasTimeline'
            ? { ...node, data: { ...node.data, size: { w, h } } }
            : node,
        ),
      )
    },
    [setNodes],
  )

  const changeTimelineDisplayMode = useCallback(
    (id: string, displayMode: CanvasTimelineDisplayMode) => {
      pushHistory()
      setNodes((prev) =>
        prev.map((node) =>
          node.id === id && node.type === 'canvasTimeline'
            ? { ...node, data: { ...node.data, displayMode } }
            : node,
        ),
      )
    },
    [setNodes, pushHistory],
  )

  const focusCanvasNodes = useCallback(
    (nodeIds: string[]) => {
      if (nodeIds.length === 0) return
      const idSet = new Set(nodeIds)
      const matched = nodesRef.current.filter((item) => idSet.has(item.id))
      if (matched.length === 0) return
      // 清掉可能遮挡年表聚焦结果的搜索筛选态
      setSearchQuery('')
      setSearchKind('all')
      setSearchIndex(0)
      setNodes((prev) => prev.map((item) => ({ ...item, selected: idSet.has(item.id) })))
      rfRef.current?.fitView({ nodes: matched, padding: 0.35, duration: 260 })
    },
    [setNodes],
  )

  const persistBoard = useCallback(async (board: CanvasBoard, nextNodes: CanvasIndexNode[]) => {
    const viewport = rfRef.current?.getViewport() ?? board.viewport
    const updated: CanvasBoard = {
      ...board,
      nodes: serializeCanvasNodes(nextNodes),
      edges: serializeCanvasEdges(edgesRef.current),
      worldlines: worldlinesRef.current,
      placements: placementsRef.current,
      viewport: { x: viewport.x, y: viewport.y, zoom: viewport.zoom },
      updatedAt: Date.now(),
    }
    await saveCanvasBoard(updated)
    currentBoardRef.current = updated
    setCurrentBoard(updated)
    setBoards((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
  }, [])

  /** 拖动时间轴标记：整段拖动只记一次历史 */
  const beginTimelineBindingDrag = useCallback(() => {
    pushHistory()
  }, [pushHistory])

  const moveTimelineBinding = useCallback(
    (edgeId: string, date: string) => {
      if (!parseTimelineDate(date)) return
      const edge = edgesRef.current.find((item) => item.id === edgeId)
      if (!edge) return
      const target = nodesRef.current.find(
        (node) => node.id === edge.target && node.type === 'canvasTimeline',
      )
      if (!target || target.type !== 'canvasTimeline') return
      const oldDate = typeof edge.data?.date === 'string' ? edge.data.date : undefined
      const oldEnd = typeof edge.data?.endDate === 'string' ? edge.data.endDate : undefined
      const delta =
        oldDate && oldEnd
          ? (daysFromCivil(parseTimelineDate(date)!) - daysFromCivil(parseTimelineDate(oldDate)!))
          : 0
      const nextEnd = oldEnd ? shiftTimelineDate(oldEnd, delta) : undefined
      const oldParts = oldDate ? parseTimelineDate(oldDate) : null
      const oldAuto =
        !edge.data?.label ||
        /^-?\d+年$/.test(edge.data.label) ||
        (oldParts !== null && edge.data.label === timelineDateLabel(oldDate))
      const nextLabel = nextEnd
        ? `${timelineDateLabel(date)} — ${timelineDateLabel(nextEnd)}`
        : timelineDateLabel(date)
      setEdges((prev) =>
        prev.map((item) =>
          item.id === edgeId
            ? {
                ...item,
                data: {
                  ...item.data,
                  kind: item.data?.kind ?? 'timeline',
                  date,
                  endDate: nextEnd,
                  t: undefined,
                  year: parseTimelineDate(date)?.year,
                  label: oldAuto ? nextLabel : item.data?.label,
                },
              }
            : item,
        ),
      )
    },
    [setEdges],
  )

  const selectTimelineBinding = useCallback((edgeId: string) => {
    setTimelineStudioId(null)
    setLayoutEditId(null)
    setWorkflowEditId(null)
    setEdgeEditId(edgeId)
  }, [])

  const loadBoard = useCallback(
    (board: CanvasBoard) => {
      currentBoardRef.current = board
      setCurrentBoard(board)
      setRenameValue(board.name)
      hydratedRef.current = false
      // 旧板可能没有 worldlines（M10 之前）：回退默认主线，避免时间轴没有「绑定」
      const lines = board.worldlines?.length ? board.worldlines : defaultWorldlines()
      const lineIds = new Set(lines.map((line) => line.id))
      const placements = (board.placements ?? []).filter((placement) => lineIds.has(placement.worldlineId))
      // placements 是持久化真源：旧板没存 timeBadge 时也按绑定关系恢复徽标
      const badges = timeBadgesByNode(placements, lines)
      const restored = deserializeCanvasNodes(board.nodes, {
        openEntity,
        updateNote,
        removeNode,
        onResize: resizeNode,
        onTimelineResize: resizeTimelineNode,
        openView,
        openChapter,
        onTimelineBeginDrag: beginTimelineBindingDrag,
        onTimelineMoveBinding: moveTimelineBinding,
        onTimelineSelectBinding: selectTimelineBinding,
        onTimelineOpenStudio: setTimelineStudioId,
        onTimelineDisplayMode: changeTimelineDisplayMode,
        onTimelineOpenEvent: (eventId: number) => navigateRef.current.onNavigateToEvent?.(eventId),
        onTimelineFocusNode: (nodeId: string) => focusCanvasNodes([nodeId]),
      }).map((node) => {
        if (node.type !== 'canvasTimeline') return node
        return {
          ...node,
          data: {
            ...node.data,
            startDate: node.data.startDate ?? String(node.data.startYear),
            endDate: node.data.endDate ?? String(node.data.endYear),
            scale: node.data.scale ?? 'auto',
            snapDays: node.data.snapDays ?? 1,
            accent: node.data.accent ?? 'var(--oc-accent-4)',
          },
        } as CanvasIndexNode
      })
      // 画布时间轴绑定：边是持久化真源；旧板仍按 placements 恢复
      const timelineNodes = new Map(
        restored.filter((node) => node.type === 'canvasTimeline').map((node) => [node.id, node]),
      )
      // 旧边只有 year / t：按目标轴范围迁移成 date，之后 date 是真源
      const normalizedEdges = deserializeCanvasEdges(board.edges ?? []).map((edge) => {
        if (edge.data?.kind !== 'timeline') return edge
        const target = timelineNodes.get(edge.target)
        if (!target || target.type !== 'canvasTimeline') return edge
        const { startDate, endDate } = target.data
        const rawYear = edge.data.year
        const rawT = edge.data.t
        const date =
          typeof edge.data.date === 'string' && edge.data.date.trim() !== ''
            ? edge.data.date
            : typeof rawYear === 'number' && Number.isFinite(rawYear)
              ? String(rawYear)
              : typeof rawT === 'number' && Number.isFinite(rawT)
                ? formatTimelineDate(
                    timelineDateAtT(rawT, startDate ?? String(target.data.startYear), endDate ?? String(target.data.endYear)),
                    2,
                  )
                : undefined
        if (!date) return edge
        const nextEnd = typeof edge.data.endDate === 'string' ? edge.data.endDate : undefined
        const label = isAutoTimelineLabel(edge.data.label, date)
          ? nextEnd
            ? `${timelineDateLabel(date)} — ${timelineDateLabel(nextEnd)}`
            : timelineDateLabel(date)
          : edge.data.label
        return {
          ...edge,
          data: {
            ...edge.data,
            kind: 'timeline' as const,
            date,
            endDate: nextEnd,
            t: undefined,
            year: parseTimelineDate(date)?.year,
            label,
          },
        } as CanvasFlowEdge
      })
      const timelineBadges = new Map<string, CanvasTimeBadge[]>()
      for (const edge of normalizedEdges) {
        if (edge.data?.kind !== 'timeline') continue
        const target = timelineNodes.get(edge.target)
        if (!target || target.type !== 'canvasTimeline') continue
        const badge = timelineBadgeForEdge(
          { id: edge.id, target: edge.target, data: edge.data },
          target,
        )
        if (!badge) continue
        const list = timelineBadges.get(edge.source) ?? []
        list.push(badge)
        timelineBadges.set(edge.source, list)
      }
      for (const list of timelineBadges.values()) list.sort(compareTimeBadges)
      setNodes(
        restored.map((node) => {
          if (node.type === 'canvasTimeline') return node
          const bound = timelineBadges.get(node.id)
          const placement = badges.get(node.id)
          const list =
            bound && bound.length > 0
              ? bound
              : placement
                ? [placement]
                : node.data.timeBadges && node.data.timeBadges.length > 0
                  ? node.data.timeBadges
                  : node.data.timeBadge
                    ? [node.data.timeBadge]
                    : []
          if (list.length === 0) return node
          return {
            ...node,
            data: { ...node.data, timeBadge: list[0], timeBadges: list },
          } as CanvasIndexNode
        }),
      )
      hydratedRef.current = true
      setEdges(normalizedEdges)
      setWorldlines(lines)
      setPlacements(placements)
      resetHistory()
      rfRef.current?.setViewport(board.viewport)
    },
    [openEntity, updateNote, removeNode, resizeNode, resizeTimelineNode, changeTimelineDisplayMode, focusCanvasNodes, openView, openChapter, beginTimelineBindingDrag, moveTimelineBinding, selectTimelineBinding, setNodes, setEdges, setWorldlines, setPlacements, resetHistory],
  )

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const key = currentCanvasWorkspaceKey()
      let board = await ensureCanvasBoard(key)
      if (
        key === 'mock' &&
        board.nodes.length === 0 &&
        typeof window !== 'undefined' &&
        !window.localStorage.getItem('woc-demo-seeded')
      ) {
        const demo = await seedDemoProject(key)
        if (demo) {
          await saveCanvasBoard(demo)
          window.localStorage.setItem('woc-demo-seeded', '1')
          board = demo
        }
      }
      const list = await listCanvasBoards(key)
      if (cancelled) return
      setBoards(list)
      loadBoard(board)
    })()
    return () => {
      cancelled = true
    }
  }, [loadBoard])

  // 首次装入示例时，初始化 effect 可能已先创建并选中一张空白画布。
  // 示例事务完成后显式切换到刚写入的主板，避免实体已可见而画布仍停在空板。
  useEffect(() => {
    let cancelled = false
    const onBoardInstalled = (event: Event) => {
      const boardId = (event as CustomEvent<string>).detail
      if (typeof boardId !== 'string') return
      void (async () => {
        const board = await getCanvasBoard(boardId)
        if (!board || board.workspaceKey !== currentCanvasWorkspaceKey()) return
        const list = await listCanvasBoards(board.workspaceKey)
        if (cancelled) return
        setBoards(list)
        loadBoard(board)
      })()
    }
    window.addEventListener(CANVAS_BOARD_INSTALLED_EVENT, onBoardInstalled)
    return () => {
      cancelled = true
      window.removeEventListener(CANVAS_BOARD_INSTALLED_EVENT, onBoardInstalled)
    }
  }, [loadBoard])

  useEffect(() => {
    const board = currentBoardRef.current
    if (!board || !hydratedRef.current) return
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(() => {
      void persistBoard(board, nodes)
    }, 500)
    return () => {
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
    }
  }, [nodes, edges, worldlines, placements, persistBoard])

  // 卸载前补上防抖里还没落盘的那一笔（切页面 / 关窗 / 换笔记库）
  useEffect(() => {
    return () => {
      if (saveTimerRef.current === null) return
      window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
      const board = currentBoardRef.current
      if (board && hydratedRef.current) void persistBoard(board, nodesRef.current)
    }
  }, [persistBoard])

  // 任何删除路径（含 React Flow 的 Delete 键）都清掉指向不存在节点的 placements
  useEffect(() => {
    setPlacements((prev) => {
      const ids = new Set(nodes.map((node) => node.id))
      const next = prev.filter((placement) => !placement.nodeId || ids.has(placement.nodeId))
      return next.length === prev.length ? prev : next
    })
  }, [nodes, setPlacements])

  // 时间轴绑定边是徽标真源：建线 / 删线 / 改连后都在这里同步
  useEffect(() => {
    setNodes((prev) => {
      let changed = false
      const timelineNodes = new Map(
        prev
          .filter((node) => node.type === 'canvasTimeline')
          .map((node) => [node.id, node]),
      )
      const bySource = new Map<string, CanvasTimeBadge[]>()
      const bindingsByTimeline = new Map<string, CanvasTimelineBinding[]>()
      for (const edge of edges) {
        if (edge.data?.kind !== 'timeline') continue
        const target = timelineNodes.get(edge.target)
        if (!target || target.type !== 'canvasTimeline') continue
        const badge = timelineBadgeForEdge(edge, target)
        if (!badge || typeof badge.date !== 'string') continue
        const badges = bySource.get(edge.source) ?? []
        badges.push(badge)
        bySource.set(edge.source, badges)
        const list = bindingsByTimeline.get(edge.target) ?? []
        list.push({
          edgeId: edge.id,
          nodeId: edge.source,
          date: badge.date,
          endDate: typeof edge.data?.endDate === 'string' ? edge.data.endDate : undefined,
          t: badge.t,
          color: badge.color,
          label: badge.label,
        })
        bindingsByTimeline.set(edge.target, list)
      }
      for (const list of bySource.values()) list.sort(compareTimeBadges)
      for (const list of bindingsByTimeline.values()) {
        list.sort((a, b) => a.date.localeCompare(b.date) || a.edgeId.localeCompare(b.edgeId))
      }
      const next = prev.map((node) => {
        if (node.type === 'canvasTimeline') {
          const nextBindings = bindingsByTimeline.get(node.id) ?? []
          const currentBindings = node.data.bindings ?? []
          const same =
            currentBindings.length === nextBindings.length &&
            currentBindings.every(
              (item, index) =>
                item.edgeId === nextBindings[index]?.edgeId &&
                item.date === nextBindings[index]?.date &&
                item.endDate === nextBindings[index]?.endDate &&
                item.t === nextBindings[index]?.t &&
                item.color === nextBindings[index]?.color,
            )
          if (same) return node
          changed = true
          return {
            ...node,
            data: { ...node.data, bindings: nextBindings },
          } as CanvasIndexNode
        }
        const nextBadges = bySource.get(node.id) ?? []
        const currentList =
          node.data.timeBadges && node.data.timeBadges.length > 0
            ? node.data.timeBadges
            : node.data.timeBadge
              ? [node.data.timeBadge]
              : []
        if (nextBadges.length > 0) {
          const same =
            currentList.length === nextBadges.length &&
            currentList.every((item, index) => {
              const other = nextBadges[index]
              return (
                item.timelineEdgeId === other.timelineEdgeId &&
                item.t === other.t &&
                item.date === other.date &&
                item.year === other.year &&
                item.label === other.label &&
                item.color === other.color
              )
            })
          if (same) return node
          changed = true
          return {
            ...node,
            data: { ...node.data, timeBadge: nextBadges[0], timeBadges: nextBadges },
          } as CanvasIndexNode
        }
        // 没有时间绑定了：只清掉来自时间轴的徽标；旧世界线徽标保留
        const own = currentList.filter((item) => !item.timelineEdgeId)
        if (own.length === currentList.length && !node.data.timeBadges) return node
        changed = true
        return {
          ...node,
          data: {
            ...node.data,
            timeBadge: own[0],
            timeBadges: own.length > 0 ? own : undefined,
          },
        } as CanvasIndexNode
      })
      return changed ? next : prev
    })
  }, [edges, setNodes])

  useEffect(() => {
    if (!timelineStudioId) return
    if (!nodes.some((node) => node.id === timelineStudioId && node.type === 'canvasTimeline')) {
      setTimelineStudioId(null)
    }
  }, [nodes, timelineStudioId])

  useEffect(() => {
    setNodes((prev) =>
      prev.map((node) => {
        if (node.type !== 'canvasEntity') return node
        const item = resolveCanvasEntity(node.data.ref, entities, node.data.snapshot?.label)
        if (!item) {
          return { ...node, data: { ...node.data, unavailable: true } }
        }
        return {
          ...node,
          data: {
            ...node.data,
            ref: item.ref,
            snapshot: item.snapshot,
            unavailable: false,
            onOpen: () => openEntity(item.ref),
          },
        }
      }),
    )
  }, [entities, setNodes, openEntity])

  useEffect(() => {
    if (!visible) {
      setLibraryOpen(false)
      setBoardPanelOpen(false)
    }
  }, [visible])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isNovelInteractionActive()) return
      if (event.key === 'Escape') {
        setLibraryOpen(false)
        setBoardPanelOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    void loadNovelChapters()
      .then(setChapters)
      .catch(() => {})
  }, [])

  const addEntity = useCallback(
    (item: CanvasEntityItem) => {
      const key = canvasEntityKey(item.ref)
      const exists = nodes.some(
        (node) => node.type === 'canvasEntity' && canvasEntityKey(node.data.ref) === key,
      )
      if (exists) {
        toast('已在画布上')
        return
      }
      const size = NODE_SIZE[item.ref.entityType]
      const node: CanvasEntityNode = {
        id: `canvas-${key}`,
        type: 'canvasEntity',
        position: freePosition(size.w, size.h),
        data: {
          ref: item.ref,
          snapshot: item.snapshot,
          layout: defaultLayoutFor(item.ref.entityType),
          onOpen: () => openEntity(item.ref),
          onResize: (w: number, h: number) => resizeNode(`canvas-${key}`, w, h),
        },
      }
      pushHistory()
      setNodes((prev) => [...prev, node])
    },
    [nodes, freePosition, openEntity, resizeNode, setNodes, pushHistory],
  )

  const addNote = useCallback(() => {
    pushHistory()
    const id = newCanvasNodeId('note')
    const node: CanvasNoteNode = {
      id,
      type: 'canvasNote',
      position: freePosition(180, 120),
      data: {
        text: '',
        onChange: (text: string) => updateNote(id, text),
        onRemove: () => removeNode(id),
      },
    }
    setNodes((prev) => [...prev, node])
  }, [freePosition, updateNote, removeNode, setNodes, pushHistory])

  const handleNodeClick = useCallback(
    (_event: ReactMouseEvent, node: CanvasIndexNode) => {
      if (node.type !== 'canvasTimeline') setTimelineStudioId(null)
      if (node.type === 'canvasEntity' && !node.data.unavailable) {
        openEntity(node.data.ref)
      } else if (node.type === 'canvasView') {
        node.data.onOpen?.()
      } else if (node.type === 'canvasChapter') {
        node.data.onOpen?.()
      } else if (node.type === 'canvasTimeline') {
        setLayoutEditId(null)
        setWorkflowEditId(null)
        setEdgeEditId(null)
        setTimelineStudioId(node.id)
      }
    },
    [openEntity],
  )

  const handleMove = useCallback<OnMove>((_event, viewport) => {
    setZoom(viewport.zoom)
  }, [])

  const handleMoveEnd = useCallback(() => {
    const board = currentBoardRef.current
    if (board) void persistBoard(board, nodes)
  }, [nodes, persistBoard])

  const zoomBy = useCallback(
    (delta: number) => {
      const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom + delta))
      rfRef.current?.zoomTo(next, { duration: 150 })
    },
    [zoom],
  )

  const removeSelected = useCallback(() => {
    pushHistory()
    const selectedIds = new Set(nodesRef.current.filter((node) => node.selected).map((node) => node.id))
    setNodes((prev) => prev.filter((node) => !node.selected))
    if (selectedIds.size > 0) {
      setEdges((prev) =>
        prev.filter((edge) => !selectedIds.has(edge.source) && !selectedIds.has(edge.target)),
      )
    }
  }, [setNodes, setEdges, pushHistory])

  const addNoteAt = useCallback(
    (clientX: number, clientY: number) => {
      const rf = rfRef.current
      const pos = rf ? rf.screenToFlowPosition({ x: clientX, y: clientY }) : { x: 0, y: 0 }
      pushHistory()
      const id = newCanvasNodeId('note')
      const node: CanvasNoteNode = {
        id,
        type: 'canvasNote',
        position: { x: pos.x - 90, y: pos.y - 60 },
        data: {
          text: '',
          onChange: (text: string) => updateNote(id, text),
          onRemove: () => removeNode(id),
        },
      }
      setNodes((prev) => [...prev, node])
    },
    [pushHistory, updateNote, removeNode, setNodes],
  )

  const duplicateNode = useCallback(
    (id: string) => {
      const source = nodesRef.current.find((node) => node.id === id)
      if (!source) return
      pushHistory()
      const newId = newCanvasNodeId(source.type)
      const copy: CanvasIndexNode =
        source.type === 'canvasEntity'
          ? {
              ...source,
              id: newId,
              position: { x: source.position.x + 24, y: source.position.y + 24 },
              data: {
                ...source.data,
                onOpen: () => openEntity(source.data.ref),
                // 必须重绑：deserialize 里的 onResize 闭包写死了源卡 id，
                // 直接展开会把副本的 resize 落到原卡上。
                onResize: (w: number, h: number) => resizeNode(newId, w, h),
              },
            }
          : source.type === 'canvasView'
            ? {
                ...source,
                id: newId,
                position: { x: source.position.x + 24, y: source.position.y + 24 },
                data: { ...source.data, onOpen: () => openView(source.data.view) },
              }
            : source.type === 'canvasChapter'
              ? {
                  ...source,
                  id: newId,
                  position: { x: source.position.x + 24, y: source.position.y + 24 },
                  data: { ...source.data, onOpen: () => openChapter(source.data.entryId) },
                }
              : source.type === 'canvasTimeline'
                ? {
                    ...source,
                    id: newId,
                    position: { x: source.position.x + 24, y: source.position.y + 24 },
                    data: {
                      ...source.data,
                      onResize: (w: number, h: number) => resizeTimelineNode(newId, w, h),
                    },
                  }
                : {
                    ...source,
                    id: newId,
                    position: { x: source.position.x + 24, y: source.position.y + 24 },
                    data: {
                      ...source.data,
                      onChange: (text: string) => updateNote(newId, text),
                      onRemove: () => removeNode(newId),
                    },
                  }
      setNodes((prev) => [...prev, copy])
    },
    [pushHistory, openEntity, openView, openChapter, updateNote, removeNode, resizeNode, resizeTimelineNode, setNodes],
  )

  const openSelected = useCallback(() => {
    const selected = nodesRef.current.find((node) => node.selected)
    if (selected?.type === 'canvasEntity' && !selected.data.unavailable) {
      openEntity(selected.data.ref)
    } else if (selected?.type === 'canvasView') {
      selected.data.onOpen?.()
    } else if (selected?.type === 'canvasChapter') {
      selected.data.onOpen?.()
    }
  }, [openEntity])

  const updateNodeData = useCallback(
    (id: string, patch: Partial<CanvasEntityNodeData>) => {
      setNodes((prev) =>
        prev.map((node) =>
          node.id === id && node.type === 'canvasEntity'
            ? { ...node, data: { ...node.data, ...patch } }
            : node,
        ),
      )
    },
    [setNodes],
  )

  const openLayoutEditor = useCallback(
    (id: string) => {
      const node = nodesRef.current.find((n) => n.id === id)
      if (!node || node.type !== 'canvasEntity') return
      pushHistory()
      if (!node.data.layout) {
        updateNodeData(id, { layout: defaultLayoutFor(node.data.ref.entityType) })
      }
      setEdgeEditId(null)
      setWorkflowEditId(null)
      setLayoutEditId(id)
    },
    [pushHistory, updateNodeData],
  )

  const handleConnect = useCallback(
    (conn: Connection) => {
      if (!conn.source || !conn.target) return
      const sourceNode = nodesRef.current.find((node) => node.id === conn.source)
      const targetNode = nodesRef.current.find((node) => node.id === conn.target)
      // 拖到时间轴刻度 = 绑定日期；同一张卡允许多条绑定（不同日期 / 同一天都行）
      if (targetNode?.type === 'canvasTimeline' && sourceNode?.type !== 'canvasTimeline') {
        const t = timelineTFromHandle(conn.targetHandle)
        if (t === null) return
        pushHistory()
        const edgeId = `timeline-${conn.source}-${Date.now().toString(36)}`
        const { startDate, endDate } = timelineDatesOf(targetNode)
        const date = formatTimelineDate(timelineDateAtT(t, startDate, endDate), 2)
        const label = timelineDateLabel(date)
        setEdges((prev) => [
          ...prev,
          {
            id: edgeId,
            source: conn.source,
            target: conn.target,
            sourceHandle: conn.sourceHandle ?? undefined,
            targetHandle: conn.targetHandle ?? undefined,
            type: 'canvasEdge',
            data: { kind: 'timeline', label, date, year: parseTimelineDate(date)?.year },
          },
        ])
        return
      }
      pushHistory()
      const id = `e-${conn.source}-${conn.target}-${Date.now().toString(36)}`
      setEdges((prev) => [
        ...prev,
        {
          id,
          source: conn.source,
          target: conn.target,
          sourceHandle: conn.sourceHandle ?? undefined,
          targetHandle: conn.targetHandle ?? undefined,
          type: 'canvasEdge',
          data: { kind: 'reference' },
        },
      ])
    },
    [setEdges, pushHistory],
  )

  const updateEdgeData = useCallback(
    (id: string, patch: Partial<CanvasEdgeData>) => {
      // 标签是逐字输入，不能每个键都进历史；改类型 / 日期 / 颜色才记一笔
      if (
        patch.kind !== undefined ||
        patch.date !== undefined ||
        patch.endDate !== undefined ||
        patch.color !== undefined ||
        patch.year !== undefined ||
        patch.t !== undefined ||
        patch.lineStyle !== undefined ||
        patch.width !== undefined ||
        patch.arrow !== undefined ||
        patch.routing !== undefined
      ) {
        pushHistory()
      }
      setEdges((prev) =>
        prev.map((edge) => {
          if (edge.id !== id) return edge
          const date = patch.date !== undefined ? patch.date : edge.data?.date
          const validDate = typeof date === 'string' && parseTimelineDate(date) !== null
          const endDate = patch.endDate !== undefined ? patch.endDate : edge.data?.endDate
          return {
            ...edge,
            data: {
              kind: patch.kind ?? edge.data?.kind ?? 'reference',
              label: patch.label !== undefined ? patch.label : edge.data?.label,
              color: patch.color !== undefined ? patch.color : edge.data?.color,
              lineStyle: patch.lineStyle !== undefined ? patch.lineStyle : edge.data?.lineStyle,
              width: patch.width !== undefined ? patch.width : edge.data?.width,
              arrow: patch.arrow !== undefined ? patch.arrow : edge.data?.arrow,
              routing: patch.routing !== undefined ? patch.routing : edge.data?.routing,
              date: validDate ? date : edge.data?.date,
              endDate: typeof endDate === 'string' && endDate.trim() !== '' ? endDate : undefined,
              year: validDate ? parseTimelineDate(date)?.year : edge.data?.year,
              // 日期一旦落下，旧 t 就作废，避免两个真源漂移
              t: validDate ? undefined : patch.t !== undefined ? patch.t : edge.data?.t,
            },
          }
        }),
      )
    },
    [setEdges, pushHistory],
  )

  const removeEdge = useCallback(
    (id: string) => {
      pushHistory()
      setEdges((prev) => prev.filter((edge) => edge.id !== id))
    },
    [setEdges, pushHistory],
  )

  const upgradeEdge = useCallback((id: string) => {
    const edge = edgesRef.current.find((e) => e.id === id)
    if (!edge) return
    const source = nodesRef.current.find((n) => n.id === edge.source)
    const target = nodesRef.current.find((n) => n.id === edge.target)
    if (source?.type !== 'canvasEntity' || target?.type !== 'canvasEntity') {
      toast('仅实体卡可升级为正式关系')
      return
    }
    void createRelationBetween(
      { entityType: source.data.ref.entityType, entityId: source.data.ref.entityId },
      { entityType: target.data.ref.entityType, entityId: target.data.ref.entityId },
      edge.data?.label || '相关',
    )
      .then((result) => {
        if (result && typeof result === 'object' && 'ok' in result && result.ok === false) {
          toast('该实体组合不支持正式关系')
        } else {
          toast('已升级为正式关系')
        }
      })
      .catch(() => toast('升级失败'))
  }, [])

  const addViewNode = useCallback(
    (view: CanvasViewKind) => {
      pushHistory()
      const id = newCanvasNodeId(`view-${view}`)
      const node: CanvasViewNode = {
        id,
        type: 'canvasView',
        position: freePosition(96, 84),
        data: { view, onOpen: () => openView(view) },
      }
      setNodes((prev) => [...prev, node])
    },
    [pushHistory, freePosition, openView, setNodes],
  )

  const addTimelineNode = useCallback(() => {
    const existing = nodesRef.current.find((node) => node.type === 'canvasTimeline')
    if (existing) {
      setLayoutEditId(null)
      setWorkflowEditId(null)
      setEdgeEditId(null)
      setTimelineStudioId(existing.id)
      setNodes((prev) => prev.map((node) => ({ ...node, selected: node.id === existing.id })))
      rfRef.current?.fitView({ nodes: [existing], padding: 0.3, duration: 300 })
      return
    }
    pushHistory()
    // 日期范围优先用整库实体（事件/词条的时间字段），没有才用画布节点兜底
    const range =
      entities.length > 0
        ? timelineDateRangeFromValues(entities.map((item) => item.snapshot.fields?.time))
        : (() => {
            const years = deriveTimelineRange(nodesRef.current)
            return {
              startDate: `${years.startYear}-01-01`,
              endDate: `${years.endYear}-12-31`,
            }
          })()
    const id = newCanvasNodeId('timeline')
    const node: CanvasTimelineNode = {
      id,
      type: 'canvasTimeline',
      position: freePosition(680, 150),
      data: {
        startYear: parseTimelineDate(range.startDate)?.year ?? 0,
        endYear: parseTimelineDate(range.endDate)?.year ?? 0,
        startDate: range.startDate,
        endDate: range.endDate,
        scale: 'auto',
        snapDays: 1,
        accent: 'var(--oc-accent-4)',
        displayMode: 'chronicle',
        allowMultiple: true,
        onResize: (w: number, h: number) => resizeTimelineNode(id, w, h),
        onChangeDisplayMode: (mode: CanvasTimelineDisplayMode) => changeTimelineDisplayMode(id, mode),
        onOpenEvent: (eventId: number) => navigateRef.current.onNavigateToEvent?.(eventId),
        onFocusNode: (nodeId: string) => focusCanvasNodes([nodeId]),
        onOpenStudio: () => setTimelineStudioId(id),
        onBeginBindingDrag: beginTimelineBindingDrag,
        onMoveBinding: moveTimelineBinding,
        onSelectBinding: selectTimelineBinding,
      },
    }
    setNodes((prev) => [...prev, node])
    window.setTimeout(() => {
      rfRef.current?.fitView({ nodes: [node], padding: 0.3, duration: 300 })
    }, 60)
  }, [entities, pushHistory, freePosition, resizeTimelineNode, changeTimelineDisplayMode, focusCanvasNodes, setNodes, beginTimelineBindingDrag, moveTimelineBinding, selectTimelineBinding])

  const addChapterNode = useCallback(
    (entry: { id: number; title: string }) => {
      pushHistory()
      const id = newCanvasNodeId(`chapter-${entry.id}`)
      const node: CanvasChapterNode = {
        id,
        type: 'canvasChapter',
        position: freePosition(96, 84),
        data: { entryId: entry.id, title: entry.title, onOpen: () => openChapter(entry.id) },
      }
      setNodes((prev) => [...prev, node])
    },
    [pushHistory, freePosition, openChapter, setNodes],
  )

  const makeWorldCard = useCallback(
    (entryId: number, title: string, position: { x: number; y: number }): CanvasEntityNode => ({
      id: `canvas-world-${entryId}`,
      type: 'canvasEntity',
      position,
      data: {
        ref: { entityType: 'world', entityId: entryId, relPath: canvasRelPath('world', entryId) },
        snapshot: { label: title, imageKind: 'cover', fields: {}, tags: [] },
        layout: defaultLayoutFor('world'),
        onOpen: () => openEntity({ entityType: 'world', entityId: entryId }),
        onResize: (w, h) => resizeNode(`canvas-world-${entryId}`, w, h),
      },
    }),
    [openEntity, resizeNode],
  )

  const convertNote = useCallback(
    async (id: string) => {
      const note = nodesRef.current.find((n) => n.id === id)
      if (note?.type !== 'canvasNote') return
      const text = note.data.text
      const title = (text.split(/\r?\n/)[0] || '便签').slice(0, 30) || '便签'
      pushHistory()
      try {
        const entryId = await createEntry({ title, content: text } as WorldFormData)
        const card = makeWorldCard(entryId, title, note.position)
        const already = nodesRef.current.some((n) => n.id === card.id)
        setNodes((prev) =>
          already ? prev.filter((n) => n.id !== id) : prev.map((n) => (n.id === id ? card : n)),
        )
        // 便签上的连线跟着转到词条卡，别留悬空边
        setEdges((prev) =>
          prev.map((edge) => {
            if (edge.source !== id && edge.target !== id) return edge
            return {
              ...edge,
              source: edge.source === id ? card.id : edge.source,
              target: edge.target === id ? card.id : edge.target,
            }
          }),
        )
        void refresh()
        toast('已转为词条')
      } catch {
        toast('转换失败')
      }
    },
    [pushHistory, makeWorldCard, setNodes, setEdges, refresh],
  )

  const newEntryCard = useCallback(async () => {
    pushHistory()
    try {
      const entryId = await createEntry({ title: '新词条', content: '' } as WorldFormData)
      const card = makeWorldCard(entryId, '新词条', freePosition(220, 120))
      setNodes((prev) => [...prev, card])
      void refresh()
    } catch {
      toast('新建词条失败')
    }
  }, [pushHistory, makeWorldCard, freePosition, setNodes, refresh])

  const updateChapterWorkflow = useCallback(
    (id: string, wf: ChapterWorkflow) => {
      setNodes((prev) =>
        prev.map((n) =>
          n.id === id && n.type === 'canvasChapter'
            ? ({ ...n, data: { ...n.data, workflow: wf } } as CanvasIndexNode)
            : n,
        ),
      )
    },
    [setNodes],
  )

  useEffect(() => {
    // 画布挂载后一直存在（只切 CSS 可见性）。不按 visible 门控，
    // 快捷键会在其它页面全局抢 Ctrl+Z / N / Enter。
    if (!visible) return
    const onKey = (event: KeyboardEvent) => {
      if (!isNovelInteractionActive()) return
      const target = event.target as HTMLElement
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target.isContentEditable
      ) {
        return
      }
      const mod = event.ctrlKey || event.metaKey
      if (mod && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        openSearchPanel()
        return
      }
      if (event.key === 'Escape' && searchOpen) {
        event.preventDefault()
        closeSearchPanel()
        return
      }
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) redoHistory()
        else undoHistory()
        return
      }
      if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault()
        redoHistory()
        return
      }
      if (!mod && event.key.toLowerCase() === 'n') {
        event.preventDefault()
        addNote()
        return
      }
      if (event.key === 'Enter') {
        openSelected()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [visible, undoHistory, redoHistory, addNote, openSelected, openSearchPanel, closeSearchPanel, searchOpen])

  const contextMenuItems: PointMenuItem[] = useMemo(() => {
    if (!contextMenu) return []
    if (contextMenu.kind === 'pane') {
      return [
        { label: '新建便签', shortcut: 'N', onSelect: () => addNoteAt(contextMenu.at.x, contextMenu.at.y) },
        { label: '添加实体', onSelect: openLibrary },
        {
          label: '插入视图引用',
          submenu: (['table', 'album', 'timeline', 'relations'] as CanvasViewKind[]).map((view) => ({
            label: VIEW_LABELS[view],
            onSelect: () => addViewNode(view),
          })),
        },
        ...(isSectionHidden('世界观') ? [] : [{ label: '新建词条', onSelect: () => void newEntryCard() }]),
        {
          label: '插入章节卡',
          disabled: chapters.length === 0,
          ...(chapters.length > 0
            ? {
                submenu: chapters.slice(0, 30).map((ch) => ({
                  label: ch.title,
                  onSelect: () => addChapterNode(ch),
                })),
              }
            : {}),
        },
        { label: '插入时间轴', onSelect: addTimelineNode },
        { separator: true },
        {
          label: '整理画布',
          submenu: [
            { label: '按连线整理（左右）', onSelect: () => runArrange('dagre-lr') },
            { label: '按连线整理（上下）', onSelect: () => runArrange('dagre-tb') },
            { label: '按时间顺序排布', onSelect: () => runArrange('chronological') },
            { label: '整齐网格', onSelect: () => runArrange('grid') },
          ],
        },
        { label: '适应画布', onSelect: () => rfRef.current?.fitView({ padding: 0.2, duration: 200 }) },
      ]
    }
    if (contextMenu.kind === 'node' && contextMenu.nodeId) {
      const id = contextMenu.nodeId
      const node = nodesRef.current.find((n) => n.id === id)
      const isEventNode =
        node?.type === 'canvasEntity' && !node.data.unavailable && node.data.ref.entityType === 'event'
      return [
        {
          label: '打开',
          shortcut: 'Enter',
          disabled: node?.type === 'canvasNote' || node?.type === 'canvasTimeline',
          onSelect: () => {
            if (node?.type === 'canvasEntity' && !node.data.unavailable) openEntity(node.data.ref)
            else if (node?.type === 'canvasView') node.data.onOpen?.()
            else if (node?.type === 'canvasChapter') node.data.onOpen?.()
          },
        },
        ...(isEventNode
          ? [
              {
                label: '在时间线中定位',
                onSelect: () => locateEventInTimeline(node.data.ref.entityId),
              },
            ]
          : []),
        { label: '卡片布局', disabled: node?.type !== 'canvasEntity', onSelect: () => openLayoutEditor(id) },
        ...(isSectionHidden('世界观') ? [] : [{ label: '转为词条', disabled: node?.type !== 'canvasNote', onSelect: () => void convertNote(id) }]),
        {
          label: '章节工作流',
          disabled: node?.type !== 'canvasChapter',
          onSelect: () => {
            setLayoutEditId(null)
            setEdgeEditId(null)
            setWorkflowEditId(id)
          },
        },
        { label: '复制', onSelect: () => duplicateNode(id) },
        { separator: true },
        { label: '移除', danger: true, onSelect: () => removeNode(id) },
      ]
    }
    if (contextMenu.kind === 'edge' && contextMenu.edgeId) {
      const id = contextMenu.edgeId
      return [
        {
          label: '类型',
          submenu: EDGE_KINDS.map((k) => ({
            label: k.label,
            checked: edgesRef.current.find((e) => e.id === id)?.data?.kind === k.value,
            onSelect: () => updateEdgeData(id, { kind: k.value }),
          })),
        },
        {
          label: '编辑标签',
          onSelect: () => {
            setLayoutEditId(null)
            setWorkflowEditId(null)
            setEdgeEditId(id)
          },
        },
        { label: '升级为正式关系', onSelect: () => upgradeEdge(id) },
        { separator: true },
        { label: '删除连线', danger: true, onSelect: () => removeEdge(id) },
      ]
    }
    return [
      {
        label: '对齐选中卡片',
        submenu: [
          { label: '左对齐', onSelect: () => runAlign('left') },
          { label: '水平居中', onSelect: () => runAlign('center-x') },
          { label: '右对齐', onSelect: () => runAlign('right') },
          { separator: true },
          { label: '顶对齐', onSelect: () => runAlign('top') },
          { label: '垂直居中', onSelect: () => runAlign('center-y') },
          { label: '底对齐', onSelect: () => runAlign('bottom') },
        ],
      },
      {
        label: '等距分布',
        disabled: selectedNodeIds.size < 3,
        submenu: [
          { label: '水平等距', onSelect: () => runDistribute('x') },
          { label: '垂直等距', onSelect: () => runDistribute('y') },
        ],
      },
      {
        label: '整理选中卡片',
        submenu: [
          { label: '按连线整理（左右）', onSelect: () => runArrange('dagre-lr') },
          { label: '按连线整理（上下）', onSelect: () => runArrange('dagre-tb') },
          { label: '按时间顺序排布', onSelect: () => runArrange('chronological') },
          { label: '整齐网格', onSelect: () => runArrange('grid') },
        ],
      },
      { separator: true },
      { label: '批量移除', danger: true, onSelect: removeSelected },
    ]
  }, [contextMenu, chapters, selectedNodeIds.size, addNoteAt, addViewNode, addChapterNode, addTimelineNode, newEntryCard, convertNote, duplicateNode, removeNode, removeSelected, openEntity, openLayoutEditor, updateEdgeData, removeEdge, upgradeEdge, openLibrary, locateEventInTimeline, runArrange, runAlign, runDistribute])

  const refreshBoards = useCallback(async () => {
    setBoards(await listCanvasBoards(currentCanvasWorkspaceKey()))
  }, [])

  const switchBoard = useCallback(
    async (board: CanvasBoard) => {
      const current = currentBoardRef.current
      if (current && current.id !== board.id) await persistBoard(current, nodes)
      loadBoard(board)
      setBoardPanelOpen(false)
      setArrangeOpen(false)
      setSearchOpen(false)
      setSearchQuery('')
      setSearchKind('all')
      setSearchIndex(0)
    },
    [nodes, persistBoard, loadBoard],
  )

  const newBoard = useCallback(async () => {
    const key = currentCanvasWorkspaceKey()
    const current = currentBoardRef.current
    if (current) await persistBoard(current, nodes)
    let index = boards.length + 1
    let name = `画布 ${index}`
    while (boards.some((board) => board.name === name)) {
      index += 1
      name = `画布 ${index}`
    }
    const board = createEmptyBoard(name, key)
    await saveCanvasBoard(board)
    await refreshBoards()
    loadBoard(board)
  }, [boards, nodes, persistBoard, refreshBoards, loadBoard])

  const renameBoard = useCallback(async () => {
    const board = currentBoardRef.current
    if (!board) return
    const name = renameValue.trim() || board.name
    const updated = { ...board, name, updatedAt: Date.now() }
    await saveCanvasBoard(updated)
    currentBoardRef.current = updated
    setCurrentBoard(updated)
    await refreshBoards()
  }, [renameValue, refreshBoards])

  const removeBoard = useCallback(
    async (id: string) => {
      await deleteCanvasBoard(id)
      const key = currentCanvasWorkspaceKey()
      const list = await listCanvasBoards(key)
      setBoards(list)
      if (currentBoardRef.current?.id === id) {
        if (list.length > 0) {
          loadBoard(list[0])
        } else {
          const board = await ensureCanvasBoard(key)
          await refreshBoards()
          loadBoard(board)
        }
      }
    },
    [refreshBoards, loadBoard],
  )

  const exportBoard = useCallback(() => {
    const board = currentBoardRef.current
    if (!board) return
    const payload: CanvasBoard = {
      ...board,
      nodes: serializeCanvasNodes(nodes),
      edges: serializeCanvasEdges(edges),
      // 世界线 / 放置是独立 state，currentBoard 可能还停在上一笔防抖里
      worldlines,
      placements,
    }
    void saveBlobToDisk(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      `${board.name}.json`,
    )
  }, [nodes, edges, worldlines, placements])

  const importBoard = useCallback(
    async (file: File) => {
      let text: string
      try {
        text = await file.text()
      } catch {
        toast('画布文件读取失败')
        return
      }
      const board = parseBoardJSON(text, currentCanvasWorkspaceKey())
      if (!board) {
        toast('画布文件无效')
        return
      }
      const current = currentBoardRef.current
      if (current) await persistBoard(current, nodes)
      await saveCanvasBoard(board)
      await refreshBoards()
      loadBoard(board)
      setBoardPanelOpen(false)
    },
    [nodes, persistBoard, refreshBoards, loadBoard],
  )

  if (loading) {
    return (
      <div className={CENTER_STATE}>
        <span className="text-caption text-ink-faint">加载中…</span>
      </div>
    )
  }

  if (error) {
    return (
      <div className={CENTER_STATE}>
        <span className="text-caption text-ink-faint">{error}</span>
        <button
          type="button"
          className={`${ROUND_CONTROL} border border-line px-3 py-1 text-body text-ink transition-colors hover:bg-[var(--oc-hover)]`}
          onClick={() => void refresh()}
        >
          重试
        </button>
      </div>
    )
  }

  return (
    <div ref={wrapperRef} className="relative h-full w-full overflow-hidden bg-paper">
      <ReactFlow
        nodes={displayNodes}
        edges={displayEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={handleConnect}
        onNodeClick={handleNodeClick}
        onInit={(instance) => {
          rfRef.current = instance
          const board = currentBoardRef.current
          if (board) instance.setViewport(board.viewport)
        }}
        onMove={handleMove}
        onMoveEnd={handleMoveEnd}
        onPaneContextMenu={(event) => {
          event.preventDefault()
          setContextMenu({ at: { x: event.clientX, y: event.clientY }, kind: 'pane' })
        }}
        onNodeContextMenu={(event, node) => {
          event.preventDefault()
          setContextMenu({ at: { x: event.clientX, y: event.clientY }, kind: 'node', nodeId: node.id })
        }}
        onSelectionContextMenu={(event) => {
          event.preventDefault()
          setContextMenu({ at: { x: event.clientX, y: event.clientY }, kind: 'selection' })
        }}
        onEdgeContextMenu={(event, edge) => {
          event.preventDefault()
          setContextMenu({ at: { x: event.clientX, y: event.clientY }, kind: 'edge', edgeId: edge.id })
        }}
        onEdgeClick={(_event, edge) => {
          // 点线就打开右侧面板：六种颜色 / 标签 / 删除都在这里，不用再猜右键
          setLayoutEditId(null)
          setWorkflowEditId(null)
          setTimelineStudioId(null)
          setEdgeEditId(edge.id)
        }}
        edgesReconnectable
        onReconnect={(oldEdge, connection) => {
          pushHistory()
          setEdges((prev) => reconnectEdge(oldEdge, connection, prev))
        }}
        onReconnectEnd={(event, edge) => {
          // 拖到空白处 = 断线；拖到另一个节点/端点 = 改连
          const target = event.target as Element | null
          if (target?.classList.contains('react-flow__pane')) {
            pushHistory()
            setEdges((prev) => prev.filter((item) => item.id !== edge.id))
            setEdgeEditId((current) => (current === edge.id ? null : current))
          }
        }}
        onBeforeDelete={async () => {
          pushHistory()
          return true
        }}
        onNodeDragStart={() => pushHistory()}
        nodesDraggable={!isMobile}
        nodesConnectable
        elementsSelectable={!isMobile}
        panOnDrag
        zoomOnScroll
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        onlyRenderVisibleElements
        proOptions={{ hideAttribution: true }}
        deleteKeyCode={isMobile ? null : ['Backspace', 'Delete']}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--color-line)" />
        <MiniMap
          nodeColor="var(--color-line-hover)"
          maskColor="var(--oc-scrim)"
          pannable
          zoomable
          style={{ ...MINI_MAP_SIZE, marginBottom: 16, marginRight: 16 }}
          className="!border !border-line !rounded-item !bg-paper max-md:hidden"
        />
      </ReactFlow>

      <div
        className={`absolute left-3 top-3 z-10 flex items-center gap-1 border border-line bg-paper/85 p-1 backdrop-blur-lg ${ROUND_CONTROL} ${FLOAT_SHADOW}`}
      >
        <Tip label="实体库">
          <button type="button" aria-label="实体库" className={ICON_BTN} onClick={toggleLibrary}>
            <Library size={14} strokeWidth={2} />
          </button>
        </Tip>
        <Tip label="画板">
          <button type="button" aria-label="画板" className={ICON_BTN} onClick={toggleBoardPanel}>
            <Layers size={14} strokeWidth={2} />
          </button>
        </Tip>
        <Tip label="插入 / 定位时间轴">
          <button type="button" aria-label="时间轴" className={ICON_BTN} onClick={addTimelineNode}>
            <Clock size={14} strokeWidth={2} />
          </button>
        </Tip>
        <Tip label="大事年表联动">
          <button
            type="button"
            aria-label="大事年表联动"
            aria-pressed={chronicleDrawerOpen}
            className={`${ICON_BTN} ${chronicleDrawerOpen ? 'bg-[var(--oc-hover)] text-ink' : ''}`}
            onClick={() => setChronicleDrawerOpen((prev) => !prev)}
          >
            <CalendarDays size={14} strokeWidth={2} />
          </button>
        </Tip>
        <Tip label="整理排版与对齐">
          <button
            type="button"
            aria-label="整理排版与对齐"
            aria-pressed={arrangeOpen}
            className={`${ICON_BTN} max-md:hidden ${arrangeOpen ? 'bg-[var(--oc-hover)] text-ink' : ''}`}
            onClick={() => {
              setLibraryOpen(false)
              setBoardPanelOpen(false)
              setSearchOpen(false)
              setArrangeOpen((prev) => !prev)
            }}
          >
            <LayoutGrid size={14} strokeWidth={2} />
          </button>
        </Tip>
        <Tip label="画布搜索与类型筛选" shortcut="Ctrl+F">
          <button
            type="button"
            aria-label="画布搜索与类型筛选"
            aria-pressed={searchOpen || searchMatch.active}
            className={`${ICON_BTN} ${searchOpen || searchMatch.active ? 'bg-[var(--oc-hover)] text-ink' : ''}`}
            onClick={() => {
              if (searchOpen) closeSearchPanel()
              else openSearchPanel()
            }}
          >
            <Search size={14} strokeWidth={2} />
          </button>
        </Tip>
        <span className="mx-0.5 h-4 w-px shrink-0 bg-line" aria-hidden />
        <Tip label="添加便签" shortcut="N">
          <button type="button" aria-label="添加便签" className={`${ICON_BTN} max-md:hidden`} onClick={addNote}>
            <StickyNote size={14} strokeWidth={2} />
          </button>
        </Tip>
        <span className="mx-0.5 h-4 w-px shrink-0 bg-line" aria-hidden />
        <Tip label="缩小">
          <button type="button" aria-label="缩小" className={ICON_BTN} onClick={() => zoomBy(-0.2)}>
            <Minus size={14} strokeWidth={2} />
          </button>
        </Tip>
        <Tip label="放大">
          <button type="button" aria-label="放大" className={ICON_BTN} onClick={() => zoomBy(0.2)}>
            <Plus size={14} strokeWidth={2} />
          </button>
        </Tip>
        <Tip label="适应画布">
          <button type="button" aria-label="适应画布" className={ICON_BTN} onClick={() => rfRef.current?.fitView({ padding: 0.2, duration: 200 })}>
            <Focus size={14} strokeWidth={2} />
          </button>
        </Tip>
        <span className="mx-0.5 h-4 w-px shrink-0 bg-line" aria-hidden />
        <Tip label="移除选中" shortcut="Delete">
          <button type="button" aria-label="移除选中" className={`${ICON_BTN} max-md:hidden`} onClick={removeSelected}>
            <Trash2 size={14} strokeWidth={2} />
          </button>
        </Tip>
        <span className="mx-0.5 h-4 w-px shrink-0 bg-line" aria-hidden />
        <Tip label="撤销" shortcut="Ctrl+Z">
          <button type="button" aria-label="撤销" className={`${ICON_BTN} max-md:hidden`} disabled={!history.canUndo} onClick={undoHistory}>
            <Undo2 size={14} strokeWidth={2} />
          </button>
        </Tip>
        <Tip label="重做" shortcut="Ctrl+Shift+Z">
          <button type="button" aria-label="重做" className={`${ICON_BTN} max-md:hidden`} disabled={!history.canRedo} onClick={redoHistory}>
            <Redo2 size={14} strokeWidth={2} />
          </button>
        </Tip>
      </div>

      {searchOpen ? (
        <div className={`absolute left-3 top-14 z-10 flex w-80 flex-col gap-2 p-2.5 ${PANEL_SOLID}`}>
          <div className="flex items-center gap-1.5">
            <input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value)
                setSearchIndex(0)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault()
                  closeSearchPanel()
                } else if (event.key === 'Enter') {
                  event.preventDefault()
                  focusSearchHit(event.shiftKey ? activeSearchIdx - 1 : activeSearchIdx + 1)
                }
              }}
              placeholder="搜画布卡片（空格分多词）"
              className={`${INPUT_BOX} min-w-0 flex-1`}
            />
            {searchMatch.active ? (
              <span className="shrink-0 text-micro tabular-nums text-ink-faint">
                {searchMatch.matchedIds.length > 0
                  ? `${activeSearchIdx + 1}/${searchMatch.matchedIds.length}`
                  : '0/0'}
              </span>
            ) : null}
            <button
              type="button"
              aria-label="上一个命中"
              disabled={searchMatch.matchedIds.length === 0}
              onClick={() => focusSearchHit(activeSearchIdx - 1)}
              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center text-ink-muted transition-colors hover:bg-[var(--oc-hover)] hover:text-ink disabled:opacity-40 ${ROUND_ITEM}`}
            >
              <ChevronLeft size={13} strokeWidth={2} />
            </button>
            <button
              type="button"
              aria-label="下一个命中"
              disabled={searchMatch.matchedIds.length === 0}
              onClick={() => focusSearchHit(activeSearchIdx + 1)}
              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center text-ink-muted transition-colors hover:bg-[var(--oc-hover)] hover:text-ink disabled:opacity-40 ${ROUND_ITEM}`}
            >
              <ChevronRight size={13} strokeWidth={2} />
            </button>
            <button
              type="button"
              aria-label="关闭画布搜索"
              onClick={closeSearchPanel}
              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center text-ink-faint transition-colors hover:bg-[var(--oc-hover)] hover:text-ink ${ROUND_ITEM}`}
            >
              <X size={13} strokeWidth={2} />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {CANVAS_FILTER_OPTIONS.filter(
              (opt) => opt.id === 'all' || searchMatch.countsByKind[opt.id] > 0 || searchKind === opt.id,
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setSearchKind(opt.id)
                  setSearchIndex(0)
                }}
                className={searchKind === opt.id ? CHIP_ON : CHIP}
              >
                {opt.label}
                <span className="ml-1 tabular-nums opacity-70">{searchMatch.countsByKind[opt.id]}</span>
              </button>
            ))}
          </div>
          {searchMatch.active ? (
            <div className="flex items-center justify-between text-micro text-ink-faint">
              <span>
                {searchMatch.matchedIds.length > 0
                  ? 'Enter 定位下一张 · Esc 退出高亮'
                  : '当前画板没有匹配的卡片'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('')
                  setSearchKind('all')
                  setSearchIndex(0)
                }}
                className="text-ink-muted transition-colors hover:text-ink"
              >
                清除
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {arrangeOpen ? (
        <div className={`absolute left-3 top-14 z-10 flex w-60 flex-col gap-2 p-2.5 ${PANEL_SOLID}`}>
          <div className="flex items-center justify-between border-b border-line pb-1.5">
            <span className="text-ui font-medium text-ink">整理排版</span>
            <span className="text-micro text-ink-faint">
              {selectedNodeIds.size >= 2 ? `选中 ${selectedNodeIds.size} 张卡` : '整张画板'}
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <button
              type="button"
              onClick={() => runArrange('dagre-lr')}
              className="flex items-center justify-between rounded-item px-2 py-1.5 text-left text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]"
            >
              <span>按连线整理（左右）</span>
              <span className="text-micro text-ink-faint">流向</span>
            </button>
            <button
              type="button"
              onClick={() => runArrange('dagre-tb')}
              className="flex items-center justify-between rounded-item px-2 py-1.5 text-left text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]"
            >
              <span>按连线整理（上下）</span>
              <span className="text-micro text-ink-faint">层级</span>
            </button>
            <button
              type="button"
              onClick={() => runArrange('chronological')}
              className="flex items-center justify-between rounded-item px-2 py-1.5 text-left text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]"
            >
              <span>按时间顺序排布</span>
              <span className="text-micro text-ink-faint">编年</span>
            </button>
            <button
              type="button"
              onClick={() => runArrange('grid')}
              className="flex items-center justify-between rounded-item px-2 py-1.5 text-left text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]"
            >
              <span>整齐网格</span>
              <span className="text-micro text-ink-faint">等宽</span>
            </button>
          </div>
          {selectedNodeIds.size >= 2 ? (
            <div className="border-t border-line pt-2">
              <div className="mb-1.5 text-micro text-ink-faint">多选对齐与分布</div>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['left', '左对齐'],
                    ['center-x', '水平居中'],
                    ['right', '右对齐'],
                    ['top', '顶对齐'],
                    ['center-y', '垂直居中'],
                    ['bottom', '底对齐'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => runAlign(mode)}
                    className="rounded-item border border-line px-1.5 py-1 text-micro text-ink-muted transition-colors hover:bg-[var(--oc-hover)] hover:text-ink"
                  >
                    {label}
                  </button>
                ))}
              </div>
              {selectedNodeIds.size >= 3 ? (
                <div className="mt-1.5 grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => runDistribute('x')}
                    className="rounded-item border border-line px-1.5 py-1 text-micro text-ink-muted transition-colors hover:bg-[var(--oc-hover)] hover:text-ink"
                  >
                    水平等距
                  </button>
                  <button
                    type="button"
                    onClick={() => runDistribute('y')}
                    className="rounded-item border border-line px-1.5 py-1 text-micro text-ink-muted transition-colors hover:bg-[var(--oc-hover)] hover:text-ink"
                  >
                    垂直等距
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {libraryOpen ? (
        <div className={`absolute left-3 top-14 z-10 flex max-h-[60%] w-64 flex-col p-2 ${PANEL_SOLID}`}>
          <div className="mb-2 flex items-center justify-between border-b border-line pb-1.5">
            <span className="text-ui font-medium text-ink">实体库</span>
            <span className="text-micro text-ink-faint">点击加入画布</span>
          </div>
          <input
            className={INPUT_BOX}
            value={query}
            placeholder="搜索实体"
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="mt-2 flex-1 overflow-y-auto">
            {filteredEntities.map((item) => (
              <button
                key={canvasEntityKey(item.ref)}
                type="button"
                className="flex w-full items-center justify-between rounded-item px-2 py-1 text-left text-body text-ink transition-colors hover:bg-[var(--oc-hover)]"
                onClick={() => addEntity(item)}
              >
                <span className="truncate">{item.snapshot.label}</span>
                <span className="ml-2 shrink-0 text-micro text-ink-faint">
                  {CANVAS_ENTITY_LABEL[item.ref.entityType]}
                </span>
              </button>
            ))}
            {filteredEntities.length === 0 ? (
              <div className="px-2 py-4 text-center text-caption text-ink-faint">没有匹配实体</div>
            ) : null}
          </div>
        </div>
      ) : null}

      {boardPanelOpen ? (
        <div className={`absolute left-3 top-14 z-10 flex max-h-[70%] w-64 flex-col gap-2 p-2 ${PANEL_SOLID}`}>
          <div className="flex items-center justify-between border-b border-line pb-1.5">
            <span className="text-ui font-medium text-ink">画板</span>
            <span className="text-micro text-ink-faint">{boards.length} 块</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              className={INPUT_BOX}
              value={renameValue}
              placeholder="画板名称"
              onChange={(event) => setRenameValue(event.target.value)}
            />
            <button
              type="button"
              className={`${ROUND_CONTROL} h-8 shrink-0 border border-line px-2 text-caption text-ink transition-colors hover:bg-[var(--oc-hover)] max-md:hidden`}
              onClick={() => void renameBoard()}
            >
              重命名
            </button>
          </div>
          <div className="flex gap-2 max-md:hidden">
            <button
              type="button"
              className={`${ROUND_CONTROL} h-8 border border-line px-2 text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]`}
              onClick={() => void newBoard()}
            >
              新建
            </button>
            <button
              type="button"
              className={`${ROUND_CONTROL} h-8 border border-line px-2 text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]`}
              onClick={exportBoard}
            >
              导出
            </button>
            <button
              type="button"
              className={`${ROUND_CONTROL} h-8 border border-line px-2 text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]`}
              onClick={() => importInputRef.current?.click()}
            >
              导入
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void importBoard(file)
                event.target.value = ''
              }}
            />
          </div>
          <div className="flex-1 overflow-y-auto">
            {boards.map((board) => (
              <div key={board.id} className="flex items-center justify-between gap-2 rounded-item px-2 py-1 hover:bg-[var(--oc-hover)]">
                <button
                  type="button"
                  className={`min-w-0 flex-1 truncate text-left text-body ${
                    currentBoard?.id === board.id ? 'text-ink' : 'text-ink-muted'
                  }`}
                  onClick={() => void switchBoard(board)}
                >
                  {board.name}
                </button>
                <Tip label="删除画板">
                  <button
                    type="button"
                    aria-label="删除画板"
                    className={`${ICON_BTN} h-5 w-5 max-md:hidden`}
                    onClick={() => setPendingBoardDelete(board.id)}
                  >
                    <Trash2 size={12} strokeWidth={2} />
                  </button>
                </Tip>
              </div>
            ))}
          </div>
          {pendingBoardDelete ? (
            <div className="flex flex-col gap-2 border-t border-line pt-2">
              <span className="text-caption text-ink">
                删除画板「{boards.find((board) => board.id === pendingBoardDelete)?.name ?? ''}」？
                画板内容会一并删除，不可恢复。
              </span>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className={`${ROUND_CONTROL} border border-line px-2 py-1 text-caption text-ink`}
                  onClick={() => setPendingBoardDelete(null)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className={`${BTN_DANGER} h-7 px-2 text-caption`}
                  onClick={() => {
                    const id = pendingBoardDelete
                    setPendingBoardDelete(null)
                    void removeBoard(id)
                  }}
                >
                  删除
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {nodes.length === 0 ? (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
          <div className={`pointer-events-auto flex flex-col items-center gap-3 p-4 ${PANEL_SOLID}`}>
            <span className="text-body text-ink">画布还是空的</span>
            <div className="flex gap-2">
              <button
                type="button"
                className={`${ROUND_CONTROL} border border-line px-3 py-1 text-body text-ink transition-colors hover:bg-[var(--oc-hover)]`}
                onClick={openLibrary}
              >
                添加实体
              </button>
              <button
                type="button"
                className={`${ROUND_CONTROL} border border-line px-3 py-1 text-body text-ink transition-colors hover:bg-[var(--oc-hover)] max-md:hidden`}
                onClick={addNote}
              >
                添加便签
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {contextMenu ? (
        <PointMenu
          at={contextMenu.at}
          items={contextMenuItems}
          onClose={() => setContextMenu(null)}
          ariaLabel="画布菜单"
        />
      ) : null}

      {layoutEditId
        ? (() => {
            const node = nodes.find((n) => n.id === layoutEditId)
            if (!node || node.type !== 'canvasEntity') return null
            return (
              <CanvasLayoutEditor
                layout={node.data.layout ?? defaultLayoutFor(node.data.ref.entityType)}
                scale={node.data.scale ?? 1}
                collapsed={node.data.collapsed ?? false}
                snapshot={node.data.snapshot}
                onLayout={(layout) => updateNodeData(layoutEditId, { layout })}
                onScale={(scale) => updateNodeData(layoutEditId, { scale })}
                onCollapsed={(collapsed) => updateNodeData(layoutEditId, { collapsed })}
                onClose={() => setLayoutEditId(null)}
              />
            )
          })()
        : null}

      {chronicleDrawerOpen && !timelineStudio ? (
        <CanvasChronicleDrawer
          nodes={nodes}
          onFocusCanvasNodes={focusCanvasNodes}
          onOpenEvent={(eventId) => navigateRef.current.onNavigateToEvent?.(eventId)}
          onClose={() => setChronicleDrawerOpen(false)}
        />
      ) : null}

      {timelineStudio ? (
        <CanvasTimelineEditor
          node={timelineStudio.node}
          rows={timelineStudio.rows}
          onClose={() => setTimelineStudioId(null)}
          onChangeBinding={(edgeId, patch) => {
            setEdges((prev) =>
              prev.map((edge) => {
                if (edge.id !== edgeId) return edge
                const date = patch.date !== undefined ? patch.date : edge.data?.date
                const valid = typeof date === 'string' && parseTimelineDate(date) !== null
                const endDate =
                  patch.endDate !== undefined
                    ? patch.endDate === null || patch.endDate.trim() === ''
                      ? undefined
                      : patch.endDate
                    : edge.data?.endDate
                const autoLabel = isAutoTimelineLabel(edge.data?.label, edge.data?.date)
                const label = autoLabel
                  ? valid
                    ? endDate
                      ? `${timelineDateLabel(date)} — ${timelineDateLabel(endDate)}`
                      : timelineDateLabel(date)
                    : edge.data?.label
                  : edge.data?.label
                return {
                  ...edge,
                  data: {
                    ...edge.data,
                    kind: edge.data?.kind ?? 'timeline',
                    date: valid ? date : edge.data?.date,
                    endDate,
                    color: patch.color !== undefined ? patch.color : edge.data?.color,
                    t: valid ? undefined : edge.data?.t,
                    year: valid ? parseTimelineDate(date)?.year : edge.data?.year,
                    label,
                  },
                }
              }),
            )
          }}
          onChangeEventTime={(eventId, start, end) => {
            void updateEvent(eventId, { time: start, endTime: end || undefined })
              .then(() => notifyDataUpdated())
              .catch(() => toast('保存事件时间失败'))
          }}
          onRemoveBinding={(edgeId) => {
            pushHistory()
            setEdges((prev) => prev.filter((edge) => edge.id !== edgeId))
            setEdgeEditId((current) => (current === edgeId ? null : current))
          }}
          onFocusNode={(nodeId) => {
            // 关掉全屏遮罩再定位 —— 以前只 fitView，画布被压在遮罩底下，看起来像没反应
            setTimelineStudioId(null)
            const target = nodesRef.current.find((node) => node.id === nodeId)
            if (!target) return
            setNodes((prev) => prev.map((node) => ({ ...node, selected: node.id === nodeId })))
            window.setTimeout(() => {
              rfRef.current?.fitView({ nodes: [target], padding: 0.4, duration: 250 })
            }, 60)
          }}
          onOpenEvent={(eventId) => {
            setTimelineStudioId(null)
            navigateRef.current.onNavigateToEvent?.(eventId)
          }}
          onChangeEventColor={(key, color) => {
            pushHistory()
            setNodes((prev) =>
              prev.map((item) => {
                if (item.id !== timelineStudio.node.id || item.type !== 'canvasTimeline') return item
                const next = { ...(item.data.eventColors ?? {}) }
                if (color === undefined) delete next[key]
                else next[key] = color
                return {
                  ...item,
                  data: {
                    ...item.data,
                    eventColors: Object.keys(next).length > 0 ? next : undefined,
                  },
                } as CanvasIndexNode
              }),
            )
          }}
        />
      ) : null}

      {edgeEditId
        ? (() => {
            const edge = edges.find((e) => e.id === edgeEditId)
            if (!edge) return null
            const timelineTarget = nodes.find(
              (node) => node.id === edge.target && node.type === 'canvasTimeline',
            )
            const boundDate = edge.data?.date ?? ''
            return (
              <div className={`absolute right-3 top-14 z-20 flex w-64 flex-col gap-2 p-2 ${PANEL_SOLID}`}>
                <div className="flex items-center justify-between border-b border-line pb-1.5">
                  <span className="text-ui font-medium text-ink">连线</span>
                  <button
                    type="button"
                    className={`${ROUND_CONTROL} h-7 border border-line px-2 text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]`}
                    onClick={() => setEdgeEditId(null)}
                  >
                    完成
                  </button>
                </div>
                <input
                  className={INPUT_BOX}
                  value={edge.data?.label ?? ''}
                  placeholder="标签"
                  onChange={(e) => updateEdgeData(edgeEditId, { label: e.target.value })}
                />
                {timelineTarget && timelineTarget.type === 'canvasTimeline' && (edge.data?.kind ?? 'reference') === 'timeline' ? (
                  <div className="flex flex-col gap-1 text-micro text-ink-muted">
                    <span>绑定日期</span>
                    <input
                      className={INPUT_BOX}
                      value={boundDate}
                      placeholder="YYYY-MM-DD"
                      onChange={(e) => {
                        const date = e.target.value.trim()
                        if (parseTimelineDate(date) === null) return
                        const auto = isAutoTimelineLabel(edge.data?.label, edge.data?.date)
                        updateEdgeData(edgeEditId, {
                          date,
                          label: auto ? timelineDateLabel(date) : edge.data?.label,
                        })
                      }}
                    />
                    <input
                      className={INPUT_BOX}
                      value={edge.data?.endDate ?? ''}
                      placeholder="结束日期（可空）"
                      onChange={(e) => {
                        const endDate = e.target.value.trim()
                        updateEdgeData(edgeEditId, { endDate })
                      }}
                    />
                    <button
                      type="button"
                      className={`${ROUND_CONTROL} h-7 w-fit border border-line px-2 text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]`}
                      onClick={() => {
                        setEdgeEditId(null)
                        setTimelineStudioId(timelineTarget.id)
                      }}
                    >
                      在时间线精调中编辑
                    </button>
                  </div>
                ) : null}
                <div className="grid grid-cols-3 gap-1">
                  {EDGE_KINDS.map((kind) => {
                    const active = (edge.data?.kind ?? 'reference') === kind.value
                    return (
                      <button
                        key={kind.value}
                        type="button"
                        aria-pressed={active}
                        className={`flex items-center gap-1 rounded-item border px-1.5 py-1 text-micro transition-colors ${
                          active ? 'border-ink text-ink' : 'border-line text-ink-muted hover:bg-[var(--oc-hover)]'
                        }`}
                        onClick={() => updateEdgeData(edgeEditId, { kind: kind.value as CanvasEdgeKind })}
                      >
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: kind.color }} />
                        {kind.label}
                      </button>
                    )
                  })}
                </div>

                <ColorField
                  label="线条颜色"
                  value={edge.data?.color}
                  options={CANVAS_LINE_COLORS}
                  onChange={(color) => updateEdgeData(edgeEditId, { color: color ?? '' })}
                  allowClear
                />

                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <span className="text-micro text-ink-muted">线型</span>
                    <div className="grid grid-cols-3 gap-0.5">
                      {([
                        { value: 'solid', label: '实线' },
                        { value: 'dashed', label: '虚线' },
                        { value: 'dotted', label: '点线' },
                      ] as const).map((item) => (
                        <button
                          key={item.value}
                          type="button"
                          aria-pressed={(edge.data?.lineStyle ?? (edge.data?.kind === 'timeline' ? 'dashed' : 'solid')) === item.value}
                          className={`rounded-item border px-1 py-1 text-micro transition-colors ${
                            (edge.data?.lineStyle ?? (edge.data?.kind === 'timeline' ? 'dashed' : 'solid')) === item.value
                              ? 'border-ink text-ink'
                              : 'border-line text-ink-muted hover:bg-[var(--oc-hover)]'
                          }`}
                          onClick={() => updateEdgeData(edgeEditId, { lineStyle: item.value })}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-micro text-ink-muted">线宽</span>
                    <div className="grid grid-cols-3 gap-0.5">
                      {[1, 2, 3].map((width) => (
                        <button
                          key={width}
                          type="button"
                          aria-pressed={(edge.data?.width ?? 2) === width}
                          className={`rounded-item border px-1 py-1 text-micro transition-colors ${
                            (edge.data?.width ?? 2) === width
                              ? 'border-ink text-ink'
                              : 'border-line text-ink-muted hover:bg-[var(--oc-hover)]'
                          }`}
                          onClick={() => updateEdgeData(edgeEditId, { width })}
                        >
                          {width === 1 ? '细' : width === 2 ? '中' : '粗'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <span className="text-micro text-ink-muted">箭头</span>
                    <div className="grid grid-cols-4 gap-0.5">
                      {([
                        { value: 'none', label: '—' },
                        { value: 'forward', label: '→' },
                        { value: 'reverse', label: '←' },
                        { value: 'both', label: '↔' },
                      ] as const).map((item) => (
                        <button
                          key={item.value}
                          type="button"
                          title={item.value === 'none' ? '无箭头' : item.value === 'forward' ? '正向' : item.value === 'reverse' ? '反向' : '双向'}
                          aria-label={item.value === 'none' ? '无箭头' : item.value === 'forward' ? '正向' : item.value === 'reverse' ? '反向' : '双向'}
                          aria-pressed={(edge.data?.arrow ?? (edge.data?.kind === 'timeline' ? 'none' : 'forward')) === item.value}
                          className={`rounded-item border px-1 py-1 text-micro transition-colors ${
                            (edge.data?.arrow ?? (edge.data?.kind === 'timeline' ? 'none' : 'forward')) === item.value
                              ? 'border-ink text-ink'
                              : 'border-line text-ink-muted hover:bg-[var(--oc-hover)]'
                          }`}
                          onClick={() => updateEdgeData(edgeEditId, { arrow: item.value })}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-micro text-ink-muted">走线</span>
                    <div className="grid grid-cols-3 gap-0.5">
                      {([
                        { value: 'curve', label: '曲线' },
                        { value: 'straight', label: '直线' },
                        { value: 'orthogonal', label: '折线' },
                      ] as const).map((item) => (
                        <button
                          key={item.value}
                          type="button"
                          aria-pressed={(edge.data?.routing ?? 'curve') === item.value}
                          className={`rounded-item border px-1 py-1 text-micro transition-colors ${
                            (edge.data?.routing ?? 'curve') === item.value
                              ? 'border-ink text-ink'
                              : 'border-line text-ink-muted hover:bg-[var(--oc-hover)]'
                          }`}
                          onClick={() => updateEdgeData(edgeEditId, { routing: item.value })}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <p className="text-micro text-ink-faint">日期支持 年 / 年-月 / 年-月-日；颜色与时间段也能在「时间线精调」里改</p>
                <button
                  type="button"
                  className={`${BTN_DANGER} h-7 px-2 text-caption`}
                  onClick={() => {
                    removeEdge(edgeEditId)
                    setEdgeEditId(null)
                  }}
                >
                  删除连线
                </button>
              </div>
            )
          })()
        : null}

      {workflowEditId
        ? (() => {
            const node = nodes.find((n) => n.id === workflowEditId)
            if (!node || node.type !== 'canvasChapter') return null
            return (
              <CanvasWorkflowPanel
                title={node.data.title}
                workflow={node.data.workflow}
                contextLabels={nodes
                  .filter((n) => n.type === 'canvasEntity')
                  .map((n) => (n.type === 'canvasEntity' ? n.data.snapshot.label : ''))}
                onWorkflow={(wf) => updateChapterWorkflow(workflowEditId, wf)}
                onOpenChapter={() => openChapter(node.data.entryId)}
                onClose={() => setWorkflowEditId(null)}
              />
            )
          })()
        : null}
    </div>
  )
}