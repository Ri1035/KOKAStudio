/**
 * 全局引用图：把四类实体正文里的 @mention / [[wikiLink]] 汇总成双向索引。
 *
 * 这里只做纯数据：不读 UI、不写库。正文仍以 `document`（旧词条是 `content`）为准，
 * 和编辑器 / 大纲 / 搜索共用同一份 TipTap JSON，不另建一份引用表。
 */
export type ReferenceEntityKind = 'character' | 'event' | 'country' | 'world'

export type ReferenceVia = 'body' | 'participant' | 'relation'

export interface ReferenceEntity {
  kind: ReferenceEntityKind
  id: number
  title: string
  body?: unknown
  /** 正文之外的结构化引用：事件参与者、事件关系等。 */
  extraRefs?: Array<{ kind: ReferenceEntityKind; id: number; via: ReferenceVia }>
}

export interface ReferenceLink {
  kind: ReferenceEntityKind
  id: number
  title: string
  /** 这条边的来源；同一目标同时有正文与结构化引用时优先 body。 */
  via?: ReferenceVia
}

export interface ReferenceNode extends ReferenceLink {
  key: string
  inbound: ReferenceLink[]
  outbound: ReferenceLink[]
  missing: number
}

export interface ReferenceGraph {
  nodes: Map<string, ReferenceNode>
  unresolved: number
}

export const REFERENCE_KIND_LABEL: Record<ReferenceEntityKind, string> = {
  character: '角色',
  event: '事件',
  country: '国家',
  world: '词条',
}

export const REFERENCE_KIND_ORDER: ReferenceEntityKind[] = ['character', 'event', 'country', 'world']

export const REFERENCE_VIA_LABEL: Record<ReferenceVia, string> = {
  body: '正文',
  participant: '参与者',
  relation: '关系',
}

export function referenceKey(kind: ReferenceEntityKind, id: number): string {
  return `${kind}:${id}`
}

function asKind(value: unknown): ReferenceEntityKind | null {
  return value === 'character' || value === 'event' || value === 'country' || value === 'world'
    ? value
    : null
}

function collectEntityRefs(entity: ReferenceEntity): Array<{ kind: ReferenceEntityKind; id: number; via: ReferenceVia }> {
  const refs: Array<{ kind: ReferenceEntityKind; id: number; via: ReferenceVia }> = extractDocumentRefs(
    entity.body,
  ).map((ref) => ({ ...ref, via: 'body' }))
  const seen = new Set(refs.map((ref) => referenceKey(ref.kind, ref.id)))
  for (const ref of entity.extraRefs ?? []) {
    if (!Number.isFinite(ref.id)) continue
    const key = referenceKey(ref.kind, ref.id)
    if (seen.has(key)) continue
    seen.add(key)
    refs.push({ kind: ref.kind, id: ref.id, via: ref.via })
  }
  return refs
}

/** 取一份 TipTap 文档里的实体引用；mention 缺 entityType 时跳过，wikiLink 固定为词条。 */
export function extractDocumentRefs(node: unknown): Array<{ kind: ReferenceEntityKind; id: number }> {
  const out: Array<{ kind: ReferenceEntityKind; id: number }> = []
  const seen = new Set<string>()

  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item)
      return
    }
    if (!value || typeof value !== 'object') return
    const record = value as Record<string, unknown>
    if (
      (record.type === 'mention' || record.type === 'wikiLink') &&
      record.attrs &&
      typeof record.attrs === 'object'
    ) {
      const attrs = record.attrs as Record<string, unknown>
      const kind = record.type === 'wikiLink' ? ('world' as const) : asKind(attrs.entityType)
      const id = Number(attrs.id)
      if (kind && Number.isFinite(id)) {
        const key = referenceKey(kind, id)
        if (!seen.has(key)) {
          seen.add(key)
          out.push({ kind, id })
        }
      }
    }
    if (Array.isArray(record.content)) visit(record.content)
  }

  visit(node)
  return out
}

/**
 * 构建全局引用图。
 *
 * - 同一来源对同一目标只算一次；
 * - 目标不存在时计入 `unresolved`，不伪造节点；
 * - 入站 / 出站都按「类型顺序 + 中文标题」稳定排序。
 */
export function buildReferenceGraph(entities: ReferenceEntity[]): ReferenceGraph {
  const nodes = new Map<string, ReferenceNode>()

  for (const entity of entities) {
    if (!Number.isFinite(entity.id) || !entity.title.trim()) continue
    const key = referenceKey(entity.kind, entity.id)
    if (!nodes.has(key)) {
      nodes.set(key, {
        key,
        kind: entity.kind,
        id: entity.id,
        title: entity.title,
        inbound: [],
        outbound: [],
        missing: 0,
      })
    }
  }

  let unresolved = 0

  for (const entity of entities) {
    const sourceKey = referenceKey(entity.kind, entity.id)
    const source = nodes.get(sourceKey)
    if (!source) continue
    const refs = collectEntityRefs(entity)
    for (const ref of refs) {
      const targetKey = referenceKey(ref.kind, ref.id)
      const target = nodes.get(targetKey)
      if (!target) {
        unresolved += 1
        source.missing += 1
        continue
      }
      if (sourceKey === targetKey) continue
      if (!source.outbound.some((item) => referenceKey(item.kind, item.id) === targetKey)) {
        source.outbound.push({ kind: target.kind, id: target.id, title: target.title, via: ref.via })
      }
      if (!target.inbound.some((item) => referenceKey(item.kind, item.id) === sourceKey)) {
        target.inbound.push({ kind: source.kind, id: source.id, title: source.title, via: ref.via })
      }
    }
  }

  const sortLinks = (links: ReferenceLink[]): void => {
    links.sort(
      (a, b) =>
        REFERENCE_KIND_ORDER.indexOf(a.kind) - REFERENCE_KIND_ORDER.indexOf(b.kind) ||
        a.title.localeCompare(b.title, 'zh-Hans'),
    )
  }

  for (const node of nodes.values()) {
    sortLinks(node.inbound)
    sortLinks(node.outbound)
  }

  return { nodes, unresolved }
}

/** 列表行：入站多者优先，其次按类型与标题。 */
export function referenceCenterRows(graph: ReferenceGraph, query = '', kind: ReferenceEntityKind | null = null): ReferenceNode[] {
  const keyword = query.trim().toLowerCase()
  return [...graph.nodes.values()]
    .filter((node) => kind === null || node.kind === kind)
    .filter((node) => {
      if (!keyword) return true
      return (
        node.title.toLowerCase().includes(keyword) ||
        node.inbound.some((item) => item.title.toLowerCase().includes(keyword)) ||
        node.outbound.some((item) => item.title.toLowerCase().includes(keyword))
      )
    })
    .sort(
      (a, b) =>
        b.inbound.length - a.inbound.length ||
        REFERENCE_KIND_ORDER.indexOf(a.kind) - REFERENCE_KIND_ORDER.indexOf(b.kind) ||
        a.title.localeCompare(b.title, 'zh-Hans'),
    )
}
