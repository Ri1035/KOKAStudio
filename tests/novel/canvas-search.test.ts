import { describe, expect, it } from 'vitest'
import {
  matchCanvasNodes,
  nodeFilterKindOf,
  searchableTextOfNode,
} from '@/features/canvas-index/canvas-search'
import type { CanvasIndexNode } from '@/features/canvas-index/types'

function makeNodes(): CanvasIndexNode[] {
  return [
    {
      id: 'char-1',
      type: 'canvasEntity',
      position: { x: 300, y: 10 },
      data: {
        ref: { entityType: 'character', entityId: 1 },
        snapshot: {
          label: '沈砚',
          subtitle: '见习测绘师',
          imageKind: 'avatar',
          fields: { faction: '港务公所' },
          tags: ['主角'],
        },
      },
    },
    {
      id: 'ev-1',
      type: 'canvasEntity',
      position: { x: 100, y: 20 },
      data: {
        ref: { entityType: 'event', entityId: 1 },
        snapshot: {
          label: '灯塔熄灭',
          subtitle: '1294-04-02',
          imageKind: 'header',
          fields: { time: '1294-04-02', location: '北堤灯塔' },
          tags: ['转折'],
        },
      },
    },
    {
      id: 'ch-1',
      type: 'canvasChapter',
      position: { x: 80, y: 260 },
      data: { entryId: 11, title: '第二章·七分钟黑夜' },
    },
    {
      id: 'note-1',
      type: 'canvasNote',
      position: { x: 400, y: 260 },
      data: { text: '记得补写沈砚在灯塔下的独白', onChange: () => {}, onRemove: () => {} },
    },
    {
      id: 'tl-1',
      type: 'canvasTimeline',
      position: { x: 120, y: 480 },
      data: { startYear: 1294, endYear: 1295, startDate: '1294-03-01', endDate: '1294-11-30' },
    },
  ]
}

describe('M66 画布聚光灯检索与类型筛选', () => {
  it('正确归类节点类型并统计各类数量', () => {
    const nodes = makeNodes()
    expect(nodes.map(nodeFilterKindOf)).toEqual([
      'character',
      'event',
      'chapter',
      'note',
      'timeline',
    ])

    const idle = matchCanvasNodes(nodes, { query: '', kind: 'all' })
    expect(idle.active).toBe(false)
    expect(idle.matchedIds).toEqual([])
    expect(idle.countsByKind).toEqual({
      all: 5,
      character: 1,
      event: 1,
      chapter: 1,
      note: 1,
      timeline: 1,
      other: 0,
    })
  })

  it('支持多关键词 AND 匹配、类型过滤并按阅读序排列命中节点', () => {
    const nodes = makeNodes()

    // 搜索「沈砚」命中顶部角色卡与底部便签，按 y 再按 x 排序
    const byKeyword = matchCanvasNodes(nodes, { query: '沈砚', kind: 'all' })
    expect(byKeyword.active).toBe(true)
    expect(byKeyword.matchedIds).toEqual(['char-1', 'note-1'])

    // 空格分词多关键词 AND 匹配：同时含「沈砚」与「灯塔」只命中 note-1
    const multiToken = matchCanvasNodes(nodes, { query: '沈砚 灯塔', kind: 'all' })
    expect(multiToken.matchedIds).toEqual(['note-1'])

    // 按类型筛选事件卡
    const eventsOnly = matchCanvasNodes(nodes, { query: '', kind: 'event' })
    expect(eventsOnly.active).toBe(true)
    expect(eventsOnly.matchedIds).toEqual(['ev-1'])

    // 节点全文提取包含时间轴起止日期与标签字段
    expect(searchableTextOfNode(nodes[4])).toContain('1294-03-01')
    expect(searchableTextOfNode(nodes[1])).toContain('北堤灯塔')
  })
})
