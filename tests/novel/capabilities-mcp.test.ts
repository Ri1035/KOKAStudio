import { describe, expect, it, vi } from 'vitest'
import type { CapabilityStore, Caller } from '@/lib/capabilities/types'

vi.mock('@/features/characters/services', () => ({ updateCharacter: vi.fn(async () => {}) }))
vi.mock('@/features/events/services', () => ({ updateEvent: vi.fn(async () => {}) }))
vi.mock('@/features/countries/services', () => ({ updateCountry: vi.fn(async () => {}) }))
vi.mock('@/features/world/services', () => ({ updateEntry: vi.fn(async () => {}) }))
vi.mock('@/features/relations/services', () => ({ createRelationBetween: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/lib/vault/actor', () => ({ runAsActorTransaction: (_a: string, fn: () => unknown) => fn() }))

import { createMcpAdapter } from '@/lib/capabilities/mcp'

const store: CapabilityStore = {
  list: async (kind) => (kind === 'character' ? [{ id: 1, name: 'A', aliases: [], tags: [] }] : []) as never,
  get: async () => ({ id: 1, updatedAt: 100 }) as never,
  tags: async () => [] as never,
}
const reader: Caller = { actor: 'agent:test', permissions: 0 }

describe('mcp adapter', () => {
  it('tools/list 暴露七个工具', () => {
    const mcp = createMcpAdapter(store)
    expect(mcp.listTools().map((t) => t.name)).toEqual([
      'entity_list', 'entity_get', 'entity_search', 'relation_slice',
      'entity_patch', 'chapter_update', 'relation_add',
    ])
  })

  it('tools/call entity_list 返回 MCP content', async () => {
    const mcp = createMcpAdapter(store)
    const res = await mcp.callTool('entity_list', { kind: 'character' }, reader)
    expect(res.isError).toBeUndefined()
    const parsed = JSON.parse(res.content[0].text)
    expect(parsed.ok).toBe(true)
  })

  it('未知工具 isError', async () => {
    const mcp = createMcpAdapter(store)
    const res = await mcp.callTool('nope', {}, reader)
    expect(res.isError).toBe(true)
  })

  it('写工具未审批 isError', async () => {
    const mcp = createMcpAdapter(store)
    const res = await mcp.callTool('entity_patch', { kind: 'character', id: 1, patch: {}, approved: false }, { actor: 'agent:test', permissions: 2 })
    expect(res.isError).toBe(true)
  })
})