import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WRITING_GOAL,
  EMPTY_WRITING_PROGRESS,
  bookDayWords,
  daysUntil,
  lastNDays,
  localDateKey,
  normalizeProgress,
  observeWriting,
  progressPercent,
  remainingWords,
  setBookGoal,
  shiftDateKey,
  todayWords,
  writingStreak,
  type WritingProgressData,
} from '@/features/novel/progress'

const at = (year: number, month: number, day: number, hour = 10) => new Date(year, month - 1, day, hour)

function observe(
  data: WritingProgressData,
  total: number,
  date: Date,
): WritingProgressData {
  return observeWriting(data, 'novel:8', '星声', total, date).data
}

describe('novel writing progress', () => {
  it('uses the local calendar day, not UTC', () => {
    expect(localDateKey(at(2026, 1, 1, 23))).toBe('2026-01-01')
    expect(shiftDateKey('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('starts today at zero and only counts later net growth', () => {
    const day = at(2026, 12, 1)
    const first = observe(EMPTY_WRITING_PROGRESS, 1_000, day)
    expect(todayWords(first.books['novel:8'], day)).toBe(0)
    const second = observe(first, 1_120, day)
    expect(todayWords(second.books['novel:8'], day)).toBe(120)
    // 删掉 70 字，不产生负进度；峰值仍记 1,120
    const third = observe(second, 1_050, day)
    expect(todayWords(third.books['novel:8'], day)).toBe(120)
    expect(third.books['novel:8'].days['2026-12-01']).toEqual({ start: 1_000, peak: 1_120 })
  })

  it('resets the daily start on a new day', () => {
    const day1 = observe(EMPTY_WRITING_PROGRESS, 1_000, at(2026, 12, 1))
    const day2 = observe(day1, 1_000, at(2026, 12, 2))
    expect(bookDayWords(day2.books['novel:8'], '2026-12-01')).toBe(0)
    expect(bookDayWords(day2.books['novel:8'], '2026-12-02')).toBe(0)
    const day2Later = observe(day2, 1_250, at(2026, 12, 2, 20))
    expect(todayWords(day2Later.books['novel:8'], at(2026, 12, 2, 21))).toBe(250)
  })

  it('counts a streak through today or from yesterday when today is empty', () => {
    let data = EMPTY_WRITING_PROGRESS
    data = observe(data, 100, at(2026, 11, 29))
    data = observe(data, 200, at(2026, 11, 29, 11))
    data = observe(data, 300, at(2026, 11, 30))
    data = observe(data, 450, at(2026, 11, 30, 12))
    data = observe(data, 500, at(2026, 12, 1))
    data = observe(data, 550, at(2026, 12, 1, 18))
    const book = data.books['novel:8']
    expect(writingStreak(book, at(2026, 12, 1, 19))).toBe(3)
    // 今天还没写：从昨天起算，断签不提前发生
    expect(writingStreak(book, at(2026, 12, 2, 9))).toBe(3)
  })

  it('builds a seven day window with zero-filled days', () => {
    let data = EMPTY_WRITING_PROGRESS
    data = observe(data, 100, at(2026, 11, 29))
    data = observe(data, 180, at(2026, 11, 29, 12))
    data = observe(data, 240, at(2026, 12, 1))
    data = observe(data, 380, at(2026, 12, 1, 18))
    const week = lastNDays(data.books['novel:8'], at(2026, 12, 1, 18))
    expect(week).toHaveLength(7)
    expect(week.at(-1)).toEqual({ date: '2026-12-01', words: 140 })
    expect(week.at(-2)).toEqual({ date: '2026-11-30', words: 0 })
    expect(week[0].date).toBe('2026-11-25')
  })

  it('normalizes malformed progress and clamps goals', () => {
    const normalized = normalizeProgress({
      version: 1,
      books: {
        'novel:8': {
          title: '星声',
          goal: { dailyTarget: -5, totalTarget: 99_999_999, deadline: '2026-02-30' },
          days: {
            '2026-12-01': { start: 100, peak: 80 },
            'bad-date': { start: 1, peak: 2 },
          },
          updatedAt: 123,
        },
        broken: null,
      },
    })
    expect(Object.keys(normalized.books)).toEqual(['novel:8'])
    expect(normalized.books['novel:8'].goal.dailyTarget).toBe(0)
    expect(normalized.books['novel:8'].goal.totalTarget).toBe(10_000_000)
    expect(normalized.books['novel:8'].goal.deadline).toBeNull()
    expect(normalized.books['novel:8'].days['2026-12-01']).toEqual({ start: 100, peak: 100 })
    expect(normalized.books['novel:8'].days['bad-date']).toBeUndefined()
  })

  it('updates goals without dropping the existing days', () => {
    const day = at(2026, 12, 1)
    const data = observe(EMPTY_WRITING_PROGRESS, 1_000, day)
    const result = setBookGoal(data, 'novel:8', '星声', {
      ...DEFAULT_WRITING_GOAL,
      dailyTarget: 800,
      totalTarget: 100_000,
      deadline: '2026-12-31',
    }, day)
    expect(result.book.goal.dailyTarget).toBe(800)
    expect(result.book.goal.totalTarget).toBe(100_000)
    expect(result.book.days['2026-12-01']).toEqual({ start: 1_000, peak: 1_000 })
  })

  it('computes total progress, remaining words, and deadline days', () => {
    expect(progressPercent(40_000, { dailyTarget: 500, totalTarget: 80_000, deadline: null })).toBe(50)
    expect(remainingWords(79_500, { dailyTarget: 500, totalTarget: 80_000, deadline: null })).toBe(500)
    expect(daysUntil('2026-12-10', at(2026, 12, 1))).toBe(9)
    expect(daysUntil('2026-12-01', at(2026, 12, 1))).toBe(0)
    expect(daysUntil('2026-12-02', new Date(2026, 11, 1, 23, 59))).toBe(1)
    expect(daysUntil('2026-11-30', at(2026, 12, 1))).toBe(-1)
    expect(daysUntil(null)).toBeNull()
  })
})