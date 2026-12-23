import { describe, expect, it } from 'vitest'
import {
  buildNarrativeLayout,
  narrativeById,
  NARRATIVE_ACT_LABELS,
  NARRATIVE_BEATS,
} from '@/features/timeline/narrative-layout'
import type { EventNarrative } from '@/types'
import type { TimelineEvent } from '@/features/timeline/types'

function event(id: number, time: string, narrative?: EventNarrative): TimelineEvent {
  return {
    id,
    title: `事件 ${id}`,
    time,
    summary: '',
    isMajor: false,
    ...(narrative === undefined ? {} : { narrative }),
  }
}

describe('叙事节拍布局', () => {
  it('空事件不产生点或幕带', () => {
    const layout = buildNarrativeLayout({ events: [], width: 900, height: 620 })

    expect(layout.points).toEqual([])
    expect(layout.acts).toEqual([])
    expect(layout.minOrder).toBe(0)
    expect(layout.maxOrder).toBe(0)
  })

  it('无叙事字段时按时间排序，并按顺序三等分幕', () => {
    const layout = buildNarrativeLayout({
      events: [
        event(3, '1003'),
        event(1, '1001'),
        event(2, '1002'),
        event(6, '1006'),
        event(4, '1004'),
        event(5, '1005'),
      ],
      width: 900,
      height: 620,
    })

    expect(layout.points.map((point) => point.event.id)).toEqual([1, 2, 3, 4, 5, 6])
    expect(layout.points.map((point) => point.act)).toEqual([1, 1, 2, 2, 3, 3])
    expect(layout.points.map((point) => point.order)).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('显式幕与叙事顺序覆盖默认值，且点落在该幕内', () => {
    const layout = buildNarrativeLayout({
      events: [
        event(1, '1001', { act: 3, order: 1 }),
        event(2, '1002', { act: 1, order: 99 }),
      ],
      width: 900,
      height: 620,
    })

    const first = layout.points.find((point) => point.event.id === 1)
    const second = layout.points.find((point) => point.event.id === 2)
    expect(first?.act).toBe(3)
    expect(second?.act).toBe(1)
    expect(second?.order).toBe(99)
    expect(second?.x).toBeGreaterThan(layout.acts[0].startX)
    expect(second?.x).toBeLessThan(layout.acts[0].endX)
  })

  it('张力 100 靠近顶部，0 靠近情绪中线，缺省不画点', () => {
    const layout = buildNarrativeLayout({
      events: [
        event(1, '1001', { tension: 100 }),
        event(2, '1002', { tension: 0 }),
        event(3, '1003'),
      ],
      width: 900,
      height: 620,
    })

    expect(layout.points[0].tensionY).toBeCloseTo(layout.plotTop + 12, 5)
    expect(layout.points[1].tensionY).toBeCloseTo(layout.zeroY - 12, 5)
    expect(layout.points[2].tensionY).toBeNull()
  })

  it('情绪正负映射到中线两侧，0 落在中线上', () => {
    const layout = buildNarrativeLayout({
      events: [
        event(1, '1001', { emotion: 100 }),
        event(2, '1002', { emotion: 0 }),
        event(3, '1003', { emotion: -100 }),
      ],
      width: 900,
      height: 620,
    })

    expect(layout.points[0].emotionY).toBeLessThan(layout.zeroY)
    expect(layout.points[1].emotionY).toBeCloseTo(layout.zeroY, 5)
    expect(layout.points[2].emotionY).toBeGreaterThan(layout.zeroY)
  })

  it('跳过角色 / 国家伪节点，索引按事件 id 可查', () => {
    const layout = buildNarrativeLayout({
      events: [event(1, '1001'), { ...event(2, '1002'), kind: 'birth' }],
      width: 900,
      height: 620,
    })

    expect(layout.points).toHaveLength(1)
    expect(narrativeById(layout).get(1)?.event.title).toBe('事件 1')
    expect(narrativeById(layout).get(2)).toBeUndefined()
  })

  it('宽度有下限，幕标签和节拍库完整', () => {
    const layout = buildNarrativeLayout({
      events: [event(1, '1001')],
      width: 100,
      height: 100,
    })

    expect(layout.width).toBe(320)
    expect(layout.height).toBe(260)
    expect(layout.acts).toHaveLength(3)
    expect(layout.acts.map((act) => act.label)).toEqual([...NARRATIVE_ACT_LABELS])
    expect(NARRATIVE_BEATS).toHaveLength(15)
  })
})