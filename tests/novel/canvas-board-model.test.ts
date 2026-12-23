import { describe, expect, it } from 'vitest'
import {
  createEmptyBoard,
  deserializeCanvasNodes,
  deserializeCanvasEdges,
  hashWorkspaceRoot,
  parseBoardJSON,
  serializeCanvasNodes,
  serializeCanvasEdges,
} from '@/features/canvas-index/board-model'
import { defaultLayoutFor } from '@/features/canvas-index/card-layout'
import type { CanvasIndexNode } from '@/features/canvas-index/types'

describe('hashWorkspaceRoot', () => {
  it('相同根路径得到相同键，不同根路径不同键', () => {
    expect(hashWorkspaceRoot('C:/vault')).toBe(hashWorkspaceRoot('C:/vault'))
    expect(hashWorkspaceRoot('C:/vault')).not.toBe(hashWorkspaceRoot('C:/other'))
  })
})

describe('serializeCanvasNodes', () => {
  it('剥离回调，只保留板内数据', () => {
    const nodes: CanvasIndexNode[] = [
      {
        id: 'entity-1',
        type: 'canvasEntity',
        position: { x: 1, y: 2 },
        data: {
          ref: { entityType: 'character', entityId: 1, relPath: '角色/A.md' },
          snapshot: { label: 'A', imageKind: 'avatar' },
          onOpen: () => {},
        },
      },
      {
        id: 'note-1',
        type: 'canvasNote',
        position: { x: 3, y: 4 },
        data: { text: '提示', onChange: () => {}, onRemove: () => {} },
      },
    ]
    const serialized = serializeCanvasNodes(nodes)
    expect(serialized).toHaveLength(2)
    expect(serialized[0].kind).toBe('entity')
    expect(serialized[1].kind).toBe('note')
    expect(JSON.stringify(serialized)).not.toContain('onOpen')
  })
})

describe('deserializeCanvasNodes', () => {
  it('恢复节点并重新绑定回调', () => {
    const board = createEmptyBoard('测试', 'mock')
    board.nodes = [
      {
        kind: 'note',
        id: 'note-1',
        position: { x: 0, y: 0 },
        text: '提示',
      },
    ]
    let changed = ''
    const nodes = deserializeCanvasNodes(board.nodes, {
      openEntity: () => {},
      updateNote: (_id, text) => {
        changed = text
      },
      removeNode: () => {},
    })
    expect(nodes[0].type).toBe('canvasNote')
    if (nodes[0].type === 'canvasNote') {
      nodes[0].data.onChange('新文本')
    }
    expect(changed).toBe('新文本')
  })
})

