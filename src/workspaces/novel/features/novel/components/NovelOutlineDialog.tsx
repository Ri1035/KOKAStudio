'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { toast } from 'sonner'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { db } from '@/lib/db'
import { BTN_QUIET, CHIP, CHIP_ON, FIELD_INPUT, PAGE_TITLE } from '@/lib/ui-tokens'
import type { WorldEntry } from '@/types'
import { updateChapterOutline } from '../services'
import {
  buildNovelOutline,
  buildOutlineEntityIndex,
  filterOutlineRows,
  outlineTypeLabel,
  type NovelOutlineRow,
  type OutlineEntitySources,
  type OutlineRef,
} from '../outline'

/**
 * 全书大纲：章节树 + 单章大纲 + 字数 + 设定引用。
 *
 * 不编辑正文，只在大纲层面补“整本书的全貌”。设定引用从正文的
 * `@角色 / @事件 / @国家 / [[词条]]` 解析；点击设定只筛出用了它的章节。
 */
export function NovelOutlineDialog({
  open,
  onOpenChange,
  novelId,
  entries,
  onOpenChapter,
  onChanged,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  novelId: number
  entries: WorldEntry[]
  onOpenChapter: (id: number) => void
  onChanged?: () => void
}) {
  const [sources, setSources] = useState<OutlineEntitySources | null>(null)
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [entityKey, setEntityKey] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [characters, events, countries, worldEntries] = await Promise.all([
        db.characters.toArray(),
        db.events.toArray(),
        db.countries.toArray(),
        db.worldEntries.toArray(),
      ])
      setSources({ characters, events, countries, worldEntries })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    // 打开时读一次库；这是外部数据订阅，不是派生 state。
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [open, load])

  useEffect(() => {
    if (!open) return
    // 每次重新打开都从干净状态开始，避免上次筛选残留。
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQuery('')
    setEntityKey(null)
  }, [open])

  const index = useMemo(
    () => (sources ? buildOutlineEntityIndex(sources) : new Map<string, OutlineRef>()),
    [sources],
  )
  const data = useMemo(
    () => (sources ? buildNovelOutline(entries, novelId, index) : null),
    [entries, index, novelId, sources],
  )
  const rows = useMemo(
    () => (data ? filterOutlineRows(data.rows, query, entityKey) : []),
    [data, entityKey, query],
  )
  const activeEntity = useMemo(() => {
    if (!data || !entityKey) return null
    return data.entities.find((item) => `${item.type}:${item.id}` === entityKey) ?? null
  }, [data, entityKey])

  const handleOutlineBlur = useCallback(
    async (row: NovelOutlineRow, value: string) => {
      const next = value.trim()
      if (next === row.outline) return
      try {
        await updateChapterOutline(row.entry.id, next)
        toast.success('章节大纲已保存')
        onChanged?.()
      } catch (error) {
        toast.error(error instanceof Error ? error.message : '章节大纲保存失败')
      }
    },
    [onChanged],
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[82vh] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <DialogHeader className="border-b border-line px-5 pt-5 pb-4">
          <DialogTitle className={PAGE_TITLE}>全书大纲</DialogTitle>
          <DialogDescription>
            {data
              ? `${data.rows.length} 个章节 · ${data.totalWords.toLocaleString('zh-CN')} 字 · ${data.entities.length} 个设定引用`
              : loading
                ? '正在读取章节…'
                : '这本书还没有章节'}
          </DialogDescription>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="relative min-w-[220px] flex-1">
              <Search
                size={14}
                strokeWidth={2}
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-faint"
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜章节、大纲或设定…"
                className={`${FIELD_INPUT} pl-8`}
                aria-label="搜索全书大纲"
              />
            </label>
            {activeEntity ? (
              <button
                type="button"
                onClick={() => setEntityKey(null)}
                className={CHIP_ON}
                title="清除设定筛选"
              >
                只看：{outlineTypeLabel(activeEntity.type)}·{activeEntity.name} ×
              </button>
            ) : (
              <span className="text-caption text-ink-faint">点设定标签可反查章节</span>
            )}
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-auto">
          {loading && !data ? (
            <div className="flex h-full items-center justify-center text-ui text-ink-faint">
              正在读取章节…
            </div>
          ) : data && data.rows.length === 0 ? (
            <div className="flex h-full items-center justify-center text-ui text-ink-faint">
              这本书还没有章节。先在左侧新建一卷或一章。
            </div>
          ) : rows.length === 0 ? (
            <div className="flex h-full items-center justify-center text-ui text-ink-faint">
              没有匹配的章节。
            </div>
          ) : (
            <div className="min-w-[760px]">
              <div className="sticky top-0 z-10 grid grid-cols-[minmax(0,1.35fr)_minmax(0,2fr)_72px_minmax(0,1.5fr)] gap-3 border-b border-line bg-paper px-5 py-2 text-caption text-ink-faint">
                <span>章节</span>
                <span>单章大纲</span>
                <span className="text-right">字数</span>
                <span>设定</span>
              </div>
              {rows.map((row) => (
                <div
                  key={row.entry.id}
                  className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,2fr)_72px_minmax(0,1.5fr)] items-start gap-3 border-b border-line/70 px-5 py-2.5 last:border-b-0"
                >
                  <button
                    type="button"
                    onClick={() => onOpenChapter(row.entry.id)}
                    className="min-w-0 text-left text-ui text-ink hover:text-accent"
                    style={{ paddingLeft: `${Math.max(0, row.depth - 1) * 14}px` }}
                    title={`打开 ${row.entry.title}`}
                  >
                    <span className="line-clamp-2">{row.entry.title}</span>
                  </button>
                  <input
                    defaultValue={row.outline}
                    onBlur={(event) => void handleOutlineBlur(row, event.currentTarget.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur()
                    }}
                    placeholder="一句话大纲…"
                    className={`${FIELD_INPUT} min-h-0 py-1`}
                    aria-label={`${row.entry.title} 的大纲`}
                  />
                  <span className="pt-1 text-right text-caption text-ink-muted tabular-nums">
                    {row.words.toLocaleString('zh-CN')}
                  </span>
                  <div className="flex min-w-0 flex-wrap gap-1 pt-0.5">
                    {row.refs.length === 0 ? (
                      <span className="text-caption text-ink-faint">—</span>
                    ) : (
                      row.refs.map((ref) => {
                        const key = `${ref.type}:${ref.id}`
                        const active = entityKey === key
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setEntityKey(active ? null : key)}
                            className={active ? CHIP_ON : CHIP}
                            title={`只看引用 ${ref.name} 的章节`}
                          >
                            {outlineTypeLabel(ref.type)}·{ref.name}
                          </button>
                        )
                      })
                    )}
                    {row.missingRefs > 0 ? (
                      <span className="text-caption text-ink-faint">+{row.missingRefs} 个失效引用</span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter className="border-t border-line px-5 py-3">
          <span className="mr-auto text-caption text-ink-faint">
            {entityKey && activeEntity
              ? `只看引用 ${activeEntity.name} 的章节`
              : '大纲只存一句话摘要，不替代正文。'}
          </span>
          <button type="button" onClick={() => onOpenChange(false)} className={BTN_QUIET}>
            关闭
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}