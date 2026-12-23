'use client'

/**
 * 历史大事年表视图（M64）。
 *
 * 为轻小说「精确到天、跨度通常数天至数年」的创作节奏设计：
 * - 纵向按 年 › 月 › 日 精确排开，同日多事件自然归组；
 * - 空白期折叠为「间隔 N 天」轻分隔，不靠像素距离硬拉大片空白；
 * - 顶部提供年月速跳条与多栏对照切换（单栏 / 按角色 / 按世界线 / 按标签），
 *   即使单世界线作品也能像历史对照年表一样并排查看各方同日动向。
 */
import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Columns3,
  Copy,
  Download,
  MapPin,
  Plus,
  Star,
} from 'lucide-react'
import { toast } from 'sonner'
import { CHIP, CHIP_ON, ROUND_CONTROL, ROUND_ITEM } from '@/lib/ui-tokens'
import { saveBytesFile } from '@/lib/media-download'
import type { Worldline } from '@/features/worldlines/types'
import type { WorldEntry } from '@/types'
import {
  buildChronicleModel,
  type ChronicleCharacterRef,
  type ChronicleDayGroup,
  type ChronicleTagRef,
} from '../chronicle-model'
import { analyzeChronicleContinuity } from '../chronicle-continuity'
import { renderChronicleMarkdown } from '../export-chronicle-markdown'
import type { ChronicleCompareDimension, TimelineEvent } from '../types'

interface ChronicleViewProps {
  events: readonly TimelineEvent[]
  characters: readonly (ChronicleCharacterRef & { birthday?: string })[]
  worldlines: readonly Worldline[]
  tags: readonly ChronicleTagRef[]
  novelEntries?: readonly WorldEntry[]
  detail: boolean
  selectedEventId: number | null
  participantsByEvent: ReadonlyMap<number, string>
  worldlineMarkByEvent: ReadonlyMap<number, { color: string; label: string }>
  onSelect: (id: number) => void
  onOpenEvent: (id: number) => void
  onOpenChapter?: (id: number) => void
  onCreateEvent?: (time?: string) => void
  onContextMenu?: (event: ReactMouseEvent, eventId: number) => void
}

const COMPARE_OPTIONS: ReadonlyArray<{ value: ChronicleCompareDimension; label: string }> = [
  { value: 'none', label: '单栏年表' },
  { value: 'character', label: '按角色对照' },
  { value: 'worldline', label: '按世界线对照' },
  { value: 'tag', label: '按标签对照' },
]

function eventAccentColor(
  event: TimelineEvent,
  worldlineMarkByEvent: ReadonlyMap<number, { color: string; label: string }>,
): string {
  if (event.color) return event.color
  const mark = worldlineMarkByEvent.get(event.id)
  if (mark) return mark.color
  return event.isMajor ? 'var(--oc-ink)' : 'var(--oc-line-hover)'
}

