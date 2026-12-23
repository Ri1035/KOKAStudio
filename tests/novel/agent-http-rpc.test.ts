import { describe, expect, it } from 'vitest'
import {
  RpcError,
  errorCodeOf,
  normalizeHops,
  parseKind,
  readBodyMeta,
} from '@/lib/agent-http/rpc'
import { createCapabilities } from '@/lib/capabilities'
import type { CapabilityStore, Caller } from '@/lib/capabilities/types'
import type { Character, Event, Tag } from '@/types'

describe('Agent RPC 参数', () => {
  it('kind 非法时抛 invalid-params，不再静默回退 all', () => {
    expect(parseKind('character', true)).toBe('character')
    expect(parseKind(undefined, true)).toBe('all')
    expect(() => parseKind('bogus', true)).toThrowError(/未知 kind/)
    try {
      parseKind('bogus', true)
    } catch (error) {
      expect(error).toBeInstanceOf(RpcError)
      expect((error as RpcError).code).toBe('invalid-params')
    }
    expect(() => parseKind(undefined, false)).toThrowError(/缺少 kind/)
    expect(() => parseKind('all', false)).toThrowError(/未知 kind/)
  })

  it('hops 接受 0–2，其他值报错', () => {
    expect(normalizeHops(undefined)).toBe(1)
    expect(normalizeHops(0)).toBe(0)
    expect(normalizeHops('2')).toBe(2)
    expect(() => normalizeHops(3)).toThrowError(/0–2/)
    expect(() => normalizeHops(-1)).toThrowError(/0–2/)
    expect(() => normalizeHops(1.5)).toThrowError(/0–2/)
  })

  it('read 的 body 元信息能区分完整 / 截断', () => {
    expect(readBodyMeta('短正文', false)).toEqual({ included: false, length: 3, truncated: false, limit: 4000 })
    expect(readBodyMeta('x'.repeat(4001), false).truncated).toBe(true)
    expect(readBodyMeta('x'.repeat(4001), true)).toEqual({
      included: true,
      length: 4001,
      truncated: false,
      limit: null,
    })
  })

  it('异常 code 收敛', () => {
    expect(errorCodeOf(new RpcError('tool-error', 'bad'))).toBe('tool-error')
    expect(errorCodeOf(Object.assign(new Error('x'), { code: 'not-found' }))).toBe('not-found')
    expect(errorCodeOf(new Error('x'))).toBe('internal')
  })
})

describe('graphSlice hops=0', () => {
  const character = {
    id: 1,
    name: '林知遥',
    aliases: ['遥'],
    tags: [],
    relatedCharacters: [{ characterId: 2, name: '阿岩', relation: '同伴' }],
    relatedNotes: [],
    updatedAt: 10,
  } as unknown as Character
  const event = {
    id: 5,
    title: '初遇',
    time: '1203-04-12',
    endTime: '1203-05-11',
    tags: [],
    characters: [1],
    countries: [],
    relations: [],
    updatedAt: 9,
  } as unknown as Event
  const store: CapabilityStore = {
    list: async (kind) => (kind === 'character' ? [character] : kind === 'event' ? [event] : []) as never,
    get: async (kind, id) =>
      (kind === 'character' && id === 1 ? character : kind === 'event' && id === 5 ? event : null) as never,
    tags: async () => [] as Tag[],
  }
  const reader: Caller = { actor: 'agent:test', permissions: 0 }

  it('hops=0 只返回起点，hops=1 扩展一跳', async () => {
    const caps = createCapabilities(store)
    const zero = await caps.graphSlice(reader, 'character', 1, 0)
    expect(zero).toHaveLength(1)
    expect(zero[0].kind).toBe('character')
    expect(zero[0].id).toBe(1)
    const one = await caps.graphSlice(reader, 'character', 1, 1)
    expect(one.length).toBeGreaterThan(1)
    expect(one.some((entry) => entry.kind === 'event' && entry.id === 5)).toBe(true)
  })

  it('read 结果带 updatedAt / parentId，时间与结束时间分开', async () => {
    const caps = createCapabilities(store)
    const entry = await caps.getEntity(reader, 'event', 5)
    expect(entry.updatedAt).toBe(9)
    expect(entry.fields).toEqual([
      { key: '时间', value: '1203-04-12' },
      { key: '结束时间', value: '1203-05-11' },
    ])
  })
})
