import { describe, expect, it } from 'vitest'
import { buildDateTicks, parseYearFraction } from '@/features/timeline/utils'

describe('timeline date scale', () => {
  it('keeps year-only coordinates unchanged', () => {
    expect(parseYearFraction('1203')).toBe(1203)
    expect(parseYearFraction('前1203')).toBeNull()
  })

  it('places month and day inside the year', () => {
    const july = parseYearFraction('1203-07-02')
    expect(july).not.toBeNull()
    expect(july!).toBeGreaterThan(1203.49)
    expect(july!).toBeLessThan(1203.51)
    expect(parseYearFraction('1203-01-01')).toBe(1203)
  })

  it('uses month ticks when the zoom is dense enough', () => {
    const ticks = buildDateTicks(1203, 1, 600, 20)
    expect(ticks.length).toBeGreaterThan(6)
    expect(ticks.some((tick) => tick.label === '7月')).toBe(true)
    expect(ticks.every((tick) => tick.label !== undefined)).toBe(true)
  })

  it('uses weekly ticks at high zoom and daily ticks at day zoom', () => {
    const weekly = buildDateTicks(1203, 0.02, 20_000, 20)
    expect(weekly.length).toBeGreaterThan(0)
    expect(weekly[0].label).toMatch(/^\d{1,2}\/\d{1,2}$/)

    const daily = buildDateTicks(2026.25, 0.02, 30_000, 20)
    expect(daily.length).toBeGreaterThanOrEqual(6)
    expect(daily.every((tick) => tick.label !== undefined)).toBe(true)
  })
})