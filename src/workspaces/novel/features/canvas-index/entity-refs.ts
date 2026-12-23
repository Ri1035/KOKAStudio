import { getCharacters } from '@/features/characters/services'
import { getEvents } from '@/features/events/services'
import { getCountries } from '@/features/countries/services'
import { getAllEntries } from '@/features/world/services'
import { db } from '@/lib/db'
import { isCodexEntry, isNovelEntry } from '@/lib/entry-kinds'
import { entityKey, getVaultSession, type VaultTableName } from '@/lib/vault/vault-session'
import type { CanvasEntityItem, CanvasEntityRef, CanvasEntityType } from './types'

const TABLE_BY_TYPE: Record<CanvasEntityType, VaultTableName> = {
  character: 'characters',
  event: 'events',
  country: 'countries',
  world: 'worldEntries',
}

function pickFields(input: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(input)) {
    if (value) out[key] = value
  }
  return out
}

export function canvasRelPath(entityType: CanvasEntityType, entityId: number): string | undefined {
  const session = getVaultSession()
  if (!session) return undefined
  const state = session.entries.get(entityKey(TABLE_BY_TYPE[entityType], entityId))
  const relPath = state?.relPath ?? ''
  return relPath === '' ? undefined : relPath
}

/**
 * 稳定引用解析：优先按 vault relPath 找回实体，其次才按当前会话 id。
 * 这样扫描 id 变化后，画布节点不会误判为失效。
 */
export function resolveCanvasEntity(
  ref: CanvasEntityRef,
  items: readonly CanvasEntityItem[],
  fallbackLabel?: string,
): CanvasEntityItem | undefined {
  if (ref.relPath) {
    const byPath = items.find(
      (item) => item.ref.entityType === ref.entityType && item.ref.relPath === ref.relPath,
    )
    if (byPath) return byPath
  }
  const byId = items.find(
    (item) => item.ref.entityType === ref.entityType && item.ref.entityId === ref.entityId,
  )
  if (byId) return byId
  // 旧示例板的 ref 只存 id；vault 重扫后 id 会变化。此时用唯一标题兜底，
  // 避免整张画布被误判为“原条目不可用”。新板仍优先用 relPath。
  const label = fallbackLabel?.trim()
  if (!label) return undefined
  const byLabel = items.filter(
    (item) => item.ref.entityType === ref.entityType && item.snapshot.label === label,
  )
  return byLabel.length === 1 ? byLabel[0] : undefined
}

/**
 * 画布只读取现有实体服务，不写实体、不写 graphPosition。
 * 词条沿用关系图口径：只收设定类条目，排除小说和地图。
 */
export async function loadCanvasEntities(): Promise<CanvasEntityItem[]> {
  const [characters, events, countries, entries] = await Promise.all([
    getCharacters(),
    getEvents(),
    getCountries(),
    getAllEntries(),
  ])

  const tagNames = new Map<number, string>()
  try {
    const tagRows = await db.tags.toArray()
    for (const row of tagRows) {
      const name = (row as { id: number; name?: string }).name
      if (name) tagNames.set(row.id, name)
    }
  } catch {
    // 测试 / 无 IndexedDB 环境：退化为 id 字符串
  }
  const resolveTags = (ids: number[] | undefined): string[] =>
    (ids ?? []).map((id) => tagNames.get(id) ?? String(id))

  const items: CanvasEntityItem[] = []

  for (const character of characters) {
    items.push({
      ref: {
        entityType: 'character',
        entityId: character.id,
        relPath: canvasRelPath('character', character.id),
      },
      snapshot: {
        label: character.name,
        subtitle: character.aliases?.length ? character.aliases.join('、') : undefined,
        imageUrl: character.avatarUrl,
        imageKind: 'avatar',
        fields: pickFields({ race: character.race, occupation: character.occupation, faction: character.faction }),
        tags: resolveTags(character.tags),
      },
    })
  }

  for (const event of events) {
    items.push({
      ref: {
        entityType: 'event',
        entityId: event.id,
        relPath: canvasRelPath('event', event.id),
      },
      snapshot: {
        label: event.title,
        subtitle: event.time,
        imageUrl: event.headerUrl,
        imageKind: 'header',
        fields: pickFields({ time: event.time, location: event.location }),
        tags: resolveTags(event.tags),
      },
    })
  }

  for (const country of countries) {
    items.push({
      ref: {
        entityType: 'country',
        entityId: country.id,
        relPath: canvasRelPath('country', country.id),
      },
      snapshot: {
        label: country.name,
        imageUrl: country.flagUrl,
        imageKind: 'flag',
        fields: {},
        tags: resolveTags(country.tags),
      },
    })
  }

  for (const entry of entries) {
    if (!isCodexEntry(entry)) continue
    items.push({
      ref: {
        entityType: 'world',
        entityId: entry.id,
        relPath: canvasRelPath('world', entry.id),
      },
      snapshot: {
        label: entry.title,
        subtitle: entry.category || undefined,
        imageUrl: entry.cover,
        imageKind: 'cover',
        fields: pickFields({ category: entry.category, time: entry.time, location: entry.location }),
        tags: resolveTags(entry.tags),
      },
    })
  }

  return items
}

/** 小说章节（用于章节卡），排除书根。 */
export async function loadNovelChapters(): Promise<{ id: number; title: string }[]> {
  const entries = await getAllEntries()
  return entries
    .filter((entry) => isNovelEntry(entry) && entry.parentId != null)
    .map((entry) => ({ id: entry.id, title: entry.title }))
}