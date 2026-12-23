/**
 * 历史大事年表纯数据模型（M64）。
 *
 * 面向轻小说「精确到天、跨度通常数天至数年」的创作场景：
 * - 以公历天数（`daysFromCivil`）排序，同日事件自动归组；
 * - 相邻事件之间间隔 ≥ 2 天时生成空白折叠标注（不靠像素拉空白）；
 * - 按 年 › 月 › 日 生成锚点目录与多栏对照列（角色 / 世界线 / 标签），
 *   单世界线作品也能像中外历史对照年表一样看各方同日动向。
 */
import { accentColorOf } from '@/lib/entity-accent'
import {
  daysFromCivil,
  formatTimelineDate,
  parseTimelineDate,
  timelineDatePrecision,
  type TimelineDateParts,
} from '@/features/canvas-index/timeline-date'
import { matchesWorldline, type Worldline } from '@/features/worldlines/types'
import { compareTimelineEvents } from './time-order'
import type { ChronicleCompareDimension, TimelineEvent } from './types'

export interface ChronicleCharacterRef {
  id: number
  name: string
  isMajor?: boolean
}

export interface ChronicleTagRef {
  id: number
  name: string
}

export interface ChronicleColumn {
  id: string
  label: string
  color: string
}

export interface ChronicleDayGroup {
  key: string
  year: number
  month: number
  day: number
  precision: 0 | 1 | 2
  dayNum: number
  /** 如 `4月12日`、`4月`、`全年` */
  dateLabel: string
  /** 规范日期串，便于新建同日事件或排序 */
  isoDate: string
  events: TimelineEvent[]
  /** 与上一条有事件日期之间跳过的空白天数（连续日为 0） */
  gapBeforeDays: number
  /** 空白期折叠提示，如 `间隔 14 天`；无需显示时为空串 */
  gapBeforeLabel: string
  /** 跨多日事件的持续天数（起止含首尾，如 4/12–4/14 = 3 天） */
  durationDaysByEvent: Record<number, number>
}

export interface ChronicleMonthGroup {
  key: string
  year: number
  month: number
  label: string
  eventCount: number
  days: ChronicleDayGroup[]
}

export interface ChronicleYearGroup {
  year: number
  label: string
  eventCount: number
  months: ChronicleMonthGroup[]
}

export interface ChronicleModel {
  years: ChronicleYearGroup[]
  /** 扁平化的日期组列表，方便多栏对照表格与离线导出遍历 */
  days: ChronicleDayGroup[]
  untimed: TimelineEvent[]
  totalTimed: number
  /** 覆盖的自然日跨度（含首尾；少于 2 条时为 0 或 1） */
  spanDays: number
  /** 如 `2026-04-01 至 2026-06-28 · 共 89 天` */
  spanLabel: string
  compareBy: ChronicleCompareDimension
  columns: ChronicleColumn[]
  /** 每条事件归属的对照列 id 列表（一条事件可同时落在多个参与角色列） */
  eventColumns: Record<number, string[]>
}

export function formatChronicleYear(year: number): string {
  return year > 0 ? `${year}年` : year === 0 ? '0年' : `前${Math.abs(year)}年`
}

export function formatChronicleMonth(month: number, precision: 0 | 1 | 2): string {
  if (precision === 0) return '未标月份'
  return `${month}月`
}

export function formatChronicleDayLabel(parts: TimelineDateParts, precision: 0 | 1 | 2): string {
  if (precision === 0) return '全年'
  if (precision === 1) return `${parts.month}月`
  return `${parts.month}月${parts.day}日`
}

/** 空白天数可读文案：兼顾短跨度精确天数与跨月/跨年的直觉感。 */
export function formatGapDays(gapDays: number): string {
  if (!Number.isFinite(gapDays) || gapDays < 2) return ''
  if (gapDays < 60) return `间隔 ${gapDays} 天`
  if (gapDays < 365) {
    const months = Math.floor(gapDays / 30)
    const rem = gapDays % 30
    return rem > 0
      ? `间隔 ${months} 个月零 ${rem} 天（${gapDays} 天）`
      : `间隔约 ${months} 个月（${gapDays} 天）`
  }
  const years = Math.floor(gapDays / 365)
  const remMonths = Math.floor((gapDays % 365) / 30)
  return remMonths > 0
    ? `间隔约 ${years} 年 ${remMonths} 个月（${gapDays} 天）`
    : `间隔约 ${years} 年（${gapDays} 天）`
}

/** 计算事件持续天数（起止日都含首尾；单日或无有效结束时间返回 null）。 */
export function durationDaysOf(startTime: string, endTime?: string): number | null {
  if (!endTime) return null
  const start = parseTimelineDate(startTime)
  const end = parseTimelineDate(endTime)
  if (!start || !end) return null
  const diff = daysFromCivil(end) - daysFromCivil(start)
  return diff > 0 ? diff + 1 : null
}

