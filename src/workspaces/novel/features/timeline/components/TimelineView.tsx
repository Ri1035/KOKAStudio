'use client'

import { useDelayedFlag } from '@/lib/use-delayed-flag'

import {
  useMemo,
  useCallback,
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import {
  DndContext,
} from '@dnd-kit/core'
import { restrictToHorizontalAxis } from '@dnd-kit/modifiers'
import {
  Lock,
  Circle,
} from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useQuery } from '@tanstack/react-query'
import { useDevice } from '@/lib/use-device'
import { DATA_UPDATED_EVENT } from '@/lib/data-events'
import { listNovelEntries } from '@/features/novel/services'
import { useSettings } from '@/lib/settings'
import { clearViewSelection, selectViewEntity, useViewSelection } from '@/lib/view-selection'
import { MobileActionSheet } from '@/components/shared/MobileActionSheet'
import { useTimelineEvents } from '../hooks/useTimelineEvents'
import { useCharacterList } from '@/features/characters/hooks/useCharacters'
import { useCountryList } from '@/features/countries/hooks/useCountries'
import { useTags } from '@/features/tags'
import { useWorldlines } from '@/features/worldlines/store'
import { matchesWorldline, worldlineKindMeta } from '@/features/worldlines/types'
import { WorldlineManagerDialog } from '@/features/worldlines/components/WorldlineManagerDialog'
import { PeriodDialog } from '@/components/shared/PeriodDialog'
import { PERIOD_COLORS } from '@/types'
import { normalizeHexColor } from '@/lib/custom-color'
import type { TimelineFilter } from '../services'
import { parseYear } from '@/features/events/utils'
import {
  LEFT_PADDING,
  LANE_HEIGHT,
  YEAR_TICK_HEIGHT,
} from '../constants'
import type { FilterOption, TimelineAxisMode, TimelineTrackDimension } from '../types'
import { presetZoomPercent, type TimelineZoomPreset } from '../zoom'
import { dateAtYearFraction } from '../utils'
import { useTimelineLayout } from '../hooks/useTimelineLayout'
import { buildTrackRows, SUBWAY_ROW_HEIGHT, WORLDLINE_LABEL_WIDTH } from '../worldline-layout'
import { ChronicleView } from './ChronicleView'
import { WorldlineSwimlanes } from './WorldlineSwimlanes'
import { WorldlineSubway } from './WorldlineSubway'
import { WorldlineDag } from './WorldlineDag'
import { RadialTimelineView } from './RadialTimelineView'
import { NarrativeBeatView } from './NarrativeBeatView'

import { buildParticipantLabelsByEvent } from '../participants'
import { useTimelineViewport } from '../hooks/useTimelineViewport'
import { useTimelineContainerWidth } from '../hooks/useTimelineContainerWidth'
import { useTimelineDrag } from '../hooks/useTimelineDrag'
import { usePeriodEditor } from '../hooks/usePeriodEditor'
import { DraggableNode, StaticNode } from './EventNode'
import { ParticipantTracks, TRACK_ROW_HEIGHT, type ParticipantTrackRow } from './ParticipantTracks'
import { PeriodBar } from './PeriodBar'
import { EmptyTimeline } from './EmptyTimeline'
import { BucketView } from './BucketView'
import { TimelineToolbar } from './TimelineToolbar'
import { TimelineMiniMap } from './TimelineMiniMap'
import { useExportCenter } from '@/components/shared/export/ExportCenterHost'
import { PointMenu, type PointMenuItem } from '@/components/shared/menu/PointMenu'
import { toast } from 'sonner'
import { createEvent, updateEvent } from '@/features/events/services'
import { newEventData } from '@/lib/entity-defaults'


interface TimelineViewProps {
  onSelectEvent: (id: number) => void
  /** 打开角色（出生节点点进来时用） */
  onSelectCharacter: (id: number) => void
  /** 打开国家（建立 / 结束时间节点点进来时用） */
  onSelectCountry?: (id: number) => void
  /** 打开小说章节（年表关联章节芯片点进来时用） */
  onSelectChapter?: (id: number) => void
  /** 右键空白处新建事件，可带预填日期 */
  onCreateEvent?: (time?: string) => void
}

