import { describe, expect, it } from 'vitest'
import { normalizeWorldlines } from '@/features/worldlines/types'
import {
  buildRadialLayout,
  RADIAL_SAME_ANGLE_JITTER,
} from '@/features/timeline/radial-layout'
import type { TimelineEvent } from '@/features/timeline/types'

function event(
  id: number,
  time: string,
  worldlines?: string[],
  isMajor = false,
): TimelineEvent {
  return {
    id,
    title: `事件 ${id}`,
    time,
    ...(worldlines === undefined ? {} : { worldlines }),
    summary: '',
    isMajor,
  }
}

const lines = normalizeWorldlines([
  { id: 'main', name: '主线', kind: 'main' },
  { id: 'wl-good', name: '向好', kind: 'good', parentId: 'main', order: 1 },
  { id: 'wl-bad', name: '崩坏', kind: 'bad', parentId: 'main', order: 2 },
])

const base = {
  worldlines: lines,
  width: 760,
  height: 760,
}

describe('径向布局', () => {
  it('空事件不产生 item 或年份刻度', () => {
    const layout = buildRadialLayout({ ...base, events: [] })

    expect(layout.items).toEqual([])
    expect(layout.ticks).toEqual([])
    expect(layout.rings.map((ring) => ring.worldline.id)).toEqual([
      'main',
      'wl-good',
      'wl-bad',
    ])
  })

  it('时间从 12 点方向开始顺时针推进', () => {
    const layout = buildRadialLayout({
      ...base,
      events: [event(1, '1000'), event(2, '1005')],
    })

    expect(layout.items[0].angle).toBeCloseTo(-Math.PI / 2, 5)
    expect(layout.items[0].x).toBeCloseTo(layout.centerX, 5)
    expect(layout.items[0].y).toBeLessThan(layout.centerY)
    expect(layout.items[1].angle).toBeGreaterThan(layout.items[0].angle)
  })

  it('主线在最小环，副线逐层向外', () => {
    const layout = buildRadialLayout({
      ...base,
      events: [
        event(1, '1000', undefined),
        event(2, '1000', ['wl-good']),
        event(3, '1000', ['wl-bad']),
      ],
    })

    expect(layout.rings[0].radius).toBeLessThan(layout.rings[1].radius)
    expect(layout.rings[1].radius).toBeLessThan(layout.rings[2].radius)
    expect(layout.items.map((item) => item.hostLineId)).toEqual(['main', 'wl-good', 'wl-bad'])
  })

  it('同时属于主线和副线的事件落在最深副线，只画一次', () => {
    const layout = buildRadialLayout({
      ...base,
      events: [event(1, '1000', ['main', 'wl-good'])],
    })

    expect(layout.items).toHaveLength(1)
    expect(layout.items[0].hostLineId).toBe('wl-good')
    expect(layout.items[0].ringIndex).toBe(1)
  })

  it('非法时间与无时间事件被跳过', () => {
    const layout = buildRadialLayout({
      ...base,
      events: [event(1, '不是年份'), event(2, ''), event(3, '1000')],
    })

    expect(layout.items.map((item) => item.event.id)).toEqual([3])
  })

  it('同环同角度的事件用半径错位避免完全重叠', () => {
    const layout = buildRadialLayout({
      ...base,
      events: [event(1, '1000'), event(2, '1000')],
    })

    expect(layout.items).toHaveLength(2)
    expect(layout.items[0].radius).toBe(layout.rings[0].radius)
    expect(layout.items[1].radius).toBe(layout.rings[0].radius + RADIAL_SAME_ANGLE_JITTER)
  })

  it('年份刻度按跨度取步长，覆盖首尾年份', () => {
    const layout = buildRadialLayout({
      ...base,
      events: [event(1, '1183'), event(2, '1203')],
    })

    expect(layout.ticks[0].year).toBe(1183)
    expect(layout.ticks.at(-1)?.year).toBe(1203)
    expect(layout.ticks).toHaveLength(21)
  })
})