function buildColumns(
  compareBy: ChronicleCompareDimension,
  timed: readonly TimelineEvent[],
  characters: readonly ChronicleCharacterRef[],
  worldlines: readonly Worldline[],
  tags: readonly ChronicleTagRef[],
): { columns: ChronicleColumn[]; eventColumns: Record<number, string[]> } {
  const eventColumns: Record<number, string[]> = {}
  if (compareBy === 'none') {
    return { columns: [], eventColumns }
  }

  if (compareBy === 'worldline') {
    const ordered = [...worldlines].sort((a, b) => a.order - b.order)
    const columns: ChronicleColumn[] = ordered.map((line) => ({
      id: line.id,
      label: line.name,
      color: line.color,
    }))
    for (const event of timed) {
      const cols = ordered
        .filter((line) => matchesWorldline(event.worldlines, line.id))
        .map((line) => line.id)
      eventColumns[event.id] = cols.length > 0 ? cols : ordered[0] ? [ordered[0].id] : []
    }
    return { columns, eventColumns }
  }

  if (compareBy === 'character') {
    const counts = new Map<number, number>()
    for (const event of timed) {
      for (const cid of event.characters ?? []) {
        counts.set(cid, (counts.get(cid) ?? 0) + 1)
      }
      if (event.kind === 'birth' && event.characterId !== undefined) {
        counts.set(event.characterId, (counts.get(event.characterId) ?? 0) + 1)
      }
    }
    const active = characters
      .filter((c) => (counts.get(c.id) ?? 0) > 0)
      .sort((a, b) => {
        if (Boolean(a.isMajor) !== Boolean(b.isMajor)) return a.isMajor ? -1 : 1
        return (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0)
      })
      .slice(0, 8)
    const activeIds = new Set(active.map((c) => c.id))
    const columns: ChronicleColumn[] = active.map((c) => ({
      id: `char:${c.id}`,
      label: c.name,
      color: accentColorOf(c.name),
    }))
    let hasOther = false
    for (const event of timed) {
      const cols: string[] = []
      for (const cid of event.characters ?? []) {
        if (activeIds.has(cid)) cols.push(`char:${cid}`)
      }
      if (event.kind === 'birth' && event.characterId !== undefined && activeIds.has(event.characterId)) {
        const key = `char:${event.characterId}`
        if (!cols.includes(key)) cols.push(key)
      }
      if (cols.length === 0) {
        hasOther = true
        cols.push('char:other')
      }
      eventColumns[event.id] = cols
    }
    if (hasOther) {
      columns.push({ id: 'char:other', label: '其他事件', color: 'var(--oc-ink-muted)' })
    }
    return { columns, eventColumns }
  }

  // compareBy === 'tag'
  const tagCounts = new Map<number, number>()
  for (const event of timed) {
    for (const tid of event.tags ?? []) {
      tagCounts.set(tid, (tagCounts.get(tid) ?? 0) + 1)
    }
  }
  const activeTags = tags
    .filter((t) => (tagCounts.get(t.id) ?? 0) > 0)
    .sort((a, b) => (tagCounts.get(b.id) ?? 0) - (tagCounts.get(a.id) ?? 0))
    .slice(0, 8)
  const activeTagIds = new Set(activeTags.map((t) => t.id))
  const columns: ChronicleColumn[] = activeTags.map((t) => ({
    id: `tag:${t.id}`,
    label: t.name,
    color: accentColorOf(t.name),
  }))
  let hasUntagged = false
  for (const event of timed) {
    const cols = (event.tags ?? [])
      .filter((tid) => activeTagIds.has(tid))
      .map((tid) => `tag:${tid}`)
    if (cols.length === 0) {
      hasUntagged = true
      cols.push('tag:other')
    }
    eventColumns[event.id] = cols
  }
  if (hasUntagged) {
    columns.push({ id: 'tag:other', label: '未标标签', color: 'var(--oc-ink-muted)' })
  }
  return { columns, eventColumns }
}

