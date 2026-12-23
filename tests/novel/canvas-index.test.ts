import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Character, Country, Event, WorldEntry } from '@/types'
import {
  createVaultSession,
  entityKey,
  setVaultSession,
  type VaultEntryState,
} from '@/lib/vault/vault-session'
import { canvasEntityKey } from '@/features/canvas-index/types'

vi.mock('@/features/characters/services', () => ({
  getCharacters: vi.fn(async () => [
    { id: 1, name: '角色A', aliases: ['别名'], avatarUrl: 'a.png' },
  ] as unknown as Character[]),
}))

vi.mock('@/features/events/services', () => ({
  getEvents: vi.fn(async () => [
    { id: 2, title: '事件B', time: '1203', headerUrl: 'b.png' },
  ] as unknown as Event[]),
}))

vi.mock('@/features/countries/services', () => ({
  getCountries: vi.fn(async () => [
    { id: 3, name: '国家C', flagUrl: 'c.png' },
  ] as unknown as Country[]),
}))

vi.mock('@/features/world/services', () => ({
  getAllEntries: vi.fn(async () => [
    { id: 4, title: '词条D', category: '宠物', cover: 'd.png' },
    { id: 5, title: '小说章节', category: '小说' },
    { id: 6, title: '地图笔记', category: '地图' },
  ] as unknown as WorldEntry[]),
}))

import { canvasRelPath, loadCanvasEntities, resolveCanvasEntity } from '@/features/canvas-index/entity-refs'

describe('canvasEntityKey', () => {
  it('按类型和 id 生成板内实体键', () => {
    expect(canvasEntityKey({ entityType: 'character', entityId: 1 })).toBe('character:1')
    expect(canvasEntityKey({ entityType: 'world', entityId: 4 })).toBe('world:4')
  })
})

describe('canvasRelPath', () => {
  beforeEach(() => {
    setVaultSession(null)
  })

  it('没有 vault 会话时返回 undefined', () => {
    expect(canvasRelPath('character', 1)).toBeUndefined()
  })

  it('有 vault 会话时返回相对路径', () => {
    const session = createVaultSession('root')
    session.entries.set(
      entityKey('characters', 1),
      { relPath: '角色/角色A.md' } as unknown as VaultEntryState,
    )
    setVaultSession(session)
    expect(canvasRelPath('character', 1)).toBe('角色/角色A.md')
  })

  it('空相对路径视为 undefined', () => {
    const session = createVaultSession('root')
    session.entries.set(
      entityKey('characters', 1),
      { relPath: '' } as unknown as VaultEntryState,
    )
    setVaultSession(session)
    expect(canvasRelPath('character', 1)).toBeUndefined()
  })
})

describe('resolveCanvasEntity', () => {
  it('扫描 id 变化后仍按 relPath 找回实体', () => {
    const items = [
      {
        ref: { entityType: 'character' as const, entityId: 99, relPath: '角色/A.md' },
        snapshot: { label: '新名字', imageKind: 'avatar' as const },
      },
    ]
    const resolved = resolveCanvasEntity(
      { entityType: 'character', entityId: 1, relPath: '角色/A.md' },
      items,
    )
    expect(resolved?.ref.entityId).toBe(99)
    expect(resolved?.snapshot.label).toBe('新名字')
  })

  it('没有 relPath 时按当前 id 匹配', () => {
    const items = [
      {
        ref: { entityType: 'event' as const, entityId: 2 },
        snapshot: { label: '事件', imageKind: 'header' as const },
      },
    ]
    expect(resolveCanvasEntity({ entityType: 'event', entityId: 2 }, items)?.snapshot.label).toBe('事件')
    expect(resolveCanvasEntity({ entityType: 'event', entityId: 3 }, items)).toBeUndefined()
  })

  it('旧板 id 失效时按唯一标题兜底，重名不猜', () => {
    const items = [
      {
        ref: { entityType: 'character' as const, entityId: 1 },
        snapshot: { label: '顾潮生', imageKind: 'avatar' as const },
      },
      {
        ref: { entityType: 'character' as const, entityId: 2 },
        snapshot: { label: '顾潮生', imageKind: 'avatar' as const },
      },
      {
        ref: { entityType: 'event' as const, entityId: 85 },
        snapshot: { label: '潮下档案库', imageKind: 'header' as const },
      },
    ]
    expect(
      resolveCanvasEntity({ entityType: 'event', entityId: 43 }, items, '潮下档案库')?.ref.entityId,
    ).toBe(85)
    expect(resolveCanvasEntity({ entityType: 'character', entityId: 43 }, items, '顾潮生')).toBeUndefined()
  })
})

describe('loadCanvasEntities', () => {
  beforeEach(() => {
    setVaultSession(null)
  })

  it('只读加载四类实体，并排除小说和地图', async () => {
    const items = await loadCanvasEntities()
    expect(items).toHaveLength(4)
    expect(items.map((item) => item.ref.entityType)).toEqual([
      'character',
      'event',
      'country',
      'world',
    ])
    expect(items[0].snapshot.label).toBe('角色A')
    expect(items[0].snapshot.subtitle).toBe('别名')
    expect(items[1].snapshot.subtitle).toBe('1203')
    expect(items[3].snapshot.label).toBe('词条D')
  })

  it('带上 vault 稳定路径', async () => {
    const session = createVaultSession('root')
    session.entries.set(
      entityKey('worldEntries', 4),
      { relPath: '宠物/词条D.md' } as unknown as VaultEntryState,
    )
    setVaultSession(session)
    const items = await loadCanvasEntities()
    const world = items.find((item) => item.ref.entityType === 'world')
    expect(world?.ref.relPath).toBe('宠物/词条D.md')
  })
})