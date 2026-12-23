import { describe, expect, it } from 'vitest'
import {
  hasRecordedWords,
  mergeImportedProgress,
  observeWriting,
  type BookWritingProgress,
  type WritingProgressData,
} from '@/features/novel/progress'

function book(days: Record<string, { start: number; peak: number }>, title = '纸上港'): BookWritingProgress {
  return { title, goal: { dailyTarget: 500, totalTarget: 10000, deadline: null }, days, updatedAt: 1 }
}

describe('hasRecordedWords', () => {
  it('只有起点没有增长的记录不算「写过字」', () => {
    expect(hasRecordedWords(undefined)).toBe(false)
    expect(hasRecordedWords(book({}))).toBe(false)
    expect(hasRecordedWords(book({ '2026-12-01': { start: 384, peak: 384 } }))).toBe(false)
    expect(hasRecordedWords(book({ '2026-12-01': { start: 384, peak: 420 } }))).toBe(true)
  })
})

describe('mergeImportedProgress', () => {
  const history: WritingProgressData = {
    version: 1,
    books: {
      'novel:1': book({ '2026-11-28': { start: 1000, peak: 1600 }, '2026-11-29': { start: 1600, peak: 2300 } }),
      'novel:2': book({ '2026-11-28': { start: 0, peak: 800 } }, '另一本'),
    },
  }

  it('目标为空时整份恢复', () => {
    const merged = mergeImportedProgress({ version: 1, books: {} }, history)
    expect(merged.restoredBooks).toBe(2)
    expect(Object.keys(merged.data.books).sort()).toEqual(['novel:1', 'novel:2'])
  })

  it('目标只有空起点记录的书被替换成备份历史', () => {
    const existing: WritingProgressData = {
      version: 1,
      books: { 'novel:1': book({ '2026-12-01': { start: 384, peak: 384 } }) },
    }
    const merged = mergeImportedProgress(existing, history)
    expect(merged.restoredBooks).toBe(2)
    expect(Object.keys(merged.data.books['novel:1']!.days).sort()).toEqual(['2026-11-28', '2026-11-29'])
  })

  it('目标已有真实写作记录的书保留目标，备份里多出来的书仍然补进来', () => {
    const existing: WritingProgressData = {
      version: 1,
      books: { 'novel:1': book({ '2026-12-01': { start: 10, peak: 120 } }) },
    }
    const merged = mergeImportedProgress(existing, history)
    expect(merged.restoredBooks).toBe(1)
    expect(merged.data.books['novel:1']!.days).toEqual({ '2026-12-01': { start: 10, peak: 120 } })
    expect(merged.data.books['novel:2']).toBeDefined()
    expect(merged.data.books['novel:2']!.title).toBe('另一本')
  })

  it('备份里的坏数据先归一再合并', () => {
    const dirty = { version: 1, books: { 'novel:1': { title: '  ', days: { 'bad-date': {} } } } } as unknown
    const merged = mergeImportedProgress({ version: 1, books: {} }, dirty as WritingProgressData)
    expect(merged.restoredBooks).toBe(1)
    expect(merged.data.books['novel:1']!.title).toBe('未命名作品')
    expect(merged.data.books['novel:1']!.days).toEqual({})
  })
})

describe('observeWriting 标题归一', () => {
  it('传入带首尾空格的标题不会每次观察都判定「变了」', () => {
    const first = observeWriting({ version: 1, books: {} }, 'novel:1', '纸上港', 100, new Date(2026, 11, 1, 9))
    expect(first.changed).toBe(true)
    const second = observeWriting(first.data, 'novel:1', '  纸上港  ', 100, new Date(2026, 11, 1, 9, 1))
    expect(second.changed).toBe(false)
    expect(second.data).toBe(first.data)
    expect(second.book.title).toBe('纸上港')
  })
})
