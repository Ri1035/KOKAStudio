/**
 * 多线数轴的纯几何层：世界线 → 行 → 行内事件坐标与泳道。
 *
 * 与单轴共用同一套年份比例尺：所有行共享 x，时间才可比。
 * 同一事件属于几条线就在几行各出现一次；行内防重叠复用 `assignLanes`。
 */
import { accentColorOf } from '@/lib/entity-accent'
import { matchesWorldline, type Worldline } from '@/features/worldlines/types'
import { EVENT_CARD_MIN_WIDTH, LANE_HEIGHT, minBarWidth } from './constants'
import type { ComputedEvent, TimelineEvent, TimelineTrackDimension } from './types'
import { assignLanes, parseYearFraction } from './utils'

/** 左侧 sticky 行标签占的宽度（多线模式的额外左内边距） */
export const WORLDLINE_LABEL_WIDTH = 112

const ROW_LINE_OFFSET = 16
const ROW_NODE_GAP = 12
const ROW_BOTTOM_PADDING = 16

export interface WorldlineRow {
  worldline: Worldline
  /** 已按 x 排序并分配 lane */
  items: ComputedEvent[]
  laneCount: number
  /** 行顶（绝对 y） */
  top: number
  /** 本行轴线 y */
  lineY: number
  /** 本行节点起始 y */
  nodeTop: number
  height: number
}

export interface BuildWorldlineRowsInput {
  worldlines: readonly Worldline[]
  events: readonly TimelineEvent[]
  yearRange: { rangeStart: number; totalYears: number }
  pxPerYear: number
  leftPadding: number
  /** 第一行的顶部（通常是共享时间轴下方） */
  top: number
}

export function buildWorldlineRows({
  worldlines,
  events,
  yearRange,
  pxPerYear,
  leftPadding,
  top,
}: BuildWorldlineRowsInput): { rows: WorldlineRow[]; totalHeight: number } {
  const ordered = [...worldlines].sort((a, b) => a.order - b.order)
  const rows: WorldlineRow[] = []
  let cursor = top

  for (const worldline of ordered) {
    const items: ComputedEvent[] = []
    for (const event of events) {
      if (!event.time) continue
      if (!matchesWorldline(event.worldlines, worldline.id)) continue
      const startYear = parseYearFraction(event.time) ?? 0
      const x = leftPadding + (startYear - yearRange.rangeStart) * pxPerYear
      const endYear = event.endTime ? (parseYearFraction(event.endTime) ?? startYear) : startYear
      const endX = leftPadding + (endYear - yearRange.rangeStart) * pxPerYear
      // 点事件没有可视时长，卡片按内容撑开；若按 8px 算 lane 会重叠。
      const width = event.endTime
        ? Math.max(endX - x, minBarWidth)
        : EVENT_CARD_MIN_WIDTH
      items.push({ event, x, width, lane: 0 })
    }
    items.sort((a, b) => a.x - b.x)
    const assigned = assignLanes(items)
    const laneCount = Math.max(
      1,
      assigned.reduce((max, item) => Math.max(max, item.lane), -1) + 1,
    )
    const lineY = cursor + ROW_LINE_OFFSET
    const nodeTop = lineY + ROW_NODE_GAP
    const height = ROW_LINE_OFFSET + ROW_NODE_GAP + laneCount * LANE_HEIGHT + ROW_BOTTOM_PADDING
    rows.push({
      worldline,
      items: assigned,
      laneCount,
      top: cursor,
      lineY,
      nodeTop,
      height,
    })
    cursor += height
  }

  return { rows, totalHeight: cursor - top }
}

export interface WorldlineMergeLink {
  source: WorldlineRow
  target: WorldlineRow
  /** 汇合事件在源行 / 目标行的 x */
  x: number
  color: string
  label: string
}

/**
 * 汇合连线：源线在 `mergeEventId`（缺省取源线最后一个事件）处汇入目标线。
 * 只给 x 与两端行，页面 / 导出各自把行映射到 `lineY` 或 `trackY`。
 */
export function buildWorldlineMergeLinks(
  rows: readonly WorldlineRow[],
  leftPadding: number,
): WorldlineMergeLink[] {
  const byId = new Map(rows.map((row) => [row.worldline.id, row]))
  const links: WorldlineMergeLink[] = []

  for (const row of rows) {
    const line = row.worldline
    if (line.mergeIntoId === undefined) continue
    const target = byId.get(line.mergeIntoId)
    if (!target) continue

    let x: number | undefined
    if (line.mergeEventId !== undefined) {
      for (const candidate of rows) {
        const hit = candidate.items.find((item) => item.event.id === line.mergeEventId)
        if (hit) {
          x = hit.x
          break
        }
      }
    }
    if (x === undefined) x = row.items[row.items.length - 1]?.x
    if (x === undefined) x = target.items[0]?.x
    if (x === undefined) x = leftPadding

    links.push({
      source: row,
      target,
      x,
      color: line.color,
      label: `汇入 ${target.worldline.name}`,
    })
  }

  return links
}

