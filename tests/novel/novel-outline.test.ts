import { describe, expect, it } from 'vitest'
import type { Character, Country, Event, WorldEntry } from '@/types'
import {
  buildNovelOutline,
  buildOutlineEntityIndex,
  extractOutlineRefs,
  filterOutlineRows,
  outlineTypeLabel,
} from '@/features/novel/outline'

function entry(patch: Partial<WorldEntry> & Pick<WorldEntry, 'id' | 'title' | 'parentId'>): WorldEntry {
  const base: WorldEntry = {
    id: 0,
    title: '',
    content: '',
    category: '小说',
    parentId: null,
    relations: [],
    references: [],
    tags: [],
    order: 0,
    isConcept: false,
    createdAt: 1,
    updatedAt: 1,
    deleted: false,
    _syncStatus: 'synced',
    _lastModified: 1,
  }
  return { ...base, ...patch }
}

function doc(text: string, refs: Array<{ type: string; id: number }> = []): unknown {
  const mentionNodes = refs.map((ref) => ({
    type: 'mention',
    attrs: { id: ref.id, entityType: ref.type, label: ref.type },
  }))
  return {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text }, ...mentionNodes] },
    ],
  }
}

const characters = [{ id: 1, name: '阿岩', deleted: false }] as Character[]
const events = [{ id: 2, title: '星声觉醒', deleted: false }] as Event[]
const countries = [{ id: 1, name: '雾国', deleted: false }] as Country[]

describe('novel outline', () => {
  it('extracts typed mentions and wiki links without losing duplicates', () => {
    const refs = extractOutlineRefs({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'mention', attrs: { id: 1, entityType: 'character' } },
            { type: 'mention', attrs: { id: 2, entityType: 'event' } },
            { type: 'mention', attrs: { id: 2, entityType: 'event' } },
            { type: 'wikiLink', attrs: { id: 3 } },
            { type: 'mention', attrs: { id: 4 } },
            { type: 'mention', attrs: { id: 5, entityType: 'unknown' } },
          ],
        },
      ],
    })

    expect(refs).toEqual([
      { type: 'character', id: 1 },
      { type: 'event', id: 2 },
      { type: 'world', id: 3 },
    ])
  })

  it('indexes the same numeric id in different tables separately', () => {
    const index = buildOutlineEntityIndex({
      characters,
      events,
      countries,
      worldEntries: [entry({ id: 3, title: '旧钟楼', parentId: null })],
    })

    expect(index.get('character:1')?.name).toBe('阿岩')
    expect(index.get('country:1')?.name).toBe('雾国')
    expect(index.get('world:3')?.name).toBe('旧钟楼')
  })

  it('builds rows in tree order with depth, words and resolved refs', () => {
    const root = entry({ id: 100, title: '书', parentId: null })
    const one = entry({
      id: 1,
      title: '第一章',
      parentId: 100,
      order: 0,
      chapterOutline: '开端',
      document: doc('星声在钟楼响起。', [
        { type: 'character', id: 1 },
        { type: 'event', id: 2 },
        { type: 'country', id: 1 },
        { type: 'world', id: 3 },
        { type: 'character', id: 999 },
      ]),
    })
    const two = entry({ id: 2, title: '第二章', parentId: 100, order: 1, document: doc('后续') })
    const index = buildOutlineEntityIndex({
      characters,
      events,
      countries,
      worldEntries: [root, one, two, entry({ id: 3, title: '旧钟楼', parentId: null })],
    })

    const data = buildNovelOutline([root, one, two, entry({ id: 3, title: '旧钟楼', parentId: null })], 100, index)

    expect(data.rows.map((row) => row.entry.title)).toEqual(['第一章', '第二章'])
    expect(data.rows.map((row) => row.depth)).toEqual([1, 1])
    expect(data.rows[0].outline).toBe('开端')
    expect(data.rows[0].words).toBe(43) // 正文 8 字 + 5 个 mention 标签
    expect(data.rows[0].refs.map((ref) => ref.name)).toEqual(['阿岩', '星声觉醒', '雾国', '旧钟楼'])
    expect(data.rows[0].missingRefs).toBe(1)
    expect(data.entities.map((item) => `${item.type}:${item.id}=${item.chapters}`)).toEqual([
      'character:1=1',
      'event:2=1',
      'country:1=1',
      'world:3=1',
    ])
    expect(data.totalWords).toBe(45)
  })

  it('filters by setting and keyword', () => {
    const root = entry({ id: 100, title: '书', parentId: null })
    const one = entry({
      id: 1,
      title: '第一章',
      parentId: 100,
      document: doc('阿岩登场', [{ type: 'character', id: 1 }]),
    })
    const two = entry({ id: 2, title: '第二章', parentId: 100, document: doc('无引用') })
    const index = buildOutlineEntityIndex({ characters, events, countries, worldEntries: [one, two] })
    const rows = buildNovelOutline([root, one, two], 100, index).rows

    expect(filterOutlineRows(rows, '', 'character:1').map((row) => row.entry.id)).toEqual([1])
    expect(filterOutlineRows(rows, '阿岩', null).map((row) => row.entry.id)).toEqual([1])
    expect(filterOutlineRows(rows, '没有', null)).toEqual([])
  })

  it('labels entity types for the UI', () => {
    expect(outlineTypeLabel('character')).toBe('角色')
    expect(outlineTypeLabel('event')).toBe('事件')
    expect(outlineTypeLabel('country')).toBe('国家')
    expect(outlineTypeLabel('world')).toBe('词条')
  })
})