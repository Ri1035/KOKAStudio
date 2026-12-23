import { describe, expect, it, beforeEach } from 'vitest'
import type { Character, Tag } from '@/types'
import type { CapabilityStore, Caller } from '@/lib/capabilities/types'
import {
  createReadOnlyOperations,
  getOperationsAudit,
  clearOperationsAudit,
} from '@/lib/capabilities/operations'

const characters = [{ id: 1, name: '林知遥', aliases: [], tags: [] }] as unknown as Character[]

const store: CapabilityStore = {
  list: async (kind) => (kind === 'character' ? characters : []) as never,
  get: async (kind, id) => (kind === 'character' ? (characters.find((c) => c.id === id) ?? null) : null) as never,
  tags: async () => [] as Tag[],
}

const reader: Caller = { actor: 'agent:test', permissions: 0 }

describe('read-only operations', () => {
  beforeEach(() => clearOperationsAudit())

  it('listEntities 返回统一信封', async () => {
    const ops = createReadOnlyOperations(store)
    const res = await ops.listEntities(reader, 'character')
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.data).toHaveLength(1)
  })

  it('权限不足返回 forbidden 信封', async () => {
    const ops = createReadOnlyOperations(store)
    const res = await ops.listEntities({ actor: 'agent:test', permissions: -1 } as unknown as Caller, 'character')
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.code).toBe('forbidden')
  })

  it('非法调用方返回 invalid-caller', async () => {
    const ops = createReadOnlyOperations(store)
    const res = await ops.getEntity({ actor: 'bogus', permissions: 0 } as unknown as Caller, 'character', 1)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.code).toBe('invalid-caller')
  })

  it('getEntity 不存在返回 not-found', async () => {
    const ops = createReadOnlyOperations(store)
    const res = await ops.getEntity(reader, 'character', 999)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.code).toBe('not-found')
  })

  it('审计记录 actor/op/ok', async () => {
    const ops = createReadOnlyOperations(store)
    await ops.listEntities(reader, 'character')
    await ops.listEntities({ actor: 'agent:test', permissions: -1 } as unknown as Caller, 'character')
    const log = getOperationsAudit()
    expect(log).toHaveLength(2)
    expect(log[0].ok).toBe(true)
    expect(log[1].ok).toBe(false)
    expect(log[0].actor).toBe('agent:test')
  })
})