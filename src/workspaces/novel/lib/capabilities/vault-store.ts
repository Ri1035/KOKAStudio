import type { LoadedEntity } from '@/lib/vault/types'
import type { CapabilityStore, EntityKind } from './types'

const KIND_DIR: Record<EntityKind, string> = {
  character: 'characters',
  event: 'events',
  country: 'countries',
  world: 'worldEntries',
}

export type ScannedRow = { id: number } & Record<string, unknown>

/**
 * scanVault 的 dataset 是 `LoadedEntity<T>[]`（{ entity, relPath, bodyMarkdown }），
 * 不是实体数组。能力层要的是实体本身；正文落到 `document` 才会被 entityBodyText 读到。
 */
export function rowsOfDataset(dataset: Record<string, unknown>, kind: EntityKind): ScannedRow[] {
  const loaded = dataset[KIND_DIR[kind]]
  if (!Array.isArray(loaded)) return []
  const rows: ScannedRow[] = []
  for (const item of loaded as LoadedEntity<ScannedRow>[]) {
    if (!item || typeof item !== 'object' || !item.entity || typeof item.entity.id !== 'number') continue
    const hasBody = item.entity.document !== undefined && item.entity.document !== ''
    rows.push(hasBody ? item.entity : { ...item.entity, document: item.bodyMarkdown })
  }
  return rows
}

/** 把一次 scanVault 的结果包成能力层只读 store（Node / 测试共用）。 */
export function createScannedVaultStore(dataset: unknown): CapabilityStore {
  const data = (dataset ?? {}) as Record<string, unknown>
  // 一次扫描的 dataset 不变：按类型缓存解包结果，避免 graphSlice 反复 O(n) 重建
  const cache = new Map<EntityKind, ScannedRow[]>()
  const rows = (kind: EntityKind): ScannedRow[] => {
    const hit = cache.get(kind)
    if (hit) return hit
    const next = rowsOfDataset(data, kind)
    cache.set(kind, next)
    return next
  }
  return {
    list: async (kind) => rows(kind) as never,
    get: async (kind, id) => (rows(kind).find((row) => row.id === id) ?? null) as never,
    tags: async () => {
      const tags = data.tags
      if (!Array.isArray(tags)) return [] as never
      return (tags as LoadedEntity<ScannedRow>[])
        .map((item) => item?.entity)
        .filter((row): row is ScannedRow => Boolean(row) && typeof row.id === 'number') as never
    },
  }
}
