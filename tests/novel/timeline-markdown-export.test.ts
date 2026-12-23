import { describe, expect, it } from 'vitest'
import { renderChronicleMarkdown } from '@/features/timeline/export-chronicle-markdown'
import type { TimelineEvent } from '@/features/timeline/types'
import type { Worldline } from '@/features/worldlines/types'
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

const mainOnly: Worldline[] = [
  { id: 'main', name: '主线', kind: 'main', parentId: null, color: '#333333', direction: 'forward', order: 0 },
]

describe('M66 大事年表 Markdown / GFM 对照表导出', () => {
  it('编年列表模式输出年月分层、间隔折叠、角色周岁、章节与倒叙、未标日期及体检摘要', () => {
    const md = renderChronicleMarkdown({
      title: '纸上港大事年表',
      events: [
        ev({
          id: 1,
          title: '雾中收信',
          time: '1294-03-12',
          location: '白鸦邮局',
          summary: '沈砚收到寄往明天的信。',
          isMajor: true,
          characters: [1, 2],
          tags: [10],
        }),
        ev({
          id: 2,
          title: '灯塔熄灭',
          time: '1294-04-02',
          endTime: '1294-04-04',
          location: '北堤灯塔',
          characters: [1],
        }),
        ev({
          id: 3,
          title: '十年前旧事',
          time: '1284-01-10',
          characters: [1],
        }),
        ev({
          id: 4,
          title: '待定伏笔',
          time: '',
          isMajor: true,
          summary: '等待定档期',
        }),
      ],
      characters: [
        { id: 1, name: '沈砚', birthday: '1272-02-19', isMajor: true },
        { id: 2, name: '莫铃', birthday: '1270-04-01', isMajor: true },
      ],
      worldlines: mainOnly,
      tags: [{ id: 10, name: '悬疑' }],
      novelEntries: [
        chapter({ id: 100, title: '纸上港', parentId: null, order: 1 }),
        chapter({ id: 101, title: '第一章·收信', parentId: 100, order: 1, linkedEventIds: [1] }),
        chapter({ id: 102, title: '第二章·十年前', parentId: 100, order: 2, linkedEventIds: [3] }),
      ],
      layout: 'list',
      compareBy: 'none',
      showGaps: true,
    })

    expect(md).toContain('# 纸上港大事年表')
    expect(md).toContain('## 1294年')
    expect(md).toContain('### 3月')
    expect(md).toContain('★ **雾中收信**')
    expect(md).toContain('地点：白鸦邮局')
    expect(md).toContain('沈砚（22岁）、莫铃（23岁）')
    expect(md).toContain('章节：第一章·收信')
    expect(md).toContain('#悬疑')
    expect(md).toContain('共 3 天')
    expect(md).toContain('间隔 20 天')
    expect(md).toContain('第二章·十年前（倒叙）')
    expect(md).toContain('## 未标注日期（1）')
    expect(md).toContain('## 连续性体检摘要')
  })

  it('对照总表模式支持 GFM 多栏对照并正确转义竖线与换行', () => {
    const md = renderChronicleMarkdown({
      title: '双主角对照年表',
      events: [
        ev({
          id: 1,
          title: '港口 | 会面',
          time: '1294-03-12',
          location: '白鸦邮局',
          summary: '第一行\n第二行',
          characters: [1, 2],
        }),
        ev({
          id: 2,
          title: '独自潜入',
          time: '1294-03-15',
          characters: [2],
        }),
      ],
      characters: [
        { id: 1, name: '沈砚', isMajor: true },
        { id: 2, name: '莫铃', isMajor: true },
      ],
      worldlines: mainOnly,
      layout: 'table',
      compareBy: 'character',
      showGaps: true,
    })

    expect(md).toContain('| 日期 | 莫铃 | 沈砚 |')
    expect(md).toContain('| :--- | :--- | :--- |')
    expect(md).toContain('港口 \\| 会面')
    expect(md).toContain('*间隔 2 天*')
    expect(md).toContain('| 1294-03-15 | **独自潜入** | — |')
  })
})
