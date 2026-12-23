import { describe, expect, it } from 'vitest'
import {
  MAIN_WORLDLINE_ID,
  createWorldlineRecord,
  defaultWorldlines,
  eventWorldlineIds,
  matchesWorldline,
  normalizeWorldlineSelection,
  normalizeWorldlines,
  toggleWorldlineSelection,
  worldlineAncestors,
  worldlineDescendants,
  worldlineMergeTargets,
} from '@/features/worldlines/types'
import { stripWorldline } from '@/features/worldlines/events'
import { pickTimelineFields } from '@/features/timeline/types'

describe('worldline model', () => {
  it('默认只有主线，且主线不可被当成普通线', () => {
    const lines = defaultWorldlines()
    expect(lines).toHaveLength(1)
    expect(lines[0].id).toBe(MAIN_WORLDLINE_ID)
    expect(lines[0].kind).toBe('main')
    expect(lines[0].parentId).toBeNull()
    expect(lines[0].direction).toBe('forward')
  })

  it('坏数据 / 空数据回落为只有主线', () => {
    expect(normalizeWorldlines(undefined)).toHaveLength(1)
    expect(normalizeWorldlines({})[0].id).toBe(MAIN_WORLDLINE_ID)
    expect(normalizeWorldlines([null, 3, 'x'])).toHaveLength(1)
  })

  it('丢重复 id、修非法 kind、清自指 / 未知父线、按 order 排序', () => {
    const lines = normalizeWorldlines([
      {
        id: 'wl-b',
        name: '镜像纪元',
        kind: 'reverse',
        order: 5,
        parentId: 'missing',
      },
      { id: 'wl-a', name: '灰烬线', kind: 'bogus', order: 1, parentId: 'wl-a' },
      { id: 'wl-b', name: '重复项', kind: 'good', order: 2 },
      { id: 'x', name: '', kind: 'good', order: 6, color: '' },
    ])

    expect(lines.map((line) => line.id)).toEqual([MAIN_WORLDLINE_ID, 'wl-a', 'wl-b', 'x'])
    expect(lines[1].kind).toBe('parallel')
    expect(lines[1].parentId).toBeNull()
    expect(lines[2].kind).toBe('reverse')
    expect(lines[2].direction).toBe('reverse')
    expect(lines[2].parentId).toBeNull()
    expect(lines[3].name).toBe('向好')
    expect(lines[3].color).toBe('var(--oc-accent-3)')
  })

  it('主线缺失时补在最前；主线被改名 / 非法 kind 时仍强制主线', () => {
    const lines = normalizeWorldlines([
      { id: 'wl-a', name: '副线', kind: 'parallel' },
      { id: 'main', name: '我的主线', kind: 'good', parentId: 'wl-a', order: 9 },
    ])
    expect(lines[0].id).toBe(MAIN_WORLDLINE_ID)
    expect(lines[0].name).toBe('我的主线')
    expect(lines[0].kind).toBe('main')
    expect(lines[0].parentId).toBeNull()
    expect(lines[0].order).toBe(-1)
  })

  it('事件未标记时只属于主线', () => {
    expect(eventWorldlineIds(undefined)).toEqual([MAIN_WORLDLINE_ID])
    expect(eventWorldlineIds([])).toEqual([MAIN_WORLDLINE_ID])
    expect(eventWorldlineIds(['', '  ', 'wl-a', 'wl-a'])).toEqual(['wl-a'])
    expect(matchesWorldline(undefined, 'all')).toBe(true)
    expect(matchesWorldline(undefined, 'main')).toBe(true)
    expect(matchesWorldline(undefined, 'wl-a')).toBe(false)
    expect(matchesWorldline(['main', 'wl-a'], 'wl-a')).toBe(true)
    expect(matchesWorldline(['wl-a'], 'main')).toBe(false)
  })

  it('只选主线等于不写键', () => {
    expect(normalizeWorldlineSelection([])).toBeUndefined()
    expect(normalizeWorldlineSelection(['main'])).toBeUndefined()
    expect(normalizeWorldlineSelection(['main', 'main'])).toBeUndefined()
    expect(normalizeWorldlineSelection(['main', 'wl-a', 'wl-a'])).toEqual(['main', 'wl-a'])
    expect(normalizeWorldlineSelection(['wl-a'])).toEqual(['wl-a'])
  })

  it('默认主线时点副线是切换，不是叠加', () => {
    expect(toggleWorldlineSelection([], 'wl-a')).toEqual(['wl-a'])
    expect(toggleWorldlineSelection(['main'], 'wl-a')).toEqual(['wl-a'])
    expect(toggleWorldlineSelection([], 'main')).toEqual([])
    expect(toggleWorldlineSelection(['main'], 'main')).toEqual([])
  })

  it('已有副线时点主线 = 共享；再点主线 = 取消主线', () => {
    expect(toggleWorldlineSelection(['wl-a'], 'main')).toEqual(['wl-a', 'main'])
    expect(toggleWorldlineSelection(['main', 'wl-a'], 'main')).toEqual(['wl-a'])
    expect(toggleWorldlineSelection(['main', 'wl-a'], 'wl-a')).toEqual(['main'])
    expect(toggleWorldlineSelection(['wl-a'], 'wl-a')).toEqual([])
  })

  it('stripWorldline 剔空 / 只剩主线时回 undefined', () => {
    expect(stripWorldline(['wl-a'], 'wl-a')).toBeUndefined()
    expect(stripWorldline(['main', 'wl-a'], 'wl-a')).toBeUndefined()
    expect(stripWorldline(['wl-a', 'wl-b'], 'wl-a')).toEqual(['wl-b'])
    expect(stripWorldline(['wl-b'], 'wl-a')).toEqual(['wl-b'])
    expect(stripWorldline(undefined, 'wl-a')).toBeUndefined()
  })

  it('createWorldlineRecord 生成稳定前缀，逆流自动反向', () => {
    const line = createWorldlineRecord({ name: '  镜像纪元  ', kind: 'reverse' })
    expect(line.id.startsWith('wl-')).toBe(true)
    expect(line.name).toBe('镜像纪元')
    expect(line.direction).toBe('reverse')
    expect(line.color).toBe('var(--oc-accent-2)')
  })

  it('父线链与后代集合可用来排除环', () => {
    const lines = normalizeWorldlines([
      { id: 'main', name: '主线', kind: 'main' },
      { id: 'wl-a', name: 'A', kind: 'branch', parentId: 'main', order: 1 },
      { id: 'wl-b', name: 'B', kind: 'branch', parentId: 'wl-a', order: 2 },
      { id: 'wl-c', name: 'C', kind: 'branch', parentId: 'wl-b', order: 3 },
    ])
    expect([...worldlineDescendants(lines, 'wl-a')].sort()).toEqual(['wl-a', 'wl-b', 'wl-c'])
    expect(worldlineAncestors(lines, 'wl-c')).toEqual(['wl-b', 'wl-a', 'main'])
  })

  it('汇合字段：目标存在且不是自身 / 后代时保留，缺事件也可保存', () => {
    const lines = normalizeWorldlines([
      { id: 'main', name: '主线', kind: 'main' },
      { id: 'wl-a', name: '向好', kind: 'good', parentId: 'main', order: 1, mergeIntoId: 'main' },
      {
        id: 'wl-b',
        name: '分支',
        kind: 'branch',
        parentId: 'main',
        order: 2,
        mergeIntoId: 'main',
        mergeEventId: 7,
      },
    ])

    expect(lines[1].mergeIntoId).toBe('main')
    expect(lines[1].mergeEventId).toBeUndefined()
    expect(lines[2].mergeEventId).toBe(7)
  })

  it('汇合字段：主线、未知目标、自身、后代与 merge 环都被清掉', () => {
    const lines = normalizeWorldlines([
      { id: 'main', name: '主线', kind: 'main', mergeIntoId: 'wl-a', mergeEventId: 1 },
      { id: 'wl-a', name: 'A', kind: 'branch', parentId: 'main', order: 1, mergeIntoId: 'wl-b' },
      { id: 'wl-b', name: 'B', kind: 'branch', parentId: 'wl-a', order: 2, mergeIntoId: 'main' },
      { id: 'wl-c', name: 'C', kind: 'parallel', order: 3, mergeIntoId: 'missing', mergeEventId: 2 },
      { id: 'wl-d', name: 'D', kind: 'parallel', order: 4, mergeIntoId: 'wl-d' },
    ])
    const byId = new Map(lines.map((line) => [line.id, line]))

    expect(byId.get('main')?.mergeIntoId).toBeUndefined()
    // A 是 B 的父线，B 汇入 main 合法；A 汇入自己的后代 B 非法
    expect(byId.get('wl-a')?.mergeIntoId).toBeUndefined()
    expect(byId.get('wl-b')?.mergeIntoId).toBe('main')
    expect(byId.get('wl-c')?.mergeIntoId).toBeUndefined()
    expect(byId.get('wl-c')?.mergeEventId).toBeUndefined()
    expect(byId.get('wl-d')?.mergeIntoId).toBeUndefined()
  })

  it('汇合目标候选排除自身、后代与 merge 环', () => {
    const lines = normalizeWorldlines([
      { id: 'main', name: '主线', kind: 'main' },
      { id: 'wl-a', name: 'A', kind: 'branch', parentId: 'main', order: 1 },
      { id: 'wl-b', name: 'B', kind: 'branch', parentId: 'wl-a', order: 2 },
      { id: 'wl-c', name: 'C', kind: 'parallel', order: 3, mergeIntoId: 'wl-a' },
    ])

    // A 能汇入 main；不能汇入自己或后代 B；C 已汇入 A，A 再汇入 C 会成环
    expect(worldlineMergeTargets(lines, 'wl-a').some((line) => line.id === 'main')).toBe(true)
    expect(worldlineMergeTargets(lines, 'wl-a').some((line) => line.id === 'wl-a')).toBe(false)
    expect(worldlineMergeTargets(lines, 'wl-a').some((line) => line.id === 'wl-b')).toBe(false)
    expect(worldlineMergeTargets(lines, 'wl-a').some((line) => line.id === 'wl-c')).toBe(false)
  })

  it('时间线投影保留事件的世界线归属', () => {
    const event = {
      id: 7,
      title: '抉择',
      time: '1203-05-10',
      location: '',
      summary: '',
      content: '',
      parentEventId: null,
      isMajor: false,
      characters: [],
      countries: [],
      worldlines: ['main', 'wl-a'],
      relations: [],
      tags: [],
      images: [],
      createdAt: 1,
      updatedAt: 1,
      deleted: false,
      _syncStatus: 'synced',
      _lastModified: 1,
    }
    expect(pickTimelineFields(event).worldlines).toEqual(['main', 'wl-a'])
  })
})
