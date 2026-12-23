/**
 * 全书大纲的纯数据层。
 *
 * 章节仍然是 `worldEntries` 的树；这里只做三件事：
 * 1. 把正文里的 `@角色 / @事件 / @国家 / [[词条]]` 解析成**带类型**的引用；
 * 2. 按真实章节顺序生成一行一章的大纲表；
 * 3. 按设定反查“哪些章用了它”。
 *
 * 不读 UI、不写库，方便单测。
 */
import { buildEntryTree, type WorldTreeNode } from '@/lib/world-tree'
import { worldBodyOf } from '@/lib/world-body'
import type { Character, Country, Event, WorldEntry } from '@/types'
import { chapterText, countNovelWords } from './export'

export type OutlineEntityType = 'character' | 'event' | 'country' | 'world'

export interface OutlineRef {
  type: OutlineEntityType
  id: number
  name: string
}

export interface NovelOutlineRow {
  entry: WorldEntry
  depth: number
  outline: string
  words: number
  refs: OutlineRef[]
  /** 正文引用了、但当前库里找不到目标的条数 */
  missingRefs: number
}

export interface OutlineEntityOption extends OutlineRef {
  chapters: number
}

export interface NovelOutlineData {
  rows: NovelOutlineRow[]
  entities: OutlineEntityOption[]
  totalWords: number
}

export interface OutlineEntitySources {
  characters: Character[]
  events: Event[]
  countries: Country[]
  worldEntries: WorldEntry[]
}

const TYPE_ORDER: Record<OutlineEntityType, number> = {
  character: 0,
  event: 1,
  country: 2,
  world: 3,
}

function asType(value: unknown): OutlineEntityType | null {
  return value === 'character' || value === 'event' || value === 'country' || value === 'world'
    ? value
    : null
}

/**
 * 取一份 TipTap JSON 里的引用，保留类型。
 *
 * - `mention` 必须有 `entityType`；旧数据缺类型时不猜，交给调用方计为缺失。
 * - `wikiLink` 指向的都是 `worldEntries`。
 */
export function extractOutlineRefs(node: unknown): Array<{ type: OutlineEntityType; id: number }> {
  const out: Array<{ type: OutlineEntityType; id: number }> = []
  const seen = new Set<string>()

  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item)
      return
    }
    if (!value || typeof value !== 'object') return
    const n = value as Record<string, unknown>
    if ((n.type === 'mention' || n.type === 'wikiLink') && n.attrs && typeof n.attrs === 'object') {
      const attrs = n.attrs as Record<string, unknown>
      const type =
        n.type === 'wikiLink' ? ('world' as const) : asType(attrs.entityType)
      const rawId = Number(attrs.id)
      if (type && Number.isFinite(rawId)) {
        const key = `${type}:${rawId}`
        if (!seen.has(key)) {
          seen.add(key)
          out.push({ type, id: rawId })
        }
      }
    }
    if (Array.isArray(n.content)) visit(n.content)
  }

  visit(node)
  return out
}

export function buildOutlineEntityIndex(
  sources: OutlineEntitySources,
): Map<string, OutlineRef> {
  const index = new Map<string, OutlineRef>()
  const put = (type: OutlineEntityType, id: number, name: string): void => {
    if (!Number.isFinite(id) || !name.trim()) return
    index.set(`${type}:${id}`, { type, id, name: name.trim() })
  }
  for (const row of sources.characters) if (!row.deleted) put('character', row.id, row.name)
  for (const row of sources.events) if (!row.deleted) put('event', row.id, row.title)
  for (const row of sources.countries) if (!row.deleted) put('country', row.id, row.name)
  for (const row of sources.worldEntries) if (!row.deleted) put('world', row.id, row.title)
  return index
}

function collectRows(
  nodes: WorldTreeNode[],
  depth: number,
  index: Map<string, OutlineRef>,
  out: NovelOutlineRow[],
): void {
  for (const node of nodes) {
    const entry = node.entry
    const rawRefs = extractOutlineRefs(worldBodyOf(entry))
    const refs: OutlineRef[] = []
    let missingRefs = 0
    for (const ref of rawRefs) {
      const found = index.get(`${ref.type}:${ref.id}`)
      if (found) refs.push(found)
      else missingRefs += 1
    }
    const text = chapterText(entry, false)
    out.push({
      entry,
      depth,
      outline: entry.chapterOutline?.trim() ?? '',
      words: countNovelWords([{ title: entry.title, depth: 1, text }]),
      refs,
      missingRefs,
    })
    if (node.children.length > 0) collectRows(node.children, depth + 1, index, out)
  }
}

export function buildNovelOutline(
  entries: WorldEntry[],
  novelId: number,
  index: Map<string, OutlineRef>,
): NovelOutlineData {
  const root = buildEntryTree(entries).find((node) => node.entry.id === novelId)
  const rows: NovelOutlineRow[] = []
  if (root) collectRows(root.children, 1, index, rows)

  const counts = new Map<string, OutlineEntityOption>()
  for (const row of rows) {
    for (const ref of row.refs) {
      const key = `${ref.type}:${ref.id}`
      const current = counts.get(key)
      if (current) current.chapters += 1
      else counts.set(key, { ...ref, chapters: 1 })
    }
  }

  const entities = [...counts.values()].sort(
    (a, b) => TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.name.localeCompare(b.name, 'zh-Hans'),
  )

  return {
    rows,
    entities,
    totalWords: rows.reduce((sum, row) => sum + row.words, 0),
  }
}

export function filterOutlineRows(
  rows: NovelOutlineRow[],
  query: string,
  entityKey: string | null,
): NovelOutlineRow[] {
  const keyword = query.trim().toLowerCase()
  return rows.filter((row) => {
    if (entityKey && !row.refs.some((ref) => `${ref.type}:${ref.id}` === entityKey)) {
      return false
    }
    if (!keyword) return true
    if (
      row.entry.title.toLowerCase().includes(keyword) ||
      row.outline.toLowerCase().includes(keyword)
    ) {
      return true
    }
    return row.refs.some((ref) => ref.name.toLowerCase().includes(keyword))
  })
}

export function outlineTypeLabel(type: OutlineEntityType): string {
  return type === 'character'
    ? '角色'
    : type === 'event'
      ? '事件'
      : type === 'country'
        ? '国家'
        : '词条'
}