'use client'

import { useEffect, useMemo, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { db } from '@/lib/db'
import { DATA_UPDATED_EVENT } from '@/lib/data-events'
import type { Event, WorldEntry } from '@/types'
import { updateChapterEvents } from '@/features/novel/services'
import { useEntityNavigate } from '@/components/layout/EntityNavigateContext'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const NO_EVENT_IDS: number[] = []

/**
 * 章节的显式事件关联。和正文里的 @ / [[ ]] 分开：
 * 正文引用由编辑器维护，这里只补“这一章属于哪些事件”的结构化关系。
 */
export function ChapterEventLinks({
  entry,
  onChanged,
}: {
  entry: WorldEntry
  onChanged: () => void | Promise<void>
}) {
  const [events, setEvents] = useState<Event[]>([])
  const [saving, setSaving] = useState(false)
  const { navigateToEntity } = useEntityNavigate()

  useEffect(() => {
    let alive = true
    const loadEvents = () => {
      void db.events
        .filter((event) => !event.deleted)
        .toArray()
        .then((rows) => {
          if (!alive) return
          setEvents(rows.sort((a, b) => a.title.localeCompare(b.title, 'zh-Hans-CN')))
        })
    }
    loadEvents()
    window.addEventListener(DATA_UPDATED_EVENT, loadEvents)
    return () => {
      alive = false
      window.removeEventListener(DATA_UPDATED_EVENT, loadEvents)
    }
  }, [entry.id])

  const selectedIds = entry.linkedEventIds ?? NO_EVENT_IDS
  const selected = useMemo(
    () => events.filter((event) => selectedIds.includes(event.id)),
    [events, selectedIds],
  )

  async function setLinked(next: number[]) {
    if (saving) return
    setSaving(true)
    try {
      await updateChapterEvents(entry.id, next)
      await onChanged()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-caption">
      <span className="w-[3.25rem] shrink-0 text-ink-faint">关联事件</span>
      {selected.map((event) => (
        <span
          key={event.id}
          className="inline-flex items-center gap-1 rounded-control border border-line bg-paper-card px-2 py-1 text-ink"
        >
          <button
            type="button"
            data-testid={`chapter-linked-event-${event.id}`}
            onClick={() => navigateToEntity(event.id, 'event')}
            title={`点击跳转到事件「${event.title}」详情`}
            className="cursor-pointer transition-colors hover:text-[var(--oc-accent)] hover:underline"
          >
            {event.title}
          </button>
          <button
            type="button"
            aria-label={`取消关联 ${event.title}`}
            className="text-ink-faint transition-colors hover:text-ink"
            onClick={() => void setLinked(selectedIds.filter((id) => id !== event.id))}
          >
            <X size={12} />
          </button>
        </span>
      ))}
      {selected.length === 0 ? <span className="text-ink-faint">未关联</span> : null}
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={saving}
          className="inline-flex items-center gap-1 rounded-control px-1.5 py-1 text-caption text-ink-faint disabled:opacity-50"
        >
          <Plus size={12} />
          添加
        </DropdownMenuTrigger>
        <DropdownMenuContent className="max-h-72 overflow-y-auto">
          {events.length === 0 ? (
            <div className="px-2 py-1.5 text-caption text-ink-faint">还没有事件</div>
          ) : (
            events.map((event) => (
              <DropdownMenuCheckboxItem
                key={event.id}
                checked={selectedIds.includes(event.id)}
                onSelect={(event) => event.preventDefault()}
                onCheckedChange={(checked) =>
                  void setLinked(
                    checked === true
                      ? [...selectedIds, event.id]
                      : selectedIds.filter((id) => id !== event.id),
                  )
                }
              >
                {event.title}
              </DropdownMenuCheckboxItem>
            ))
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