export function ChronicleView({
  events,
  characters,
  worldlines,
  tags,
  novelEntries = [],
  detail,
  selectedEventId,
  participantsByEvent,
  worldlineMarkByEvent,
  onSelect,
  onOpenEvent,
  onOpenChapter,
  onCreateEvent,
  onContextMenu,
}: ChronicleViewProps) {
  const [compareBy, setCompareBy] = useState<ChronicleCompareDimension>('none')
  const [showGaps, setShowGaps] = useState(true)
  const [showContinuity, setShowContinuity] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  const tagNameById = useMemo(
    () => new Map(tags.map((tag) => [tag.id, tag.name])),
    [tags],
  )

  const model = useMemo(
    () =>
      buildChronicleModel({
        events,
        compareBy,
        characters,
        worldlines,
        tags,
      }),
    [events, compareBy, characters, worldlines, tags],
  )

  const continuity = useMemo(
    () =>
      analyzeChronicleContinuity({
        events,
        characters,
        novelEntries,
      }),
    [events, characters, novelEntries],
  )

  const buildCurrentMarkdown = () =>
    renderChronicleMarkdown({
      title: '历史大事年表',
      events,
      characters,
      worldlines,
      tags,
      novelEntries,
      compareBy,
      layout: compareBy === 'none' ? 'list' : 'table',
      showGaps,
    })

  const handleCopyMarkdown = async () => {
    try {
      const md = buildCurrentMarkdown()
      await navigator.clipboard.writeText(md)
      toast.success(compareBy === 'none' ? '已复制 Markdown 年表' : '已复制 GFM 对照表')
    } catch {
      toast.error('复制失败，请尝试导出 .md 文件')
    }
  }

  const handleExportMarkdown = async () => {
    try {
      const md = buildCurrentMarkdown()
      const now = new Date()
      const pad = (v: number) => String(v).padStart(2, '0')
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
      const saved = await saveBytesFile(
        new TextEncoder().encode(md),
        `历史大事年表-${stamp}.md`,
      )
      if (saved === null) return
      toast.success('已导出 Markdown 大事年表', { description: saved })
    } catch (reason) {
      toast.error('导出失败', {
        description: reason instanceof Error ? reason.message : String(reason),
      })
    }
  }

  const scrollToAnchor = (anchorId: string) => {
    const container = scrollRef.current
    if (!container) return
    const target = container.querySelector<HTMLElement>(`[data-chronicle-anchor="${anchorId}"]`)
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const scrollToEventCard = (eventId: number) => {
    const container = scrollRef.current
    if (!container) return
    const target = container.querySelector<HTMLElement>(`[data-chronicle-event="${eventId}"]`)
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  // 从画布 / 关系图 / 引用中心跨视图跳转过来时自动滚到对应事件卡
  useEffect(() => {
    if (selectedEventId === null) return
    const container = scrollRef.current
    if (!container) return
    const target = container.querySelector<HTMLElement>(`[data-chronicle-event="${selectedEventId}"]`)
    if (!target) return
    const rect = target.getBoundingClientRect()
    const box = container.getBoundingClientRect()
    if (rect.top < box.top || rect.bottom > box.bottom) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [selectedEventId, compareBy, model.days.length])

  const renderEventCard = (event: TimelineEvent, day: ChronicleDayGroup, compact = false) => {
    const selected = selectedEventId === event.id
    const duration = day.durationDaysByEvent[event.id]
    const accent = eventAccentColor(event, worldlineMarkByEvent)
    const wlMark = worldlineMarkByEvent.get(event.id)
    const participantText = participantsByEvent.get(event.id)
    const tagNames = (event.tags ?? [])
      .map((id) => tagNameById.get(id))
      .filter((name): name is string => Boolean(name))
    const isReal = event.kind === undefined
    const ages = continuity.characterAgesByEvent[event.id] ?? []
    const chapters = continuity.chaptersByEvent[event.id] ?? []
    const eventIssues = continuity.issuesByEvent[event.id] ?? []
    const hasSevereIssue = eventIssues.some((item) => item.severity === 'error' || item.severity === 'warning')
    const location = event.location?.trim()

    return (
      <div
        key={`${day.key}-${event.id}`}
        data-chronicle-event={event.id}
        role="button"
        tabIndex={0}
        onClick={() => onSelect(event.id)}
        onDoubleClick={(e) => {
          if (e.target !== e.currentTarget) return
          onOpenEvent(event.id)
        }}
        onKeyDown={(e) => {
          // 卡片内的章节 / 编辑按钮自己处理键盘；别让 Enter 冒泡成“打开事件”。
          if (e.target !== e.currentTarget) return
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onOpenEvent(event.id)
          }
        }}
        onContextMenu={(e) => {
          if (!onContextMenu) return
          e.preventDefault()
          e.stopPropagation()
          onContextMenu(e, event.id)
        }}
        style={{ borderLeftWidth: 3, borderLeftColor: accent }}
        className={`group flex flex-col gap-1 border border-line bg-paper-card text-left transition-colors ${ROUND_ITEM} ${
          compact ? 'px-2.5 py-2' : 'px-3.5 py-2.5'
        } ${selected ? 'border-ink bg-[var(--oc-hover)]' : 'hover:bg-[var(--oc-hover)]'}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {event.isMajor ? (
              <Star
                size={12}
                strokeWidth={2}
                className="shrink-0 fill-current text-ink"
                aria-label="重要事件"
              />
            ) : null}
            <span className={`min-w-0 truncate font-serif text-ink ${compact ? 'text-caption font-medium' : 'text-ui font-medium'}`}>
              {event.title}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {hasSevereIssue ? (
              <span
                title={eventIssues.map((i) => i.message).join('；')}
                className="inline-flex items-center gap-0.5 text-micro text-error"
              >
                <AlertTriangle size={11} strokeWidth={2} />
                {eventIssues.filter((i) => i.severity !== 'info').length}
              </span>
            ) : null}
            {duration ? (
              <span className="text-micro tabular-nums text-ink-faint">
                共 {duration} 天
              </span>
            ) : null}
            {wlMark ? (
              <span className="inline-flex items-center gap-1 text-micro text-ink-muted">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: wlMark.color }} />
                {wlMark.label}
              </span>
            ) : null}
            {isReal ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onOpenEvent(event.id)
                }}
                className="text-micro text-ink-faint opacity-0 transition-opacity hover:text-ink group-hover:opacity-100"
              >
                编辑
              </button>
            ) : null}
          </div>
        </div>

        {(detail || !compact) && event.summary.trim() !== '' ? (
          <p className={`line-clamp-2 text-ink-muted ${compact ? 'text-micro leading-4' : 'text-caption leading-5'}`}>
            {event.summary}
          </p>
        ) : null}

        {(location || ages.length > 0 || chapters.length > 0 || participantText || tagNames.length > 0 || event.endTime) ? (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 text-micro text-ink-faint">
            {event.endTime ? (
              <span className="tabular-nums">至 {event.endTime}</span>
            ) : null}
            {location ? (
              <span className="inline-flex items-center gap-0.5 text-ink-muted">
                <MapPin size={10} strokeWidth={2} className="shrink-0 text-ink-faint" />
                {location}
              </span>
            ) : null}
            {ages.length > 0 ? (
              <span className="inline-flex flex-wrap items-center gap-1.5">
                {ages.slice(0, compact ? 3 : 6).map((item) => (
                  <span
                    key={item.characterId}
                    className={`tabular-nums ${item.beforeBirth ? 'text-error' : 'text-ink-muted'}`}
                  >
                    {item.name} {item.label}
                  </span>
                ))}
                {ages.length > (compact ? 3 : 6) ? (
                  <span className="text-ink-faint">+{ages.length - (compact ? 3 : 6)}</span>
                ) : null}
              </span>
            ) : participantText ? (
              <span className="truncate">{participantText}</span>
            ) : null}
            {chapters.map((chapter) => (
              <button
                key={chapter.chapterId}
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onOpenChapter?.(chapter.chapterId)
                }}
                disabled={!onOpenChapter}
                title={chapter.isFlashback ? '倒叙 / 插叙章节，点击跳入正文' : '点击跳入章节正文'}
                className={`inline-flex items-center gap-1 border border-line bg-paper px-1.5 py-0.5 text-micro text-ink-muted transition-colors ${ROUND_ITEM} ${
                  onOpenChapter ? 'hover:border-line-hover hover:text-ink' : ''
                }`}
              >
                <BookOpen size={10} strokeWidth={2} className="shrink-0 text-ink-faint" />
                <span className="max-w-[140px] truncate">{chapter.title}</span>
                {chapter.isFlashback ? (
                  <span className="text-ink-faint">倒叙</span>
                ) : null}
              </button>
            ))}
            {tagNames.map((name) => (
              <span key={name} className="text-micro text-ink-muted">
                #{name}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-paper">
      {/* 年表次级栏：跨度概览 + 对照维度 + 空白折叠 + 快捷新建 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper-alt px-6 py-2">
        <div className="flex flex-wrap items-center gap-2 text-caption text-ink-muted">
          <CalendarDays size={14} strokeWidth={2} className="shrink-0 text-ink-faint" />
          <span className="tabular-nums text-ink">{model.spanLabel}</span>
          <span className="text-ink-faint">·</span>
          <span className="tabular-nums">{model.totalTimed} 条有日期事件</span>
          {model.untimed.length > 0 ? (
            <>
              <span className="text-ink-faint">·</span>
              <button
                type="button"
                onClick={() => scrollToAnchor('untimed')}
                className="text-ink-faint transition-colors hover:text-ink"
              >
                {model.untimed.length} 条未填日期
              </button>
            </>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Columns3 size={13} strokeWidth={2} className="mr-0.5 text-ink-faint" />
          {COMPARE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setCompareBy(option.value)}
              className={compareBy === option.value ? CHIP_ON : CHIP}
            >
              {option.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowContinuity((prev) => !prev)}
            aria-expanded={showContinuity}
            className={`inline-flex h-6 items-center gap-1 border px-2 text-micro transition-colors ${ROUND_ITEM} ${
              continuity.counts.error + continuity.counts.warning > 0
                ? 'border-error/40 text-error hover:bg-[var(--oc-hover)]'
                : showContinuity
                  ? 'border-line bg-[var(--oc-hover)] text-ink'
                  : 'border-line text-ink-muted hover:text-ink'
            }`}
          >
            {continuity.counts.error + continuity.counts.warning > 0 ? (
              <AlertTriangle size={11} strokeWidth={2} />
            ) : (
              <CheckCircle2 size={11} strokeWidth={2} />
            )}
            <span className="tabular-nums">
              {continuity.counts.error + continuity.counts.warning > 0
                ? `体检 ${continuity.counts.error + continuity.counts.warning}`
                : continuity.counts.info > 0
                  ? `提示 ${continuity.counts.info}`
                  : '体检正常'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowGaps((prev) => !prev)}
            className={`ml-1 h-6 border border-line px-2 text-micro transition-colors ${ROUND_ITEM} ${
              showGaps ? 'bg-[var(--oc-hover)] text-ink' : 'text-ink-faint hover:text-ink'
            }`}
          >
            {showGaps ? '显示间隔天数' : '隐藏间隔天数'}
          </button>
          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            title="复制当前大事年表为 Markdown"
            className={`inline-flex h-6 items-center gap-1 border border-line px-2 text-micro text-ink-muted transition-colors hover:bg-[var(--oc-hover)] hover:text-ink ${ROUND_ITEM}`}
          >
            <Copy size={11} strokeWidth={2} />
            复制 MD
          </button>
          <button
            type="button"
            onClick={() => void handleExportMarkdown()}
            title="导出当前大事年表为 .md 文件"
            className={`inline-flex h-6 items-center gap-1 border border-line px-2 text-micro text-ink-muted transition-colors hover:bg-[var(--oc-hover)] hover:text-ink ${ROUND_ITEM}`}
          >
            <Download size={11} strokeWidth={2} />
            导出 MD
          </button>
          {onCreateEvent ? (
            <button
              type="button"
              onClick={() => onCreateEvent()}
              className={`inline-flex h-6 items-center gap-1 border border-line px-2 text-micro text-ink transition-colors hover:bg-[var(--oc-hover)] ${ROUND_CONTROL}`}
            >
              <Plus size={12} strokeWidth={2} />
              记一事
            </button>
          ) : null}
        </div>
      </div>

      {/* 连续性体检折叠面板：起止倒挂 / 未出生参演 / 同日异地 / 倒叙提示 / 待补日期 */}
      {showContinuity ? (
        <div className="border-b border-line bg-paper-card px-6 py-2.5">
          <div className="flex items-center justify-between gap-2 pb-1.5">
            <span className="text-caption font-medium text-ink">
              时间线连续性体检
              <span className="ml-2 text-micro font-normal tabular-nums text-ink-faint">
                错误 {continuity.counts.error} · 警告 {continuity.counts.warning} · 提示 {continuity.counts.info}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setShowContinuity(false)}
              className="text-micro text-ink-faint transition-colors hover:text-ink"
            >
              收起
            </button>
          </div>
          {continuity.issues.length === 0 ? (
            <p className="text-caption text-ink-muted">
              当前事件无日期倒挂、未出生参演或同日异地冲突。
            </p>
          ) : (
            <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto">
              {continuity.issues.map((issue) => (
                <li key={issue.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(issue.eventId)
                      scrollToEventCard(issue.eventId)
                    }}
                    className={`flex w-full items-center gap-2 px-2 py-1 text-left text-caption transition-colors hover:bg-[var(--oc-hover)] ${ROUND_ITEM}`}
                  >
                    <span
                      className={`shrink-0 text-micro font-medium ${
                        issue.severity === 'error'
                          ? 'text-error'
                          : issue.severity === 'warning'
                            ? 'text-ink'
                            : 'text-ink-faint'
                      }`}
                    >
                      {issue.severity === 'error'
                        ? '冲突'
                        : issue.severity === 'warning'
                          ? '注意'
                          : '提示'}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-ink-muted">
                      {issue.message}
                    </span>
                    <span className="shrink-0 text-micro text-ink-faint">定位</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {/* 年月快速定位索引条 */}
      {model.years.length > 0 ? (
        <div className="flex items-center gap-2 overflow-x-auto border-b border-line bg-paper px-6 py-1.5">
          {model.years.map((yearGroup) => (
            <div key={yearGroup.year} className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => scrollToAnchor(`year-${yearGroup.year}`)}
                className={`px-1.5 py-0.5 font-serif text-caption font-medium text-ink transition-colors hover:bg-[var(--oc-hover)] ${ROUND_ITEM}`}
              >
                {yearGroup.label}
              </button>
              {yearGroup.months.map((monthGroup) => (
                <button
                  key={monthGroup.key}
                  type="button"
                  onClick={() => scrollToAnchor(`month-${monthGroup.key}`)}
                  className={`px-1.5 py-0.5 text-micro tabular-nums text-ink-muted transition-colors hover:bg-[var(--oc-hover)] hover:text-ink ${ROUND_ITEM}`}
                >
                  {monthGroup.label}
                  <span className="ml-0.5 text-ink-faint">({monthGroup.eventCount})</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : null}

      {/* 主滚动区：单栏大事年表 OR 多栏历史对照年表 */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto px-6 py-5">
        {model.days.length === 0 && model.untimed.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <p className="font-serif text-body text-ink-faint">暂无符合条件的事件</p>
          </div>
        ) : compareBy === 'none' ? (
          <div className="mx-auto flex max-w-4xl flex-col gap-6 pb-10">
            {model.years.map((yearGroup) => (
              <section
                key={yearGroup.year}
                data-chronicle-anchor={`year-${yearGroup.year}`}
                className="flex flex-col gap-4"
              >
                <div className="flex items-baseline gap-2 border-b border-line pb-1.5">
                  <h3 className="font-serif text-reading font-bold text-ink">{yearGroup.label}</h3>
                  <span className="text-micro tabular-nums text-ink-faint">
                    {yearGroup.eventCount} 件事
                  </span>
                </div>

                {yearGroup.months.map((monthGroup) => (
                  <div
                    key={monthGroup.key}
                    data-chronicle-anchor={`month-${monthGroup.key}`}
                    className="flex flex-col gap-3"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-caption font-medium text-ink-muted">
                        {monthGroup.label}
                      </span>
                      <span className="h-px flex-1 bg-line" />
                      <span className="text-micro tabular-nums text-ink-faint">
                        {monthGroup.eventCount} 条
                      </span>
                    </div>

                    <div className="flex flex-col">
                      {monthGroup.days.map((day) => {
                        const hasMajor = day.events.some((item) => item.isMajor)
                        return (
                          <div key={day.key} className="flex flex-col">
                            {showGaps && day.gapBeforeLabel ? (
                              <div className="my-2 flex items-center gap-3 pl-28">
                                <span className="h-px flex-1 border-t border-dashed border-line" />
                                <span className="shrink-0 text-micro tabular-nums text-ink-faint">
                                  {day.gapBeforeLabel}
                                </span>
                                <span className="h-px flex-1 border-t border-dashed border-line" />
                              </div>
                            ) : null}

                            <div className="group/day flex items-stretch gap-4 py-1.5">
                              {/* 左侧精确日期标牌 */}
                              <div className="flex w-24 shrink-0 flex-col items-end pt-2 text-right">
                                <span className="text-ui font-medium tabular-nums text-ink">
                                  {day.dateLabel}
                                </span>
                                <span className="text-micro tabular-nums text-ink-faint">
                                  {day.isoDate}
                                </span>
                                {onCreateEvent ? (
                                  <button
                                    type="button"
                                    onClick={() => onCreateEvent(day.isoDate)}
                                    className="mt-1 inline-flex items-center gap-0.5 text-micro text-ink-faint opacity-0 transition-opacity hover:text-ink group-hover/day:opacity-100"
                                  >
                                    <Plus size={10} strokeWidth={2} />
                                    同日新增
                                  </button>
                                ) : null}
                              </div>

                              {/* 中轴线与圆点 */}
                              <div className="relative flex w-4 shrink-0 flex-col items-center">
                                <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-line" />
                                <span
                                  className={`relative z-10 mt-3 h-2.5 w-2.5 rounded-full border ${
                                    hasMajor
                                      ? 'border-ink bg-ink'
                                      : 'border-line-hover bg-paper'
                                  }`}
                                />
                              </div>

                              {/* 右侧同日事件列表 */}
                              <div className="flex min-w-0 flex-1 flex-col gap-2">
                                {day.events.map((event) => renderEventCard(event, day))}
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </section>
            ))}
          </div>
        ) : (
          /* 多栏历史对照年表 */
          <div className="min-w-full pb-10">
            <div className="overflow-x-auto rounded-item border border-line">
              <table className="w-full min-w-[640px] border-collapse">
                <thead>
                  <tr className="border-b border-line bg-paper-alt">
                    <th className="sticky left-0 z-10 w-32 border-r border-line bg-paper-alt px-3 py-2 text-left text-caption font-medium text-ink-muted">
                      日期
                    </th>
                    {model.columns.map((column) => (
                      <th
                        key={column.id}
                        className="min-w-[200px] border-r border-line px-3 py-2 text-left text-caption font-medium text-ink last:border-r-0"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ background: column.color }}
                          />
                          {column.label}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {model.years.flatMap((yearGroup) =>
                    yearGroup.months.flatMap((monthGroup) => {
                      const headerRow = (
                        <tr
                          key={`head-${monthGroup.key}`}
                          data-chronicle-anchor={`month-${monthGroup.key}`}
                          className="border-b border-line bg-paper-alt"
                        >
                          <td
                            colSpan={model.columns.length + 1}
                            data-chronicle-anchor={`year-${yearGroup.year}`}
                            className="px-3 py-1.5 font-serif text-caption font-medium text-ink"
                          >
                            {yearGroup.label} · {monthGroup.label}
                            <span className="ml-2 text-micro font-normal tabular-nums text-ink-faint">
                              {monthGroup.eventCount} 条
                            </span>
                          </td>
                        </tr>
                      )

                      const dayRows = monthGroup.days.flatMap((day) => {
                        const rows = []
                        if (showGaps && day.gapBeforeLabel) {
                          rows.push(
                            <tr key={`gap-${day.key}`} className="border-b border-line bg-paper">
                              <td
                                colSpan={model.columns.length + 1}
                                className="px-3 py-1 text-center text-micro tabular-nums text-ink-faint"
                              >
                                ── {day.gapBeforeLabel} ──
                              </td>
                            </tr>,
                          )
                        }
                        rows.push(
                          <tr key={day.key} className="border-b border-line align-top last:border-b-0">
                            <td className="sticky left-0 z-10 w-32 border-r border-line bg-paper px-3 py-2.5">
                              <div className="text-caption font-medium tabular-nums text-ink">
                                {day.dateLabel}
                              </div>
                              <div className="text-micro tabular-nums text-ink-faint">
                                {day.isoDate}
                              </div>
                            </td>
                            {model.columns.map((column) => {
                              const colEvents = day.events.filter((event) =>
                                (model.eventColumns[event.id] ?? []).includes(column.id),
                              )
                              return (
                                <td
                                  key={column.id}
                                  className="min-w-[200px] border-r border-line px-2.5 py-2 last:border-r-0"
                                >
                                  {colEvents.length > 0 ? (
                                    <div className="flex flex-col gap-1.5">
                                      {colEvents.map((event) => renderEventCard(event, day, true))}
                                    </div>
                                  ) : (
                                    <span className="text-micro text-ink-faint">—</span>
                                  )}
                                </td>
                              )
                            })}
                          </tr>,
                        )
                        return rows
                      })

                      return [headerRow, ...dayRows]
                    }),
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 未标注日期区 */}
        {model.untimed.length > 0 ? (
          <section
            data-chronicle-anchor="untimed"
            className="mx-auto mt-6 max-w-4xl border-t border-line pt-4"
          >
            <h4 className="mb-2 text-caption font-medium text-ink-muted">
              未标注日期（{model.untimed.length}）
            </h4>
            <div className="flex flex-wrap gap-2">
              {model.untimed.map((event) => (
                <button
                  key={event.id}
                  data-chronicle-event={event.id}
                  type="button"
                  onClick={() => onOpenEvent(event.id)}
                  className={`border border-line bg-paper-card px-2.5 py-1 text-caption text-ink transition-colors hover:bg-[var(--oc-hover)] ${ROUND_ITEM}`}
                >
                  {event.title}
                </button>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  )
}
