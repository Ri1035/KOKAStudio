import { describe, expect, it } from 'vitest'
import {
  defaultWorldlines,
  forkWorldline,
  placementAt,
  timeBadgesByNode,
} from '@/features/canvas-index/timeline-model'
import { createEmptyBoard, parseBoardJSON } from '@/features/canvas-index/board-model'

describe('worldline model', () => {
  it('默认含主线', () => {
    const lines = defaultWorldlines()
    expect(lines).toHaveLength(1)
    expect(lines[0].kind).toBe('main')
    expect(lines[0].parentId).toBeNull()
  })

  it('fork 生成子世界线并记录分叉点', () => {
    const main = defaultWorldlines()[0]
    const good = forkWorldline(main, 'good', 40)
    expect(good.parentId).toBe(main.id)
    expect(good.kind).toBe('good')
    expect(good.tStart).toBe(40)
    const bad = forkWorldline(main, 'bad', 40)
    expect(bad.kind).toBe('bad')
    expect(good.id).not.toBe(bad.id)
  })

  it('placementAt 按 playhead 命中', () => {
    const placements = [
      { id: 'p1', worldlineId: 'w', t: 40 },
      { id: 'p2', worldlineId: 'w', t: 80 },
    ]
    expect(placementAt(placements, 40).map((p) => p.id)).toEqual(['p1'])
  })

  it('从 placements 反推节点最近一次徽标', () => {
    const lines = defaultWorldlines()
    const main = lines[0]
    const good = forkWorldline(main, 'good', 50)
    const placements = [
      { id: 'p1', worldlineId: main.id, t: 20, nodeId: 'n1' },
      { id: 'p2', worldlineId: good.id, t: 70, nodeId: 'n1' },
      { id: 'p3', worldlineId: good.id, t: 30, nodeId: 'n2' },
    ]
    const badges = timeBadgesByNode(placements, [main, good])
    expect(badges.get('n1')).toEqual({ t: 70, color: good.color, worldlineId: good.id })
    expect(badges.get('n2')?.t).toBe(30)
  })
})

describe('board timeline persistence', () => {
  it('worldlines/placements 随 board 往返', () => {
    const board = createEmptyBoard('t', 'mock')
    const main = board.worldlines[0]
    board.worldlines.push(forkWorldline(main, 'parallel', 20))
    board.placements.push({ id: 'p1', worldlineId: main.id, t: 10, nodeId: 'n1' })
    const parsed = parseBoardJSON(JSON.stringify(board), 'mock')
    expect(parsed?.worldlines).toHaveLength(2)
    expect(parsed?.placements).toHaveLength(1)
    expect(parsed?.placements[0].nodeId).toBe('n1')
  })
})