export function TimelineView({
  onSelectEvent,
  onSelectCharacter,
  onSelectCountry,
  onSelectChapter,
  onCreateEvent,
}: TimelineViewProps) {
  const { isMobile } = useDevice()
  const { settings, updateSetting } = useSettings()
  const viewSelection = useViewSelection()
  const longSpanEnabled = settings.timelineLongSpan === true
  const [editMode, setEditMode] = useState(false)
  const openExportCenter = useExportCenter()
  const [filterMajor, setFilterMajor] = useState(false)
  const [characterFilter, setCharacterFilter] = useState<number | 'all'>('all')
  const [countryFilter, setCountryFilter] = useState<number | 'all'>('all')
  const [worldlineFilter, setWorldlineFilter] = useState<string | 'all'>('all')
  /** 点击行标签聚焦一条线，其余行降透明；再点一次取消 */
  const [focusedWorldlineId, setFocusedWorldlineId] = useState<string | null>(null)
  const [managerOpen, setManagerOpen] = useState(false)
  const [zoomRatio, setZoomRatio] = useState(1.0)
  /** 悬停的事件关系线：只显示这一条的关系名 */
  const [hoveredConnection, setHoveredConnection] = useState<string | null>(null)
  /** 选中事件：点参与条只选中并聚焦，不直接跳走 */
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null)
  const [contextMenu, setContextMenu] = useState<
    | { kind: 'pane'; at: { x: number; y: number }; time: string }
    | { kind: 'event'; at: { x: number; y: number }; eventId: number }
    | null
  >(null)
  /** 角色多于 8 个时默认折叠成一行，点开才铺满 */
  const [showAllCharacterTracks, setShowAllCharacterTracks] = useState(false)
  /** 多线 / 地铁视图的分轨维度：未手动选时，多世界线按世界线、单世界线默认按角色分轨 */
  const [trackByOverride, setTrackByOverride] = useState<TimelineTrackDimension | null>(null)

  const detail = settings.timelineDetail === 'detailed'
  const showTracks = settings.timelineShowTracks

  const { characters } = useCharacterList()
  const { countries } = useCountryList()
  const { tags } = useTags()
  const { data: novelEntries = [], refetch: refetchNovels } = useQuery({
    queryKey: ['timeline-novel-entries'],
    queryFn: () => listNovelEntries(),
    staleTime: 10_000,
  })
  useEffect(() => {
    const handler = () => {
      void refetchNovels()
    }
    window.addEventListener(DATA_UPDATED_EVENT, handler)
    return () => window.removeEventListener(DATA_UPDATED_EVENT, handler)
  }, [refetchNovels])
  const worldlines = useWorldlines()

  const characterOptions = useMemo<FilterOption[]>(() => {
    return [
      { value: 'all', label: '全部角色' },
      ...characters
        .filter((c) => c.id !== undefined)
        .map((c) => ({ value: c.id, label: c.name })),
    ]
  }, [characters])

  const countryOptions = useMemo<FilterOption[]>(() => {
    return [
      { value: 'all', label: '全部国家' },
      ...countries
        .filter((c) => c.id !== undefined)
        .map((c) => ({ value: c.id, label: c.name })),
    ]
  }, [countries])

  const worldlineOptions = useMemo<FilterOption<string>[]>(() => {
    return [
      { value: 'all', label: '全部世界线' },
      ...worldlines.map((line) => ({
        value: line.id,
        label:
          line.kind === 'main'
            ? line.name
            : `${worldlineKindMeta(line.kind).label} · ${line.name}`,
      })),
    ]
  }, [worldlines])

  const timelineFilter = useMemo<TimelineFilter | undefined>(() => {
    const f: TimelineFilter = {}
    if (characterFilter !== 'all') f.characterId = characterFilter
    if (countryFilter !== 'all') f.countryId = countryFilter
    return Object.keys(f).length > 0 ? f : undefined
  }, [characterFilter, countryFilter])

  const { events, loading, error, refresh } = useTimelineEvents(timelineFilter)
  /**
   * 世界线筛选在内存里做：定义在库级 store，事件只带 id 数组。
   * 未标记事件属于主线，所以选「主线」时它们仍然出现。
   */
  const visibleEvents = useMemo(
    () =>
      worldlineFilter === 'all'
        ? events
        : events.filter((event) => matchesWorldline(event.worldlines, worldlineFilter)),
    [events, worldlineFilter],
  )
  /** 非主线事件节点右上角的色点（只有一条线时不抢眼） */
  const worldlineMarkByEvent = useMemo(() => {
    const byId = new Map(worldlines.map((line) => [line.id, line]))
    const marks = new Map<number, { color: string; label: string }>()
    for (const event of visibleEvents) {
      if (event.kind !== undefined) continue
      for (const id of event.worldlines ?? []) {
        if (id === 'main') continue
        const line = byId.get(id)
        if (line !== undefined) {
          marks.set(event.id, { color: line.color, label: line.name })
          break
        }
      }
    }
    return marks
  }, [visibleEvents, worldlines])

  // 当前筛选的世界线被删掉后回「全部」，避免时间线突然空掉且找不到原因
  useEffect(() => {
    if (worldlineFilter !== 'all' && !worldlines.some((line) => line.id === worldlineFilter)) {
      setWorldlineFilter('all')
    }
  }, [worldlineFilter, worldlines])

  // 筛选到具体某条线时，行聚焦失效（否则剩下那一行也会被降透明）
  useEffect(() => {
    if (focusedWorldlineId === null) return
    if (worldlineFilter !== 'all' || !worldlines.some((line) => line.id === focusedWorldlineId)) {
      setFocusedWorldlineId(null)
    }
  }, [focusedWorldlineId, worldlineFilter, worldlines])

  const periodEditor = usePeriodEditor()
  const { periods } = periodEditor

  const scrollRef = useRef<HTMLDivElement>(null)
  /** 横向位置：DAG 模式会卸载滚动容器，切回来时用它恢复 */
  const scrollLeftRef = useRef(0)
  const restoreScrollRef = useRef(false)
  const containerWidth = useTimelineContainerWidth(scrollRef, visibleEvents)

  const toggleEditMode = useCallback(() => {
    setEditMode((prev) => !prev)
  }, [])
  const toggleWorldlineFocus = useCallback((id: string) => {
    setFocusedWorldlineId((previous) => (previous === id ? null : id))
  }, [])

  const handleDragEnd = useTimelineDrag(refresh)

  /**
   * 伪节点分发：出生节点打开角色、国家节点打开国家，其余是真事件。
   * 以前靠 id 负数判断出生；国家节点也负数，所以必须看 `kind`。
   */
  const eventById = useMemo(() => new Map(events.map((event) => [event.id, event])), [events])
  const handleSelect = useCallback(
    (id: number) => {
      const event = eventById.get(id)
      if (event?.kind === 'birth' && event.characterId !== undefined) {
        selectViewEntity('character', event.characterId, 'timeline')
        onSelectCharacter(event.characterId)
        return
      }
      if (event?.kind === 'country' && event.countryId !== undefined) {
        selectViewEntity('country', event.countryId, 'timeline')
        onSelectCountry?.(event.countryId)
        return
      }
      selectViewEntity('event', id, 'timeline')
      onSelectEvent(id)
    },
    [eventById, onSelectCharacter, onSelectCountry, onSelectEvent],
  )

  /** auto：有多条世界线就铺多行，单世界线默认进历史大事年表 */
  const chronicleMode =
    settings.timelineWorldlineMode === 'chronicle' ||
    (settings.timelineWorldlineMode === 'auto' && worldlines.length <= 1)
  const subwayMode = settings.timelineWorldlineMode === 'subway'
  const dagMode = settings.timelineWorldlineMode === 'dag'
  const radialMode = settings.timelineWorldlineMode === 'radial'
  const narrativeMode = settings.timelineWorldlineMode === 'narrative'
  const multiRequested =
    settings.timelineWorldlineMode === 'multi' ||
    (settings.timelineWorldlineMode === 'auto' && worldlines.length > 1)
  /** 行式布局（多线 / 地铁）都要额外留出 sticky 行标签的宽度 */
  const rowsRequested = multiRequested || subwayMode
  const layoutLeftPadding = rowsRequested ? LEFT_PADDING + WORLDLINE_LABEL_WIDTH : LEFT_PADDING
  const effectiveTrackBy: TimelineTrackDimension =
    trackByOverride ?? (worldlines.length > 1 ? 'worldline' : 'character')

  /**
   * 年表 / DAG / 径向 / 叙事模式没有横向滚动容器，切换回来时把滚回原处。
   * 筛选 / 缩放比 / 选中本来就是同一份组件状态，无需额外搬运。
   */
  useLayoutEffect(() => {
    if (chronicleMode || dagMode || radialMode || narrativeMode) {
      restoreScrollRef.current = true
      return
    }
    if (!restoreScrollRef.current) return
    restoreScrollRef.current = false
    const scroller = scrollRef.current
    if (!scroller) return
    const frame = requestAnimationFrame(() => {
      const max = Math.max(0, scroller.scrollWidth - scroller.clientWidth)
      scroller.scrollLeft = Math.min(scrollLeftRef.current, max)
    })
    return () => cancelAnimationFrame(frame)
  }, [chronicleMode, dagMode, radialMode, narrativeMode])

  const {
    filtered,
    yearRange,
    autoPxPerYear,
    pxPerYear,
    density,
    displayPxPerYear,
    nodes,
    buckets,
    yearTicks,
    totalWidth,
    navTargets,
    periodLanes,
    periodsHeight,
    axisY,
  } = useTimelineLayout({
    events: visibleEvents,
    filterMajor,
    periods,
    containerWidth,
    zoomRatio,
    leftPadding: layoutLeftPadding,
    periodsVisible: true,
  })
  /** 多线 / 地铁始终按行铺；聚合只影响单轴，不再把用户选中的行视图悄悄降级。 */
  const multiMode = multiRequested
  const subwayVisible = subwayMode
  const rowsMode = multiMode || subwayVisible
  const worldlineRows = useMemo(() => {
    if (!rowsMode || !yearRange) return { rows: [], totalHeight: 0 }
    return buildTrackRows({
      trackBy: effectiveTrackBy,
      worldlines,
      characters,
      tags,
      events: visibleEvents,
      yearRange,
      pxPerYear,
      leftPadding: layoutLeftPadding,
      top: axisY + 12,
    })
  }, [rowsMode, yearRange, effectiveTrackBy, worldlines, characters, tags, visibleEvents, pxPerYear, layoutLeftPadding, axisY])

  const {
    isFirstEvent,
    isLastEvent,
    navigateToEvent,
    handleZoomChange,
    handleZoomCommit,
    fitToContent,
  } = useTimelineViewport({
    scrollRef,
    containerWidth,
    zoomRatio,
    setZoomRatio,
    yearRange,
    autoPxPerYear,
    displayPxPerYear,
    totalWidth,
    navTargets,
    hasEvents: visibleEvents.length > 0,
    minZoomRatio: longSpanEnabled ? 0.1 : 1,
  })

  const isFiltering = characterFilter !== 'all' || countryFilter !== 'all' || filterMajor || worldlineFilter !== 'all'
  const freeformMode = chronicleMode || radialMode || narrativeMode
  const canDrag = editMode && !isMobile && density === 'year' && !rowsMode && !freeformMode && !dagMode
  const showNav = !isMobile && navTargets.length > 1 && !dagMode && !freeformMode
  const showZoom = !isMobile && visibleEvents.length > 0 && !dagMode && !freeformMode
  const inAggregation = density !== 'year'
  const hasContent = density === 'year' ? nodes.items.length > 0 : (buckets && (buckets.buckets.length > 0 || buckets.spanning.length > 0))

  const colorChoices = [
    { label: '墨色', value: 'var(--oc-ink)' },
    { label: '松绿', value: 'var(--oc-accent-1)' },
    { label: '海蓝', value: 'var(--oc-accent-2)' },
    { label: '琥珀', value: 'var(--oc-accent-3)' },
    { label: '绛红', value: 'var(--oc-accent-4)' },
    { label: '藤紫', value: 'var(--oc-accent-5)' },
    { label: '青灰', value: 'var(--oc-accent-6)' },
  ]

  const handleEventContextMenu = useCallback((event: ReactMouseEvent, eventId: number) => {
    setContextMenu({
      kind: 'event',
      at: { x: event.clientX, y: event.clientY },
      eventId,
    })
  }, [])

  const handlePaneContextMenu = useCallback(
    (event: ReactMouseEvent) => {
      event.preventDefault()
      const scroller = scrollRef.current
      if (!scroller || !yearRange) return
      const rect = scroller.getBoundingClientRect()
      const contentX = event.clientX - rect.left + scroller.scrollLeft
      const yearFrac =
        yearRange.rangeStart + (contentX - layoutLeftPadding) / Math.max(1, displayPxPerYear)
      setContextMenu({
        kind: 'pane',
        at: { x: event.clientX, y: event.clientY },
        time: dateAtYearFraction(yearFrac, displayPxPerYear),
      })
    },
    [yearRange, layoutLeftPadding, displayPxPerYear],
  )

  const contextMenuItems = useMemo<PointMenuItem[]>(() => {
    if (!contextMenu) return []
    if (contextMenu.kind === 'pane') {
      return [
        {
          label: contextMenu.time ? `新建事件 · ${contextMenu.time}` : '新建事件',
          onSelect: () => onCreateEvent?.(contextMenu.time || undefined),
        },
        { separator: true },
        { label: '适应窗口', onSelect: fitToContent },
      ]
    }

    const event = eventById.get(contextMenu.eventId)
    if (!event) return []
    const isReal = event.kind === undefined
    const currentLines = event.worldlines ?? []

    return [
      { label: '打开 / 编辑', onSelect: () => handleSelect(event.id), disabled: !isReal },
      {
        label: '复制事件',
        disabled: !isReal,
        onSelect: () => {
          createEvent({
            ...newEventData(event.time),
            title: `${event.title} 副本`,
            endTime: event.endTime,
            summary: event.summary,
            isMajor: event.isMajor,
            characters: event.characters,
            countries: event.countries,
            relations: event.relations,
            worldlines: event.worldlines,
            color: event.color,
          })
            .then((id) => {
              refresh()
              onSelectEvent(id)
              toast.success('已复制事件')
            })
            .catch(() => toast.error('复制事件失败'))
        },
      },
      { separator: true },
      {
        label: '改世界线',
        disabled: !isReal,
        submenu: [
          {
            label: '主线',
            checked: currentLines.length === 0 || currentLines.includes('main'),
            onSelect: () => {
              updateEvent(event.id, { worldlines: [] })
                .then(refresh)
                .catch(() => toast.error('改世界线失败'))
            },
          },
          ...worldlines
            .filter((line) => line.id !== 'main')
            .map((line) => ({
              label: line.name,
              checked: currentLines.includes(line.id),
              onSelect: () => {
                updateEvent(event.id, { worldlines: [line.id] })
                  .then(refresh)
                  .catch(() => toast.error('改世界线失败'))
              },
            })),
        ],
      },
      {
        label: '改颜色',
        disabled: !isReal,
        submenu: [
          ...colorChoices.map((choice) => ({
            label: choice.label,
            checked: event.color === choice.value,
            onSelect: () => {
              updateEvent(event.id, { color: choice.value })
                .then(() => {
                  refresh()
                  toast.success('已更新事件颜色')
                })
                .catch(() => toast.error('改颜色失败'))
            },
          })),
          { separator: true },
          {
            label: '默认色',
            checked: !event.color,
            onSelect: () => {
              updateEvent(event.id, { color: '' })
                .then(() => {
                  refresh()
                  toast.success('已恢复默认色')
                })
                .catch(() => toast.error('改颜色失败'))
            },
          },
        ],
      },
    ]
  }, [contextMenu, eventById, onCreateEvent, fitToContent, handleSelect, refresh, onSelectEvent, worldlines])

  /**
   * 事件之间的关系线（`docs/时间线.md` §4）：只画**当前视图里都看得见**的一对；
   * 目标被筛掉就不画，免得线指向空气。正交折线：水平 → 垂直 → 水平。
   */
  const connections = useMemo(() => {
    if (density !== 'year' || rowsMode || freeformMode) return [] as { id: string; d: string; relation: string; labelX: number; labelY: number; fromId: number; toId: number }[]
    const byId = new Map(nodes.items.map((item) => [item.event.id, item]))
    const seen = new Set<string>()
    const out: { id: string; d: string; relation: string; labelX: number; labelY: number; fromId: number; toId: number }[] = []
    for (const item of nodes.items) {
      if (item.event.kind !== undefined) continue
      for (const rel of item.event.relations ?? []) {
        const target = byId.get(rel.targetId)
        if (!target || target.event.kind !== undefined || target.event.id === item.event.id) continue
        const pair = item.event.id < target.event.id
          ? `${item.event.id}-${target.event.id}`
          : `${target.event.id}-${item.event.id}`
        if (seen.has(pair)) continue
        seen.add(pair)
        const sy = axisY + 24 + item.lane * LANE_HEIGHT + 16
        const ty = axisY + 24 + target.lane * LANE_HEIGHT + 16
        const forward = target.x >= item.x
        const sx = forward ? item.x + Math.max(item.width, 24) : item.x
        const tx = forward ? target.x : target.x + Math.max(target.width, 24)
        const midX = (sx + tx) / 2
        out.push({
          id: pair,
          d: `M ${sx} ${sy} H ${midX} V ${ty} H ${tx}`,
          relation: rel.relation,
          labelX: midX,
          labelY: (sy + ty) / 2,
          fromId: item.event.id,
          toId: target.event.id,
        })
      }
    }
    return out
  }, [density, nodes.items, axisY, rowsMode, freeformMode])

  const activeConnection = hoveredConnection
    ? connections.find((connection) => connection.id === hoveredConnection) ?? null
    : null

  /** 选中事件后，与它相连的线换墨色并露出关系名；悬停的那条优先叠上去。 */
  const labeledConnections = useMemo(() => {
    const out = new Map<string, (typeof connections)[number]>()
    if (selectedEventId !== null) {
      for (const connection of connections) {
        if (connection.fromId === selectedEventId || connection.toId === selectedEventId) {
          out.set(connection.id, connection)
        }
      }
    }
    if (activeConnection) out.set(activeConnection.id, activeConnection)
    return [...out.values()]
  }, [connections, selectedEventId, activeConnection])

  /** 点参与条：选中事件，把事件块横向滚进视野（不打开编辑器） */
  const focusEvent = useCallback(
    (id: number) => {
      setSelectedEventId(id)
      selectViewEntity('event', id, 'timeline')
      const item = nodes.items.find((entry) => entry.event.id === id)
      const scroller = scrollRef.current
      if (!item || !scroller) return
      const left = item.x - (scroller.clientWidth - Math.max(item.width, 80)) / 2
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      scroller.scrollTo({ left: Math.max(0, left), behavior: reduced ? 'auto' : 'smooth' })
    },
    [nodes.items],
  )

  /** 从引用中心 / 实体编辑器回到时间线时，接着当前会话的选择继续定位。 */
  useEffect(() => {
    if (viewSelection?.kind !== 'event' || viewSelection.origin === 'timeline') return
    if (viewSelection.id === selectedEventId) return
    const task = window.setTimeout(() => focusEvent(viewSelection.id), 0)
    return () => window.clearTimeout(task)
  }, [viewSelection, selectedEventId, focusEvent])

  /**
   * 参与者轨道（`docs/时间线.md` §3）：从事件的 `characters[]` / `countries[]` 算，
   * 不引入“主参与”字段。没有参与者的真事件进「未归属」兜底，宁可丑也不能丢事件。
   */
  const trackRows = useMemo<ParticipantTrackRow[]>(() => {
    if (!showTracks || density !== 'year' || freeformMode) return []
    const items = nodes.items.filter((item) => item.event.kind === undefined)
    const charNames = new Map<number, string>()
    for (const character of characters) {
      if (character.id !== undefined) charNames.set(character.id, character.name)
    }
    const countryNames = new Map<number, string>()
    for (const country of countries) {
      if (country.id !== undefined) countryNames.set(country.id, country.name)
    }

    const charBuckets = new Map<number, ParticipantTrackRow['items']>()
    const countryBuckets = new Map<number, ParticipantTrackRow['items']>()
    const unassigned: ParticipantTrackRow['items'] = []

    for (const item of items) {
      const entry = { event: item.event, x: item.x, width: item.width }
      const charIds = (item.event.characters ?? []).filter((id) => charNames.has(id))
      const countryIds = (item.event.countries ?? []).filter((id) => countryNames.has(id))
      if (charIds.length === 0 && countryIds.length === 0) unassigned.push(entry)
      for (const id of charIds) {
        const list = charBuckets.get(id)
        if (list) list.push(entry)
        else charBuckets.set(id, [entry])
      }
      for (const id of countryIds) {
        const list = countryBuckets.get(id)
        if (list) list.push(entry)
        else countryBuckets.set(id, [entry])
      }
    }

    const rows: ParticipantTrackRow[] = []
    const characterRows: ParticipantTrackRow[] = []
    for (const [id, name] of charNames) {
      const bucket = charBuckets.get(id)
      if (bucket && bucket.length > 0) {
        characterRows.push({ key: `char-${id}`, label: name, kind: 'character', items: bucket })
      }
    }
    if (characterRows.length > 8 && !showAllCharacterTracks) {
      rows.push({
        key: 'chars-more',
        label: `角色（${characterRows.length}）`,
        kind: 'more',
        items: [],
        expanded: false,
      })
    } else {
      rows.push(...characterRows)
      if (characterRows.length > 8) {
        rows.push({ key: 'chars-more', label: '收起角色', kind: 'more', items: [], expanded: true })
      }
    }
    for (const [id, name] of countryNames) {
      const bucket = countryBuckets.get(id)
      if (bucket && bucket.length > 0) rows.push({ key: `country-${id}`, label: name, kind: 'country', items: bucket })
    }
    if (unassigned.length > 0) {
      rows.push({ key: 'unassigned', label: '未归属', kind: 'unassigned', items: unassigned })
    }
    return rows
  }, [density, showTracks, freeformMode, nodes.items, characters, countries, showAllCharacterTracks])

  /** 详模式第二行：时间 · 参与者名字（最多三个，多了显示「等」）。 */
  const participantsByEvent = useMemo(
    () =>
      buildParticipantLabelsByEvent(
        visibleEvents,
        characters,
        countries,
      ),
    [visibleEvents, characters, countries],
  )

  const maxLane = nodes.items.reduce((max, item) => Math.max(max, item.lane), -1)
  const eventBottom = subwayVisible
    ? axisY + 12 + worldlineRows.rows.length * SUBWAY_ROW_HEIGHT
    : multiMode
      ? axisY + 12 + worldlineRows.totalHeight
      : axisY + 24 + (maxLane + 1) * LANE_HEIGHT
  const tracksTop = eventBottom + 12
  const tracksHeight = trackRows.length * TRACK_ROW_HEIGHT
  const canvasHeight = Math.max(300, eventBottom + (trackRows.length > 0 ? 12 + tracksHeight : 0) + 32)
  const canvasWidth = totalWidth

  // 工具栏 props 只写一次：各渲染分支共用同一份，避免多处重复
  const axisMode: TimelineAxisMode = chronicleMode
    ? 'chronicle'
    : narrativeMode
    ? 'narrative'
    : radialMode
    ? 'radial'
    : dagMode
      ? 'dag'
      : subwayMode
        ? 'subway'
        : multiRequested
          ? 'multi'
          : 'single'
  const toolbarProps = {
    filterMajor,
    setFilterMajor,
    longSpanEnabled,
    onToggleLongSpan: () => updateSetting('timelineLongSpan', !longSpanEnabled),
    editMode,
    onToggleEdit: toggleEditMode,
    // 简 / 详与参与者轨道是**这张图自己的显示档位**，放在工具栏里，不占全局「视图」菜单
    detail,
    onDetailChange: (value: 'simple' | 'detailed') => updateSetting('timelineDetail', value),
    showTracks,
    onToggleTracks: () => updateSetting('timelineShowTracks', !showTracks),
    zoomRatio,
    minZoomPercent: longSpanEnabled ? 10 : 100,
    onZoomChange: (value: number) => handleZoomChange(value),
    onZoomCommit: (value: number) => handleZoomCommit(value),
    onZoomPreset: (span: TimelineZoomPreset) => {
      if (span === 'work') {
        fitToContent()
        return
      }
      if (!yearRange || autoPxPerYear <= 0) return
      const usable = Math.max(240, containerWidth - layoutLeftPadding - 40)
      const percent = presetZoomPercent({ preset: span, usableWidth: usable, autoPxPerYear })
      if (percent !== null) handleZoomCommit(percent)
      if (scrollRef.current) scrollRef.current.scrollLeft = 0
    },
    characterFilter,
    onCharacterFilterChange: setCharacterFilter,
    characterOptions,
    countryFilter,
    onCountryFilterChange: setCountryFilter,
    countryOptions,
    worldlineFilter,
    onWorldlineFilterChange: setWorldlineFilter,
    worldlineOptions,
    axisMode,
    onAxisModeChange: (value: TimelineAxisMode) =>
      updateSetting('timelineWorldlineMode', value),
    onManageWorldlines: () => setManagerOpen(true),
    onAddPeriod: periodEditor.openNewPeriodDialog,
    onExport: () => openExportCenter({ tab: 'timeline' }),
  }

  /** 空态/全被筛掉时的工具栏：导航与缩放都不展示 */
  const emptyToolbar = (
    <TimelineToolbar
      {...toolbarProps}
      showNav={false}
      onPrev={() => {}}
      onNext={() => {}}
      isFirst={true}
      isLast={true}
      showZoom={false}
    />
  )

  // 加载态不闪：200ms 内什么都不画，超过才显示「加载中…」
  const showLoading = useDelayedFlag(loading)
  if (loading) {
    return showLoading ? (
      <div className="flex h-full items-center justify-center">
        <span className="text-ui text-ink-faint">加载中…</span>
      </div>
    ) : null
  }

  if (error) {
    return (
      <div className="flex h-full items-center justify-center">
        <span className="text-body leading-5 text-error">{error}</span>
      </div>
    )
  }

  /**
   * 一条事件都没有 —— 但要分清「库里真的没有」和「被筛选筛没了」。
   *
   * 角色 / 国家的筛选是**在服务端查询时就带上**的，所以筛空时 `events` 本身就是空数组，
   * 以前直接落到 EmptyTimeline 的「暂无事件，请先创建事件后查看时间线」——
   * 用户明明有事件，只是筛掉了，却被告知去新建一条。
   */
  if (events.length === 0) {
    return (
      <div className="flex h-full flex-col">
        {emptyToolbar}
        <div className="max-md:h-10 flex-shrink-0" />
        {isFiltering ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3">
            <p className="text-body leading-5 text-ink-muted">没有符合筛选条件的事件</p>
            <button
              type="button"
              className="text-caption text-ink-faint underline-offset-2 transition-colors hover:text-ink hover:underline"
              onClick={() => {
                setCharacterFilter('all')
                setCountryFilter('all')
                setWorldlineFilter('all')
                setFilterMajor(false)
              }}
            >
              清除筛选
            </button>
          </div>
        ) : (
          <EmptyTimeline />
        )}
        <WorldlineManagerDialog open={managerOpen} onOpenChange={setManagerOpen} />
      </div>
    )
  }

  if (filtered.length === 0 && events.length > 0) {
    return (
      <div className="flex h-full flex-col">
        {emptyToolbar}
      <div className="max-md:h-10 flex-shrink-0" />
        <div className="flex flex-1 items-center justify-center">
          <p className="text-body leading-5 text-ink-muted">
            {isFiltering ? '暂无符合筛选条件的事件' : '暂无事件，请先创建事件后查看时间线'}
          </p>
        </div>
        <WorldlineManagerDialog open={managerOpen} onOpenChange={setManagerOpen} />
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full">
      <TimelineToolbar
        {...toolbarProps}
        showNav={showNav}
        onPrev={() => navigateToEvent('prev')}
        onNext={() => navigateToEvent('next')}
        isFirst={isFirstEvent}
        isLast={isLastEvent}
        showZoom={showZoom}
        onFitContent={showZoom ? fitToContent : undefined}
      />
      <div className="max-md:h-10 flex-shrink-0" />

      {chronicleMode ? (
        <ChronicleView
          events={filtered}
          characters={characters}
          worldlines={worldlines}
          tags={tags}
          novelEntries={novelEntries}
          detail={detail}
          selectedEventId={selectedEventId}
          participantsByEvent={participantsByEvent}
          worldlineMarkByEvent={worldlineMarkByEvent}
          onSelect={(id) => {
            setSelectedEventId(id)
            const target = eventById.get(id)
            if (target?.kind === undefined) selectViewEntity('event', id, 'timeline')
          }}
          onOpenEvent={handleSelect}
          onOpenChapter={onSelectChapter}
          onCreateEvent={onCreateEvent}
          onContextMenu={handleEventContextMenu}
        />
      ) : narrativeMode ? (
        <NarrativeBeatView
          events={visibleEvents}
          selectedEventId={selectedEventId}
          onSelect={setSelectedEventId}
          onOpenEvent={handleSelect}
          onChanged={refresh}
        />
      ) : radialMode ? (
        <RadialTimelineView
          events={visibleEvents}
          worldlines={worldlines}
          selectedEventId={selectedEventId}
          onSelect={setSelectedEventId}
          onOpenEvent={handleSelect}
        />
      ) : dagMode ? (
        <WorldlineDag
          events={visibleEvents}
          worldlines={worldlines}
          selectedEventId={selectedEventId}
          onSelectEvent={setSelectedEventId}
          onOpenEvent={handleSelect}
          onClearSelection={() => {
            setSelectedEventId(null)
            clearViewSelection('timeline')
          }}
        />
      ) : (
      <div className="relative flex flex-1 min-h-0 flex-col">
      {rowsMode ? (
        <div className="flex items-center gap-2 border-b border-line bg-paper-alt px-6 py-1.5 text-micro text-ink-muted">
          <span className="text-ink-faint">分轨维度</span>
          {(
            [
              ['character', '按角色'],
              ['worldline', '按世界线'],
              ['tag', '按标签'],
            ] as const
          ).map(([dim, label]) => (
            <button
              key={dim}
              type="button"
              onClick={() => setTrackByOverride(dim)}
              className={`rounded-item px-2 py-0.5 transition-colors ${
                effectiveTrackBy === dim
                  ? 'bg-ink text-paper'
                  : 'text-ink-muted hover:bg-[var(--oc-hover)] hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
          {effectiveTrackBy === 'worldline' && worldlines.length <= 1 ? (
            <span className="ml-1 text-ink-faint">当前只有主线；切到「按角色」或「按标签」可立刻展开多轨</span>
          ) : null}
        </div>
      ) : null}
      <div className="relative flex-1 min-h-0">
      <div
        ref={scrollRef}
        className="h-full overflow-x-auto"
        style={{ touchAction: 'pan-x' }}
        onScroll={(event) => {
          scrollLeftRef.current = event.currentTarget.scrollLeft
        }}
      >
        <div
          className="relative min-h-full"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedEventId(null)
              clearViewSelection('timeline')
            }
          }}
          onContextMenu={handlePaneContextMenu}
          style={{
            width: canvasWidth > 0 ? canvasWidth : '100%',
            minHeight: canvasHeight,
          }}
          >
          {/* Period bars */}
          {periodLanes.rows.length > 0 && yearRange ? (
            <div className="absolute left-0 right-0" style={{ top: 4, height: periodsHeight }}>
              {periodLanes.rows.map(({ period, row }) => {
                const startYear = parseYear(period.startTime)
                const endYear = parseYear(period.endTime)
                if (startYear === null || endYear === null) return null
                const left = LEFT_PADDING + (startYear - yearRange.rangeStart) * displayPxPerYear
                const right = LEFT_PADDING + (endYear - yearRange.rangeStart) * displayPxPerYear
                const w = Math.max(right - left, 4)
                if (density !== 'year' && w < 40) return null
                const palette = PERIOD_COLORS.find((c) => c.value === period.color)
                const custom = palette ? null : normalizeHexColor(period.color)
                const hex = palette?.hex ?? custom ?? PERIOD_COLORS[0].hex
                const hexDark = palette?.hexDark ?? custom ?? hex
                return (
                  <PeriodBar
                    key={period.id}
                    period={period}
                    left={left}
                    width={w}
                    hex={hex}
                    hexDark={hexDark}
                    row={row}
                    isMobile={isMobile}
                    onEdit={() => periodEditor.openEditPeriodDialog(period)}
                    onDelete={() => periodEditor.setDeleteTarget(period)}
                    onLongPress={() => periodEditor.openPeriodActionSheet(period)}
                  />
                )
              })}
            </div>
          ) : null}

          {/* Time axis line */}
          <div
            className="absolute left-0 right-0"
            style={{ top: axisY, height: 1, background: 'var(--color-line)' }}
          />

          {/* Year ticks */}
          {hasContent &&
            yearTicks.map((tick) => (
              <div
                key={`${tick.year}-${tick.x}`}
                style={{ position: 'absolute', left: tick.x, top: 0, bottom: 0, pointerEvents: 'none' }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: axisY - YEAR_TICK_HEIGHT,
                    width: 1,
                    height: YEAR_TICK_HEIGHT,
                    background: 'var(--color-line)',
                  }}
                />
                <span
                  className="absolute text-caption leading-4 text-ink-muted whitespace-nowrap"
                  style={{
                    left: 4,
                    top: axisY - YEAR_TICK_HEIGHT - 18,
                  }}
                >
                  {tick.label ?? (tick.year > 0 ? `${Math.floor(tick.year)}年` : `前${Math.abs(Math.floor(tick.year))}年`)}
                </span>
              </div>
            ))}

          {/* 事件之间：只在两端都可见时画一条正交线；关系名只在悬停这条线时出现 */}
          {connections.length > 0 ? (
            <svg
              className="pointer-events-none absolute left-0 top-0"
              width={totalWidth > 0 ? totalWidth : '100%'}
              height={canvasHeight}
              aria-hidden
            >
              {connections.map((connection) => {
                const selected =
                  selectedEventId !== null &&
                  (connection.fromId === selectedEventId || connection.toId === selectedEventId)
                return (
                  <g key={connection.id}>
                    <path
                      d={connection.d}
                      fill="none"
                      stroke={selected ? 'var(--color-ink)' : 'var(--color-line-hover)'}
                      strokeWidth={1}
                    >
                      <title>{connection.relation}</title>
                    </path>
                    {/* 透明加粗命中区：线本身只有 1px，直接悬停太难 */}
                    <path
                      d={connection.d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={12}
                      style={{ pointerEvents: 'stroke' }}
                      onMouseEnter={() => setHoveredConnection(connection.id)}
                      onMouseLeave={() => setHoveredConnection(null)}
                    />
                  </g>
                )
              })}
            </svg>
          ) : null}

          {labeledConnections.map((connection) => (
            <div
              key={connection.id}
              className="pointer-events-none absolute z-20 whitespace-nowrap rounded-item border border-line bg-paper px-1.5 py-0.5 text-micro text-ink-muted"
              style={{
                left: connection.labelX,
                top: connection.labelY,
                transform: 'translate(-50%, calc(-100% - 4px))',
              }}
            >
              {connection.relation}
            </div>
          ))}

          {/* 多线数轴：每条世界线一行，共享同一套年份坐标 */}
          {multiMode && yearRange ? (
            <WorldlineSwimlanes
              rows={worldlineRows.rows}
              totalWidth={totalWidth}
              height={canvasHeight}
              yearRange={yearRange}
              pxPerYear={pxPerYear}
              leftPadding={layoutLeftPadding}
              selectedEventId={selectedEventId}
              focusedWorldlineId={focusedWorldlineId}
              detail={detail}
              participantsByEvent={participantsByEvent}
              onSelect={handleSelect}
              onToggleFocus={toggleWorldlineFocus}
              onContextMenu={handleEventContextMenu}
            />
          ) : null}

          {/* 地铁图：每条世界线一条轨道，共享事件为换乘站 */}
          {subwayVisible && yearRange ? (
            <WorldlineSubway
              rows={worldlineRows.rows}
              totalWidth={totalWidth}
              top={axisY + 12}
              yearRange={yearRange}
              pxPerYear={pxPerYear}
              leftPadding={layoutLeftPadding}
              selectedEventId={selectedEventId}
              focusedWorldlineId={focusedWorldlineId}
              onSelect={handleSelect}
              onToggleFocus={toggleWorldlineFocus}
              onContextMenu={handleEventContextMenu}
            />
          ) : null}

          {/* Individual event nodes (year view only) */}
          {!rowsMode && density === 'year' ? (
            canDrag ? (
              <DndContext
                onDragEnd={(e) => {
                  void handleDragEnd(e, pxPerYear)
                }}
                modifiers={[restrictToHorizontalAxis]}
              >
                {nodes.items.map((item) => {
                  const mark = worldlineMarkByEvent.get(item.event.id)
                  return item.event.kind !== undefined ? (
                    <StaticNode
                      key={item.event.id}
                      event={item.event}
                      x={item.x}
                      y={axisY + 24 + item.lane * LANE_HEIGHT}
                      width={item.width}
                      onSelect={handleSelect}
                      worldlineColor={mark?.color}
                      worldlineLabel={mark?.label}
                      onContextMenu={handleEventContextMenu}
                    />
                  ) : (
                    <DraggableNode
                      key={item.event.id}
                      event={item.event}
                      x={item.x}
                      y={axisY + 24 + item.lane * LANE_HEIGHT}
                      width={item.width}
                      onSelect={handleSelect}
                      detail={detail}
                      participants={participantsByEvent.get(item.event.id)}
                      selected={selectedEventId === item.event.id}
                      worldlineColor={mark?.color}
                      worldlineLabel={mark?.label}
                    />
                  )
                })}
              </DndContext>
            ) : (
              nodes.items.map((item) => {
                const mark = worldlineMarkByEvent.get(item.event.id)
                return (
                  <StaticNode
                    key={item.event.id}
                    event={item.event}
                    x={item.x}
                    y={axisY + 24 + item.lane * LANE_HEIGHT}
                    width={item.width}
                    onSelect={handleSelect}
                    detail={detail}
                    participants={participantsByEvent.get(item.event.id)}
                    selected={selectedEventId === item.event.id}
                    worldlineColor={mark?.color}
                    worldlineLabel={mark?.label}
                    onContextMenu={handleEventContextMenu}
                  />
                )
              })
            )
          ) : null}

          {/* Time buckets (aggregation mode) */}
          {!rowsMode && inAggregation && buckets ? (() => {
            const { buckets: bucketList, spanning } = buckets
            const spanningOffset = spanning.length > 0
              ? (Math.max(...spanning.map(s => s.lane)) + 1) * LANE_HEIGHT
              : 0
            return (
              <>
                {spanning.map((s) => (
                  <StaticNode
                    key={s.event.id}
                    event={s.event}
                    x={s.x}
                    y={axisY + 24 + s.lane * LANE_HEIGHT}
                    width={s.width}
                    onSelect={handleSelect}
                    onContextMenu={handleEventContextMenu}
                  />
                ))}
                <BucketView
                  buckets={bucketList}
                  onSelectEvent={handleSelect}
                  axisY={axisY}
                  spanningOffset={spanningOffset}
                />
              </>
            )
          })() : null}

          {/* 参与者轨道：与主轴共用 x 坐标，点条打开事件 */}
          {!isMobile && density === 'year' && trackRows.length > 0 ? (
            <ParticipantTracks
              rows={trackRows}
              top={tracksTop}
              onSelect={focusEvent}
              onOpen={handleSelect}
              selectedEventId={selectedEventId}
              onToggleMore={() => setShowAllCharacterTracks((previous) => !previous)}
            />
          ) : null}

          {/* Mode indicator */}
          {editMode && !isMobile && inAggregation && hasContent ? (
            <div
              className="absolute right-2 flex items-center gap-1 text-caption leading-4 text-ink-faint"
              style={{ top: 8 }}
            >
              <Lock size={12} strokeWidth={2} />
              <span>聚合模式，拖拽已禁用</span>
            </div>
          ) : null}
          {rowsMode && editMode && !isMobile ? (
            <div
              className="absolute right-2 flex items-center gap-1 text-caption leading-4 text-ink-faint"
              style={{ top: 8 }}
            >
              <Lock size={12} strokeWidth={2} />
              <span>{subwayVisible ? '地铁模式' : '多线模式'}，拖拽已禁用</span>
            </div>
          ) : null}
          {rowsRequested && inAggregation && hasContent ? (
            <div
              className="absolute right-2 text-caption leading-4 text-ink-faint"
              style={{ top: editMode && !isMobile ? 28 : 8 }}
            >
              聚合视图按单轴显示
            </div>
          ) : null}

        </div>
      </div>
      {yearRange ? (
        <TimelineMiniMap
          scrollRef={scrollRef}
          canvasWidth={canvasWidth}
          events={visibleEvents}
          minYear={yearRange.minYear}
          maxYear={yearRange.maxYear}
        />
      ) : null}
      </div>
      </div>
      )}

      {/* Untimed events */}
      {!chronicleMode && !dagMode && !narrativeMode && nodes.withoutTime.length > 0 ? (
        <div className="shrink-0 border-t border-dashed border-line pl-4 pr-4 py-3 bg-paper md:static fixed bottom-[calc(60px+var(--safe-bottom))] left-0 right-0 z-10">
          <p className="mb-2 text-caption leading-4 text-ink-faint">未标注时间的事件</p>
          <div className="flex flex-wrap gap-2">
            {nodes.withoutTime.map((e) => (
              <button
                key={e.id}
                onClick={() => handleSelect(e.id)}
                className="touch-feedback flex items-center gap-1.5 px-2 py-1 text-caption text-ink-muted transition-colors hover:text-ink"
              >
                {e.isMajor ? (
                  <Circle
                    size={8}
                    fill="var(--color-error)"
                    className="shrink-0 text-error"
                  />
                ) : null}
                {e.title}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <PeriodDialog
        key={periodEditor.editingPeriod?.id ?? 'new'}
        open={periodEditor.periodDialogOpen}
        period={periodEditor.editingPeriod}
        onSave={periodEditor.handlePeriodSave}
        onClose={periodEditor.closePeriodDialog}
      />

      <AlertDialog open={periodEditor.deleteTarget !== null} onOpenChange={(open) => { if (!open) periodEditor.setDeleteTarget(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除时期</AlertDialogTitle>
            <AlertDialogDescription>
              确认删除「{periodEditor.deleteTarget?.name}」？此操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={periodEditor.handlePeriodDelete}>
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <MobileActionSheet
        open={periodEditor.actionSheet.open}
        onClose={() => periodEditor.setActionSheet((prev) => ({ ...prev, open: false }))}
        title={periodEditor.actionSheet.title}
        actions={periodEditor.actionSheet.actions}
      />

      <WorldlineManagerDialog open={managerOpen} onOpenChange={setManagerOpen} />

      {contextMenu ? (
        <PointMenu
          at={contextMenu.at}
          items={contextMenuItems}
          onClose={() => setContextMenu(null)}
          ariaLabel="时间线操作"
        />
      ) : null}

    </div>
  )
}

