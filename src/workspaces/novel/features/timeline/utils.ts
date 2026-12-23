import {
  civilFromDays,
  daysFromCivil,
  formatTimelineDate,
  parseTimelineDate,
} from '@/features/canvas-index/timeline-date'
import { MAX_LANES } from './constants'
import type { ComputedEvent, TimelineEvent } from './types'

export type TimelineDensity = 'year' | 'decade' | 'half-century' | 'century'

export interface TimeBucket {
  label: string
  startYear: number
  endYear: number
  events: TimelineEvent[]
  x: number
  width: number
}

export function computeDensity(pxPerYear: number): TimelineDensity {
  if (pxPerYear >= 40) return 'year'
  if (pxPerYear >= 20) return 'decade'
  if (pxPerYear >= 10) return 'half-century'
  return 'century'
}

export function parseYear(time: string): number | null {
  if (!time) return null
  const match = /^-?\d+/.exec(time)
  return match ? parseInt(match[0], 10) : null
}

/**
 * 带月 / 日的「小数年」坐标。时间线仍以年为单位缩放，但事件落在真实日期上，
 * 而不是被压到该年的 1 月 1 日。无月 / 日时与 parseYear 完全一致。
 */
export function parseYearFraction(time: string | null | undefined): number | null {
  const parts = parseTimelineDate(time)
  if (!parts) return null
  if (parts.month === 1 && parts.day === 1) return parts.year
  const start = daysFromCivil({ year: parts.year, month: 1, day: 1 })
  const day = daysFromCivil(parts)
  const next = daysFromCivil({ year: parts.year + 1, month: 1, day: 1 })
  return parts.year + (day - start) / (next - start)
}

/**
 * 底色够不够浅 —— 决定「固定底色」色块上的文字该用固定墨色还是固定纸色。
 * 用 WCAG 相对亮度，阈值 0.179 是「黑字对比度高于白字」的分界点。
 */
