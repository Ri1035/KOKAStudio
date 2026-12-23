import { describe, expect, it } from 'vitest'

import type { Event, EventNarrative } from '@/types'
import { EVENT_KEYS, readNarrative, readObject, readString, writeNarrative } from '@/lib/vault/fields'
import { parseFrontmatter, setFrontmatterKeys } from '@/lib/vault/frontmatter'
import { serializeEvent } from '@/lib/vault/serialize'

const ctx = { nameOf: () => undefined, tagName: () => undefined }

function event(overrides: Partial<Event> = {}): Event {
  return {
    id: 1,
    title: '初遇',
    time: '1203-04-12',
    summary: '',
    isMajor: false,
    characters: [],
    countries: [],
    worldlines: [],
    tags: [],
    images: [],
    relations: [],
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  } as Event
}

describe('vault narrative persistence', () => {
  it('写入 narrative，并从 frontmatter 读回同一个对象', () => {
    const current = event({
      narrative: { act: 1, chapter: '第一章', beat: '开场画面', order: 1, tension: 55, emotion: -10 },
    })
    const patch = serializeEvent(current, null, { entity: null, frontmatter: {} }, ctx)
    expect(patch.narrative).toEqual(current.narrative)

    const source = setFrontmatterKeys('---\ntitle: 初遇\n---\n正文', patch)
    const parsed = parseFrontmatter(source)
    expect(readObject(parsed.data, EVENT_KEYS.narrative)).toEqual(current.narrative)
  })

  it('叙事内容未变化时不写 narrative 键', () => {
    const previous = event({ narrative: { act: 2, chapter: '第二章', tension: 70 } })
    const patch = serializeEvent(previous, previous, {
      entity: previous,
      frontmatter: { narrative: { act: 2, chapter: '第二章', tension: 70 } },
    }, ctx)
    expect(patch.narrative).toBeUndefined()
  })

  it('清空叙事时删除整个键', () => {
    const previous = event({ narrative: { act: 1, chapter: '第一章' } })
    const current = event({ narrative: undefined })
    const patch = serializeEvent(current, previous, {
      entity: previous,
      frontmatter: { narrative: { act: 1, chapter: '第一章' } },
    }, ctx)
    expect(patch.narrative).toBeUndefined()
  })

  it('写盘前裁剪空白、取整并限制范围', () => {
    expect(writeNarrative({
      act: 3,
      chapter: '  第三章  ',
      beat: '  ',
      order: Number.NaN,
      tension: 120.4,
      emotion: -140.6,
    })).toEqual({ act: 3, chapter: '第三章', tension: 100, emotion: -100 })
  })

  it('事件自定义颜色写入 frontmatter 并读回', () => {
    const current = event({ color: 'var(--oc-accent-3)' })
    const patch = serializeEvent(current, null, { entity: null, frontmatter: {} }, ctx)
    expect(patch.color).toBe('var(--oc-accent-3)')

    const source = setFrontmatterKeys('---\ntitle: 初遇\n---\n正文', patch)
    const parsed = parseFrontmatter(source)
    expect(readString(parsed.data, EVENT_KEYS.color)).toBe('var(--oc-accent-3)')
  })

  it('手改 Markdown 类型损坏时忽略非法字段而不是抛错', () => {
    const malformed = {
      act: '1',
      chapter: 123,
      beat: ['开场画面'],
      order: '1',
      tension: '55',
      emotion: null,
    } as unknown as EventNarrative
    expect(writeNarrative(malformed)).toBeUndefined()

    const parsed = parseFrontmatter('---\ntitle: 初遇\nnarrative:\n  chapter: 123\n  tension: "55"\n---\n正文')
    expect(readNarrative(parsed.data, EVENT_KEYS.narrative)).toBeUndefined()
  })
})