/** 地铁图固定行高：读的是「哪条线经过哪些站」，不按 lane 撑高 */
export const SUBWAY_ROW_HEIGHT = 96
/** 轨道在行内的 y 偏移 */
export const SUBWAY_TRACK_OFFSET = 44
/** 同一年的多个事件在低缩放下会叠成一个点，相邻站至少留这么多像素 */
const MIN_STATION_GAP = 18
/** 站名之间的最小间距；小于它就只留圆点 */
const MIN_LABEL_GAP = 56

export interface SubwayStation {
  eventId: number
  title: string
  time: string
  x: number
  rowIndex: number
  showLabel: boolean
}

export interface SubwayGeometry {
  /** 事件 → 调整后的站点 x（各行共用，换乘竖线才能保持垂直） */
  stationX: Map<number, number>
  stations: SubwayStation[]
  /** 同一事件出现在多条线时的站点集合（每组画一条换乘竖线） */
  transfers: SubwayStation[][]
}

/**
 * 地铁图几何：页面（`WorldlineSubway`）与 PNG 导出共用。
 *
 * 地铁是示意图：同年事件按全局最小站距错开，各行共用同一份 x；
 * 站名按行内最小间距显示，同一事件只标一次。
 */
export function buildSubwayGeometry(
  rows: readonly WorldlineRow[],
  totalWidth: number,
  leftPadding: number,
): SubwayGeometry {
  // 同一事件在各行的基础 x 相同（同一个时间）；先按事件去重
  const baseX = new Map<number, number>()
  for (const row of rows) {
    for (const item of row.items) {
      if (!baseX.has(item.event.id)) baseX.set(item.event.id, item.x)
    }
  }
  const stationX = new Map<number, number>()
  let previousX = Number.NEGATIVE_INFINITY
  for (const [id, x] of [...baseX.entries()].sort((a, b) => a[1] - b[1])) {
    const next = Number.isFinite(previousX) ? Math.max(x, previousX + MIN_STATION_GAP) : x
    stationX.set(id, next)
    previousX = next
  }
  // 站距可能把末尾几站推出画布：整体左移，站距保持不变
  let maxX = Number.NEGATIVE_INFINITY
  for (const x of stationX.values()) maxX = Math.max(maxX, x)
  const overflow = Math.max(0, maxX - (totalWidth - 8))
  if (overflow > 0) {
    for (const [id, x] of stationX) {
      stationX.set(id, Math.max(leftPadding, x - overflow))
    }
  }

  const stations: SubwayStation[] = []
  const byEvent = new Map<number, SubwayStation[]>()
  const lastLabelX = new Map<number, number>()

  rows.forEach((row, rowIndex) => {
    const sorted = [...row.items].sort((a, b) => a.x - b.x)
    let lastX = Number.NEGATIVE_INFINITY
    for (const item of sorted) {
      const x = stationX.get(item.event.id) ?? item.x
      const showLabel = x - lastX >= MIN_LABEL_GAP
      if (showLabel) lastX = x
      const station: SubwayStation = {
        eventId: item.event.id,
        title: item.event.title,
        time: item.event.time,
        x,
        rowIndex,
        showLabel: showLabel && !lastLabelX.has(item.event.id),
      }
      stations.push(station)
      const list = byEvent.get(item.event.id)
      if (list) list.push(station)
      else byEvent.set(item.event.id, [station])
      if (!lastLabelX.has(item.event.id)) lastLabelX.set(item.event.id, x)
    }
  })

  return {
    stationX,
    stations,
    transfers: [...byEvent.values()].filter((list) => list.length > 1),
  }
}

export interface TrackCharacterRef {
  id: number
  name: string
  isMajor?: boolean
}

export interface TrackTagRef {
  id: number
  name: string
}

/**
 * 按「世界线 / 角色 / 标签」生成同形的行式轨道几何。
 *
 * 单世界线轻小说切到「多线 / 地铁」时，按角色或标签分轨即可直接看到
 * 多人物并行推进，且同一场戏的多个参与者在地铁图里自动连出换乘竖线。
 */