export function isLightColor(hex: string): boolean {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!match) return true
  const value = parseInt(match[1], 16)
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((raw) => {
    const c = raw / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
  return luminance > 0.179
}

export function buildBuckets(
  timedEvents: TimelineEvent[],
  density: TimelineDensity,
  rangeStart: number,
  totalYears: number,
  pxPerYear: number,
  leftPadding: number,
): BucketResult {
  const bucketSize = density === 'decade' ? 10 : density === 'half-century' ? 50 : 100

  // Split: spanning (crosses bucket boundary) vs bucket-fitting
  const spanningEvents: TimelineEvent[] = []
  const bucketEvents: TimelineEvent[] = []

  for (const e of timedEvents) {
    const y = parseYear(e.time)
    if (y === null) continue
    const ey = parseYear(e.endTime || e.time) ?? y
    if (Math.floor(y / bucketSize) !== Math.floor(ey / bucketSize)) {
      spanningEvents.push(e)
    } else {
      bucketEvents.push(e)
    }
  }

  // Compute spanning event positions + lane assignment
  const spanning = spanningEvents
    .map((e) => {
      const y = parseYear(e.time) ?? 0
      const ey = parseYear(e.endTime || e.time) ?? y
      const x = leftPadding + (y - rangeStart) * pxPerYear
      const endX = leftPadding + (ey - rangeStart) * pxPerYear
      return { event: e, x, width: Math.max(endX - x, 8), lane: 0 }
    })
    .sort((a, b) => a.x - b.x)

  const laneEnds: number[] = []
  for (const item of spanning) {
    let lane = 0
    for (; lane < 8; lane++) {
      if (!(lane in laneEnds) || laneEnds[lane] <= item.x) {
        laneEnds[lane] = item.x + item.width
        break
      }
    }
    if (lane >= 8) laneEnds.push(item.x + item.width)
    item.lane = lane
  }

  // Build buckets from non-spanning events only
  const bucketStart =
    Math.trunc(rangeStart / bucketSize) * bucketSize

  const bucketEnd = rangeStart + totalYears
  const bucketCount =
    Math.ceil((bucketEnd - bucketStart) / bucketSize)

  const buckets: TimeBucket[] = []

  for (let i = 0; i < bucketCount; i++) {
    const startYear = bucketStart + i * bucketSize
    const endYear = startYear + bucketSize - 1

    const events = bucketEvents
      .filter((e) => {
        const y = parseYear(e.time)
        if (y === null) return false
        const eventEndYear = parseYear(e.endTime || e.time) ?? y
        return eventEndYear >= startYear && y <= endYear
      })
      .sort((a, b) => {
        const aY = parseYear(a.time) ?? 0
        const bY = parseYear(b.time) ?? 0
        if (aY !== bY) return aY - bY
        return a.time.localeCompare(b.time)
      })

    if (events.length === 0) continue

    buckets.push({
      label:
        density === 'century'
          ? `${startYear}年 - ${endYear}年`
          : `${startYear} - ${endYear}`,
      startYear,
      endYear,
      events,
      x: leftPadding + (startYear - rangeStart) * pxPerYear,
      width: bucketSize * pxPerYear,
    })
  }

  return { buckets, spanning }
}

export interface SpanningEvent {
  event: TimelineEvent
  x: number
  width: number
  lane: number
}

export interface BucketResult {
  buckets: TimeBucket[]
  spanning: SpanningEvent[]
}

export interface YearTick {
  year: number
  x: number
  /** 小数年坐标下的显示文案；缺省由调用方按整数年格式化。 */
  label?: string
}

export function buildYearTicks(
  density: TimelineDensity,
  rangeStart: number,
  totalYears: number,
  pxPerYear: number,
  leftPadding: number,
): YearTick[] {
  if (density === 'year') {
    const ticks: YearTick[] = []
    for (let i = 0; i < totalYears; i++) {
      ticks.push({
        year: rangeStart + i,
        x: leftPadding + i * pxPerYear,
      })
    }
    return ticks
  }

  const step = density === 'decade' ? 10 : density === 'half-century' ? 50 : 100
  const start =
    Math.trunc(rangeStart / step) * step
  const end = rangeStart + totalYears
  const ticks: YearTick[] = []

  for (let year = start; year <= end; year += step) {
    ticks.push({
      year,
      x: leftPadding + (year - rangeStart) * pxPerYear,
    })
  }

  return ticks
}

/**
 * 高倍缩放下的日期刻度：
 * - `< 480 px/年`：整数年
 * - `480 – 9,999 px/年`：月刻度（每年 1 月标年号）
 * - `10,000 – 23,999 px/年`：周刻度（每 7 天）
 * - `>= 24,000 px/年`：日刻度（逐日精确标注 `M/D`，每月 1 日附带年份或月首标识）
 */
export function buildDateTicks(
  rangeStart: number,
  totalYears: number,
  pxPerYear: number,
  leftPadding: number,
): YearTick[] {
  if (pxPerYear < 480) {
    const ticks: YearTick[] = []
    const first = Math.ceil(rangeStart)
    const end = rangeStart + totalYears
    for (let year = first; year <= end; year += 1) {
      ticks.push({ year, x: leftPadding + (year - rangeStart) * pxPerYear })
    }
    return ticks
  }

  if (pxPerYear >= 24_000) {
    // 精确到日：按像素密度自动选 1 天或 2 天步长，避免高密度标签叠字
    const pxPerDay = pxPerYear / 365.2425
    const stepDays = pxPerDay >= 56 ? 1 : 2
    const ticks: YearTick[] = []
    const startDay = Math.ceil((rangeStart - 1970) * 365.2425)
    const endDay = Math.floor((rangeStart + totalYears - 1970) * 365.2425)
    // 防异常超宽场景下生成过多 DOM 节点
    const maxTicks = 2000
    let count = 0
    for (let day = startDay; day <= endDay && count < maxTicks; day += stepDays, count += 1) {
      const parts = civilFromDays(day)
      const frac = parseYearFraction(formatTimelineDate(parts, 2)) ?? 1970 + day / 365.2425
      ticks.push({
        year: frac,
        x: leftPadding + (frac - rangeStart) * pxPerYear,
        label: parts.day === 1 ? `${parts.year}/${parts.month}/1` : `${parts.month}/${parts.day}`,
      })
    }
    return ticks
  }

  if (pxPerYear >= 10_000) {
    // 周刻度：以 1970 为原点换算回天数，避免用月份近似。
    const ticks: YearTick[] = []
    const startDay = Math.ceil((rangeStart - 1970) * 365.2425)
    const endDay = Math.floor((rangeStart + totalYears - 1970) * 365.2425)
    for (let day = startDay; day <= endDay; day += 7) {
      const parts = civilFromDays(day)
      const frac = parseYearFraction(formatTimelineDate(parts, 2)) ?? 1970 + day / 365.2425
      ticks.push({
        year: frac,
        x: leftPadding + (frac - rangeStart) * pxPerYear,
        label: `${parts.month}/${parts.day}`,
      })
    }
    return ticks
  }

  const ticks: YearTick[] = []
  const end = rangeStart + totalYears
  const firstMonth = Math.ceil(rangeStart * 12)
  const lastMonth = Math.floor(end * 12)
  for (let m = firstMonth; m <= lastMonth; m += 1) {
    const value = m / 12
    const year = Math.floor(value)
    const month = ((m % 12) + 12) % 12 + 1
    ticks.push({
      year: value,
      x: leftPadding + (value - rangeStart) * pxPerYear,
      label: month === 1 ? `${year}年` : `${month}月`,
    })
  }
  return ticks
}

export function shiftYear(time: string, delta: number): string {
  if (!time) return String(delta)
  const match = /^(-?\d+)(.*)$/.exec(time)
  if (!match) return String(delta)
  const year = parseInt(match[1], 10) + delta
  return `${year}${match[2]}`
}

/** 按公历天数精确偏移日期，始终输出规范 YYYY-MM-DD（支持跨月 / 跨年 / 闰年）。 */
export function shiftDays(time: string, deltaDays: number): string {
  const parts = parseTimelineDate(time)
  if (!parts) return time
  const next = civilFromDays(daysFromCivil(parts) + deltaDays)
  return formatTimelineDate(next, 2)
}

/** 将小数年坐标还原为可读日期：月/周/日精度下返回 YYYY-MM-DD，年视图下返回整数年。 */
export function dateAtYearFraction(yearFraction: number, pxPerYear: number): string {
  if (!Number.isFinite(yearFraction)) return ''
  if (pxPerYear < 480) return String(Math.round(yearFraction))
  const year = Math.floor(yearFraction)
  const start = daysFromCivil({ year, month: 1, day: 1 })
  const next = daysFromCivil({ year: year + 1, month: 1, day: 1 })
  const dayOffset = Math.round((yearFraction - year) * (next - start))
  return formatTimelineDate(civilFromDays(start + dayOffset), 2)
}

const LANE_GAP_PX = 8

/**
 * 泳道分配：完全按视觉像素区间防重叠（移除旧版硬编码「4 年间隔」假设，
 * 让跨度只有数月到数年的轻小说事件在放大后可以自然排在同一行，不再堆满阶梯）。
 */
export function assignLanes(sortedByX: ComputedEvent[]): ComputedEvent[] {
  const laneEnds: number[] = []
  return sortedByX.map((item) => {
    const nodeStart = item.x
    const nodeEnd = item.x + item.width + LANE_GAP_PX
    let lane = 0
    for (; lane < MAX_LANES; lane++) {
      if (!(lane in laneEnds) || laneEnds[lane] <= nodeStart) {
        laneEnds[lane] = nodeEnd
        return { ...item, lane }
      }
    }
    laneEnds.push(nodeEnd)
    return { ...item, lane }
  })
}



