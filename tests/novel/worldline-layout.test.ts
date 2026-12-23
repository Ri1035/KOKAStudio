import { describe, expect, it } from 'vitest'
import { normalizeWorldlines } from '@/features/worldlines/types'
import {
  buildSubwayGeometry,
  buildWorldlineMergeLinks,
  buildWorldlineRows,
} from '@/features/timeline/worldline-layout'
import type { TimelineEvent } from '@/features/timeline/types'
import { LANE_HEIGHT } from '@/features/timeline/constants'

function event(id: number, time: string, worldlines?: string[]): TimelineEvent {
  return {
    id,
    title: `事件 ${id}`,
    time,
    summary: '',
    isMajor: false,
    ...(worldlines === undefined ? {} : { worldlines }),
  }
}

describe('多线数轴布局', () => {
  const lines = normalizeWorldlines([
    { id: 'main', name: '主线', kind: 'main' },
    { id: 'wl-a', name: '镜像纪元', kind: 'reverse', order: 1 },
    { id: 'wl-b', name: '灰烬线', kind: 'bad', order: 2 },
  ])

  it('行按 order 排序、主线第一；未标记事件只进主线', () => {
    const { rows } = buildWorldlineRows({
      worldlines: lines,
      events: [event(1, '1000'), event(2, '1001', ['wl-a'])],
      yearRange: { rangeStart: 999, totalYears: 5 },
      pxPerYear: 10,
      leftPadding: 10,
      top: 0,
    })

    expect(rows.map((row) => row.worldline.id)).toEqual(['main', 'wl-a', 'wl-b'])
    expect(rows[0].items.map((item) => item.event.id)).toEqual([1])
    expect(rows[1].items.map((item) => item.event.id)).toEqual([2])
    expect(rows[2].items).toHaveLength(0)
  })

  it('同一事件属于两条线时两行都出现', () => {
    const { rows } = buildWorldlineRows({
      worldlines: lines,
      events: [event(1, '1000', ['main', 'wl-a'])],
      yearRange: { rangeStart: 999, totalYears: 5 },
      pxPerYear: 10,
      leftPadding: 10,
      top: 0,
    })

    expect(rows[0].items.map((item) => item.event.id)).toEqual([1])
    expect(rows[1].items.map((item) => item.event.id)).toEqual([1])
  })

  it('行高随 lane 增长，行与行连续不重叠', () => {
    const stacked = [
      event(1, '1000'),
      event(2, '1000'),
      event(3, '1001'),
    ]
    const { rows, totalHeight } = buildWorldlineRows({
      worldlines: lines,
      events: stacked,
      yearRange: { rangeStart: 999, totalYears: 5 },
      pxPerYear: 10,
      leftPadding: 10,
      top: 100,
    })

    const main = rows[0]
    expect(main.laneCount).toBeGreaterThan(1)
    expect(main.height).toBe(16 + 12 + main.laneCount * LANE_HEIGHT + 16)
    expect(main.lineY).toBe(main.top + 16)
    expect(main.nodeTop).toBe(main.lineY + 12)
    expect(rows[1].top).toBe(main.top + main.height)
    expect(totalHeight).toBe(rows.reduce((sum, row) => sum + row.height, 0))
  })
})

describe('汇合连线几何', () => {
  const lines = normalizeWorldlines([
    { id: 'main', name: '主线', kind: 'main' },
    { id: 'wl-a', name: '向好', kind: 'good', parentId: 'main', order: 1 },
    {
      id: 'wl-b',
      name: '回头线',
      kind: 'branch',
      parentId: 'main',
      order: 2,
      mergeIntoId: 'main',
      mergeEventId: 4,
    },
  ])

  it('汇合点优先用 mergeEventId 在任意行的 x', () => {
    const { rows } = buildWorldlineRows({
      worldlines: lines,
      events: [
        event(1, '1000'),
        event(2, '1001'),
        event(3, '1002', ['wl-a']),
        event(4, '1003'),
        event(5, '1004', ['wl-b']),
      ],
      yearRange: { rangeStart: 999, totalYears: 8 },
      pxPerYear: 10,
      leftPadding: 64,
      top: 0,
    })
    const link = buildWorldlineMergeLinks(rows, 64)[0]

    expect(link.source.worldline.id).toBe('wl-b')
    expect(link.target.worldline.id).toBe('main')
    expect(link.x).toBe(64 + (1003 - 999) * 10)
    expect(link.label).toBe('汇入 主线')
  })

  it('没有 mergeEventId 时退回源线最后一个事件', () => {
    const fallback = normalizeWorldlines([
      { id: 'main', name: '主线', kind: 'main' },
      { id: 'wl-b', name: '回头线', kind: 'branch', parentId: 'main', order: 1, mergeIntoId: 'main' },
    ])
    const { rows } = buildWorldlineRows({
      worldlines: fallback,
      events: [event(1, '1000'), event(2, '1002', ['wl-b']), event(3, '1004', ['wl-b'])],
      yearRange: { rangeStart: 999, totalYears: 8 },
      pxPerYear: 10,
      leftPadding: 64,
      top: 0,
    })
    const link = buildWorldlineMergeLinks(rows, 64)[0]

    expect(link.x).toBe(64 + (1004 - 999) * 10)
  })
})

describe('地铁图几何', () => {
  const lines = normalizeWorldlines([
    { id: 'main', name: '主线', kind: 'main' },
    { id: 'wl-a', name: '镜像纪元', kind: 'parallel', order: 1 },
  ])

  function geometryOf(events: TimelineEvent[], totalWidth: number) {
    const { rows } = buildWorldlineRows({
      worldlines: lines,
      events,
      yearRange: { rangeStart: 999, totalYears: 5 },
      pxPerYear: 10,
      leftPadding: 64,
      top: 0,
    })
    return buildSubwayGeometry(rows, totalWidth, 64)
  }

  it('共享事件画一条换乘竖线，站名只标一次', () => {
    const geometry = geometryOf([event(1, '1000', ['main', 'wl-a'])], 500)

    expect(geometry.transfers).toHaveLength(1)
    expect(geometry.transfers[0].map((station) => station.rowIndex).sort()).toEqual([0, 1])
    expect(geometry.stations.filter((station) => station.eventId === 1 && station.showLabel))
      .toHaveLength(1)
  })

  it('同年事件按最小站距错开，各行共用同一个 x', () => {
    const geometry = geometryOf(
      [event(1, '1000', ['main', 'wl-a']), event(2, '1000'), event(3, '1000')],
      500,
    )

    const first = geometry.stationX.get(1) ?? 0
    const second = geometry.stationX.get(2) ?? 0
    expect(second - first).toBeGreaterThanOrEqual(18)
    const shared = geometry.stations.filter((station) => station.eventId === 1)
    expect(new Set(shared.map((station) => station.x)).size).toBe(1)
  })

  it('站距把末尾推出画布时整体左移，不越过右边界', () => {
    const geometry = geometryOf(
      [event(1, '1000'), event(2, '1001'), event(3, '1002'), event(4, '1003')],
      90,
    )

    for (const x of geometry.stationX.values()) {
      expect(x).toBeGreaterThanOrEqual(64)
      expect(x).toBeLessThanOrEqual(90 - 8)
    }
  })
})
