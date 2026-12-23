import { describe, expect, it } from 'vitest'
import { buildNarrativeLayout } from '@/features/timeline/narrative-layout'
import { compareTimelineEvents, compareTimelineTime } from '@/features/timeline/time-order'
import type { TimelineEvent } from '@/features/timeline/types'

function event(id: number, time: string): TimelineEvent {
  return { id, title: `事件 ${id}`, time, summary: '', isMajor: false }
}

describe('时间线统一排序', () => {
  it('同年按月份、日期排序，不再只比年份', () => {
    expect(compareTimelineTime('1000-01-01', '1000-12-01')).toBeLessThan(0)
    expect(compareTimelineTime('1000-12-01', '1000-01-31')).toBeGreaterThan(0)
  })

  it('缺月 / 缺日按年初处理', () => {
    expect(compareTimelineTime('1000', '1000-01-01')).toBeLessThan(0)
    expect(compareTimelineTime('1000-02', '1000-02-01')).toBeLessThan(0)
  })

  it('负年份按数值比较，不按字符串字典序', () => {
    expect(compareTimelineTime('-2000', '-1000')).toBeLessThan(0)
    expect(compareTimelineTime('-1000-12', '-1000-01')).toBeGreaterThan(0)
  })

  it('同一时间用 id 兜底，排序稳定', () => {
    expect(compareTimelineEvents(event(2, '1000-01-01'), event(1, '1000-01-01'))).toBeGreaterThan(0)
  })

  it('空时间不是公元 0 年：排在所有合法年份之后', () => {
    // 新建事件默认 time 为空串；Number('') 是 0，漏掉守卫会把它们排到负年份之后、正年份之前
    expect(compareTimelineTime('', '2020')).toBeGreaterThan(0)
    expect(compareTimelineTime('', '-100')).toBeGreaterThan(0)
    expect(compareTimelineTime(' ', '2020')).toBeGreaterThan(0)
    expect(compareTimelineTime('不详', '2020')).toBeGreaterThan(0)
    const sorted = [
      event(1, '2020'),
      event(2, ''),
      event(3, '1999'),
      event(4, '不详'),
      event(5, '-500'),
    ].sort(compareTimelineEvents)
    expect(sorted.map((item) => item.id)).toEqual([5, 3, 1, 2, 4])
  })

  it('叙事节拍把未标日期的事件排在故事末尾，而不是第一幕开头', () => {
    const layout = buildNarrativeLayout({
      events: [event(1, '721-03-01'), event(2, ''), event(3, '721-02-01')],
      width: 1000,
      height: 600,
    })
    const ids = layout.points.map((point) => point.event.id)
    expect(ids).toEqual([3, 1, 2])
  })

  })
