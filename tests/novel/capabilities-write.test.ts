import { describe, expect, it, beforeEach, vi } from 'vitest'
import type { CapabilityStore, Caller } from '@/lib/capabilities/types'

vi.mock('@/features/characters/services', () => ({ updateCharacter: vi.fn(async () => {}) }))
vi.mock('@/features/events/services', () => ({ updateEvent: vi.fn(async () => {}) }))
vi.mock('@/features/countries/services', () => ({ updateCountry: vi.fn(async () => {}) }))
vi.mock('@/features/world/services', () => ({ updateEntry: vi.fn(async () => {}) }))
vi.mock('@/features/relations/services', () => ({ createRelationBetween: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/lib/vault/actor', () => ({ runAsActorTransaction: (_actor: string, fn: () => unknown) => fn() }))

import { updateCharacter } from '@/features/characters/services'
import { createWriteOperations, guardWrite, clearWriteIdempotency } from '@/lib/capabilities/operations'

const store: CapabilityStore = {
  list: async () => [] as never,
  get: async () => ({ id: 1, updatedAt: 100 }) as never,
  tags: async () => [] as never,
}

const writer: Caller = { actor: 'agent:test', permissions: 2 }

describe('guardWrite', () => {
  it('未审批拒绝', () => {
    const res = guardWrite(writer, { approved: false, minPermission: 2 })
    expect(res?.ok).toBe(false)
    if (res && !res.ok) expect(res.code).toBe('approval-required')
  })
  it('权限不足拒绝', () => {
    const res = guardWrite({ actor: 'agent:test', permissions: 1 }, { approved: true, minPermission: 2 })
    expect(res?.ok).toBe(false)
    if (res && !res.ok) expect(res.code).toBe('forbidden')
  })
  it('版本冲突拒绝', () => {
    const res = guardWrite(writer, { approved: true, minPermission: 2, expectedUpdatedAt: 99, currentUpdatedAt: 100 })
    expect(res?.ok).toBe(false)
    if (res && !res.ok) expect(res.code).toBe('conflict')
  })
  it('条件满足放行', () => {
    expect(guardWrite(writer, { approved: true, minPermission: 2, expectedUpdatedAt: 100, currentUpdatedAt: 100 })).toBeNull()
  })
})

describe('write operations', () => {
  beforeEach(() => {
    clearWriteIdempotency()
    vi.mocked(updateCharacter).mockClear()
  })

  it('entityPatch 成功且幂等键防重复写', async () => {
    const ops = createWriteOperations(store)
    const opts = { approved: true, idempotencyKey: 'k1', expectedUpdatedAt: 100 }
    const a = await ops.entityPatch(writer, 'character', 1, { name: '新名' }, opts)
    const b = await ops.entityPatch(writer, 'character', 1, { name: '新名' }, opts)
    expect(a.ok).toBe(true)
    expect(b.ok).toBe(true)
    expect(vi.mocked(updateCharacter)).toHaveBeenCalledTimes(1)
  })

  it('entityPatch 冲突拒绝不写', async () => {
    const ops = createWriteOperations(store)
    const res = await ops.entityPatch(writer, 'character', 1, { name: 'x' }, { approved: true, expectedUpdatedAt: 1 })
    expect(res.ok).toBe(false)
    expect(vi.mocked(updateCharacter)).not.toHaveBeenCalled()
  })

  it('chapterUpdate 只需 1 级写权限', async () => {
    const ops = createWriteOperations(store)
    const res = await ops.chapterUpdate({ actor: 'agent:test', permissions: 1 }, 1, '正文', { approved: true })
    expect(res.ok).toBe(true)
  })
})