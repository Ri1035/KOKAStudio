import { describe, expect, it, vi } from 'vitest'
import type { CapabilityStore } from '@/lib/capabilities/types'

vi.mock('@/features/characters/services', () => ({ updateCharacter: vi.fn(async () => {}) }))
vi.mock('@/features/events/services', () => ({ updateEvent: vi.fn(async () => {}) }))
vi.mock('@/features/countries/services', () => ({ updateCountry: vi.fn(async () => {}) }))
vi.mock('@/features/world/services', () => ({ updateEntry: vi.fn(async () => {}) }))
vi.mock('@/features/relations/services', () => ({ createRelationBetween: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/lib/vault/actor', () => ({ runAsActorTransaction: (_a: string, fn: () => unknown) => fn() }))

import { createMcpTransport } from '@/lib/capabilities/mcp-transport'

const store: CapabilityStore = {
  list: async (kind) => (kind === 'character' ? [{ id: 1, name: 'A', aliases: [], tags: [] }] : []) as never,
  get: async () => ({ id: 1, updatedAt: 100 }) as never,
  tags: async () => [] as never,
}

const opts = { store, token: 'read-tok', writeToken: 'write-tok' }

describe('mcp transport', () => {
  it('无效令牌拒绝', async () => {
    const t = createMcpTransport(opts)
    const res = await t.handle({ id: 1, method: 'tools/list' }, 'bad')
    expect(res.error?.code).toBe(-32001)
  })

  it('initialize 与 tools/list', async () => {
    const t = createMcpTransport(opts)
    const init = await t.handle({ id: 1, method: 'initialize' }, 'read-tok')
    expect((init.result as { serverInfo: { name: string } }).serverInfo.name).toBe('woc-studio-ri')
    const list = await t.handle({ id: 2, method: 'tools/list' }, 'read-tok')
    expect((list.result as { tools: unknown[] }).tools).toHaveLength(7)
  })

  it('只读令牌可读', async () => {
    const t = createMcpTransport(opts)
    const res = await t.handle({ id: 3, method: 'tools/call', params: { name: 'entity_list', arguments: { kind: 'character' } } }, 'read-tok')
    const result = res.result as { isError?: boolean }
    expect(result.isError).toBeUndefined()
  })

  it('只读令牌写被拒', async () => {
    const t = createMcpTransport(opts)
    const res = await t.handle({ id: 4, method: 'tools/call', params: { name: 'entity_patch', arguments: { kind: 'character', id: 1, patch: {}, approved: true } } }, 'read-tok')
    expect((res.result as { isError?: boolean }).isError).toBe(true)
  })

  it('写令牌+审批可写', async () => {
    const t = createMcpTransport(opts)
    const res = await t.handle({ id: 5, method: 'tools/call', params: { name: 'entity_patch', arguments: { kind: 'character', id: 1, patch: { name: 'x' }, approved: true, expectedUpdatedAt: 100 } } }, 'write-tok')
    expect((res.result as { isError?: boolean }).isError).toBeUndefined()
  })

  it('没有 writeToken 时，空 auth 不能读', async () => {
    const t = createMcpTransport({ store, token: 'read-tok' })
    const res = await t.handle({ id: 9, method: 'tools/list' })
    expect(res.error?.code).toBe(-32001)
  })

  it('只读宿主不暴露写工具，写令牌也不放行', async () => {
    const t = createMcpTransport({ store, token: 'read-tok', readOnly: true })
    const list = await t.handle({ id: 6, method: 'tools/list' }, 'read-tok')
    const names = (list.result as { tools: { name: string }[] }).tools.map((tool) => tool.name)
    expect(names).toEqual(['entity_list', 'entity_get', 'entity_search', 'relation_slice'])

    const write = await t.handle(
      { id: 7, method: 'tools/call', params: { name: 'entity_patch', arguments: { kind: 'character', id: 1, patch: {}, approved: true } } },
      'read-tok',
    )
    expect((write.result as { isError?: boolean }).isError).toBe(true)

    const byWriteToken = await t.handle({ id: 8, method: 'tools/list' }, 'write-tok')
    expect(byWriteToken.error?.code).toBe(-32001)
  })
})