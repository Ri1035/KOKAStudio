'use client'

/**
 * 全局引用中心：一页看清「谁引用了我 / 我引用了谁」。
 *
 * 正文是引用关系的唯一真源；这里只做只读索引和跳转，不提供编辑。
 * 目标实体打开后仍走原有编辑器，避免另造一套编辑入口。
 */
import { useEffect, useMemo, useState } from 'react'
import { Link2, Search } from 'lucide-react'
import { db } from '@/lib/db'
import { DATA_UPDATED_EVENT } from '@/lib/data-events'
import { documentOfEntity } from '@/lib/vault/markdown-bridge'
import { worldBodyOf } from '@/lib/world-body'
import { isSectionHidden } from '@/lib/feature-flags'
import { isMapEntry, isNovelEntry } from '@/lib/entry-kinds'
import type { Character, Country, Event, WorldEntry } from '@/types'
import {
  buildReferenceGraph,
  referenceCenterRows,
  REFERENCE_KIND_LABEL,
  REFERENCE_KIND_ORDER,
  REFERENCE_VIA_LABEL,
  type ReferenceEntity,
  type ReferenceEntityKind,
  type ReferenceLink,
} from './reference-index'
import { CHIP, CHIP_ON, PAGE_TITLE, SECTION_TITLE_BARE } from '@/lib/ui-tokens'
import { selectViewEntity, selectionKey, useViewSelection } from '@/lib/view-selection'

interface ReferenceCenterProps {
  onNavigate: (kind: ReferenceEntityKind, id: number) => void
}

const ALL = 'all' as const

function bodyOf(kind: ReferenceEntityKind, row: Character | Country | Event | WorldEntry): unknown {
  if (kind === 'world') return worldBodyOf(row as WorldEntry)
  return documentOfEntity(kind === 'character' ? 'character' : kind === 'event' ? 'event' : 'country', row)
}

function rowsFromDatabase(
  characters: Character[],
  events: Event[],
  countries: Country[],
  worldEntries: WorldEntry[],
): ReferenceEntity[] {
  const rows: ReferenceEntity[] = []
  for (const row of characters) {
    if (row.deleted) continue
    const extraRefs: NonNullable<ReferenceEntity['extraRefs']> = []
    if (row.countryId != null && Number.isFinite(row.countryId)) {
      extraRefs.push({ kind: 'country', id: row.countryId, via: 'relation' })
    }
    for (const rel of row.relatedCharacters ?? []) {
      if (typeof rel.characterId === 'number' && Number.isFinite(rel.characterId)) {
        extraRefs.push({ kind: 'character', id: rel.characterId, via: 'relation' })
      }
    }
    for (const note of row.relatedNotes ?? []) {
      if (note.targetId != null && Number.isFinite(note.targetId)) {
        extraRefs.push({ kind: 'world', id: note.targetId, via: 'relation' })
      }
    }
    rows.push({
      kind: 'character',
      id: row.id,
      title: row.name,
      body: bodyOf('character', row),
      extraRefs,
    })
  }
  for (const row of events) {
    if (row.deleted) continue
    rows.push({
      kind: 'event',
      id: row.id,
      title: row.title,
      body: bodyOf('event', row),
      extraRefs: [
        ...(row.characters ?? []).map((id) => ({ kind: 'character' as const, id, via: 'participant' as const })),
        ...(row.countries ?? []).map((id) => ({ kind: 'country' as const, id, via: 'participant' as const })),
        ...(row.relations ?? []).map((relation) => ({ kind: 'event' as const, id: relation.targetId, via: 'relation' as const })),
        ...(row.parentEventId != null
          ? [{ kind: 'event' as const, id: row.parentEventId, via: 'relation' as const }]
          : []),
      ],
    })
  }
  for (const row of countries) {
    if (!row.deleted) rows.push({ kind: 'country', id: row.id, title: row.name, body: bodyOf('country', row) })
  }
  for (const row of worldEntries) {
    if (row.deleted) continue
    const extraRefs: NonNullable<ReferenceEntity['extraRefs']> = (row.linkedEventIds ?? []).map((id) => ({
      kind: 'event' as const,
      id,
      via: 'relation' as const,
    }))
    for (const rel of row.relations ?? []) {
      if (rel.targetId != null && Number.isFinite(rel.targetId)) {
        extraRefs.push({ kind: 'world', id: rel.targetId, via: 'relation' })
      }
    }
    for (const ref of row.references ?? []) {
      if (
        (ref.targetType === 'character' ||
          ref.targetType === 'event' ||
          ref.targetType === 'country' ||
          ref.targetType === 'world') &&
        Number.isFinite(ref.targetId)
      ) {
        extraRefs.push({ kind: ref.targetType, id: ref.targetId, via: 'body' })
      }
    }
    rows.push({
      kind: 'world',
      id: row.id,
      title: row.title,
      body: bodyOf('world', row),
      extraRefs,
    })
  }
  return rows
}

