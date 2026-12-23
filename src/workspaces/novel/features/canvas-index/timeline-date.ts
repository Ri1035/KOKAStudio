/**
 * 画布时间轴的日期算术 —— 纯函数，不依赖 JS `Date`。
 *
 * 支持 `YYYY` / `YYYY-MM` / `YYYY-MM-DD`（负年份表示「前」）。
 * 用 Howard Hinnant 的 civil-from-days 算法：公元 1000 年、负数年份都能算，
 * 不受 `Date` 的 1970 起点与 275760 年上限影响。
 */

export type TimelineScale = 'auto' | 'year' | 'month' | 'day'

export interface TimelineDateParts {
  year: number
  month: number
  day: number
}

export interface TimelineTick {
  key: string
  /** 轴内位置 0–1 */
  t: number
  label: string
  major: boolean
}

const DAY_MS = 86_400_000

function pad(value: number, length = 2): string {
  return String(Math.abs(value)).padStart(length, '0')
}

/** 解析日期字符串；不合法返回 null。年 / 月 / 日都可缺，缺省按 1 月 1 日参与计算。 */
export function parseTimelineDate(value: string | undefined | null): TimelineDateParts | null {
  if (!value) return null
  const match = /^(-?\d{1,6})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = match[2] ? Number(match[2]) : 1
  const day = match[3] ? Number(match[3]) : 1
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return { year, month, day }
}

/** 日期精度：0 年 / 1 月 / 2 日 */
export function timelineDatePrecision(value: string | undefined | null): 0 | 1 | 2 {
  if (!value) return 0
  const clean = value.trim()
  if (/^-?\d+$/.test(clean)) return 0
  if (/^-?\d+-\d{1,2}$/.test(clean)) return 1
  return 2
}

/** 格式化成 `YYYY[-MM[-DD]]`；precision 控制输出精度。 */
export function formatTimelineDate(parts: TimelineDateParts, precision: 0 | 1 | 2 = 2): string {
  const year = parts.year < 0 ? `-${pad(parts.year, 4)}` : pad(parts.year, 4)
  if (precision === 0) return year
  if (precision === 1) return `${year}-${pad(parts.month)}`
  return `${year}-${pad(parts.month)}-${pad(parts.day)}`
}

/** 人类可读标签：年 / 月 / 日三档。 */
export function timelineDateLabel(value: string | undefined | null): string {
  const parts = parseTimelineDate(value)
  if (!parts) return ''
  const precision = timelineDatePrecision(value)
  if (precision === 0) return `${parts.year}年`
  if (precision === 1) return `${parts.year}年${parts.month}月`
  return `${parts.year}年${parts.month}月${parts.day}日`
}

/** 公历日期 → 自 1970-01-01 起的天数（可为负）。 */
export function daysFromCivil(parts: TimelineDateParts): number {
  let y = parts.year
  const m = parts.month
  const d = parts.day
  y -= m <= 2 ? 1 : 0
  const era = Math.floor(y / 400)
  const yoe = y - era * 400
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy
  return era * 146097 + doe - 719468
}

/** 天数 → 公历日期。 */
export function civilFromDays(days: number): TimelineDateParts {
  const z = Math.trunc(days) + 719468
  const era = Math.floor(z / 146097)
  const doe = z - era * 146097
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365)
  let year = yoe + era * 400
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100))
  const mp = Math.floor((5 * doy + 2) / 153)
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1
  const month = mp + (mp < 10 ? 3 : -9)
  year += month <= 2 ? 1 : 0
  return { year, month, day }
}

/** 日期字符串 → 天序号；不合法返回 null。 */
export function timelineDayIndex(value: string | undefined | null): number | null {
  const parts = parseTimelineDate(value)
  return parts ? daysFromCivil(parts) : null
}

/** 两个日期之间的天数（end - start）。 */
export function timelineSpanDays(start: string, end: string): number {
  const a = timelineDayIndex(start)
  const b = timelineDayIndex(end)
  if (a === null || b === null) return 0
  return b - a
}

/** 日期 → 轴内位置；范围外返回 null，不把事件挤到轴两端。 */
export function timelineTFromDateRaw(date: string, start: string, end: string): number | null {
  const a = timelineDayIndex(start)
  const b = timelineDayIndex(end)
  const value = timelineDayIndex(date)
  if (a === null || b === null || value === null || b === a) return null
  return (value - a) / (b - a)
}

/** 日期 → 轴内位置 0–1；范围无效或越界钳制到端点。 */
export function timelineTFromDate(date: string, start: string, end: string): number {
  const t = timelineTFromDateRaw(date, start, end)
  return t === null ? 0 : Math.min(1, Math.max(0, t))
}

/** 轴内位置 → 日期（日精度）。 */
export function timelineDateAtT(t: number, start: string, end: string): TimelineDateParts {
  const a = timelineDayIndex(start) ?? 0
  const b = timelineDayIndex(end) ?? a + 1
  const span = Math.max(1, b - a)
  const clamped = Math.min(1, Math.max(0, t))
  return civilFromDays(a + Math.round(span * clamped))
}

