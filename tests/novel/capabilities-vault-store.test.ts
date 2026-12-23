import { describe, expect, it } from 'vitest'
import { createCapabilities } from '@/lib/capabilities'
import { rowsOfDataset, createScannedVaultStore } from '@/lib/capabilities/vault-store'
import type { Caller } from '@/lib/capabilities/types'

const reader: Caller = { actor: 'agent:test', permissions: 0 }

const dataset = {
  characters: [
    {
      entity: { id: 7, name: '林知遥', aliases: ['遥'], tags: [1], relatedCharacters: [], relatedNotes: [], updatedAt: 100 },
      relPath: '角色/林知遥.md',
      bodyMarkdown: '她能听见星声。',
    },
  ],
  worldEntries: [
    {
      entity: { id: 9, title: '星语者', aliases: [], tags: [], relations: [], updatedAt: 90, category: '设定' },
      relPath: '设定/星语者.md',
      bodyMarkdown: '能听见星声的人。',
    },
  ],
  tags: [{ entity: { id: 1, name: '主角' }, relPath: '标签/主角.md', bodyMarkdown: '' }],
}

describe('stdio 桥的 vault store', () => {
  it('解包 LoadedEntity，并把正文落到 document', () => {
    const rows = rowsOfDataset(dataset, 'character')
    expect(rows).toHaveLength(1)
    expect(rows[0].id).toBe(7)
    expect(rows[0].name).toBe('林知遥')
    expect(rows[0].document).toBe('她能听见星声。')
  })

  it('能力层能列实体、读正文、按正文搜索（不再 trim 崩）', async () => {
    const caps = createCapabilities(createScannedVaultStore(dataset))
    const list = await caps.listEntities(reader, 'character')
    expect(list.map((item) => item.title)).toEqual(['林知遥'])

    const entry = await caps.getEntity(reader, 'character', 7)
    expect(entry.body).toContain('星声')

    const hits = await caps.search(reader, '星声')
    expect(hits.map((item) => item.id).sort()).toEqual([7, 9])
  })

  it('标签也解包成实体', async () => {
    const store = createScannedVaultStore(dataset)
    const tags = await store.tags()
    expect(tags).toEqual([{ id: 1, name: '主角' }])
  })
})
