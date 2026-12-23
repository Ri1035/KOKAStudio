import { describe, expect, it } from 'vitest'
import {
  deriveTimelineRange,
  timelineBadgeForEdge,
  timelineLabelAt,
  timelineSnapYear,
  timelineTFromHandle,
  timelineTFromYear,
  timelineYearAt,
} from '@/features/canvas-index/timeline-axis'
import type { CanvasIndexNode, CanvasTimelineNode } from '@/features/canvas-index/types'

function timelineNode(startYear = 1000, endYear = 1400): CanvasTimelineNode {
  return {
    id: 'tl',
    type: 'canvasTimeline',
    position: { x: 0, y: 0 },
    data: {
      startYear,
      endYear,
      startDate: `${startYear}-01-01`,
      endDate: `${endYear}-12-31`,
    },
  }
}

describe('timeline axis mapping', () => {
  it('连接点 id ↔ 轴内位置', () => {
    expect(timelineTFromHandle('t0')).toBe(0)
    expect(timelineTFromHandle('t10')).toBe(0.5)
    expect(timelineTFromHandle('t20')).toBe(1)
    expect(timelineTFromHandle('t21')).toBeNull()
    expect(timelineTFromHandle(null)).toBeNull()
    expect(timelineTFromHandle('in')).toBeNull()
  })

  it('年份按范围映射', () => {
    expect(timelineYearAt(1000, 1400, 0)).toBe(1000)
    expect(timelineYearAt(1000, 1400, 0.5)).toBe(1200)
    expect(timelineYearAt(1000, 1400, 1)).toBe(1400)
    expect(timelineLabelAt(1000, 1400, 0.5)).toBe('1200年')
  })

  it('年份与轴内位置可互算，吸附按粒度取整', () => {
    expect(timelineTFromYear(1200, 1000, 1400)).toBe(0.5)
    expect(timelineTFromYear(900, 1000, 1400)).toBe(0)
    expect(timelineTFromYear(1500, 1000, 1400)).toBe(1)
    expect(timelineSnapYear(1234, 10)).toBe(1230)
    expect(timelineSnapYear(1236, 5)).toBe(1235)
    expect(timelineSnapYear(1236, undefined)).toBe(1236)
  })

  it('时间轴边生成徽标（旧 t 迁移为日期）', () => {
    const badge = timelineBadgeForEdge(
      { id: 'e1', target: 'tl', data: { kind: 'timeline', t: 0.25, label: '1100年' } },
      timelineNode(),
    )
    expect(badge?.year).toBe(1100)
    expect(badge?.date).toBe('1100-04-02')
    expect(badge?.t).toBeCloseTo(0.25, 2)
    expect(badge?.color).toBe('var(--oc-accent-4)')
    expect(badge?.label).toBe('1100年')
    expect(badge?.timelineEdgeId).toBe('e1')
    expect(badge?.worldlineId).toBe('tl')
    expect(
      timelineBadgeForEdge({ id: 'e2', target: 'tl', data: { kind: 'timeline' } }, timelineNode()),
    ).toBeNull()
  })

  it('日期为真源，t 由日期派生', () => {
    const badge = timelineBadgeForEdge(
      { id: 'e3', target: 'tl', data: { kind: 'timeline', date: '1203-01-06' } },
      timelineNode(1203, 1203),
    )
    expect(badge?.date).toBe('1203-01-06')
    expect(badge?.year).toBe(1203)
    expect(badge?.t).toBeGreaterThan(0)
    expect(badge?.label).toBe('1203年1月6日')
  })

  it('旧 year 数据回退成日期', () => {
    const badge = timelineBadgeForEdge(
      { id: 'e3', target: 'tl', data: { kind: 'timeline', year: 1234 } },
      timelineNode(),
    )
    expect(badge?.date).toBe('1234')
    expect(badge?.year).toBe(1234)
    expect(badge?.label).toBe('1234年')
  })

  it('从实体 time 字段推导范围', () => {
    const nodes: CanvasIndexNode[] = [
      {
        id: 'a',
        type: 'canvasEntity',
        position: { x: 0, y: 0 },
        data: {
          ref: { entityType: 'event', entityId: 1 },
          snapshot: { label: 'A', imageKind: 'header', fields: { time: '1203' } },
        },
      },
      {
        id: 'b',
        type: 'canvasEntity',
        position: { x: 0, y: 0 },
        data: {
          ref: { entityType: 'event', entityId: 2 },
          snapshot: { label: 'B', imageKind: 'header', fields: { time: '1300年' } },
        },
      },
    ]
    const range = deriveTimelineRange(nodes)
    expect(range.startYear).toBeLessThan(1203)
    expect(range.endYear).toBeGreaterThan(1300)
  })

  it('没有可解析年份时退回 0–100', () => {
    expect(deriveTimelineRange([])).toEqual({ startYear: 0, endYear: 100 })
  })
})