/** 按天数吸附；step 无效时按 1 天。anchor 让吸附网格对齐时间轴起点。 */
export function timelineSnapDate(date: string, stepDays: number | undefined, anchor?: string): string {
  const parts = parseTimelineDate(date)
  if (!parts) return date
  const step = stepDays && Number.isFinite(stepDays) && stepDays >= 1 ? Math.round(stepDays) : 1
  const days = daysFromCivil(parts)
  const base = anchor ? timelineDayIndex(anchor) ?? 0 : 0
  const snapped = base + Math.round((days - base) / step) * step
  return formatTimelineDate(civilFromDays(snapped), 2)
}

/** 自动选刻度：短跨度按日、中跨度按月、长跨度按年。 */
export function autoTimelineScale(spanDays: number): Exclude<TimelineScale, 'auto'> {
  if (spanDays <= 120) return 'day'
  if (spanDays <= 365 * 4) return 'month'
  return 'year'
}

function niceStep(value: number, target: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1
  const raw = value / Math.max(1, target)
  const power = 10 ** Math.floor(Math.log10(raw))
  const norm = raw / power
  const factor = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10
  return Math.max(1, factor * power)
}

/**
 * 生成刻度。`steps` 是希望的数量（实际按 1/2/5 取整）；
 * `minor` 返回细分刻度（用于淡网格）。
 */
export function timelineTicks(
  start: string,
  end: string,
  scale: TimelineScale,
  steps = 10,
  minor = false,
): TimelineTick[] {
  const startParts = parseTimelineDate(start)
  const endParts = parseTimelineDate(end)
  if (!startParts || !endParts) return []
  const span = timelineSpanDays(start, end)
  if (span <= 0) return []
  const resolved = scale === 'auto' ? autoTimelineScale(span) : scale
  const wanted = Math.max(2, Math.min(30, Math.round(steps)))

  if (resolved === 'day') {
    const step = minor ? Math.max(1, Math.floor(niceStep(span, wanted * 5) / 5)) : niceStep(span, wanted)
    const ticks: TimelineTick[] = []
    for (let day = 0; day <= span; day += step) {
      const parts = civilFromDays((timelineDayIndex(start) ?? 0) + day)
      const date = formatTimelineDate(parts, 2)
      ticks.push({
        key: date,
        t: day / span,
        label: `${parts.month}月${parts.day}日`,
        major: true,
      })
      if (ticks.length > 120) break
    }
    return ticks
  }

  if (resolved === 'month') {
    const step = minor ? 1 : niceStep(span / 30, wanted)
    const ticks: TimelineTick[] = []
    let year = startParts.year
    let month = startParts.month
    const startDay = timelineDayIndex(start) ?? 0
    const endDay = timelineDayIndex(end) ?? 0
    for (let guard = 0; guard < 400; guard += 1) {
      const parts = { year, month, day: 1 }
      const day = daysFromCivil(parts)
      if (day > endDay) break
      if (day >= startDay) {
        ticks.push({
          key: formatTimelineDate(parts, 1),
          t: (day - startDay) / span,
          label: month === 1 ? `${year}年` : `${month}月`,
          major: true,
        })
      }
      month += step
      while (month > 12) {
        month -= 12
        year += 1
      }
    }
    return ticks
  }

  const step = minor ? 1 : niceStep(endParts.year - startParts.year + 1, wanted)
  const ticks: TimelineTick[] = []
  const startYear = Math.ceil(startParts.year / step) * step
  for (let year = startYear; year <= endParts.year; year += step) {
    const parts = { year, month: 1, day: 1 }
    const day = daysFromCivil(parts)
    const startDay = timelineDayIndex(start) ?? day
    const endDay = timelineDayIndex(end) ?? day
    if (day < startDay || day > endDay) continue
    ticks.push({
      key: String(year),
      t: (day - startDay) / Math.max(1, endDay - startDay),
      label: `${year}年`,
      major: true,
    })
    if (ticks.length > 200) break
  }
  return ticks
}

/** 兼容旧代码：日期范围 → 年（取起始日期的年）。 */
export function timelineYearOf(value: string | undefined | null): number | null {
  return parseTimelineDate(value)?.year ?? null
}

/** 从一组时间文本推导日期范围；没有可解析日期时退回 2000 年一年。 */
export function timelineDateRangeFromValues(
  values: readonly (string | undefined)[],
): { startDate: string; endDate: string } {
  const days: number[] = []
  for (const raw of values) {
    const parts = parseTimelineDate(raw ?? '')
    if (parts) days.push(daysFromCivil(parts))
  }
  if (days.length === 0) return { startDate: '2000-01-01', endDate: '2000-12-31' }
  const min = Math.min(...days)
  const max = Math.max(...days)
  const pad = min === max ? 30 : Math.max(1, Math.round((max - min) * 0.1))
  return {
    startDate: formatTimelineDate(civilFromDays(min - pad), 2),
    endDate: formatTimelineDate(civilFromDays(max + pad), 2),
  }
}

export { DAY_MS }