describe('parseBoardJSON', () => {
  it('拒绝非法 schema', () => {
    expect(parseBoardJSON(JSON.stringify({ schemaVersion: 99, nodes: [] }), 'mock')).toBeNull()
  })

  it('拒绝非法节点', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      name: '坏板',
      nodes: [{ kind: 'entity', id: 'x', position: { x: 0, y: 0 } }],
    })
    expect(parseBoardJSON(raw, 'mock')).toBeNull()
  })

  it('合法导入生成新 id 并绑定当前工作区', () => {
    const board = createEmptyBoard('原板', 'other')
    board.nodes = [{ kind: 'note', id: 'note-1', position: { x: 1, y: 2 }, text: '提示' }]
    const parsed = parseBoardJSON(JSON.stringify(board), 'mock')
    expect(parsed).not.toBeNull()
    expect(parsed?.workspaceKey).toBe('mock')
    expect(parsed?.id).not.toBe(board.id)
    expect(parsed?.nodes).toHaveLength(1)
  })

  it('坏 layout / 非字符串 fields 不原样进画布（避免渲染白屏）', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      name: '坏排版',
      nodes: [
        {
          kind: 'entity',
          id: 'e1',
          position: { x: 0, y: 0 },
          ref: { entityType: 'character', entityId: 1 },
          snapshot: { label: 'A', fields: { race: 123, occupation: '法师' }, tags: ['主角', 42] },
          layout: { header: {}, rows: 'nope' },
          size: { w: '220', h: null },
          scale: 99,
        },
      ],
      edges: [],
    })
    const parsed = parseBoardJSON(raw, 'mock')
    expect(parsed).not.toBeNull()
    const node = parsed?.nodes[0]
    expect(node?.kind).toBe('entity')
    if (node?.kind === 'entity') {
      expect(node.layout).toBeUndefined()
      expect(node.snapshot.fields).toEqual({ occupation: '法师' })
      expect(node.snapshot.tags).toEqual(['主角'])
      expect(node.size).toBeUndefined()
      expect(node.scale).toBeUndefined()
    }
  })

  it('节点 id 重复拒绝导入', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      name: '重复',
      nodes: [
        { kind: 'note', id: 'n1', position: { x: 0, y: 0 }, text: 'a' },
        { kind: 'note', id: 'n1', position: { x: 1, y: 1 }, text: 'b' },
      ],
    })
    expect(parseBoardJSON(raw, 'mock')).toBeNull()
  })

  it('坏 workflow 不原样进画布', () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      name: '坏工作流',
      nodes: [
        {
          kind: 'chapter',
          id: 'c1',
          position: { x: 0, y: 0 },
          entryId: 5,
          title: '第一章',
          workflow: { stage: 'nope', blueprint: null, notes: { review: 42, draft: 'ok' } },
        },
      ],
    })
    const parsed = parseBoardJSON(raw, 'mock')
    const node = parsed?.nodes[0]
    expect(node?.kind).toBe('chapter')
    if (node?.kind === 'chapter') {
      expect(node.workflow?.stage).toBe('blueprint')
      expect(node.workflow?.blueprint).toEqual({ goal: '', beats: '', pov: '', foreshadow: '' })
      expect(node.workflow?.notes).toEqual({ draft: 'ok' })
    }
  })
})

describe('card layout persistence', () => {
  it('默认排版行数/列数可扩展且序列化往返保留', () => {
    const layout = defaultLayoutFor('character')
    layout.rows.push({ id: 'r-extra', mode: 'split', cells: [
      { id: 'c1', kind: 'text', text: 'a' },
      { id: 'c2', kind: 'text', text: 'b' },
      { id: 'c3', kind: 'text', text: 'c' },
    ] })
    const nodes: CanvasIndexNode[] = [
      {
        id: 'e1',
        type: 'canvasEntity',
        position: { x: 0, y: 0 },
        data: {
          ref: { entityType: 'character', entityId: 1 },
          snapshot: { label: 'A', imageKind: 'avatar' },
          layout,
          scale: 1.2,
          collapsed: false,
        },
      },
    ]
    const serialized = serializeCanvasNodes(nodes)
    const board = createEmptyBoard('t', 'mock')
    board.nodes = serialized
    const restored = deserializeCanvasNodes(board.nodes, {
      openEntity: () => {},
      updateNote: () => {},
      removeNode: () => {},
    })
    const first = restored[0]
    expect(first.type).toBe('canvasEntity')
    if (first.type === 'canvasEntity') {
      expect(first.data.scale).toBe(1.2)
      expect(first.data.layout?.rows).toHaveLength(layout.rows.length)
      const lastRow = first.data.layout?.rows[first.data.layout.rows.length - 1]
      expect(lastRow?.mode).toBe('split')
      expect(lastRow?.cells).toHaveLength(3)
    }
  })
})

