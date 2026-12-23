import { describe, expect, it } from 'vitest'
import type { WorldEntry } from '@/types'
import { findContinueWritingTarget } from '@/features/dashboard/continue-writing'

function entry(id: number, parentId: number | null, updatedAt: number, title: string): WorldEntry {
  return { id, parentId, title, category: '小说', content: '', updatedAt, order: id } as WorldEntry
}

describe('continue writing target', () => {
  it('chooses the most recently active book and its most recently edited chapter', () => {
    const target = findContinueWritingTarget([
      entry(1, null, 10, '旧书'),
      entry(2, 1, 80, '旧书第一章'),
      entry(3, null, 20, '纸上港'),
      entry(4, 3, 40, '序章'),
      entry(5, 3, 90, '新章'),
    ])
    expect(target).toMatchObject({ book: { id: 3 }, chapter: { id: 5 }, chapterCount: 2, activityAt: 90 })
  })

  it('opens the book root when there are no chapters', () => {
    expect(findContinueWritingTarget([entry(9, null, 1, '空书')])).toMatchObject({
      book: { id: 9 }, chapter: { id: 9 }, chapterCount: 0,
    })
  })

  it('returns no fake target for an empty library and ignores orphan cycles', () => {
    expect(findContinueWritingTarget([])).toBeNull()
    const orphan = entry(1, 2, 10, '孤儿')
    const cycle = entry(2, 1, 20, '循环')
    expect(findContinueWritingTarget([orphan, cycle])).toBeNull()
  })
})
