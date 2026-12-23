'use client'

/**
 * 画布时间线的精调器 —— 用 vis-timeline（Apache-2.0 OR MIT）渲染。
 *
 * 为什么换掉自造轴：日期精度、缩放、多轨道、拖拽、区间条都是 vis-timeline
 * 已经做好的东西；自己画一套反而又空又难用。这里把三类数据放进同一张轴：
 *
 * 1. 事件（`useTimelineEvents`，含出生 / 国家伪节点）—— 事件泳道；
 * 2. 参与者（`events.characters`）—— 每个角色一条泳道，与事件节点联动；
 * 3. 画布绑定（章节 / 角色卡 / 事件卡 / 国家卡 / 词条卡 / 便签 / 视图）—— 按来源分泳道；
 * 4. 时期（`usePeriods`）—— 背景条。
 *
 * 事件与绑定的时间都可以直接拖；拖绑定写回边，拖事件写回事件时间。
 * 点事件 / 参与者只选中并在右侧显示详情，**双击**才打开编辑器 —— 和原时间线一致。
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  CalendarDays,
  Crosshair,
  ExternalLink,
  Minus,
  Plus,
  Rows3,
  Trash2,
  X,
} from 'lucide-react'
import { DataSet } from 'vis-data'
import { Timeline } from 'vis-timeline/standalone'
import type { DataGroup, DataItem, TimelineOptions } from 'vis-timeline'
import 'vis-timeline/styles/vis-timeline-graph2d.css'
import { useTimelineEvents } from '@/features/timeline/hooks/useTimelineEvents'
import type { TimelineEvent } from '@/features/timeline/types'
import { usePeriods } from '@/features/periods'
import { useCharacterList } from '@/features/characters'
import { RELATION_COLORS } from '@/lib/relation-colors'
import { ColorField } from '@/components/shared/ColorField'
import { CANVAS_LINE_COLORS } from '../line-colors'
import {
  ICON_BTN,
  INPUT_BOX,
  PAGE_TITLE,
  ROUND_CONTROL,
} from '@/lib/ui-tokens'
import {
  formatTimelineDate,
  parseTimelineDate,
  timelineDateLabel,
} from '../timeline-date'
import type { CanvasTimelineNode } from '../types'

export interface TimelineRow {
  edgeId: string
  nodeId: string
  title: string
  date: string
  endDate?: string
  color: string
  /** 来源节点类型：用于编辑器分组（章节 / 角色 / 事件卡 / 便签 / 视图） */
  kind: string
  /** 来源实体 id：用于「事件 → 绑定的画布卡片」联动 */
  entityId?: number
}

interface CanvasTimelineEditorProps {
  node: CanvasTimelineNode
  rows: TimelineRow[]
  onClose: () => void
  onChangeBinding: (edgeId: string, patch: { date?: string; endDate?: string | null; color?: string }) => void
  onChangeEventTime: (eventId: number, start: string, end: string) => void
  onRemoveBinding: (edgeId: string) => void
  onFocusNode: (nodeId: string) => void
  onOpenEvent: (eventId: number) => void
  /** 改这条时间线上某个事件标记点的颜色；undefined = 恢复默认 */
  onChangeEventColor: (key: string, color: string | undefined) => void
}

const BINDING_GROUP_LABELS: Record<string, string> = {
  chapter: '章节',
  character: '角色卡',
  event: '事件卡',
  country: '国家卡',
  world: '词条卡',
  note: '便签',
  view: '视图',
  card: '其他',
}

const TIMELINE_COLOR_OPTIONS = RELATION_COLORS.map((color) => ({
  name: color.name,
  value: `var(${color.token})`,
}))

function bindingOrder(kind: string): number {
  const index = Object.keys(BINDING_GROUP_LABELS).indexOf(kind)
  return 100 + (index < 0 ? 99 : index)
}

function groupRank(group: DataGroup): number {
  const id = String(group.id ?? '')
  if (id === 'events') return 0
  if (id.startsWith('person:')) return 10
  if (id.startsWith('bind:')) return bindingOrder(id.slice(5))
  return 999
}

/** vis-timeline 的 groupOrder 是**比较函数**（a - b），不是取序号的映射。 */
function groupOrder(a: DataGroup, b: DataGroup): number {
  return groupRank(a) - groupRank(b)
}