describe('canvas edges persistence', () => {
  it('连线序列化往返保留类型与标签', () => {
    const edges = [
      {
        id: 'e1',
        source: 'a',
        target: 'b',
        sourceHandle: 'out',
        targetHandle: 'in',
        type: 'canvasEdge',
        data: { kind: 'cause' as const, label: '导致' },
      },
    ]
    const board = createEmptyBoard('t', 'mock')
    board.edges = serializeCanvasEdges(edges)
    const restored = deserializeCanvasEdges(board.edges)
    expect(restored[0].data?.kind).toBe('cause')
    expect(restored[0].data?.label).toBe('导致')
    expect(restored[0].type).toBe('canvasEdge')
  })

  it('导入 JSON 保留连线', () => {
    const board = createEmptyBoard('t', 'other')
    board.edges = [{ id: 'e1', source: 'a', target: 'b', data: { kind: 'parallel', label: '平行' } }]
    const parsed = parseBoardJSON(JSON.stringify(board), 'mock')
    expect(parsed?.edges).toHaveLength(1)
    expect(parsed?.edges[0].data.kind).toBe('parallel')
  })
})

describe('view reference persistence', () => {
  it('视图引用卡序列化往返保留 view', () => {
    const nodes: CanvasIndexNode[] = [
      {
        id: 'v1',
        type: 'canvasView',
        position: { x: 5, y: 6 },
        data: { view: 'timeline' },
      },
    ]
    const board = createEmptyBoard('t', 'mock')
    board.nodes = serializeCanvasNodes(nodes)
    const restored = deserializeCanvasNodes(board.nodes, {
      openEntity: () => {},
      updateNote: () => {},
      removeNode: () => {},
    })
    expect(restored[0].type).toBe('canvasView')
    if (restored[0].type === 'canvasView') {
      expect(restored[0].data.view).toBe('timeline')
    }
  })
})

describe('timeline badge persistence', () => {
  it('timeBadge 随实体节点序列化往返', () => {
    const nodes: CanvasIndexNode[] = [
      {
        id: 'e1',
        type: 'canvasEntity',
        position: { x: 0, y: 0 },
        data: {
          ref: { entityType: 'character', entityId: 1 },
          snapshot: { label: 'A', imageKind: 'avatar' },
          timeBadge: { t: 20, color: 'var(--oc-accent-1)', worldlineId: 'w1' },
        },
      },
    ]
    const board = createEmptyBoard('t', 'mock')
    board.nodes = serializeCanvasNodes(nodes)
    const restored = deserializeCanvasNodes(board.nodes, {
      openEntity: () => {},
      updateNote: () => {},
      removeNode: () => {},
    })
    const first = restored[0]
    expect(first.type).toBe('canvasEntity')
    if (first.type === 'canvasEntity') {
      expect(first.data.timeBadge).toEqual({ t: 20, color: 'var(--oc-accent-1)', worldlineId: 'w1' })
    }
  })

  it('导入时保留合法 timeBadge，丢弃坏值', () => {
    const good = parseBoardJSON(
      JSON.stringify({
        schemaVersion: 1,
        name: '徽标',
        nodes: [
          {
            kind: 'entity',
            id: 'e1',
            position: { x: 0, y: 0 },
            ref: { entityType: 'character', entityId: 1 },
            snapshot: { label: 'A', imageKind: 'avatar' },
            timeBadge: { t: 40, color: 'var(--oc-accent-3)', worldlineId: 'w2' },
          },
        ],
      }),
      'mock',
    )
    const node = good?.nodes[0]
    expect(node?.kind).toBe('entity')
    if (node?.kind === 'entity') {
      expect(node.timeBadge).toEqual({ t: 40, color: 'var(--oc-accent-3)', worldlineId: 'w2' })
    }

    const bad = parseBoardJSON(
      JSON.stringify({
        schemaVersion: 1,
        name: '坏徽标',
        nodes: [
          {
            kind: 'entity',
            id: 'e1',
            position: { x: 0, y: 0 },
            ref: { entityType: 'character', entityId: 1 },
            snapshot: { label: 'A', imageKind: 'avatar' },
            timeBadge: { t: '40', color: 3 },
          },
        ],
      }),
      'mock',
    )
    const badNode = bad?.nodes[0]
    if (badNode?.kind === 'entity') expect(badNode.timeBadge).toBeUndefined()
  })
})