function LinkList({
  title,
  empty,
  links,
  onNavigate,
}: {
  title: string
  empty: string
  links: ReferenceLink[]
  onNavigate: (kind: ReferenceEntityKind, id: number) => void
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className={SECTION_TITLE_BARE}>{title}</div>
      {links.length === 0 ? (
        <p className="text-ui text-ink-faint">{empty}</p>
      ) : (
        <div className="flex flex-col gap-1">
          {links.map((link) => (
            <button
              key={`${link.kind}:${link.id}`}
              type="button"
              onClick={() => onNavigate(link.kind, link.id)}
              className="flex items-center gap-2 rounded-control px-2 py-1.5 text-left transition-colors hover:bg-[var(--oc-hover)]"
            >
              <span className={`shrink-0 ${CHIP}`}>{REFERENCE_KIND_LABEL[link.kind]}</span>
              <span className="truncate font-serif text-ui text-ink">{link.title}</span>
              {link.via && link.via !== 'body' ? (
                <span className="ml-auto shrink-0 text-micro text-ink-faint">{REFERENCE_VIA_LABEL[link.via]}</span>
              ) : null}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function ReferenceCenter({ onNavigate }: ReferenceCenterProps) {
  const [rows, setRows] = useState<ReferenceEntity[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<ReferenceEntityKind | typeof ALL>(ALL)
  const viewSelection = useViewSelection()

  useEffect(() => {
    let alive = true
    const read = async () => {
      try {
        const hideCountry = isSectionHidden('国家')
        const hideMap = isSectionHidden('地图')
        const hideWorld = isSectionHidden('世界观')
        const hideNovel = isSectionHidden('小说')
        const [characters, events, countries, worldEntries] = await Promise.all([
          db.characters.filter((row) => !row.deleted).toArray(),
          db.events.filter((row) => !row.deleted).toArray(),
          hideCountry ? Promise.resolve([]) : db.countries.filter((row) => !row.deleted).toArray(),
          db.worldEntries
            .filter((row) => {
              if (row.deleted) return false
              if (hideMap && isMapEntry(row)) return false
              if (hideNovel && isNovelEntry(row)) return false
              if (hideWorld && !isNovelEntry(row) && (row.category ?? '').trim() === '') return false
              return true
            })
            .toArray(),
        ])
        if (!alive) return
        setRows(rowsFromDatabase(characters, events, countries, worldEntries))
        setError(null)
      } catch (err) {
        if (alive) setError(String(err))
      } finally {
        if (alive) setLoading(false)
      }
    }
    void read()
    window.addEventListener(DATA_UPDATED_EVENT, read)
    return () => {
      alive = false
      window.removeEventListener(DATA_UPDATED_EVENT, read)
    }
  }, [])

  const visibleKindOrder = useMemo(
    () => REFERENCE_KIND_ORDER.filter((item) => !(item === 'country' && isSectionHidden('国家'))),
    [],
  )
  const graph = useMemo(() => buildReferenceGraph(rows), [rows])
  const visibleRows = useMemo(
    () => referenceCenterRows(graph, query, kind === ALL ? null : kind),
    [graph, query, kind],
  )
  const selected = viewSelection
    ? (graph.nodes.get(selectionKey(viewSelection.kind, viewSelection.id)) ?? null)
    : null
  const active = selected ?? visibleRows[0] ?? null
  const inbound = active?.inbound ?? []
  const outbound = active?.outbound ?? []

  return (
    <div className="flex h-full min-h-0 flex-col bg-paper text-ink">
      <div className="border-b border-line px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link2 size={16} strokeWidth={2} className="text-ink-muted" />
          <h1 className={PAGE_TITLE}>引用中心</h1>
          <span className="text-ui text-ink-faint">
            {loading ? '读取中…' : `${graph.nodes.size} 个实体 · ${graph.unresolved} 个未解析引用`}
          </span>
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={() => setKind(ALL)}
              className={kind === ALL ? CHIP_ON : CHIP}
            >
              全部
            </button>
            {visibleKindOrder.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setKind(item)}
                className={kind === item ? CHIP_ON : CHIP}
              >
                {REFERENCE_KIND_LABEL[item]}
              </button>
            ))}
          </div>
        </div>
        <label className="mt-2 flex h-8 items-center gap-2 rounded-control border border-line bg-paper-card px-2">
          <Search size={14} strokeWidth={2} className="text-ink-faint" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索实体或引用它的标题"
            className="min-w-0 flex-1 bg-transparent text-ui text-ink outline-none placeholder:text-ink-faint"
          />
        </label>
        {error ? <p className="mt-2 text-ui text-error">{error}</p> : null}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 md:flex-row md:overflow-hidden">
        <section className="min-w-0 md:w-72 md:shrink-0 md:overflow-y-auto md:pr-1">
          <div className="mb-2 text-micro tracking-[0.14em] text-ink-faint">实体</div>
          {loading ? (
            <p className="text-ui text-ink-faint">读取中…</p>
          ) : visibleRows.length === 0 ? (
            <p className="text-ui text-ink-faint">没有匹配的实体</p>
          ) : (
            <div className="flex flex-col gap-1">
              {visibleRows.map((node) => (
                <button
                  key={node.key}
                  type="button"
                  onClick={() => selectViewEntity(node.kind, node.id, 'references')}
                  className={`flex items-center gap-2 rounded-control px-2 py-1.5 text-left transition-colors hover:bg-[var(--oc-hover)] ${
                    active?.key === node.key ? 'bg-[var(--oc-hover)]' : ''
                  }`}
                >
                  <span className={`shrink-0 ${CHIP}`}>{REFERENCE_KIND_LABEL[node.kind]}</span>
                  <span className="min-w-0 flex-1 truncate font-serif text-ui text-ink">{node.title}</span>
                  <span className="shrink-0 tabular-nums text-micro text-ink-faint">{node.inbound.length}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="min-w-0 flex-1 border-t border-line pt-4 md:overflow-y-auto md:border-l md:border-t-0 md:pl-4 md:pt-0">
          {active === null ? (
            <p className="text-ui text-ink-faint">选择左侧实体查看引用关系</p>
          ) : (
            <div className="flex flex-col gap-5">
              <div>
                <div className="flex items-center gap-2">
                  <span className={CHIP}>{REFERENCE_KIND_LABEL[active.kind]}</span>
                  <h2 className={PAGE_TITLE}>{active.title}</h2>
                </div>
                <p className="mt-1 text-ui text-ink-faint">
                  {active.inbound.length} 个入站引用 · {active.outbound.length} 个出站引用
                  {active.missing > 0 ? ` · ${active.missing} 个未解析` : ''}
                </p>
              </div>
              <LinkList
                title="被引用"
                empty="还没有其他实体引用它"
                links={inbound}
                onNavigate={(kind, id) => {
                  selectViewEntity(kind, id, 'references')
                  onNavigate(kind, id)
                }}
              />
              <LinkList
                title="引用了"
                empty="它还没有引用其他实体"
                links={outbound}
                onNavigate={(kind, id) => {
                  selectViewEntity(kind, id, 'references')
                  onNavigate(kind, id)
                }}
              />
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