/** `kind:id`：出生 / 国家伪节点的 id 与真事件 id 会重号，必须带来源。 */
function eventKey(event: TimelineEvent): string {
  return `${event.kind ?? 'real'}:${event.id}`
}

/** 字符串日期 → JS Date（vis-timeline 用 Date；支持 1203 这类年份）。 */
function toDate(value: string | undefined): Date | null {
  const parts = parseTimelineDate(value ?? '')
  if (!parts) return null
  const date = new Date(0)
  date.setUTCHours(0, 0, 0, 0)
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day)
  return Number.isNaN(date.getTime()) ? null : date
}

function fromDate(value: Date): string {
  return formatTimelineDate(
    {
      year: value.getUTCFullYear(),
      month: value.getUTCMonth() + 1,
      day: value.getUTCDate(),
    },
    2,
  )
}

function contentNode(label: string, meta: string, color?: string): HTMLElement {
  const root = document.createElement('div')
  root.style.display = 'flex'
  root.style.alignItems = 'center'
  root.style.gap = '6px'
  root.style.minWidth = '0'
  root.style.padding = '1px 2px'
  if (color) {
    const dot = document.createElement('span')
    dot.style.width = '7px'
    dot.style.height = '7px'
    dot.style.borderRadius = '999px'
    dot.style.flexShrink = '0'
    dot.style.background = color
    root.append(dot)
  }
  const text = document.createElement('span')
  text.style.minWidth = '0'
  text.style.overflow = 'hidden'
  text.style.textOverflow = 'ellipsis'
  text.style.whiteSpace = 'nowrap'
  text.style.fontSize = '12px'
  text.textContent = label
  root.append(text)
  if (meta) {
    const sub = document.createElement('span')
    sub.style.flexShrink = '0'
    sub.style.fontSize = '10px'
    sub.style.opacity = '0.55'
    sub.textContent = meta
    root.append(sub)
  }
  return root
}

/** 所有可拖动 item 的日期范围；背景时期不参与，避免旧时期把窗口撑到几千年。 */
function itemDateRange(items: readonly DataItem[]): { min: Date; max: Date } | null {
  let min: Date | null = null
  let max: Date | null = null
  for (const item of items) {
    if (item.type === 'background') continue
    const start = item.start instanceof Date ? item.start : null
    const end = item.end instanceof Date ? item.end : start
    if (!start) continue
    if (!min || start < min) min = start
    if (end && (!max || end > max)) max = end
  }
  return min && max ? { min, max } : null
}

function padded(range: { min: Date; max: Date }): { start: Date; end: Date } {
  const span = Math.max(1, range.max.getTime() - range.min.getTime())
  const padding = Math.max(24 * 60 * 60 * 1000, span * 0.04)
  return {
    start: new Date(range.min.getTime() - padding),
    end: new Date(range.max.getTime() + padding),
  }
}

function ToolButton({
  onClick,
  title,
  children,
}: {
  onClick: () => void
  title: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={`${ROUND_CONTROL} inline-flex h-7 w-7 items-center justify-center border border-line text-ink-muted transition-colors hover:bg-[var(--oc-hover)] hover:text-ink`}
    >
      {children}
    </button>
  )
}