describe('canvas timeline persistence', () => {
  it('时间轴节点与绑定边往返保留范围/位置/时间值', () => {
    const nodes: CanvasIndexNode[] = [
      {
        id: 'tl',
        type: 'canvasTimeline',
        position: { x: 10, y: 20 },
        data: {
          startYear: 1000,
          endYear: 1400,
          startDate: '1000-01-01',
          endDate: '1400-12-31',
          scale: 'auto',
          snapDays: 1,
          accent: 'var(--oc-accent-4)',
          labelEvery: 2,
          size: { w: 680, h: 150 },
        },
      },
    ]
    const board = createEmptyBoard('t', 'mock')
    board.nodes = serializeCanvasNodes(nodes)
    board.edges = serializeCanvasEdges([
      {
        id: 'e1',
        source: 'a',
        target: 'tl',
        targetHandle: 't10',
        type: 'canvasEdge',
        data: { kind: 'timeline', label: '1200年6月15日', date: '1200-06-15' },
      },
    ])
    const restored = deserializeCanvasNodes(board.nodes, {
      openEntity: () => {},
      updateNote: () => {},
      removeNode: () => {},
    })
    const first = restored[0]
    expect(first.type).toBe('canvasTimeline')
    if (first.type === 'canvasTimeline') {
      expect(first.data.startYear).toBe(1000)
      expect(first.data.endYear).toBe(1400)
      expect(first.data.startDate).toBe('1000-01-01')
      expect(first.data.endDate).toBe('1400-12-31')
      expect(first.data.scale).toBe('auto')
      expect(first.data.snapDays).toBe(1)
      expect(first.data.accent).toBe('var(--oc-accent-4)')
      expect(first.data.labelEvery).toBe(2)
      expect(first.data.size).toEqual({ w: 680, h: 150 })
    }
    const edges = deserializeCanvasEdges(board.edges)
    expect(edges[0].data?.kind).toBe('timeline')
    expect(edges[0].data?.date).toBe('1200-06-15')
    expect(edges[0].data?.year).toBeUndefined()
    expect(edges[0].data?.t).toBeUndefined()
    expect(edges[0].targetHandle).toBe('t10')
  })

  it('时间轴事件标记颜色往返并过滤坏值', () => {
    const nodes: CanvasIndexNode[] = [
      {
        id: 'tl',
        type: 'canvasTimeline',
        position: { x: 0, y: 0 },
        data: {
          startYear: 1000,
          endYear: 1400,
          eventColors: { 'real:1': '#E73649', 'real:2': 'var(--oc-accent-4)' },
        },
      },
    ]
    const board = createEmptyBoard('t', 'mock')
    board.nodes = serializeCanvasNodes(nodes)
    const restored = deserializeCanvasNodes(board.nodes, {
      openEntity: () => {},
      updateNote: () => {},
      removeNode: () => {},
    })
    const first = restored[0]
    expect(first.type).toBe('canvasTimeline')
    if (first.type === 'canvasTimeline') {
      expect(first.data.eventColors).toEqual({ 'real:1': '#E73649', 'real:2': 'var(--oc-accent-4)' })
    }

    const parsed = parseBoardJSON(
      JSON.stringify({
        schemaVersion: 1,
        name: '坏标记色',
        nodes: [
          {
            kind: 'timeline',
            id: 'tl',
            position: { x: 0, y: 0 },
            startYear: 1000,
            endYear: 1400,
            eventColors: { 'real:1': '', 'real:2': 42, 'real:3': '#0091D8' },
          },
        ],
      }),
      'mock',
    )
    const node = parsed?.nodes[0]
    expect(node?.kind).toBe('timeline')
    if (node?.kind === 'timeline') expect(node.eventColors).toEqual({ 'real:3': '#0091D8' })
  })

  it('时间轴节点 displayMode 序列化往返与导入校验', () => {
    const nodes: CanvasIndexNode[] = [
      {
        id: 'tl-chronicle',
        type: 'canvasTimeline',
        position: { x: 10, y: 20 },
        data: { startYear: 2024, endYear: 2025, displayMode: 'chronicle' },
      },
      {
        id: 'tl-lanes',
        type: 'canvasTimeline',
        position: { x: 10, y: 240 },
        data: { startYear: 2024, endYear: 2025, displayMode: 'lanes' },
      },
    ]
    const board = createEmptyBoard('t', 'mock')
    board.nodes = serializeCanvasNodes(nodes)
    const restored = deserializeCanvasNodes(board.nodes, {
      openEntity: () => {},
      updateNote: () => {},
      removeNode: () => {},
    })
    expect(restored[0].type).toBe('canvasTimeline')
    expect(restored[1].type).toBe('canvasTimeline')
    if (restored[0].type === 'canvasTimeline') {
      expect(restored[0].data.displayMode).toBe('chronicle')
    }
    if (restored[1].type === 'canvasTimeline') {
      expect(restored[1].data.displayMode).toBe('lanes')
    }

    const parsed = parseBoardJSON(
      JSON.stringify({
        schemaVersion: 1,
        name: '显示模式',
        nodes: [
          {
            kind: 'timeline',
            id: 'tl-ok',
            position: { x: 0, y: 0 },
            startYear: 2024,
            endYear: 2025,
            displayMode: 'chronicle',
          },
          {
            kind: 'timeline',
            id: 'tl-bad',
            position: { x: 0, y: 100 },
            startYear: 2024,
            endYear: 2025,
            displayMode: 'unknown-mode',
          },
        ],
      }),
      'mock',
    )
    const first = parsed?.nodes[0]
    const second = parsed?.nodes[1]
    expect(first?.kind).toBe('timeline')
    expect(second?.kind).toBe('timeline')
    if (first?.kind === 'timeline') expect(first.displayMode).toBe('chronicle')
    if (second?.kind === 'timeline') expect(second.displayMode).toBeUndefined()
  })

  it('导入校验接受合法时间轴节点与 year，拒绝坏范围', () => {
    const good = parseBoardJSON(
      JSON.stringify({
        schemaVersion: 1,
        name: '时间轴',
        nodes: [
          {
            kind: 'timeline',
            id: 'tl',
            position: { x: 0, y: 0 },
            startYear: 1000,
            endYear: 1400,
            size: { w: 680, h: 150 },
          },
        ],
        edges: [
          {
            id: 'e1',
            source: 'a',
            target: 'tl',
            targetHandle: 't10',
            data: { kind: 'timeline', label: '1200年', year: 1200, t: 2 },
          },
        ],
      }),
      'mock',
    )
    const node = good?.nodes[0]
    expect(node?.kind).toBe('timeline')
    if (node?.kind === 'timeline') {
      expect(node.startYear).toBe(1000)
      expect(node.endYear).toBe(1400)
    }
    expect(good?.edges[0].data.year).toBe(1200)
    expect(good?.edges[0].data.t).toBe(1)

    const bad = parseBoardJSON(
      JSON.stringify({
        schemaVersion: 1,
        name: '坏时间轴',
        nodes: [{ kind: 'timeline', id: 'tl', position: { x: 0, y: 0 }, startYear: 'x' }],
      }),
      'mock',
    )
    expect(bad).toBeNull()
  })
})

describe('chapter card persistence', () => {
  it('章节卡序列化往返保留 entryId/title', () => {
    const nodes: CanvasIndexNode[] = [
      {
        id: 'c1',
        type: 'canvasChapter',
        position: { x: 1, y: 2 },
        data: { entryId: 42, title: '第一章' },
      },
    ]
    const board = createEmptyBoard('t', 'mock')
    board.nodes = serializeCanvasNodes(nodes)
    const restored = deserializeCanvasNodes(board.nodes, {
      openEntity: () => {},
      updateNote: () => {},
      removeNode: () => {},
    })
    expect(restored[0].type).toBe('canvasChapter')
    if (restored[0].type === 'canvasChapter') {
      expect(restored[0].data.entryId).toBe(42)
      expect(restored[0].data.title).toBe('第一章')
    }
  })
})