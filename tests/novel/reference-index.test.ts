import { describe, expect, it } from 'vitest'
import {
  buildReferenceGraph,
  extractDocumentRefs,
  referenceCenterRows,
  referenceKey,
} from '@/features/references/reference-index'

function doc(...nodes: unknown[]) {
  return { type: 'doc', content: nodes }
}

function mention(entityType: string, id: number) {
  return { type: 'mention', attrs: { entityType, id: String(id) } }
}

describe('global reference index', () => {
  it('extracts typed mentions and wiki links, dedupes and ignores untyped mentions', () => {
    expect(
      extractDocumentRefs(
        doc(
          { type: 'paragraph', content: [mention('character', 1), mention('event', 2)] },
          { type: 'paragraph', content: [{ type: 'wikiLink', attrs: { id: 3 } }] },
          { type: 'paragraph', content: [mention('event', 2)] },
          { type: 'paragraph', content: [{ type: 'mention', attrs: { id: 9 } }] },
        ),
      ),
    ).toEqual([
      { kind: 'character', id: 1 },
      { kind: 'event', id: 2 },
      { kind: 'world', id: 3 },
    ])
  })

  it('builds inbound/outbound links across entity types and counts missing targets', () => {
    const graph = buildReferenceGraph([
      {
        kind: 'character',
        id: 1,
        title: '沈岚',
        body: doc({ type: 'paragraph', content: [mention('event', 2), mention('world', 1), mention('event', 99)] }),
      },
      {
        kind: 'event',
        id: 2,
        title: '雾中收信',
        body: doc({ type: 'paragraph', content: [mention('character', 1)] }),
      },
      { kind: 'world', id: 1, title: '灯塔', body: doc({ type: 'paragraph', content: [] }) },
    ])

    expect(graph.nodes.get(referenceKey('character', 1))?.outbound.map((x) => x.title)).toEqual(['雾中收信', '灯塔'])
    expect(graph.nodes.get(referenceKey('event', 2))?.inbound.map((x) => x.title)).toEqual(['沈岚'])
    expect(graph.nodes.get(referenceKey('character', 1))?.inbound.map((x) => x.title)).toEqual(['雾中收信'])
    expect(graph.nodes.get(referenceKey('character', 1))?.missing).toBe(1)
    expect(graph.unresolved).toBe(1)
  })

  it('filters rows by kind, title or linked entity title', () => {
    const graph = buildReferenceGraph([
      { kind: 'character', id: 1, title: '沈岚', body: doc() },
      { kind: 'event', id: 2, title: '雾中收信', body: doc() },
      { kind: 'world', id: 3, title: '灯塔', body: doc() },
    ])

    expect(referenceCenterRows(graph, '雾', null).map((x) => x.title)).toEqual(['雾中收信'])
    expect(referenceCenterRows(graph, '', 'character').map((x) => x.title)).toEqual(['沈岚'])
    expect(referenceCenterRows(graph, '灯塔', null).map((x) => x.title)).toEqual(['灯塔'])
  })

  it('merges structured participant/relation refs and keeps body refs first', () => {
    const graph = buildReferenceGraph([
      { kind: 'character', id: 1, title: '沈岚', body: doc() },
      { kind: 'country', id: 3, title: '雾港', body: doc() },
      { kind: 'event', id: 4, title: '前夜', body: doc() },
      {
        kind: 'event',
        id: 2,
        title: '雾中收信',
        body: doc({ type: 'paragraph', content: [mention('character', 1)] }),
        extraRefs: [
          { kind: 'character', id: 1, via: 'participant' },
          { kind: 'country', id: 3, via: 'participant' },
          { kind: 'event', id: 4, via: 'relation' },
        ],
      },
    ])
    const event = graph.nodes.get(referenceKey('event', 2))
    expect(event?.outbound.map((x) => `${x.title}:${x.via}`)).toEqual(['沈岚:body', '前夜:relation', '雾港:participant'])
    expect(event?.outbound).toHaveLength(3)
    expect(graph.nodes.get(referenceKey('character', 1))?.inbound).toEqual([
      { kind: 'event', id: 2, title: '雾中收信', via: 'body' },
    ])
  })

  it('adds chapter linked-event refs as structured relations', () => {
    const graph = buildReferenceGraph([
      { kind: 'event', id: 2, title: '雾中收信', body: doc() },
      {
        kind: 'world',
        id: 8,
        title: '第二章·旧钟楼',
        body: doc(),
        extraRefs: [{ kind: 'event', id: 2, via: 'relation' }],
      },
    ])

    expect(graph.nodes.get(referenceKey('world', 8))?.outbound).toEqual([
      { kind: 'event', id: 2, title: '雾中收信', via: 'relation' },
    ])
    expect(graph.nodes.get(referenceKey('event', 2))?.inbound).toEqual([
      { kind: 'world', id: 8, title: '第二章·旧钟楼', via: 'relation' },
    ])
  })

  it('does not create a self edge', () => {
    const graph = buildReferenceGraph([
      {
        kind: 'character',
        id: 1,
        title: '沈岚',
        body: doc({ type: 'paragraph', content: [mention('character', 1)] }),
      },
    ])
    const node = graph.nodes.get(referenceKey('character', 1))
    expect(node?.outbound).toEqual([])
    expect(node?.inbound).toEqual([])
  })
})