export function CanvasTimelineEditor({
  node,
  rows,
  onClose,
  onChangeBinding,
  onChangeEventTime,
  onRemoveBinding,
  onFocusNode,
  onOpenEvent,
  onChangeEventColor,
}: CanvasTimelineEditorProps) {
  const { events } = useTimelineEvents()
  const { periods } = usePeriods()
  const { characters } = useCharacterList()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const timelineRef = useRef<Timeline | null>(null)
  const itemsRef = useRef<DataSet<DataItem> | null>(null)
  const groupsRef = useRef<DataSet<DataGroup> | null>(null)
  const lastRangeRef = useRef('')
  const handlersRef = useRef({ onChangeBinding, onChangeEventTime, onOpenEvent })
  useEffect(() => {
    handlersRef.current = { onChangeBinding, onChangeEventTime, onOpenEvent }
  }, [onChangeBinding, onChangeEventTime, onOpenEvent])

  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const [selectedEventKey, setSelectedEventKey] = useState<string | null>(null)
  const [showEvents, setShowEvents] = useState(true)
  const [showBindings, setShowBindings] = useState(true)
  const [showParticipants, setShowParticipants] = useState(true)

  const startDate = node.data.startDate ?? String(node.data.startYear)
  const endDate = node.data.endDate ?? String(node.data.endYear)
  const selected = rows.find((row) => row.edgeId === selectedEdgeId) ?? null

  const characterNames = useMemo(
    () => new Map(characters.map((character) => [character.id, character.name])),
    [characters],
  )

  /** 真正参与事件的角色：只给这些角色开泳道，避免整库角色铺满屏幕。 */
  const participantCharacters = useMemo(() => {
    const ids = new Set<number>()
    for (const event of events) for (const id of event.characters ?? []) ids.add(id)
    if (ids.size === 0) return []
    return characters.filter((character) => ids.has(character.id))
  }, [events, characters])

  const eventByKey = useMemo(
    () => new Map(events.map((event) => [eventKey(event), event])),
    [events],
  )
  const selectedEvent = selectedEventKey ? eventByKey.get(selectedEventKey) ?? null : null
  const relatedRows = selectedEvent
    ? rows.filter(
        (row) =>
          row.kind === 'event' &&
          !selectedEvent.kind &&
          row.entityId === selectedEvent.id,
      )
    : []

  const data = useMemo(() => {
    const groups: DataGroup[] = []
    const items: DataItem[] = []
    if (showEvents) {
      groups.push({ id: 'events', content: '事件' })
      for (const event of events) {
        const start = toDate(event.time)
        if (!start) continue
        const end = event.endTime ? toDate(event.endTime) : null
        const pseudo = event.kind === 'birth' || event.kind === 'country'
        const markerColor =
          node.data.eventColors?.[eventKey(event)] ??
          (event.isMajor ? 'var(--oc-ink)' : 'var(--oc-accent-4)')
        items.push({
          id: `evt:${eventKey(event)}`,
          group: 'events',
          content: contentNode(
            event.title,
            pseudo ? (event.kind === 'birth' ? '生日' : event.countryField ?? '国家') : event.time,
            markerColor,
          ) as unknown as string,
          start,
          ...(end ? { end, type: 'range' as const } : { type: 'point' as const }),
          className: `woc-tl-event${event.isMajor ? ' is-major' : ''}${pseudo ? ' woc-tl-pseudo' : ''}`,
          title: event.summary || event.title,
          editable: !pseudo,
          selectable: true,
        })
      }
    }
    if (showParticipants && participantCharacters.length > 0) {
      const seen = new Set<string>()
      for (const character of participantCharacters) {
        groups.push({ id: `person:${character.id}`, content: character.name })
      }
      for (const event of events) {
        if (event.kind) continue
        const start = toDate(event.time)
        if (!start) continue
        const end = event.endTime ? toDate(event.endTime) : null
        const markerColor =
          node.data.eventColors?.[eventKey(event)] ??
          (event.isMajor ? 'var(--oc-ink)' : 'var(--oc-accent-4)')
        for (const characterId of event.characters ?? []) {
          if (!characterNames.has(characterId)) continue
          const id = `person:${characterId}:${eventKey(event)}`
          if (seen.has(id)) continue
          seen.add(id)
          items.push({
            id,
            group: `person:${characterId}`,
            content: contentNode(event.title, '', markerColor) as unknown as string,
            start,
            ...(end ? { end, type: 'range' as const } : { type: 'point' as const }),
            className: 'woc-tl-participant',
            title: `${characterNames.get(characterId)} · ${event.title}`,
            editable: false,
            selectable: true,
          })
        }
      }
    }
    if (showBindings) {
      const kinds = new Set(rows.map((row) => row.kind))
      for (const kind of Object.keys(BINDING_GROUP_LABELS)) {
        if (!kinds.has(kind)) continue
        groups.push({
          id: `bind:${kind}`,
          content: BINDING_GROUP_LABELS[kind],
        })
      }
      for (const row of rows) {
        const start = toDate(row.date)
        if (!start) continue
        const end = row.endDate ? toDate(row.endDate) : null
        items.push({
          id: `bind:${row.edgeId}`,
          group: `bind:${row.kind}`,
          content: contentNode(row.title, timelineDateLabel(row.date), row.color) as unknown as string,
          start,
          ...(end ? { end, type: 'range' as const } : { type: 'point' as const }),
          className: 'woc-tl-binding',
          style: `--woc-tl-color:${row.color};`,
          title: `${row.title} · ${timelineDateLabel(row.date)}`,
          editable: true,
          selectable: true,
        })
      }
    }
    for (const period of periods) {
      const start = toDate(period.startTime)
      const end = toDate(period.endTime)
      if (!start || !end) continue
      items.push({
        id: `period:${period.id}`,
        content: period.name,
        start,
        end,
        type: 'background',
        className: 'woc-tl-period',
        style: `--woc-tl-period:${period.color};`,
        editable: false,
        selectable: false,
      })
    }
    return { groups, items }
  }, [events, periods, rows, showBindings, showEvents, showParticipants, participantCharacters, characterNames, node.data.eventColors])

  // 建一次 timeline；后续数据变化只更新 DataSet，不重建（保留缩放 / 滚动 / 选中）
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const items = new DataSet<DataItem>(data.items)
    const groups = new DataSet<DataGroup>(data.groups)
    const initialStart = toDate(startDate)
    const initialEnd = toDate(endDate)
    const range = itemDateRange(items.get())
    const fallback = range ? padded(range) : null
    const nodeValid = initialStart !== null && initialEnd !== null && initialStart < initialEnd
    // 旧板的 0–100 年范围里一个条目都没有：这时以实际条目为准，别让用户对着空轴
    const nodeContainsItems =
      nodeValid &&
      (!range || (initialStart! <= range.max && initialEnd! >= range.min))
    const windowStart = nodeValid && nodeContainsItems ? initialStart! : fallback?.start ?? (nodeValid ? initialStart! : undefined)
    const windowEnd = nodeValid && nodeContainsItems ? initialEnd! : fallback?.end ?? (nodeValid ? initialEnd! : undefined)
    const options: TimelineOptions = {
      // 构造时就给窗口：否则 vis 先按默认的几百年按日画网格，会报「grid lines limited」
      ...(windowStart && windowEnd ? { start: windowStart, end: windowEnd } : {}),
      stack: true,
      stackSubgroups: true,
      editable: { add: false, remove: false, updateTime: true, updateGroup: false },
      selectable: true,
      multiselect: false,
      zoomable: true,
      moveable: true,
      showCurrentTime: false,
      orientation: { axis: 'top', item: 'top' },
      margin: { item: { horizontal: 8, vertical: 4 }, axis: 8 },
      groupHeightMode: 'fixed',
      groupOrder: groupOrder,
      timeAxis: { scale: 'day', step: 1 },
      // 拖动吸附到「日」：这是写作时间线，不玩小时
      snap: (date: Date) => {
        const snapped = new Date(date)
        snapped.setUTCHours(0, 0, 0, 0)
        return snapped
      },
      format: {
        minorLabels: {
          day: 'D日',
          month: 'M月',
          year: 'YYYY年',
        },
        majorLabels: {
          day: 'YYYY年M月',
          month: 'YYYY年',
          year: 'YYYY年',
        },
      },
    }
    const timeline = new Timeline(container, items, groups, options)
    timelineRef.current = timeline
    itemsRef.current = items
    groupsRef.current = groups

    if (nodeValid && nodeContainsItems) {
      lastRangeRef.current = `${startDate}|${endDate}`
    } else if (fallback) {
      lastRangeRef.current = ''
    } else if (nodeValid) {
      lastRangeRef.current = `${startDate}|${endDate}`
    } else {
      timeline.fit({ animation: false })
    }

    timeline.on('select', (props: { items?: Array<string | number> }) => {
      const id = String(props.items?.[0] ?? '')
      if (id.startsWith('bind:')) {
        setSelectedEdgeId(id.slice(5))
        setSelectedEventKey(null)
      } else if (id.startsWith('evt:')) {
        setSelectedEventKey(id.slice(4))
        setSelectedEdgeId(null)
      } else if (id.startsWith('person:')) {
        const parts = id.split(':')
        setSelectedEventKey(parts.slice(2).join(':'))
        setSelectedEdgeId(null)
      } else {
        setSelectedEdgeId(null)
        setSelectedEventKey(null)
      }
    })
    timeline.on('doubleClick', (props: { item?: string | number }) => {
      const id = String(props.item ?? '')
      if (id.startsWith('evt:')) {
        const key = id.slice(4)
        const separator = key.indexOf(':')
        if (key.slice(0, separator) === 'real') {
          handlersRef.current.onOpenEvent(Number(key.slice(separator + 1)))
        }
        return
      }
      if (id.startsWith('person:')) {
        const parts = id.split(':')
        if (parts[2] === 'real') handlersRef.current.onOpenEvent(Number(parts.slice(3).join(':')))
        return
      }
      if (id.startsWith('bind:')) {
        const row = rows.find((item) => item.edgeId === id.slice(5))
        if (row) onFocusNode(row.nodeId)
      }
    })
    timeline.on('timechanged', (props: { item?: string | number; start?: Date; end?: Date }) => {
      const id = String(props.item ?? '')
      if (!props.start) return
      const start = fromDate(props.start)
      const end = props.end ? fromDate(props.end) : ''
      if (id.startsWith('bind:')) {
        handlersRef.current.onChangeBinding(id.slice(5), { date: start, endDate: end === '' ? null : end })
      } else if (id.startsWith('evt:')) {
        const key = id.slice(4)
        const separator = key.indexOf(':')
        if (key.slice(0, separator) === 'real') {
          handlersRef.current.onChangeEventTime(Number(key.slice(separator + 1)), start, end)
        }
      }
    })

    return () => {
      timeline.destroy()
      timelineRef.current = null
      itemsRef.current = null
      groupsRef.current = null
    }
    // 只在挂载时建一次；数据由下面的 effect 更新
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const timeline = timelineRef.current
    const items = itemsRef.current
    const groups = groupsRef.current
    if (!timeline || !items || !groups) return

    // 增量同步：clear + add 会让选中和滚动位置每拖一次就丢
    const nextIds = new Set(data.items.map((item) => String(item.id)))
    const currentIds = items.getIds().map(String)
    const removed = currentIds.filter((id) => !nextIds.has(id))
    if (removed.length > 0) items.remove(removed)
    const existing = new Set(currentIds)
    const added = data.items.filter((item) => !existing.has(String(item.id)))
    if (added.length > 0) items.add(added)
    const updated = data.items.filter((item) => existing.has(String(item.id)))
    if (updated.length > 0) items.update(updated)

    const nextGroupIds = new Set(data.groups.map((group) => String(group.id)))
    const currentGroupIds = groups.getIds().map(String)
    const removedGroups = currentGroupIds.filter((id) => !nextGroupIds.has(id))
    if (removedGroups.length > 0) groups.remove(removedGroups)
    const existingGroups = new Set(currentGroupIds)
    const addedGroups = data.groups.filter((group) => !existingGroups.has(String(group.id)))
    if (addedGroups.length > 0) groups.add(addedGroups)
    const updatedGroups = data.groups.filter((group) => existingGroups.has(String(group.id)))
    if (updatedGroups.length > 0) groups.update(updatedGroups)

    const nextRange = `${startDate}|${endDate}`
    if (nextRange !== lastRangeRef.current) {
      const start = toDate(startDate)
      const end = toDate(endDate)
      if (start && end && start < end) {
        timeline.setWindow(start, end, { animation: false })
        lastRangeRef.current = nextRange
      }
    }
    timeline.redraw()
  }, [data, startDate, endDate])

  const content = (
    <div className="woc-timeline-editor pointer-events-auto fixed inset-0 z-50 flex flex-col bg-paper pt-[var(--oc-titlebar-h)]">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line px-4">
        <button type="button" onClick={onClose} className={`${ICON_BTN} w-auto gap-1 px-1.5`} aria-label="返回">
          <ArrowLeft size={16} strokeWidth={2} />
          <span className="text-ui max-md:hidden">返回画布</span>
        </button>
        <h1 className={`${PAGE_TITLE} truncate`}>时间线</h1>
        <span className="text-caption text-ink-faint">
          {timelineDateLabel(startDate)} — {timelineDateLabel(endDate)} · {rows.length} 个绑定 · {events.length} 个事件
        </span>
        <button type="button" className={`${ROUND_CONTROL} ml-auto h-8 border border-line px-3 text-caption text-ink hover:bg-[var(--oc-hover)]`} onClick={onClose}>
          完成
        </button>
      </header>

      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-line px-3">
        <ToolButton title="放大" onClick={() => timelineRef.current?.zoomIn(0.35)}>
          <Plus size={14} strokeWidth={2} />
        </ToolButton>
        <ToolButton title="缩小" onClick={() => timelineRef.current?.zoomOut(0.35)}>
          <Minus size={14} strokeWidth={2} />
        </ToolButton>
        <ToolButton title="适应全部" onClick={() => timelineRef.current?.fit({ animation: false })}>
          <Rows3 size={14} strokeWidth={2} />
        </ToolButton>
        <span className="mx-1 h-4 w-px bg-line" />
        <ToolButton title="按日刻度" onClick={() => timelineRef.current?.setOptions({ timeAxis: { scale: 'day', step: 1 } })}>
          <CalendarDays size={14} strokeWidth={2} />
        </ToolButton>
        <span className="mx-1 h-4 w-px bg-line" />
        <button
          type="button"
          aria-pressed={showEvents}
          onClick={() => setShowEvents((current) => !current)}
          className={`${ROUND_CONTROL} h-7 border px-2 text-caption transition-colors ${
            showEvents ? 'border-ink text-ink' : 'border-line text-ink-faint hover:text-ink'
          }`}
        >
          事件
        </button>
        <button
          type="button"
          aria-pressed={showParticipants}
          onClick={() => setShowParticipants((current) => !current)}
          className={`${ROUND_CONTROL} h-7 border px-2 text-caption transition-colors ${
            showParticipants ? 'border-ink text-ink' : 'border-line text-ink-faint hover:text-ink'
          }`}
        >
          参与者
        </button>
        <button
          type="button"
          aria-pressed={showBindings}
          onClick={() => setShowBindings((current) => !current)}
          className={`${ROUND_CONTROL} h-7 border px-2 text-caption transition-colors ${
            showBindings ? 'border-ink text-ink' : 'border-line text-ink-faint hover:text-ink'
          }`}
        >
          画布绑定
        </button>
        <span className="ml-auto text-micro text-ink-faint">拖动改日期；双击事件打开编辑器；双击绑定定位卡片</span>
      </div>

      <div className="flex min-h-0 flex-1">
        <div ref={containerRef} className="min-w-0 flex-1" />
        {selected ? (
          <aside className="flex w-72 shrink-0 flex-col gap-2 overflow-y-auto border-l border-line p-3">
            <div className="flex items-center justify-between border-b border-line pb-1">
              <span className="text-ui font-medium text-ink">绑定</span>
              <button
                type="button"
                className={`${ROUND_CONTROL} h-6 w-6 text-ink-faint hover:bg-[var(--oc-hover)] hover:text-ink`}
                onClick={() => setSelectedEdgeId(null)}
                aria-label="关闭"
              >
                <X size={12} strokeWidth={2} className="mx-auto" />
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: selected.color }} />
              <span className="min-w-0 flex-1 truncate text-caption text-ink">{selected.title}</span>
              <span className="shrink-0 text-micro text-ink-faint">
                {BINDING_GROUP_LABELS[selected.kind] ?? '其他'}
              </span>
            </div>
            <label className="flex flex-col gap-1 text-micro text-ink-muted">
              <span>日期</span>
              <input
                className={INPUT_BOX}
                value={selected.date}
                placeholder="YYYY-MM-DD"
                onChange={(event) => {
                  const date = event.target.value.trim()
                  if (parseTimelineDate(date) === null) return
                  onChangeBinding(selected.edgeId, { date })
                }}
              />
            </label>
            <label className="flex flex-col gap-1 text-micro text-ink-muted">
              <span>结束日期（可空）</span>
              <input
                className={INPUT_BOX}
                value={selected.endDate ?? ''}
                placeholder="YYYY-MM-DD"
                onChange={(event) => {
                  const endDate = event.target.value.trim()
                  onChangeBinding(selected.edgeId, { endDate: endDate === '' ? null : endDate })
                }}
              />
            </label>
            <ColorField
              label="颜色"
              value={selected.color}
              options={TIMELINE_COLOR_OPTIONS}
              onChange={(color) => {
                if (color) onChangeBinding(selected.edgeId, { color })
              }}
            />
            <div className="flex items-center gap-1">
              <button
                type="button"
                className={`${ROUND_CONTROL} inline-flex h-7 items-center gap-1 border border-line px-2 text-caption text-ink hover:bg-[var(--oc-hover)]`}
                onClick={() => onFocusNode(selected.nodeId)}
              >
                <Crosshair size={12} strokeWidth={2} />
                定位卡片
              </button>
              <button
                type="button"
                className={`${ROUND_CONTROL} inline-flex h-7 items-center gap-1 border border-line px-2 text-caption text-ink-muted hover:bg-[var(--oc-hover)] hover:text-error`}
                onClick={() => {
                  onRemoveBinding(selected.edgeId)
                  setSelectedEdgeId(null)
                }}
              >
                <Trash2 size={12} strokeWidth={2} />
                解绑
              </button>
            </div>
            <p className="text-micro text-ink-faint">
              同一张卡可以有多条绑定；同一天的多条会自动分泳道。
            </p>
          </aside>
        ) : selectedEvent ? (
          <aside className="flex w-72 shrink-0 flex-col gap-2 overflow-y-auto border-l border-line p-3">
            <div className="flex items-center justify-between border-b border-line pb-1">
              <span className="text-ui font-medium text-ink">
                {selectedEvent.kind === 'birth'
                  ? '角色生日'
                  : selectedEvent.kind === 'country'
                    ? selectedEvent.countryField ?? '国家时间'
                    : '事件'}
              </span>
              <button
                type="button"
                className={`${ROUND_CONTROL} h-6 w-6 text-ink-faint hover:bg-[var(--oc-hover)] hover:text-ink`}
                onClick={() => setSelectedEventKey(null)}
                aria-label="关闭"
              >
                <X size={12} strokeWidth={2} className="mx-auto" />
              </button>
            </div>
            <p className="text-ui leading-5 text-ink">{selectedEvent.title}</p>
            <p className="text-caption tabular-nums text-ink-muted">
              {timelineDateLabel(selectedEvent.time)}
              {selectedEvent.endTime ? ` — ${timelineDateLabel(selectedEvent.endTime)}` : ''}
            </p>
            {selectedEvent.summary ? (
              <p className="max-h-40 overflow-y-auto whitespace-pre-wrap text-caption leading-5 text-ink-muted">
                {selectedEvent.summary}
              </p>
            ) : null}
            {(selectedEvent.characters ?? []).length > 0 ? (
              <div className="flex flex-col gap-1 border-t border-line pt-2">
                <span className="text-micro text-ink-faint">参与者</span>
                <div className="flex flex-wrap gap-1">
                  {(selectedEvent.characters ?? []).map((id) => (
                    <span
                      key={id}
                      className="rounded-item border border-line px-1 text-micro text-ink-muted"
                    >
                      {characterNames.get(id) ?? `角色 #${id}`}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
            <ColorField
              label="标记颜色"
              value={node.data.eventColors?.[selectedEventKey ?? '']}
              options={CANVAS_LINE_COLORS}
              onChange={(color) => {
                if (selectedEventKey) onChangeEventColor(selectedEventKey, color)
              }}
              allowClear
            />
            {relatedRows.length > 0 ? (
              <div className="flex flex-col gap-1 border-t border-line pt-2">
                <span className="text-micro text-ink-faint">绑定的画布卡片</span>
                {relatedRows.map((row) => (
                  <button
                    key={row.edgeId}
                    type="button"
                    className={`${ROUND_CONTROL} inline-flex h-7 w-full items-center gap-1 border border-line px-2 text-left text-caption text-ink hover:bg-[var(--oc-hover)]`}
                    onClick={() => onFocusNode(row.nodeId)}
                  >
                    <Crosshair size={12} strokeWidth={2} />
                    <span className="min-w-0 flex-1 truncate">{row.title}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {selectedEvent.kind ? (
              <p className="text-micro text-ink-faint">
                这是由角色生日 / 国家时间字段合成的节点，不能直接拖动；去对应编辑器改原始字段。
              </p>
            ) : (
              <button
                type="button"
                className={`${ROUND_CONTROL} mt-auto inline-flex h-8 items-center justify-center gap-1 border border-line px-2 text-caption text-ink hover:bg-[var(--oc-hover)]`}
                onClick={() => onOpenEvent(selectedEvent.id)}
              >
                <ExternalLink size={12} strokeWidth={2} />
                打开事件编辑器
              </button>
            )}
          </aside>
        ) : null}
      </div>
    </div>
  )

  const overlayRoot = typeof document === 'undefined' ? null : document.getElementById('overlay-root')
  return overlayRoot ? createPortal(content, overlayRoot) : content
}
