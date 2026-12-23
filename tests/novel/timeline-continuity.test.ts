import { describe, expect, it } from 'vitest'
import {
  analyzeChronicleContinuity,
  computeAgeAtDate,
  formatAgeLabel,
  orderNovelChapters,
} from '@/features/timeline/chronicle-continuity'
import type { TimelineEvent } from '@/features/timeline/types'
import type { WorldEntry } from '@/types'

function ev(over: Partial<TimelineEvent> & Pick<TimelineEvent, 'id' | 'title' | 'time'>): TimelineEvent {
  return {
    summary: '',
    isMajor: false,
    ...over,
  }
}

function chapter(
  over: Partial<WorldEntry> & Pick<WorldEntry, 'id' | 'title' | 'parentId'>,
): WorldEntry {
  const now = Date.now()
  return {
    content: '',
    category: '小说',
    order: 0,
    isConcept: false,
    relations: [],
    references: [],
    tags: [],
    createdAt: now,
    updatedAt: now,
    deleted: false,
    _syncStatus: 'synced',
    _lastModified: now,
    ...over,
  }
}

describe('M65 角色当日周岁推算', () => {
  it('精确按公历年月日判断当年是否已过生日', () => {
    expect(computeAgeAtDate('1272-02-19', '1294-02-18')).toBe(21)
    expect(computeAgeAtDate('1272-02-19', '1294-02-19')).toBe(22)
    expect(computeAgeAtDate('1272-02-19', '1294-03-12')).toBe(22)
    expect(computeAgeAtDate('1270-04-01', '1294-03-12')).toBe(23)
    expect(computeAgeAtDate('1270-04-01', '1294-04-18')).toBe(24)
    expect(computeAgeAtDate('1272-02-19', '1272-02-18')).toBe(-1)
    expect(computeAgeAtDate('1272-02-19', '1270-05-01')).toBe(-2)
    expect(computeAgeAtDate('1272', '1294-01-01')).toBe(22)
    expect(computeAgeAtDate('不详', '1294-03-12')).toBeNull()
    expect(formatAgeLabel(22)).toBe('22岁')
    expect(formatAgeLabel(-1)).toBe('未出生')
  })
})

describe('M65 年表连续性体检与章节联动', () => {
  it('识别起止日期倒挂、未出生参演与同日异地冲突', () => {
    const report = analyzeChronicleContinuity({
      characters: [
        { id: 1, name: '沈砚', birthday: '1272-02-19' },
        { id: 2, name: '莫铃', birthday: '1270-04-01' },
      ],
      events: [
        ev({
          id: 1,
          title: '起止倒挂事件',
          time: '1294-05-10',
          endTime: '1294-05-08',
          location: '白鸦邮局',
          characters: [1],
        }),
        ev({
          id: 2,
          title: '出生前事件',
          time: '1271-06-01',
          location: '旧灯塔',
          characters: [1, 2],
        }),
        ev({
          id: 3,
          title: '上午现身码头',
          time: '1294-06-01',
          location: '东埠码头',
          characters: [2],
        }),
        ev({
          id: 4,
          title: '同日现身书库',
          time: '1294-06-01',
          location: '潮下书库',
          characters: [2],
        }),
      ],
    })

    expect(report.counts.error).toBe(2)
    expect(report.counts.warning).toBe(1)
    expect(report.issues.map((i) => i.kind)).toEqual([
      'inverted-range',
      'before-birth',
      'same-day-multi-location',
    ])
    expect(report.characterAgesByEvent[2]).toEqual([
      { characterId: 1, name: '沈砚', age: -1, beforeBirth: true, label: '未出生' },
      { characterId: 2, name: '莫铃', age: 1, beforeBirth: false, label: '1岁' },
    ])
  })

  it('按书架树顺序匹配关联章节并识别倒叙与缺日期重要事件', () => {
    const entries: WorldEntry[] = [
      chapter({ id: 100, title: '纸上港', parentId: null, order: 1 }),
      chapter({ id: 101, title: '第一章·初遇', parentId: 100, order: 1, linkedEventIds: [10] }),
      chapter({ id: 102, title: '第二章·回忆十年前', parentId: 100, order: 2, linkedEventIds: [11] }),
      chapter({ id: 103, title: '第三章·尾声', parentId: 100, order: 3 }),
    ]

    const ordered = orderNovelChapters(entries)
    expect(ordered.map((c) => c.title)).toEqual([
      '第一章·初遇',
      '第二章·回忆十年前',
      '第三章·尾声',
    ])

    const report = analyzeChronicleContinuity({
      novelEntries: entries,
      events: [
        ev({ id: 10, title: '港口重逢', time: '1294-04-01', isMajor: true }),
        ev({ id: 11, title: '十年前海难', time: '1284-03-12', isMajor: true }),
        ev({
          id: 12,
          title: '终章黎明',
          time: '1294-11-01',
          narrative: { chapter: '第三章·尾声' },
        }),
        ev({ id: 13, title: '未定日期关键伏笔', time: '', isMajor: true }),
      ],
    })

    expect(report.chaptersByEvent[10]?.[0]).toMatchObject({
      chapterId: 101,
      title: '第一章·初遇',
      isFlashback: false,
    })
    expect(report.chaptersByEvent[11]?.[0]).toMatchObject({
      chapterId: 102,
      title: '第二章·回忆十年前',
      isFlashback: true,
    })
    expect(report.chaptersByEvent[12]?.[0]).toMatchObject({
      chapterId: 103,
      title: '第三章·尾声',
      isFlashback: false,
    })

    expect(report.issues.some((i) => i.kind === 'chapter-flashback' && i.eventId === 11)).toBe(true)
    expect(report.issues.some((i) => i.kind === 'untimed-major' && i.eventId === 13)).toBe(true)
    expect(report.counts.error).toBe(0)
  })
})
