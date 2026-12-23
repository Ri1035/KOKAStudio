import { describe, expect, it } from 'vitest'
import { normalizeWorldlines } from '@/features/worldlines/types'
import { buildTimelineDag, lineOfEvent } from '@/features/timeline/dag-model'
import type { TimelineEvent } from '@/features/timeline/types'

function event(
  id: number,
  time: string,
  options: { worldlines?: string[]; relations?: TimelineEvent['relations'] } = {},
): TimelineEvent {
  return {
    id,
    title: `事件 ${id}`,
    time,
    summary: '',
    isMajor: false,
    ...(options.worldlines === undefined ? {} : { worldlines: options.worldlines }),
    ...(options.relations === undefined ? {} : { relations: options.relations }),
  }
}

describe('分支 DAG 几何层', () => {
  const lines = normalizeWorldlines([
    { id: 'main', name: '主线', kind: 'main' },
    {
      id: 'wl-good',
      name: '星声不灭',
      kind: 'good',
      parentId: 'main',
      forkEventId: 1,
      order: 1,
    },
  ])

  it('同一对事件只留一条关系边', () => {
    const graph = buildTimelineDag(
      [
        event(1, '1000', { relations: [{ targetId: 2, relation: '推动' }] }),
        event(2, '1001', { relations: [{ targetId: 1, relation: '回溯' }] }),
      ],
      lines,
    )

    expect(graph.edges.filter((edge) => edge.kind === 'relation')).toHaveLength(1)
    expect(graph.edges[0]).toMatchObject({ fromId: 1, toId: 2, label: '推动' })
  })

  it('岔出边使用子线颜色，且同线顺序边不重复覆盖', () => {
    const graph = buildTimelineDag(
      [
        event(1, '1000'),
        event(2, '1001', { worldlines: ['wl-good'] }),
        event(3, '1002', { worldlines: ['wl-good'] }),
      ],
      lines,
    )

    const branch = graph.edges.find((edge) => edge.kind === 'branch')
    expect(branch).toMatchObject({ fromId: 1, toId: 2, color: 'var(--oc-accent-3)' })
    expect(graph.edges.filter((edge) => edge.kind === 'sequence')).toHaveLength(1)
    expect(graph.edges.filter((edge) => edge.kind === 'sequence')[0]).toMatchObject({
      fromId: 2,
      toId: 3,
    })
  })

  it('节点坐标有限且互不重叠；线名与颜色取首条副线', () => {
    const graph = buildTimelineDag(
      [event(1, '1000'), event(2, '1001'), event(3, '1002')],
      lines,
    )
    const coords = graph.nodes.map((node) => `${node.x},${node.y}`)
    expect(new Set(coords).size).toBe(graph.nodes.length)
    for (const node of graph.nodes) {
      expect(Number.isFinite(node.x)).toBe(true)
      expect(Number.isFinite(node.y)).toBe(true)
    }

    const byId = new Map(lines.map((line) => [line.id, line]))
    expect(lineOfEvent(event(9, '1000', { worldlines: ['main', 'wl-good'] }), byId)).toEqual({
      color: 'var(--oc-accent-3)',
      name: '主线 / 星声不灭',
    })
    expect(lineOfEvent(event(10, '1000'), byId)).toEqual({
      color: 'var(--oc-accent-1)',
      name: '主线',
    })
  })

  it('汇合边：汇合事件 → 目标线之后最早的事件，颜色取目标线', () => {
    const withMerge = normalizeWorldlines([
      { id: 'main', name: '主线', kind: 'main' },
      { id: 'wl-good', name: '向好', kind: 'good', parentId: 'main', forkEventId: 1, order: 1 },
      {
        id: 'wl-back',
        name: '回头线',
        kind: 'branch',
        parentId: 'main',
        order: 2,
        mergeIntoId: 'main',
        mergeEventId: 3,
      },
    ])
    const graph = buildTimelineDag(
      [
        event(1, '1000'),
        event(2, '1001'),
        event(3, '1002', { worldlines: ['wl-back'] }),
        event(4, '1003'),
      ],
      withMerge,
    )

    const merge = graph.edges.find((edge) => edge.kind === 'merge')
    expect(merge).toMatchObject({
      fromId: 3,
      toId: 4,
      label: '汇合',
      color: 'var(--oc-accent-1)',
    })
  })

  it('没有 mergeEventId 时用源线最后一个事件；已有关系边时汇合让位', () => {
    const noEvent = normalizeWorldlines([
      { id: 'main', name: '主线', kind: 'main' },
      {
        id: 'wl-back',
        name: '回头线',
        kind: 'branch',
        parentId: 'main',
        order: 1,
        mergeIntoId: 'main',
      },
    ])
    const first = buildTimelineDag(
      [
        event(1, '1000'),
        event(2, '1001', { worldlines: ['wl-back'] }),
        event(3, '1002'),
      ],
      noEvent,
    )
    expect(first.edges.find((edge) => edge.kind === 'merge')).toMatchObject({
      fromId: 2,
      toId: 3,
    })

    const withRelation = buildTimelineDag(
      [
        event(1, '1000'),
        event(2, '1001', {
          worldlines: ['wl-back'],
          relations: [{ targetId: 3, relation: '回接' }],
        }),
        event(3, '1002'),
      ],
      noEvent,
    )
    expect(withRelation.edges.find((edge) => edge.kind === 'merge')).toBeUndefined()
    expect(withRelation.edges.find((edge) => edge.kind === 'relation')).toMatchObject({
      fromId: 2,
      toId: 3,
    })
  })

  it('伪节点（出生 / 建国）不进 DAG', () => {
    const graph = buildTimelineDag(
      [
        { ...event(1, '1000'), kind: 'birth', characterId: 1 },
        event(2, '1001'),
      ],
      lines,
    )

    expect(graph.nodes.map((node) => node.eventId)).toEqual([2])
  })
})