export function buildTrackRows({
  trackBy,
  worldlines,
  characters = [],
  tags = [],
  events,
  yearRange,
  pxPerYear,
  leftPadding,
  top,
}: BuildWorldlineRowsInput & {
  trackBy: TimelineTrackDimension
  characters?: readonly TrackCharacterRef[]
  tags?: readonly TrackTagRef[]
}): { rows: WorldlineRow[]; totalHeight: number } {
  if (trackBy === 'worldline') {
    return buildWorldlineRows({ worldlines, events, yearRange, pxPerYear, leftPadding, top })
  }

  const timed = events.filter((event) => Boolean(event.time))
  const makeRow = (
    virtualLine: Worldline,
    matched: TimelineEvent[],
    cursor: number,
  ): { row: WorldlineRow; nextCursor: number } => {
    const items: ComputedEvent[] = matched.map((event) => {
      const startYear = parseYearFraction(event.time) ?? 0
      const x = leftPadding + (startYear - yearRange.rangeStart) * pxPerYear
      const endYear = event.endTime ? (parseYearFraction(event.endTime) ?? startYear) : startYear
      const endX = leftPadding + (endYear - yearRange.rangeStart) * pxPerYear
      const width = event.endTime ? Math.max(endX - x, minBarWidth) : EVENT_CARD_MIN_WIDTH
      return { event, x, width, lane: 0 }
    })
    items.sort((a, b) => a.x - b.x)
    const assigned = assignLanes(items)
    const laneCount = Math.max(
      1,
      assigned.reduce((max, item) => Math.max(max, item.lane), -1) + 1,
    )
    const lineY = cursor + ROW_LINE_OFFSET
    const nodeTop = lineY + ROW_NODE_GAP
    const height = ROW_LINE_OFFSET + ROW_NODE_GAP + laneCount * LANE_HEIGHT + ROW_BOTTOM_PADDING
    return {
      row: {
        worldline: virtualLine,
        items: assigned,
        laneCount,
        top: cursor,
        lineY,
        nodeTop,
        height,
      },
      nextCursor: cursor + height,
    }
  }

  const rows: WorldlineRow[] = []
  let cursor = top

  if (trackBy === 'character') {
    const counts = new Map<number, number>()
    for (const event of timed) {
      for (const cid of event.characters ?? []) {
        counts.set(cid, (counts.get(cid) ?? 0) + 1)
      }
      if (event.kind === 'birth' && event.characterId !== undefined) {
        counts.set(event.characterId, (counts.get(event.characterId) ?? 0) + 1)
      }
    }
    const activeChars = characters
      .filter((c) => (counts.get(c.id) ?? 0) > 0)
      .sort((a, b) => {
        if (Boolean(a.isMajor) !== Boolean(b.isMajor)) return a.isMajor ? -1 : 1
        return (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0)
      })
      .slice(0, 12)

    const coveredIds = new Set<number>()
    activeChars.forEach((char, idx) => {
      const matched = timed.filter(
        (e) =>
          (e.characters ?? []).includes(char.id) ||
          (e.kind === 'birth' && e.characterId === char.id),
      )
      for (const e of matched) coveredIds.add(e.id)
      const built = makeRow(
        {
          id: `char:${char.id}`,
          name: char.name,
          kind: idx === 0 ? 'main' : 'parallel',
          parentId: null,
          color: accentColorOf(char.name),
          direction: 'forward',
          order: idx,
        },
        matched,
        cursor,
      )
      rows.push(built.row)
      cursor = built.nextCursor
    })

    const unassigned = timed.filter((e) => !coveredIds.has(e.id))
    if (unassigned.length > 0 || rows.length === 0) {
      const built = makeRow(
        {
          id: 'char:other',
          name: rows.length === 0 ? '全部事件' : '未指派角色',
          kind: rows.length === 0 ? 'main' : 'parallel',
          parentId: null,
          color: 'var(--oc-ink-muted)',
          direction: 'forward',
          order: rows.length,
        },
        unassigned.length > 0 ? unassigned : timed,
        cursor,
      )
      rows.push(built.row)
      cursor = built.nextCursor
    }
    return { rows, totalHeight: cursor - top }
  }

  // trackBy === 'tag'
  const tagCounts = new Map<number, number>()
  for (const event of timed) {
    for (const tid of event.tags ?? []) {
      tagCounts.set(tid, (tagCounts.get(tid) ?? 0) + 1)
    }
  }
  const activeTags = tags
    .filter((t) => (tagCounts.get(t.id) ?? 0) > 0)
    .sort((a, b) => (tagCounts.get(b.id) ?? 0) - (tagCounts.get(a.id) ?? 0))
    .slice(0, 12)

  const coveredTagEvents = new Set<number>()
  activeTags.forEach((tag, idx) => {
    const matched = timed.filter((e) => (e.tags ?? []).includes(tag.id))
    for (const e of matched) coveredTagEvents.add(e.id)
    const built = makeRow(
      {
        id: `tag:${tag.id}`,
        name: tag.name,
        kind: idx === 0 ? 'main' : 'parallel',
        parentId: null,
        color: accentColorOf(tag.name),
        direction: 'forward',
        order: idx,
      },
      matched,
      cursor,
    )
    rows.push(built.row)
    cursor = built.nextCursor
  })

  const untagged = timed.filter((e) => !coveredTagEvents.has(e.id))
  if (untagged.length > 0 || rows.length === 0) {
    const built = makeRow(
      {
        id: 'tag:other',
        name: rows.length === 0 ? '全部事件' : '未标标签',
        kind: rows.length === 0 ? 'main' : 'parallel',
        parentId: null,
        color: 'var(--oc-ink-muted)',
        direction: 'forward',
        order: rows.length,
      },
      untagged.length > 0 ? untagged : timed,
      cursor,
    )
    rows.push(built.row)
    cursor = built.nextCursor
  }

  return { rows, totalHeight: cursor - top }
}
