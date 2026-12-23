import { parseTime } from '@/lib/time-field'

interface Timed {
  time: string
  id: number
}

interface TimeParts {
  year: number
  month: number
  day: number
}

/**
 * 时间字符串 → 可比较的三段。缺月 / 缺日按 0 处理，因此 `1000` 排在 `1000-01` 之前。
 * 非法时间（空串 / 非数字年份）返回 null；调用方把非法值排到合法值之后。
 *
 * 空串必须先挡掉：`Number('')` 是 0 且有限，漏了这一步「没填日期」就会被当成公元 0 年，
 * 排到所有正年份之前（叙事视图 / DAG 里未标日期的事件跑到故事最前面）。
 */
function timeParts(time: string): TimeParts | null {
  if (!time) return null
  const parsed = parseTime(time)
  if (parsed.year.trim() === '') return null
  const year = Number(parsed.year)
  if (!Number.isFinite(year)) return null
  const month = parsed.month === '' ? 0 : Number(parsed.month)
  const day = parsed.day === '' ? 0 : Number(parsed.day)
  return {
    year,
    month: Number.isFinite(month) ? month : 0,
    day: Number.isFinite(day) ? day : 0,
  }
}

/**
 * 时间线统一比较器：年 → 月 → 日；负年份按数值比较，不按字符串字典序。
 * 页面、编织、DAG、PNG 导出都走这一条，避免同年事件在不同视图里换位。
 */
export function compareTimelineTime(aTime: string, bTime: string): number {
  const a = timeParts(aTime)
  const b = timeParts(bTime)
  if (a !== null && b !== null) {
    return a.year - b.year || a.month - b.month || a.day - b.day
  }
  if (a !== null) return -1
  if (b !== null) return 1
  return aTime.localeCompare(bTime)
}

/** 时间相同按 id 兜底，保证排序稳定且可复现。 */
export function compareTimelineEvents(a: Timed, b: Timed): number {
  return compareTimelineTime(a.time, b.time) || a.id - b.id
}
