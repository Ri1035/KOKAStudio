import { EDGE_KINDS, type CanvasEdgeData, type CanvasIndexNode, type CanvasTimeBadge, type CanvasTimelineNode } from './types'
import {
  formatTimelineDate,
  parseTimelineDate,
  timelineDateAtT,
  timelineDateLabel,
  timelineDayIndex,
  timelineTFromDate,
} from './timeline-date'

/** 刻度数：0..N，共 N+1 个可连接点。 */
export const TIMELINE_TICKS = 20

export function timelineHandleId(tick: number): string {
  return `t${tick}`
}

/** 连接点 id → 轴内位置（0–1）；不是时间轴连接点返回 null。 */
export function timelineTFromHandle(handleId: string | null | undefined): number | null {
  if (!handleId || !handleId.startsWith('t')) return null
  const tick = Number(handleId.slice(1))
  if (!Number.isInteger(tick) || tick < 0 || tick > TIMELINE_TICKS) return null
  return tick / TIMELINE_TICKS
}

export function timelineYearAt(startYear: number, endYear: number, t: number): number {
  return Math.round(startYear + (endYear - startYear) * Math.min(1, Math.max(0, t)))
}

/** 年份 → 轴内位置（0–1）；范围无效时返回 0。 */
export function timelineTFromYear(year: number, startYear: number, endYear: number): number {
  const span = endYear - startYear
  if (!Number.isFinite(span) || span === 0) return 0
  return Math.min(1, Math.max(0, (year - startYear) / span))
}

/** 按吸附粒度取整；粒度无效时按 1 年。 */
export function timelineSnapYear(year: number, step: number | undefined): number {
  const safe = step && Number.isFinite(step) && step > 0 ? step : 1
  return Math.round(year / safe) * safe
}

export function timelineLabelAt(startYear: number, endYear: number, t: number): string {
  return `${timelineYearAt(startYear, endYear, t)}年`
}

/** 时间轴节点的起止日期；旧节点没有日期时按年份补。 */
export function timelineDatesOf(node: CanvasTimelineNode): { startDate: string; endDate: string } {
  return {
    startDate: node.data.startDate ?? String(node.data.startYear),
    endDate: node.data.endDate ?? String(node.data.endYear),
  }
}

/** 时间轴边 → 卡片徽标；date 优先，year / t 只作旧数据回退。 */
export function timelineBadgeForEdge(
  edge: { id: string; target: string; data?: CanvasEdgeData },
  timeline: CanvasTimelineNode,
): CanvasTimeBadge | null {
  const { startDate, endDate } = timelineDatesOf(timeline)
  const rawDate = edge.data?.date
  const date =
    typeof rawDate === 'string' && rawDate.trim() !== ''
      ? rawDate
      : typeof edge.data?.year === 'number' && Number.isFinite(edge.data.year)
        ? String(edge.data.year)
        : null
  const rawT = edge.data?.t

  let resolvedDate = date
  if (!resolvedDate && typeof rawT === 'number' && Number.isFinite(rawT)) {
    resolvedDate = formatTimelineDate(timelineDateAtT(rawT, startDate, endDate), 2)
  }
  if (!resolvedDate) return null

  const day = timelineDayIndex(resolvedDate)
  const startDay = timelineDayIndex(startDate)
  const endDay = timelineDayIndex(endDate)
  const t =
    day !== null && startDay !== null && endDay !== null && endDay !== startDay
      ? Math.min(1, Math.max(0, (day - startDay) / (endDay - startDay)))
      : typeof rawT === 'number' && Number.isFinite(rawT)
        ? rawT
        : timelineTFromDate(resolvedDate, startDate, endDate)

  return {
    t,
    date: resolvedDate,
    year: parseTimelineDate(resolvedDate)?.year,
    color: edge.data?.color ?? timeline.data.accent ?? EDGE_KINDS.find((kind) => kind.value === 'timeline')?.color ?? 'var(--oc-accent-4)',
    label: edge.data?.label ?? (timelineDateLabel(resolvedDate) || `t=${t}`),
    timelineEdgeId: edge.id,
    worldlineId: timeline.id,
  }
}

/** 从一组 time 文本推导时间轴范围；没有可解析年份时退回 0–100。 */
export function timelineRangeFromTimes(times: readonly (string | undefined)[]): { startYear: number; endYear: number } {
  const years: number[] = []
  for (const raw of times) {
    if (!raw) continue
    const match = /^-?\d+/.exec(raw.trim())
    if (match) years.push(parseInt(match[0], 10))
  }
  if (years.length === 0) return { startYear: 0, endYear: 100 }
  const min = Math.min(...years)
  const max = Math.max(...years)
  if (min === max) return { startYear: min - 10, endYear: max + 10 }
  const pad = Math.max(10, Math.round((max - min) * 0.1))
  return { startYear: min - pad, endYear: max + pad }
}

/** 从画布节点推导时间轴范围；没有可解析年份时退回 0–100。 */
export function deriveTimelineRange(nodes: readonly CanvasIndexNode[]): { startYear: number; endYear: number } {
  return timelineRangeFromTimes(
    nodes
      .filter((node) => node.type === 'canvasEntity')
      .map((node) => node.data.snapshot.fields?.time),
  )
}
