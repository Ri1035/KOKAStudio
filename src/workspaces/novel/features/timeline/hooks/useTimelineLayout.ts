'use client'

import { useMemo } from 'react'
import type { Period } from '@/types'
import {
  MAX_LANES,
  DEFAULT_PX_PER_YEAR,
  MIN_PX_PER_YEAR,
  MAX_PX_PER_YEAR,
  MAX_TIMELINE_WIDTH,
  LEFT_PADDING,
  RIGHT_PADDING,
  TOP_AXIS_Y,
  EVENT_CARD_MIN_WIDTH,
  minBarWidth,
} from '../constants'
import {
  computeDensity,
  buildBuckets,
  buildYearTicks,
  buildDateTicks,
  parseYearFraction,
  assignLanes,
  type TimelineDensity,
  type YearTick,
} from '../utils'
import type { ComputedEvent, TimelineEvent } from '../types'

/**
 * 时间线的**纯派生层**：事件 → 坐标 → 泳道、年份刻度、聚合桶、时期行。
 * 无状态、无 DOM、无副作用 —— 只有 useMemo，因此可以独立测试与推理。
 * 视口（缩放/滚动/捏合）与交互在 useTimelineViewport 中。
 */
export function useTimelineLayout({
  events,
  filterMajor,
  periods,
  containerWidth,
  zoomRatio,
  leftPadding = LEFT_PADDING,
  periodsVisible = true,
}: {
  events: TimelineEvent[]
  filterMajor: boolean
  periods: Period[]
  containerWidth: number
  zoomRatio: number
  /** 多线模式要给 sticky 行标签留出额外左内边距 */
  leftPadding?: number
  /** 编织模式不画时期条，轴不再为时期行留高度 */
  periodsVisible?: boolean
}) {
  const filtered = useMemo(() => {
    return filterMajor ? events.filter((e) => e.isMajor) : events
  }, [events, filterMajor])

  const yearRange = useMemo(() => {
    const withTime = filtered.filter((e) => !!e.time)
    if (withTime.length === 0) return null
    const startYears = withTime.map((e) => parseYearFraction(e.time) ?? 0)
    // 无结束时间的单日事件不再硬加 1 年，避免数月短跨度作品右侧白白拉出整年空白。
    const endYears = withTime.map((e, index) => {
      if (!e.endTime) return startYears[index]
      return parseYearFraction(e.endTime) ?? startYears[index]
    })
    const minYear = Math.min(...startYears)
    const maxYear = Math.max(...startYears, ...endYears)
    const minSpan = 7 / 365.2425
    const span = Math.max(maxYear - minYear, minSpan)
    const padding = Math.min(0.25, Math.max(1 / 365.2425, span * 0.06))
    return {
      minYear,
      maxYear,
      rangeStart: minYear - padding,
      totalYears: span + padding * 2,
    }
  }, [filtered])

  const autoPxPerYear = useMemo(() => {
    if (!yearRange || yearRange.totalYears <= 0) return DEFAULT_PX_PER_YEAR
    const availableWidth = containerWidth - leftPadding - RIGHT_PADDING
    if (availableWidth <= 0) return DEFAULT_PX_PER_YEAR
    const raw = availableWidth / yearRange.totalYears
    return Math.max(MIN_PX_PER_YEAR, Math.min(MAX_PX_PER_YEAR, raw))
  }, [containerWidth, yearRange, leftPadding])

  const pxPerYear = useMemo(() => {
    const requested = Math.round(autoPxPerYear * zoomRatio)
    if (!yearRange || yearRange.totalYears <= 0) {
      return Math.max(1, Math.min(MAX_PX_PER_YEAR, requested))
    }
    const maxForWidth = Math.max(
      1,
      (MAX_TIMELINE_WIDTH - leftPadding - RIGHT_PADDING) / yearRange.totalYears,
    )
    return Math.max(1, Math.min(MAX_PX_PER_YEAR, requested, maxForWidth))
  }, [autoPxPerYear, zoomRatio, yearRange, leftPadding])

  const density = useMemo<TimelineDensity>(() => {
    return computeDensity(pxPerYear)
  }, [pxPerYear])

  const displayPxPerYear = pxPerYear

  const nodes = useMemo(() => {
    const withTime = filtered.filter((e) => !!e.time)
    const withoutTime = filtered.filter((e) => !e.time)

    if (density !== 'year' || !yearRange || withTime.length === 0) {
      return { items: [] as ComputedEvent[], withoutTime }
    }

    const raw = withTime.map((e) => {
      const startYear = parseYearFraction(e.time) ?? 0
      const x = leftPadding + (startYear - yearRange.rangeStart) * pxPerYear
      const endYear = e.endTime ? (parseYearFraction(e.endTime) ?? startYear) : startYear
      const endX = leftPadding + (endYear - yearRange.rangeStart) * pxPerYear
      // 点事件卡片按内容撑开，lane 必须按最小卡片宽度算；范围事件按真实时长。
      const width = e.endTime ? Math.max(endX - x, minBarWidth) : EVENT_CARD_MIN_WIDTH
      return { event: e, x, width, lane: 0 }
    })

    raw.sort((a, b) => a.x - b.x)
    const assigned = assignLanes(raw)

    return { items: assigned, withoutTime }
  }, [filtered, yearRange, pxPerYear, density, leftPadding])

  const buckets = useMemo(() => {
    // 聚合桶只收真事件：出生 / 国家节点不是「事件」，混进桶里点开就跳错地方了
    const withTime = filtered.filter((e) => !!e.time && e.kind === undefined)
    if (density === 'year' || !yearRange || withTime.length === 0) return null
    return buildBuckets(
      withTime,
      density,
      yearRange.rangeStart,
      yearRange.totalYears,
      displayPxPerYear,
      leftPadding,
    )
  }, [filtered, density, yearRange, displayPxPerYear, leftPadding])

  const yearTicks = useMemo<YearTick[]>(() => {
    if (!yearRange) return []
    if (density === 'year') {
      return buildDateTicks(
        yearRange.rangeStart,
        yearRange.totalYears,
        displayPxPerYear,
        leftPadding,
      )
    }
    return buildYearTicks(
      density,
      yearRange.rangeStart,
      yearRange.totalYears,
      displayPxPerYear,
      leftPadding,
    )
  }, [density, yearRange, displayPxPerYear, leftPadding])

  const totalWidth = useMemo(() => {
    if (!yearRange) return 0
    const hasContent = density === 'year' ? nodes.items.length > 0 : (buckets && (buckets.buckets.length > 0 || buckets.spanning.length > 0))
    if (!hasContent) return 0
    return leftPadding + yearRange.totalYears * pxPerYear + RIGHT_PADDING
  }, [yearRange, nodes.items.length, density, buckets, pxPerYear, leftPadding])

  const navTargets = useMemo(() => {
    if (density === 'year') return nodes.items
    if (buckets) {
      const bucketTargets = buckets.buckets.map((b) => ({
        event: b.events[0],
        x: b.x,
        lane: 0,
      }))
      const spanningTargets = buckets.spanning.map((s) => ({
        event: s.event,
        x: s.x,
        lane: s.lane,
      }))
      return [...bucketTargets, ...spanningTargets].sort((a, b) => a.x - b.x)
    }
    return []
  }, [density, nodes.items, buckets])

  const periodLanes = useMemo(() => {
    if (periods.length === 0) return { rows: [] as { period: import('@/types').Period; row: number }[], maxRows: 0 }
    const sorted = [...periods].sort((a, b) => {
      const aY = parseYearFraction(a.startTime) ?? 0
      const bY = parseYearFraction(b.startTime) ?? 0
      if (aY !== bY) return aY - bY
      return a.startTime.localeCompare(b.startTime)
    })
    const laneEnds: number[] = []
    const rows: { period: import('@/types').Period; row: number }[] = []
    let maxRow = 0
    for (const p of sorted) {
      const s = parseYearFraction(p.startTime) ?? 0
      let row = 0
      for (; row < MAX_LANES; row++) {
        if (!(row in laneEnds) || laneEnds[row] <= s) {
          laneEnds[row] = parseYearFraction(p.endTime) ?? s
          if (row > maxRow) maxRow = row
          rows.push({ period: p, row })
          break
        }
      }
    }
    return { rows, maxRows: maxRow + 1 }
  }, [periods])

  const periodsHeight = periodLanes.maxRows > 0 ? periodLanes.maxRows * 28 + 4 : 0
  const axisY = TOP_AXIS_Y + (periodsVisible ? periodsHeight + 4 : 4)
  return {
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
  }
}
