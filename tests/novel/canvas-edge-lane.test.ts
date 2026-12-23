import { describe, expect, it } from 'vitest'
import {
  LANE_SPACING,
  fanOffset,
  laneBezierPath,
  laneOffset,
  shiftAlongSide,
} from '@/features/canvas-index/edge-lane'

describe('画面连线的车道偏移', () => {
  it('单条线不偏移', () => {
    expect(laneOffset(0, 1)).toBe(0)
    expect(laneOffset(3, 1)).toBe(0)
  })

  it('两条线对称分开', () => {
    expect(laneOffset(0, 2)).toBe(-LANE_SPACING / 2)
    expect(laneOffset(1, 2)).toBe(LANE_SPACING / 2)
  })

  it('三条线中间那条仍在 0', () => {
    expect(laneOffset(0, 3)).toBe(-LANE_SPACING)
    expect(laneOffset(1, 3)).toBe(0)
    expect(laneOffset(2, 3)).toBe(LANE_SPACING)
  })
})

describe('端口扇出', () => {
  it('单条不偏移；多条对称且总跨度受限', () => {
    expect(fanOffset(0, 1)).toBe(0)
    expect(fanOffset(0, 2)).toBe(-5)
    expect(fanOffset(1, 2)).toBe(5)
    const span = Math.abs(fanOffset(0, 20) - fanOffset(19, 20))
    expect(span).toBeLessThanOrEqual(64.001)
  })

  it('端点沿左右侧边偏移 y，沿上下侧边偏移 x', () => {
    expect(shiftAlongSide(10, 20, 'right', 6)).toEqual([10, 26])
    expect(shiftAlongSide(10, 20, 'left', -6)).toEqual([10, 14])
    expect(shiftAlongSide(10, 20, 'bottom', 6)).toEqual([16, 20])
    expect(shiftAlongSide(10, 20, 'top', -6)).toEqual([4, 20])
    expect(shiftAlongSide(10, 20, 'top', 0)).toEqual([10, 20])
  })
})

describe('laneBezierPath', () => {
  const base = {
    sourceX: 0,
    sourceY: 0,
    sourcePosition: 'right',
    targetX: 200,
    targetY: 0,
    targetPosition: 'left',
  }

  it('偏移 0 时端点不变，标签在中间', () => {
    const [path, labelX, labelY] = laneBezierPath(base)
    expect(path.startsWith('M0,0 C')).toBe(true)
    expect(path.endsWith('200,0')).toBe(true)
    expect(labelX).toBeCloseTo(100, 5)
    expect(labelY).toBeCloseTo(0, 5)
  })

  it('增加偏移后路径与标签一起离开中线', () => {
    const [, centerX, centerY] = laneBezierPath(base)
    const [, laneX, laneY] = laneBezierPath({ ...base, offset: LANE_SPACING })
    expect(laneX).toBeCloseTo(centerX, 5)
    expect(laneY).toBeGreaterThan(centerY)
  })

  it('上下左右四种连接方向都能生成路径', () => {
    for (const position of ['left', 'right', 'top', 'bottom'] as const) {
      const [path] = laneBezierPath({
        sourceX: 10,
        sourceY: 20,
        sourcePosition: position,
        targetX: 180,
        targetY: 90,
        targetPosition: position,
        offset: LANE_SPACING / 2,
      })
      expect(path.startsWith('M10,20 C')).toBe(true)
      expect(path.endsWith('180,90')).toBe(true)
    }
  })

  it('端口偏移把端点挪到节点侧边的新位置', () => {
    const [path, , labelY] = laneBezierPath({ ...base, sourceOffset: 10, targetOffset: 10 })
    expect(path.startsWith('M0,10 C')).toBe(true)
    expect(path.endsWith('200,10')).toBe(true)
    expect(labelY).toBeCloseTo(10, 5)
  })
})
