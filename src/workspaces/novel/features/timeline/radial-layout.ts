import {
  eventWorldlineIds,
  MAIN_WORLDLINE,
  type Worldline,
} from '@/features/worldlines/types'
import { parseTime } from '@/lib/time-field'
import { compareTimelineEvents } from './time-order'
import type { TimelineEvent } from './types'

/** 径向轮的几何常量；页面用 760×760 坐标系，导出用更大的方形内容区。 */
export const RADIAL_EDGE_PADDING = 92
export const RADIAL_MIN_INNER_RADIUS = 54
export const RADIAL_MAX_INNER_RADIUS = 88
export const RADIAL_DOT_RADIUS = 4
export const RADIAL_MAJOR_DOT_RADIUS = 6
export const RADIAL_SAME_ANGLE_JITTER = 7

export interface RadialEventItem {
  event: TimelineEvent
  x: number
  y: number
  angle: number
  radius: number
  ringIndex: number
  hostLineId: string
  color: string
  isMajor: boolean
}

export interface RadialRing {
  worldline: Worldline
  index: number
  radius: number
}

export interface RadialYearTick {
  year: number
  angle: number
  x: number
  y: number
  labelX: number
  labelY: number
}

export interface RadialLayout {
  items: RadialEventItem[]
  rings: RadialRing[]
  ticks: RadialYearTick[]
  width: number
  height: number
  centerX: number
  centerY: number
  innerRadius: number
  outerRadius: number
  yearStart: number
  yearEnd: number
}

interface RadialInput {
  events: readonly TimelineEvent[]
  worldlines: readonly Worldline[]
  width: number
  height: number
}

interface EventPosition {
  value: number
}

/** 年 + 月/12 + 日/365；缺月日按年初，非法时间返回 null。 */
function eventPosition(time: string): EventPosition | null {
  if (!time) return null
  const parsed = parseTime(time)
  const year = Number(parsed.year)
  if (!Number.isFinite(year)) return null
  const month = Number(parsed.month)
  const day = Number(parsed.day)
  const monthPart = Number.isFinite(month) && month >= 1 && month <= 12 ? (month - 1) / 12 : 0
  const dayPart = Number.isFinite(day) && day >= 1 && day <= 31 ? (day - 1) / 365 : 0
  return { value: year + monthPart + dayPart }
}

function yearTickStep(span: number): number {
  if (span <= 24) return 1
  if (span <= 50) return 2
  if (span <= 100) return 5
  if (span <= 200) return 10
  return Math.ceil(span / 24)
}

/**
 * 径向时间轮：角度是时间，半径是世界线层级。
 *
 * 这是纯展示几何：不写回事件 / 世界线，不引入因果边。页面与 PNG 导出共用同一份结果。
 */
export function buildRadialLayout({ events, worldlines, width, height }: RadialInput): RadialLayout {
  const timed = events
    .map((event) => ({ event, position: eventPosition(event.time) }))
    .filter((row): row is { event: TimelineEvent; position: EventPosition } => row.position !== null)
    .sort((a, b) => compareTimelineEvents(a.event, b.event))

  const lines = (worldlines.length > 0 ? [...worldlines] : [MAIN_WORLDLINE]).sort(
    (a, b) => a.order - b.order,
  )
  const centerX = width / 2
  const centerY = height / 2
  const outerRadius = Math.max(
    RADIAL_MIN_INNER_RADIUS,
    Math.min(width, height) / 2 - RADIAL_EDGE_PADDING,
  )
  const innerRadius =
    lines.length === 1
      ? Math.min(RADIAL_MAX_INNER_RADIUS, outerRadius * 0.7)
      : Math.max(
          RADIAL_MIN_INNER_RADIUS,
          Math.min(RADIAL_MAX_INNER_RADIUS, outerRadius * 0.34),
        )
  const ringGap = lines.length <= 1 ? 0 : (outerRadius - innerRadius) / (lines.length - 1)

  const rings: RadialRing[] = lines.map((worldline, index) => ({
    worldline,
    index,
    radius: innerRadius + ringGap * index,
  }))
  const ringById = new Map(rings.map((ring) => [ring.worldline.id, ring]))

  const yearStart =
    timed.length === 0 ? 0 : Math.floor(Math.min(...timed.map((row) => row.position.value)))
  const yearEnd =
    timed.length === 0 ? 0 : Math.floor(Math.max(...timed.map((row) => row.position.value)))
  const span = Math.max(1, yearEnd - yearStart + 1)

  const angleCounts = new Map<string, number>()
  const items: RadialEventItem[] = []
  for (const { event, position } of timed) {
    const hostLineId = pickHostLine(event.worldlines, ringById)
    const ring = ringById.get(hostLineId) ?? rings[0]
    const progress = Math.max(0, Math.min(1, (position.value - yearStart) / span))
    const angle = -Math.PI / 2 + progress * Math.PI * 2
    const bucketKey = `${hostLineId}:${angle.toFixed(4)}`
    const seen = angleCounts.get(bucketKey) ?? 0
    angleCounts.set(bucketKey, seen + 1)
    const jitter =
      seen === 0
        ? 0
        : (seen % 2 === 1 ? 1 : -1) * Math.ceil(seen / 2) * RADIAL_SAME_ANGLE_JITTER
    const radius = ring.radius + jitter

    items.push({
      event,
      x: centerX + Math.cos(angle) * radius,
      y: centerY + Math.sin(angle) * radius,
      angle,
      radius,
      ringIndex: ring.index,
      hostLineId,
      color: ring.worldline.color,
      isMajor: event.isMajor,
    })
  }

  const ticks: RadialYearTick[] = []
  const step = yearTickStep(span)
  const tickRadius = outerRadius + 24
  for (let year = yearStart; year <= yearEnd && timed.length > 0; year += step) {
    const progress = (year - yearStart) / span
    const angle = -Math.PI / 2 + progress * Math.PI * 2
    ticks.push({
      year,
      angle,
      x: centerX + Math.cos(angle) * (outerRadius + 10),
      y: centerY + Math.sin(angle) * (outerRadius + 10),
      labelX: centerX + Math.cos(angle) * tickRadius,
      labelY: centerY + Math.sin(angle) * tickRadius,
    })
  }

  return {
    items,
    rings,
    ticks,
    width,
    height,
    centerX,
    centerY,
    innerRadius,
    outerRadius,
    yearStart,
    yearEnd,
  }
}

/** 事件若同时属于主线和副线，落在层级最深的副线环上；只画一次。 */
function pickHostLine(
  eventWorldlines: string[] | undefined,
  ringById: ReadonlyMap<string, RadialRing>,
): string {
  const ids = eventWorldlineIds(eventWorldlines).filter((id) => ringById.has(id))
  if (ids.length === 0) return MAIN_WORLDLINE.id
  return ids.reduce((deepest, id) => {
    const current = ringById.get(id)
    const previous = ringById.get(deepest)
    return current !== undefined && previous !== undefined && current.index > previous.index
      ? id
      : deepest
  }, ids[0])
}