export function buildChronicleModel({
  events,
  compareBy = 'none',
  characters = [],
  worldlines = [],
  tags = [],
}: {
  events: readonly TimelineEvent[]
  compareBy?: ChronicleCompareDimension
  characters?: readonly ChronicleCharacterRef[]
  worldlines?: readonly Worldline[]
  tags?: readonly ChronicleTagRef[]
}): ChronicleModel {
  const timedEntries: Array<{
    event: TimelineEvent
    parts: TimelineDateParts
    precision: 0 | 1 | 2
    dayNum: number
  }> = []
  const untimed: TimelineEvent[] = []

  for (const event of events) {
    const parts = parseTimelineDate(event.time)
    if (!parts) {
      untimed.push(event)
      continue
    }
    timedEntries.push({
      event,
      parts,
      precision: timelineDatePrecision(event.time),
      dayNum: daysFromCivil(parts),
    })
  }

  timedEntries.sort((a, b) => {
    if (a.dayNum !== b.dayNum) return a.dayNum - b.dayNum
    if (a.precision !== b.precision) return a.precision - b.precision
    return compareTimelineEvents(a.event, b.event)
  })

  // 合并同一日期键下的事件
  const days: ChronicleDayGroup[] = []
  for (const item of timedEntries) {
    const { parts, precision, dayNum, event } = item
    const key = `${parts.year}:${precision}:${parts.month}:${parts.day}`
    const prev = days[days.length - 1]
    const duration = durationDaysOf(event.time, event.endTime)
    if (prev && prev.key === key) {
      prev.events.push(event)
      if (duration !== null) prev.durationDaysByEvent[event.id] = duration
      continue
    }
    let gapBeforeDays = 0
    // 只有两端都精确到日，空白天数才是真空白；年/月精度不能拿首日冒充。
    if (prev && prev.precision === 2 && precision === 2 && prev.dayNum < dayNum) {
      gapBeforeDays = Math.max(0, dayNum - prev.dayNum - 1)
    }
    const durationDaysByEvent: Record<number, number> = {}
    if (duration !== null) durationDaysByEvent[event.id] = duration
    days.push({
      key,
      year: parts.year,
      month: precision === 0 ? 0 : parts.month,
      day: precision === 2 ? parts.day : 0,
      precision,
      dayNum,
      dateLabel: formatChronicleDayLabel(parts, precision),
      isoDate: formatTimelineDate(parts, precision),
      events: [event],
      gapBeforeDays,
      gapBeforeLabel: formatGapDays(gapBeforeDays),
      durationDaysByEvent,
    })
  }

  // 组装 年 › 月 › 日 层级
  const years: ChronicleYearGroup[] = []
  for (const day of days) {
    let yearGroup = years[years.length - 1]
    if (!yearGroup || yearGroup.year !== day.year) {
      yearGroup = {
        year: day.year,
        label: formatChronicleYear(day.year),
        eventCount: 0,
        months: [],
      }
      years.push(yearGroup)
    }
    yearGroup.eventCount += day.events.length

    const monthKey = `${day.year}-${day.month}`
    let monthGroup = yearGroup.months[yearGroup.months.length - 1]
    if (!monthGroup || monthGroup.key !== monthKey) {
      monthGroup = {
        key: monthKey,
        year: day.year,
        month: day.month,
        label: formatChronicleMonth(day.month, day.precision),
        eventCount: 0,
        days: [],
      }
      yearGroup.months.push(monthGroup)
    }
    monthGroup.eventCount += day.events.length
    monthGroup.days.push(day)
  }

  // 计算整体自然日跨度
  let spanDays = 0
  let spanLabel = '—'
  if (timedEntries.length > 0) {
    const first = timedEntries[0]
    let maxDay = first.dayNum
    let maxPrecision = first.precision
    let maxIso = formatTimelineDate(first.parts, first.precision)
    for (const item of timedEntries) {
      if (item.dayNum > maxDay || (item.dayNum === maxDay && item.precision > maxPrecision)) {
        maxDay = item.dayNum
        maxPrecision = item.precision
        maxIso = formatTimelineDate(item.parts, item.precision)
      }
      if (item.event.endTime) {
        const endParts = parseTimelineDate(item.event.endTime)
        if (endParts) {
          const endNum = daysFromCivil(endParts)
          const endPrecision = timelineDatePrecision(item.event.endTime)
          if (endNum > maxDay || (endNum === maxDay && endPrecision > maxPrecision)) {
            maxDay = endNum
            maxPrecision = endPrecision
            maxIso = formatTimelineDate(endParts, endPrecision)
          }
        }
      }
    }
    const minIso = formatTimelineDate(first.parts, first.precision)
    spanDays = Math.max(1, maxDay - first.dayNum + 1)
    const sameLabel = minIso === maxIso
    if (sameLabel) {
      const unit = first.precision === 0 ? '全年' : first.precision === 1 ? '整月' : '单日'
      spanLabel = `${minIso} · ${unit}`
    } else if (first.precision === 2 && maxPrecision === 2) {
      spanLabel = `${minIso} 至 ${maxIso} · 共 ${spanDays} 天`
    } else {
      // 年/月精度只知道所属区间，硬算“共 N 天”会造出不存在的精确跨度。
      spanLabel = `${minIso} 至 ${maxIso}`
    }
  }

  const timedEvents = timedEntries.map((item) => item.event)
  const { columns, eventColumns } = buildColumns(compareBy, timedEvents, characters, worldlines, tags)

  return {
    years,
    days,
    untimed,
    totalTimed: timedEvents.length,
    spanDays,
    spanLabel,
    compareBy,
    columns,
    eventColumns,
  }
}
