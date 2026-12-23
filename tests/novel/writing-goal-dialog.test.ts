import { describe, expect, it } from 'vitest'
import { validateWritingGoalInput } from '@/features/novel/components/WritingGoalDialog'

const DEADLINE = '2026-12-31'

describe('WritingGoalDialog input validation', () => {
  it.each([
    ['', '80000'],
    ['   ', '80000'],
    ['500', ''],
    ['500', '\t'],
  ])('rejects an empty daily or total target instead of converting it to zero', (daily, total) => {
    expect(validateWritingGoalInput(daily, total, '')).toEqual({
      ok: false,
      error: '请填写每日目标和全书目标字数',
    })
  })

  it.each([
    ['abc', '80000'],
    ['-1', '80000'],
    ['Infinity', '80000'],
    ['500', 'NaN'],
    ['500', '-1'],
  ])('rejects non-finite, non-numeric or negative targets', (daily, total) => {
    expect(validateWritingGoalInput(daily, total, '')).toEqual({
      ok: false,
      error: '目标字数需要是 0 或正数',
    })
  })

  it('keeps explicit zero as a valid daily and total target', () => {
    expect(validateWritingGoalInput('0', '0', '')).toEqual({
      ok: true,
      goal: { dailyTarget: 0, totalTarget: 0, deadline: null },
    })
  })

  it('returns a normalized goal for valid input', () => {
    expect(validateWritingGoalInput('1000', '120000', DEADLINE)).toEqual({
      ok: true,
      goal: { dailyTarget: 1000, totalTarget: 120000, deadline: DEADLINE },
    })
  })
})
