import { describe, expect, it } from 'vitest'
import {
  autoTimelineScale,
  civilFromDays,
  daysFromCivil,
  formatTimelineDate,
  parseTimelineDate,
  timelineDateAtT,
  timelineDateLabel,
  timelineDatePrecision,
  timelineSnapDate,
  timelineSpanDays,
  timelineTFromDate,
  timelineTFromDateRaw,
  timelineTicks,
} from '@/features/canvas-index/timeline-date'

describe('timeline date math', () => {
  it('解析年 / 月 / 日三档精度', () => {
    expect(parseTimelineDate('1203')).toEqual({ year: 1203, month: 1, day: 1 })
    expect(parseTimelineDate('1203-04')).toEqual({ year: 1203, month: 4, day: 1 })
    expect(parseTimelineDate('1203-04-12')).toEqual({ year: 1203, month: 4, day: 12 })
    expect(parseTimelineDate('-52-03-01')).toEqual({ year: -52, month: 3, day: 1 })
    expect(parseTimelineDate('1203-13')).toBeNull()
    expect(parseTimelineDate('1203-00-10')).toBeNull()
    expect(parseTimelineDate('abc')).toBeNull()
  })

  it('精度与标签', () => {
    expect(timelineDatePrecision('1203')).toBe(0)
    expect(timelineDatePrecision('1203-04')).toBe(1)
    expect(timelineDatePrecision('1203-04-12')).toBe(2)
    expect(timelineDateLabel('1203')).toBe('1203年')
    expect(timelineDateLabel('1203-04')).toBe('1203年4月')
    expect(timelineDateLabel('1203-04-12')).toBe('1203年4月12日')
    expect(formatTimelineDate({ year: 1203, month: 4, day: 2 }, 2)).toBe('1203-04-02')
  })

  it('天序号往返与已知基准', () => {
    expect(daysFromCivil({ year: 1970, month: 1, day: 1 })).toBe(0)
    expect(daysFromCivil({ year: 2000, month: 1, day: 1 })).toBe(10957)
    expect(civilFromDays(0)).toEqual({ year: 1970, month: 1, day: 1 })
    expect(civilFromDays(10957)).toEqual({ year: 2000, month: 1, day: 1 })
    for (const parts of [
      { year: 1203, month: 4, day: 12 },
      { year: 2024, month: 2, day: 29 },
      { year: -52, month: 3, day: 1 },
    ]) {
      expect(civilFromDays(daysFromCivil(parts))).toEqual(parts)
    }
  })

  it('日期 ↔ 轴内位置', () => {
    expect(timelineSpanDays('1203-01-01', '1203-01-11')).toBe(10)
    expect(timelineTFromDate('1203-01-06', '1203-01-01', '1203-01-11')).toBeCloseTo(0.5, 6)
    expect(timelineTFromDateRaw('1203-01-06', '1203-01-01', '1203-01-11')).toBeCloseTo(0.5, 6)
    expect(timelineTFromDateRaw('1202-12-31', '1203-01-01', '1203-01-11')).toBeLessThan(0)
    expect(timelineTFromDateRaw('1203-01-12', '1203-01-01', '1203-01-11')).toBeGreaterThan(1)
    expect(timelineTFromDateRaw('不是日期', '1203-01-01', '1203-01-11')).toBeNull()
    expect(timelineDateAtT(0.5, '1203-01-01', '1203-01-11')).toEqual({
      year: 1203,
      month: 1,
      day: 6,
    })
    expect(timelineDateAtT(-1, '1203-01-01', '1203-01-11')).toEqual({
      year: 1203,
      month: 1,
      day: 1,
    })
  })

  it('按天吸附，并对齐时间轴起点', () => {
    expect(timelineSnapDate('1203-01-06', 5, '1203-01-01')).toBe('1203-01-06')
    expect(timelineSnapDate('1203-01-08', 5, '1203-01-01')).toBe('1203-01-06')
    expect(timelineSnapDate('1203-01-09', 5, '1203-01-01')).toBe('1203-01-11')
    expect(timelineSnapDate('1203-01-03', 5, '1203-01-01')).toBe('1203-01-01')
    expect(timelineSnapDate('1203-01-07', 1)).toBe('1203-01-07')
  })

  it('自动刻度按跨度切换', () => {
    expect(autoTimelineScale(30)).toBe('day')
    expect(autoTimelineScale(200)).toBe('month')
    expect(autoTimelineScale(4000)).toBe('year')
  })

  it('日 / 月 / 年刻度生成且落在范围内', () => {
    const dayTicks = timelineTicks('1203-01-01', '1203-01-11', 'day', 5)
    expect(dayTicks.length).toBeGreaterThanOrEqual(2)
    expect(dayTicks[0].t).toBe(0)
    expect(dayTicks.every((tick) => tick.t >= 0 && tick.t <= 1)).toBe(true)

    const monthTicks = timelineTicks('1203-01-01', '1203-12-31', 'month', 6)
    expect(monthTicks.length).toBeGreaterThanOrEqual(2)
    expect(monthTicks[0].label).toContain('1203')

    const yearTicks = timelineTicks('1000-01-01', '1400-12-31', 'year', 8)
    expect(yearTicks.length).toBeGreaterThanOrEqual(3)
    expect(yearTicks.every((tick) => tick.label.endsWith('年'))).toBe(true)
  })
})
