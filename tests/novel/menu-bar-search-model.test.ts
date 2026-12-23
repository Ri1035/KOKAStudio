import { describe, expect, it } from 'vitest'
import type { GlobalSearchGroup } from '@/lib/search'
import { buildPaletteEntries, movePaletteIndex } from '@/components/layout/menu-bar-search-model'

const groups: GlobalSearchGroup[] = [
  {
    kind: 'character',
    label: '角色',
    total: 1,
    hits: [{ id: 7, kind: 'character', title: '顾潮生', snippet: '', matched: 'title', score: 1, updatedAt: 1 }],
  },
]

describe('menu bar palette model', () => {
  it('puts quick-create and section commands into the blank keyboard sequence', () => {
    const entries = buildPaletteEntries({
      blank: true,
      groups: [],
      commands: [
        { value: '画布', group: '切换板块' },
        { value: 'category:pets', group: '自定义分类' },
      ],
      createTypes: ['character', 'event'],
    })
    expect(entries.map((entry) => entry.kind)).toEqual(['create', 'create', 'command', 'command'])
    expect(entries.map((entry) => entry.key)).toEqual([
      'create:character',
      'create:event',
      'command:切换板块:画布',
      'command:自定义分类:category:pets',
    ])
  })

  it('keeps search hits first and makes matched commands selectable after them', () => {
    const entries = buildPaletteEntries({
      blank: false,
      groups,
      commands: [{ value: '角色', group: '切换板块' }],
      createTypes: [],
    })
    expect(entries).toHaveLength(2)
    expect(entries[0]).toMatchObject({ kind: 'hit', hit: { id: 7 } })
    expect(entries[1]).toMatchObject({ kind: 'command', value: '角色' })
  })

  it('never creates a negative selection and clamps both directions', () => {
    expect(movePaletteIndex(0, -1, 0)).toBe(0)
    expect(movePaletteIndex(0, 1, 0)).toBe(0)
    expect(movePaletteIndex(0, -1, 3)).toBe(0)
    expect(movePaletteIndex(0, 1, 3)).toBe(1)
    expect(movePaletteIndex(2, 1, 3)).toBe(2)
  })
})
