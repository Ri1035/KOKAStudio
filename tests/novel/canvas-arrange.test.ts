import { describe, expect, it } from 'vitest'
import {
  alignNodes,
  arrangeNodesChronological,
  arrangeNodesDagre,
  arrangeNodesGrid,
  distributeNodes,
  estimateNodeSize,
} from '@/features/canvas-index/canvas-arrange'
import type { CanvasFlowEdge, CanvasIndexNode } from '@/features/canvas-index/types'

function entityNode(
  id: string,
  x: number,
  y: number,
  entityType: 'character' | 'event',
  entityId: number,
  time?: string,
  measured?: { width: number; height: number },
): CanvasIndexNode {
  return {
    id,
    type: 'canvasEntity',
    position: { x, y },
    measured,
    data: {
      ref: { entityType, entityId },
      snapshot: {
        label: id,
        subtitle: time,
        imageKind: entityType === 'character' ? 'avatar' : 'header',
        fields: time ? { time } : {},
        tags: [],
      },
    },
  }
}

function timelineNode(id: string, x: number, y: number): CanvasIndexNode {
  return {
    id,
    type: 'canvasTimeline',
    position: { x, y },
    data: {
      startYear: 1294,
      endYear: 1295,
      size: { w: 680, h: 240 },
    },
  }
}

function overlaps(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

describe('M65 画布智能排版与对齐分布', () => {
  it('Dagre 层次整理消除重叠，并在全板排版时将时间轴安放在底部', () => {
    const nodes: CanvasIndexNode[] = [
      entityNode('a', 0, 0, 'event', 1, '1294-03-12'),
      entityNode('b', 10, 10, 'event', 2, '1294-04-02'),
      entityNode('c', 20, 20, 'character', 1),
      timelineNode('tl', 0, 0),
    ]
    const edges: CanvasFlowEdge[] = [
      { id: 'e1', source: 'a', target: 'b', data: { kind: 'cause' } },
      { id: 'e2', source: 'c', target: 'b', data: { kind: 'reference' } },
    ]

    const patch = arrangeNodesDagre(nodes, edges, { direction: 'LR' })
    expect(Object.keys(patch).sort()).toEqual(['a', 'b', 'c', 'tl'])

    const boxes = ['a', 'b', 'c'].map((id) => {
      const node = nodes.find((n) => n.id === id)!
      const size = estimateNodeSize(node)
      return { id, ...patch[id], ...size }
    })
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(overlaps(boxes[i], boxes[j])).toBe(false)
      }
    }
    const maxCardBottom = Math.max(...boxes.map((b) => b.y + b.h))
    expect(patch.tl.y).toBeGreaterThanOrEqual(maxCardBottom + 40)
  })

  it('局部框选排版只移动选中节点并锚定选区左上角', () => {
    const nodes: CanvasIndexNode[] = [
      entityNode('keep', 50, 60, 'character', 1),
      entityNode('s1', 400, 300, 'event', 1),
      entityNode('s2', 410, 310, 'event', 2),
    ]
    const edges: CanvasFlowEdge[] = [
      { id: 'e1', source: 's1', target: 's2', data: { kind: 'cause' } },
    ]
    const patch = arrangeNodesDagre(nodes, edges, {
      direction: 'LR',
      selectedIds: new Set(['s1', 's2']),
    })

    expect(patch.keep).toBeUndefined()
    expect(Math.min(patch.s1.x, patch.s2.x)).toBe(400)
    expect(Math.min(patch.s1.y, patch.s2.y)).toBe(300)
    expect(patch.s2.x).toBeGreaterThan(patch.s1.x)
  })

  it('编年流排版按公历日期从左到右排列、同日纵叠、无日期置顶', () => {
    const nodes: CanvasIndexNode[] = [
      entityNode('ev-late', 0, 0, 'event', 3, '1294-06-21'),
      entityNode('ev-day1-a', 0, 0, 'event', 1, '1294-03-12'),
      entityNode('ev-day1-b', 0, 0, 'event', 2, '1294-03-12'),
      entityNode('char-1', 0, 0, 'character', 1),
    ]

    const patch = arrangeNodesChronological(nodes, [])
    expect(patch['ev-day1-a'].x).toBe(patch['ev-day1-b'].x)
    expect(patch['ev-day1-b'].y).toBeGreaterThan(patch['ev-day1-a'].y)
    expect(patch['ev-late'].x).toBeGreaterThan(patch['ev-day1-a'].x)
    expect(patch['char-1'].y).toBeLessThan(patch['ev-day1-a'].y)
  })

  it('整齐网格、6 向对齐与水平/垂直等距分布计算准确', () => {
    const nodes: CanvasIndexNode[] = [
      entityNode('n1', 100, 50, 'character', 1, undefined, { width: 100, height: 80 }),
      entityNode('n2', 220, 120, 'character', 2, undefined, { width: 140, height: 100 }),
      entityNode('n3', 500, 300, 'character', 3, undefined, { width: 100, height: 60 }),
    ]
    const all = new Set(['n1', 'n2', 'n3'])

    const left = alignNodes(nodes, all, 'left')
    expect([left.n1.x, left.n2.x, left.n3.x]).toEqual([100, 100, 100])

    const right = alignNodes(nodes, all, 'right')
    // 最右边界 = 500 + 100 = 600
    expect([right.n1.x, right.n2.x, right.n3.x]).toEqual([500, 460, 500])

    const bottom = alignNodes(nodes, all, 'bottom')
    // 最底边界 = 300 + 60 = 360
    expect([bottom.n1.y, bottom.n2.y, bottom.n3.y]).toEqual([280, 260, 300])

    // 水平等距：总跨度 600 - 100 = 500，宽和 = 340，间隔 = (500 - 340) / 2 = 80
    // n1: 100..200, n2: 280..420, n3: 500..600
    const distX = distributeNodes(nodes, all, 'x')
    expect(distX.n1.x).toBe(100)
    expect(distX.n2.x).toBe(280)
    expect(distX.n3.x).toBe(500)

    const grid = arrangeNodesGrid(nodes)
    const boxes = ['n1', 'n2', 'n3'].map((id) => {
      const node = nodes.find((n) => n.id === id)!
      return { id, ...grid[id], ...estimateNodeSize(node) }
    })
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        expect(overlaps(boxes[i], boxes[j])).toBe(false)
      }
    }
  })
})
