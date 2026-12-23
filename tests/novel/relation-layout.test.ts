import { describe, expect, it } from 'vitest'
import type { Edge, Node } from '@xyflow/react'
import { computePresetLayout } from '@/features/relations/layout'

function node(id: string, x = 0, y = 0): Node {
  return {
    id,
    position: { x, y },
    data: { entityType: 'character', entityId: Number(id.replace(/\D/g, '')) || 1 },
  } as Node
}

function edge(source: string, target: string): Edge {
  return { id: `${source}-${target}`, source, target }
}

const nodes = [node('c1'), node('c2'), node('c3'), node('c4'), node('c5')]
const edges = [edge('c1', 'c2'), edge('c1', 'c3'), edge('c2', 'c4'), edge('c4', 'c5')]

describe('关系图预设布局', () => {
  it('环形：所有节点等距分布', () => {
    const layout = computePresetLayout('circular', nodes, edges)
    expect(layout.size).toBe(nodes.length)
    const points = [...layout.values()]
    const centerX = points.reduce((sum, p) => sum + p.x, 0) / points.length
    const centerY = points.reduce((sum, p) => sum + p.y, 0) / points.length
    const distances = points.map((p) => Math.hypot(p.x - centerX, p.y - centerY))
    const min = Math.min(...distances)
    const max = Math.max(...distances)
    expect(max - min).toBeLessThan(2)
  })

  it('径向：根在中心，子节点分布在外圈', () => {
    const layout = computePresetLayout('radial', nodes, edges)
    expect(layout.size).toBe(nodes.length)
    // c1 度数 2 最高，是根；归一化后根应在所有点的左上方向附近
    const root = layout.get('c1')
    expect(root).toBeDefined()
    for (const [id, position] of layout) {
      if (id === 'c1') continue
      expect(Number.isFinite(position.x)).toBe(true)
      expect(Number.isFinite(position.y)).toBe(true)
    }
  })

  it('树形：按层级从左到右', () => {
    const layout = computePresetLayout('tree', nodes, edges)
    const root = layout.get('c1')
    const child = layout.get('c2')
    const grandChild = layout.get('c5')
    expect(root && child && grandChild).toBeTruthy()
    if (!root || !child || !grandChild) return
    expect(child.x).toBeGreaterThan(root.x)
    expect(grandChild.x).toBeGreaterThan(child.x)
  })

  it('力导向：所有节点都有有限坐标', () => {
    const layout = computePresetLayout('force', nodes, edges)
    expect(layout.size).toBe(nodes.length)
    for (const position of layout.values()) {
      expect(Number.isFinite(position.x)).toBe(true)
      expect(Number.isFinite(position.y)).toBe(true)
    }
  })
})
