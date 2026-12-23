'use client'

/**
 * 画布联动年表抽屉（M64）。
 *
 * 在无限画布右侧拉出紧凑的历史大事年表：
 * - 按精确日期排序并折叠空白天数；
 * - 点任意事件时，自动在画布上聚焦高亮对应事件卡及其参与角色卡；
 * - 双击或点「编辑」直达事件详情。
 */
import { useMemo, useState } from 'react'
import { CalendarDays, Crosshair, ExternalLink, Search, Star, X } from 'lucide-react'
import { useTimelineEvents } from '@/features/timeline/hooks/useTimelineEvents'
import { useCharacterList } from '@/features/characters/hooks/useCharacters'
import { useWorldlines } from '@/features/worldlines/store'
import { buildChronicleModel } from '@/features/timeline/chronicle-model'
import { ICON_BTN, PANEL_SOLID, ROUND_ITEM } from '@/lib/ui-tokens'
import type { CanvasIndexNode } from '../types'

interface CanvasChronicleDrawerProps {
  nodes: readonly CanvasIndexNode[]
  onFocusCanvasNodes: (nodeIds: string[]) => void
  onOpenEvent: (eventId: number) => void
  onClose: () => void
}

export function CanvasChronicleDrawer({
  nodes,
  onFocusCanvasNodes,
  onOpenEvent,
  onClose,
}: CanvasChronicleDrawerProps) {
  const [query, setQuery] = useState('')
  const [onlyOnBoard, setOnlyOnBoard] = useState(false)
  const { events } = useTimelineEvents()
  const { characters } = useCharacterList()
  const worldlines = useWorldlines()

  // 建立实体 -> 画布节点 id 索引，点击年表条目即可在画布上联动高亮
  const boardNodeIndex = useMemo(() => {
    const byEvent = new Map<number, string[]>()
    const byCharacter = new Map<number, string[]>()
    for (const node of nodes) {
      if (node.type !== 'canvasEntity') continue
      if (node.data.ref.entityType === 'event') {
        const list = byEvent.get(node.data.ref.entityId) ?? []
        list.push(node.id)
        byEvent.set(node.data.ref.entityId, list)
      } else if (node.data.ref.entityType === 'character') {
        const list = byCharacter.get(node.data.ref.entityId) ?? []
        list.push(node.id)
        byCharacter.set(node.data.ref.entityId, list)
      }
    }
    return { byEvent, byCharacter }
  }, [nodes])

  const relatedNodeIdsForEvent = (eventId: number, charIds?: number[]): string[] => {
    const ids = new Set<string>()
    for (const id of boardNodeIndex.byEvent.get(eventId) ?? []) ids.add(id)
    for (const cid of charIds ?? []) {
      for (const id of boardNodeIndex.byCharacter.get(cid) ?? []) ids.add(id)
    }
    return [...ids]
  }

  const filteredEvents = useMemo(() => {
    const kw = query.trim().toLowerCase()
    return events.filter((ev) => {
      if (ev.kind !== undefined) return false
      if (onlyOnBoard) {
        const hasEvent = boardNodeIndex.byEvent.has(ev.id)
        const hasChar = (ev.characters ?? []).some((cid) => boardNodeIndex.byCharacter.has(cid))
        if (!hasEvent && !hasChar) return false
      }
      if (!kw) return true
      return (
        ev.title.toLowerCase().includes(kw) ||
        ev.time.toLowerCase().includes(kw) ||
        (ev.location ?? '').toLowerCase().includes(kw) ||
        ev.summary.toLowerCase().includes(kw)
      )
    })
  }, [events, query, onlyOnBoard, boardNodeIndex])

  const model = useMemo(
    () =>
      buildChronicleModel({
        events: filteredEvents,
        characters,
        worldlines,
      }),
    [filteredEvents, characters, worldlines],
  )

  return (
    <aside
      className={`absolute bottom-3 right-3 top-3 z-20 flex w-80 flex-col border border-line ${PANEL_SOLID}`}
      aria-label="画布联动年表"
    >
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <div className="flex items-center gap-1.5">
          <CalendarDays size={14} strokeWidth={2} className="text-ink-muted" />
          <span className="font-serif text-ui font-medium text-ink">大事年表联动</span>
        </div>
        <button type="button" aria-label="关闭年表" className={ICON_BTN} onClick={onClose}>
          <X size={14} strokeWidth={2} />
        </button>
      </div>

      <div className="flex flex-col gap-2 border-b border-line px-3 py-2">
        <div className="text-micro tabular-nums text-ink-faint">{model.spanLabel}</div>
        <div className="flex items-center gap-1.5">
          <label className={`flex h-7 min-w-0 flex-1 items-center gap-1.5 border border-line bg-paper px-2 ${ROUND_ITEM}`}>
            <Search size={12} strokeWidth={2} className="shrink-0 text-ink-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜日期或事件"
              className="min-w-0 flex-1 bg-transparent text-caption text-ink outline-none placeholder:text-ink-faint"
            />
          </label>
          <button
            type="button"
            onClick={() => setOnlyOnBoard((prev) => !prev)}
            className={`h-7 shrink-0 border border-line px-2 text-micro transition-colors ${ROUND_ITEM} ${
              onlyOnBoard ? 'bg-ink text-paper' : 'text-ink-muted hover:bg-[var(--oc-hover)] hover:text-ink'
            }`}
          >
            仅画布
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {model.days.length === 0 ? (
          <p className="py-8 text-center text-caption text-ink-faint">没有匹配的带日期事件</p>
        ) : (
          <div className="flex flex-col gap-1">
            {model.days.map((day) => (
              <div key={day.key} className="flex flex-col">
                {day.gapBeforeLabel ? (
                  <div className="my-1.5 flex items-center gap-2">
                    <span className="h-px flex-1 border-t border-dashed border-line" />
                    <span className="text-micro tabular-nums text-ink-faint">{day.gapBeforeLabel}</span>
                    <span className="h-px flex-1 border-t border-dashed border-line" />
                  </div>
                ) : null}
                <div className="mb-1 text-micro font-medium tabular-nums text-ink-muted">
                  {day.isoDate} · {day.dateLabel}
                </div>
                <div className="mb-2 flex flex-col gap-1">
                  {day.events.map((ev) => {
                    const hits = relatedNodeIdsForEvent(ev.id, ev.characters)
                    return (
                      <div
                        key={ev.id}
                        className={`group flex items-start gap-1.5 border border-line bg-paper-card px-2.5 py-1.5 transition-colors hover:bg-[var(--oc-hover)] ${ROUND_ITEM}`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (hits.length > 0) onFocusCanvasNodes(hits)
                            else onOpenEvent(ev.id)
                          }}
                          onDoubleClick={() => onOpenEvent(ev.id)}
                          className="flex min-w-0 flex-1 flex-col gap-0.5 text-left"
                        >
                          <div className="flex items-center gap-1">
                            {ev.isMajor ? (
                              <Star size={10} strokeWidth={2} className="shrink-0 fill-current text-ink" />
                            ) : null}
                            <span className="truncate font-serif text-caption font-medium text-ink">
                              {ev.title}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-micro text-ink-faint">
                            {day.durationDaysByEvent[ev.id] ? (
                              <span>共 {day.durationDaysByEvent[ev.id]} 天</span>
                            ) : null}
                            <span>{hits.length > 0 ? `画布关联 ${hits.length} 张卡` : '未上画布'}</span>
                          </div>
                        </button>
                        {hits.length > 0 ? (
                          <button
                            type="button"
                            title="在画布定位关联卡片"
                            aria-label="在画布定位"
                            onClick={() => onFocusCanvasNodes(hits)}
                            className="mt-0.5 shrink-0 p-1 text-ink-faint hover:text-ink"
                          >
                            <Crosshair size={12} strokeWidth={2} />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          title="打开事件详情"
                          aria-label="打开事件"
                          onClick={() => onOpenEvent(ev.id)}
                          className="mt-0.5 shrink-0 p-1 text-ink-faint hover:text-ink"
                        >
                          <ExternalLink size={12} strokeWidth={2} />
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  )
}
