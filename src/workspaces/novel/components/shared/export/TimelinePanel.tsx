'use client'

/**
 * 导出中心 · 时间线页签。
 *
 * 一张图 = 整条时间线（按选定视图排布，不聚合）：`features/timeline/export-timeline` 离线重绘，
 * 泳道、年份刻度、时期色板全部与页面同源。预览就是刚画出来的那张位图。
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Download } from 'lucide-react'
import { toast } from 'sonner'
import { getTimelineEvents } from '@/features/timeline/services'
import {
  hasTimedEvent,
  renderTimelineCanvas,
  untimedEventTitles,
  TIMELINE_DENSITY_OPTIONS,
  TIMELINE_VIEW_OPTIONS,
  type TimelineExportDensity,
  type TimelineExportMode,
} from '@/features/timeline/export-timeline'
import {
  renderChronicleMarkdown,
  type ChronicleMarkdownLayout,
} from '@/features/timeline/export-chronicle-markdown'
import { buildChronicleModel } from '@/features/timeline/chronicle-model'
import type { ChronicleCompareDimension, TimelineEvent } from '@/features/timeline/types'
import { resolveTimelineMode } from '@/features/timeline/modes'
import { useWorldlines } from '@/features/worldlines/store'
import { listNovelEntries } from '@/features/novel/services'
import type { Character, Period, Tag, WorldEntry } from '@/types'
import { db } from '@/lib/db'
import { useSettings } from '@/lib/settings'
import { saveBytesFile } from '@/lib/media-download'
import { BTN_PRIMARY, BTN_QUIET, INPUT_LINE, ROUND_CONTROL } from '@/lib/ui-tokens'
import { ExportRow, ExportSection, Segmented } from './controls'
import { ExportPanelLayout } from './ExportPanelLayout'

type TimelineExportFormat = 'png' | 'markdown'

const FORMAT_OPTIONS: ReadonlyArray<{ value: TimelineExportFormat; label: string }> = [
  { value: 'png', label: 'PNG 图片' },
  { value: 'markdown', label: 'Markdown 年表' },
]

const MD_LAYOUT_OPTIONS: ReadonlyArray<{ value: ChronicleMarkdownLayout; label: string }> = [
  { value: 'list', label: '编年列表' },
  { value: 'table', label: '对照总表' },
]

const MD_COMPARE_OPTIONS: ReadonlyArray<{ value: ChronicleCompareDimension; label: string }> = [
  { value: 'none', label: '单栏' },
  { value: 'character', label: '按角色' },
  { value: 'worldline', label: '按世界线' },
  { value: 'tag', label: '按标签' },
]

interface Figure {
  url: string
  width: number
  height: number
  events: number
  periods: number
  span: string
}

function stamp(): string {
  const date = new Date()
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
}

/** 时间线的六档视图 → 导出模式；`auto` 按世界线数量决定多线 / 单轴 */
function resolveExportMode(
  setting: ReturnType<typeof useSettings>['settings']['timelineWorldlineMode'],
  hasMultipleLines: boolean,
): TimelineExportMode {
  return resolveTimelineMode(setting, hasMultipleLines)
}

export function TimelinePanel() {
  const { settings } = useSettings()
  const worldlines = useWorldlines()
  const [titleOverride, setTitleOverride] = useState<string | null>(null)
  const [worldName, setWorldName] = useState('')
  const [format, setFormat] = useState<TimelineExportFormat>('png')
  const [mdLayout, setMdLayout] = useState<ChronicleMarkdownLayout>('list')
  const [mdCompareBy, setMdCompareBy] = useState<ChronicleCompareDimension>('none')
  const [density, setDensity] = useState<TimelineExportDensity>('normal')
  const [mode, setMode] = useState<TimelineExportMode>(() =>
    resolveExportMode(settings.timelineWorldlineMode, worldlines.length > 1),
  )
  const [events, setEvents] = useState<TimelineEvent[]>([])
  const [periods, setPeriods] = useState<Period[]>([])
  const [characters, setCharacters] = useState<Character[]>([])
  const [tags, setTags] = useState<Tag[]>([])
  const [novelEntries, setNovelEntries] = useState<WorldEntry[]>([])
  const [loaded, setLoaded] = useState(false)
  const [figure, setFigure] = useState<Figure | null>(null)
  const [status, setStatus] = useState<'loading' | 'busy' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const defaultTitle = worldName === '' ? '时间线' : `${worldName} · 时间线`
  const title = titleOverride ?? defaultTitle

  useEffect(() => {
    void Promise.all([
      getTimelineEvents(),
      db.periods.toArray(),
      db.meta.get(1),
      db.characters.toArray(),
      db.tags.toArray(),
      listNovelEntries(),
    ])
      .then(([eventRows, periodRows, meta, charRows, tagRows, novelRows]) => {
        setEvents(eventRows)
        setPeriods(periodRows.filter((period) => !period.deleted))
        setCharacters(charRows.filter((c) => !c.deleted))
        setTags(tagRows)
        setNovelEntries(novelRows)
        setWorldName((meta?.worldName ?? '').trim())
        setLoaded(true)
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : String(reason))
        setStatus('error')
        setLoaded(true)
      })
  }, [])

  useEffect(() => {
    if (!loaded || format !== 'png') return
    let alive = true
    void (async () => {
      try {
        setStatus('busy')
        const canvas = await renderTimelineCanvas({ events, periods, worldlines, title, density, mode })
        if (!alive) return
        canvasRef.current = canvas
        const years = events
          .map((event) => Number(/^-?\d+/.exec(event.time)?.[0] ?? NaN))
          .filter((year) => Number.isFinite(year))
        const span =
          years.length > 0 ? `${Math.min(...years)} – ${Math.max(...years)}` : '—'
        setFigure({
          url: canvas.toDataURL('image/png'),
          width: canvas.width,
          height: canvas.height,
          events:
            mode === 'dag' || mode === 'narrative'
              ? events.filter((event) => event.kind === undefined).length
              : events.filter((event) => /^-?\d+/.test(event.time)).length,
          periods:
            mode === 'chronicle' ||
            mode === 'dag' ||
            mode === 'radial' ||
            mode === 'narrative'
              ? 0
              : periods.length,
          span,
        })
        setError('')
        setStatus('ready')
      } catch (reason) {
        if (!alive) return
        canvasRef.current = null
        setFigure(null)
        setError(reason instanceof Error ? reason.message : String(reason))
        setStatus('error')
      }
    })()
    return () => {
      alive = false
    }
  }, [loaded, format, events, periods, worldlines, title, density, mode])

  const fileName = useMemo(() => `OC时间线-${stamp()}.png`, [])
  const mdFileName = useMemo(() => `OC大事年表-${stamp()}.md`, [])
  const chronicleStats = useMemo(() => {
    if (!loaded || format !== 'markdown') return null
    const built = buildChronicleModel({
      events,
      characters,
      worldlines,
      tags,
    })
    return {
      span: built.spanLabel,
      events: built.totalTimed + built.untimed.length,
    }
  }, [loaded, format, events, characters, worldlines, tags])
  const markdownText = useMemo(() => {
    if (!loaded || format !== 'markdown') return ''
    return renderChronicleMarkdown({
      title,
      events,
      characters,
      worldlines,
      tags,
      novelEntries,
      layout: mdCompareBy === 'none' ? mdLayout : 'table',
      compareBy: mdCompareBy,
      showGaps: true,
    })
  }, [loaded, format, title, events, characters, worldlines, tags, novelEntries, mdLayout, mdCompareBy])
  const sizeLabel = figure === null ? '—' : `${figure.width} × ${figure.height}`
  /**
   * 事件和时期都没有时，导出的就是一张只有标题的白图。
   * 与文档面板（`visible.total === 0` 直接禁用）保持同一口径：没有内容就不给导。
   */
  const isEmpty = figure !== null && figure.events === 0 && figure.periods === 0
  /**
   * 有事件、但一个都读不出年份：画不出轴。
   * 这时别只留一句「无法导出」—— 告诉用户具体几条没标时间、补上就能导。
   */
  const onlyUntimed =
    mode !== 'dag' &&
    mode !== 'radial' &&
    mode !== 'narrative' &&
    events.length > 0 &&
    !hasTimedEvent(events)
  const untimedCount = onlyUntimed ? untimedEventTitles(events).length : 0
  const exportDisabled = figure === null || busy || isEmpty

  const exportPng = async (): Promise<void> => {
    const canvas = canvasRef.current
    if (canvas === null || busy || isEmpty) return
    setBusy(true)
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (blob === null) throw new Error('生成图片失败')
      const saved = await saveBytesFile(new Uint8Array(await blob.arrayBuffer()), fileName)
      if (saved === null) return
      toast.success('时间线已导出', { description: saved })
    } catch (reason) {
      toast.error('导出失败', {
        description: reason instanceof Error ? reason.message : String(reason),
      })
    } finally {
      setBusy(false)
    }
  }

  const exportMarkdown = async (): Promise<void> => {
    if (!loaded || events.length === 0 || busy) return
    setBusy(true)
    try {
      const saved = await saveBytesFile(new TextEncoder().encode(markdownText), mdFileName)
      if (saved === null) return
      toast.success('大事年表 Markdown 已导出', { description: saved })
    } catch (reason) {
      toast.error('导出失败', {
        description: reason instanceof Error ? reason.message : String(reason),
      })
    } finally {
      setBusy(false)
    }
  }

  const copyMarkdown = async (): Promise<void> => {
    if (!markdownText) return
    try {
      await navigator.clipboard.writeText(markdownText)
      toast.success('已复制 Markdown 年表到剪贴板')
    } catch {
      toast.error('复制失败，请直接导出 .md 文件')
    }
  }

  return (
    <ExportPanelLayout
      previewClassName="p-4"
      preview={
        format === 'markdown' ? (
          <>
            <div className="mb-2 flex shrink-0 items-center justify-between gap-2 text-micro text-ink-faint">
              <span className="truncate">
                {events.length === 0 ? '暂无事件' : `${events.length} 条事件 · Markdown 文本预览`}
              </span>
              <span className="shrink-0 tabular-nums">{markdownText.length} 字符</span>
            </div>
            <div
              className={`min-h-0 flex-1 overflow-auto border border-line bg-paper-alt p-4 ${ROUND_CONTROL}`}
            >
              <pre className="whitespace-pre-wrap break-words font-mono text-micro leading-5 text-ink">
                {markdownText || '正在生成…'}
              </pre>
            </div>
          </>
        ) : (
        <>
          <div className="mb-2 flex shrink-0 items-center justify-between gap-2 text-micro text-ink-faint">
            <span className="truncate">
              {figure === null
                ? status === 'error'
                  ? error
                  : '正在生成…'
                : mode === 'dag'
                  ? `${figure.events} 个事件 · 分支图`
                  : `${figure.events} 个事件 · ${figure.periods} 个时期 · ${figure.span}`}
            </span>
            <span className="shrink-0 tabular-nums">{sizeLabel}</span>
          </div>
          <div
            className={`relative flex min-h-0 flex-1 items-center justify-center overflow-auto border border-line p-2 bg-paper-alt ${ROUND_CONTROL}`}
          >
            {figure === null ? (
              <span className="max-w-full px-4 text-center text-caption text-ink-faint">
                {status === 'error' ? error : '正在生成…'}
              </span>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- 预览的是刚生成好的位图，不走 next/image
              <img src={figure.url} alt="时间线预览" className="max-h-full max-w-full object-contain" />
            )}
          </div>
        </>
        )
      }
      config={
        <>
          <ExportSection title="格式与内容">
            <ExportRow label="格式">
              <Segmented
                value={format}
                ariaLabel="时间线导出格式"
                options={FORMAT_OPTIONS}
                onChange={(value: TimelineExportFormat) => setFormat(value)}
              />
            </ExportRow>
            <label className="flex flex-col gap-1.5">
              <span className="text-caption text-ink-muted">标题</span>
              <input
                value={title}
                onChange={(event) => setTitleOverride(event.target.value)}
                maxLength={40}
                placeholder="时间线"
                className={`${INPUT_LINE} h-8`}
              />
            </label>
            {format === 'markdown' ? (
              <>
                <ExportRow label="版式">
                  <Segmented
                    value={mdCompareBy === 'none' ? mdLayout : 'table'}
                    ariaLabel="年表 Markdown 版式"
                    options={MD_LAYOUT_OPTIONS}
                    onChange={(value: ChronicleMarkdownLayout) => {
                      setMdLayout(value)
                      if (value === 'list') setMdCompareBy('none')
                    }}
                  />
                </ExportRow>
                <ExportRow label="对照列">
                  <Segmented
                    value={mdCompareBy}
                    ariaLabel="年表对照维度"
                    options={MD_COMPARE_OPTIONS}
                    onChange={(value: ChronicleCompareDimension) => {
                      setMdCompareBy(value)
                      if (value !== 'none') setMdLayout('table')
                    }}
                  />
                </ExportRow>
                <p className="text-micro leading-relaxed text-ink-faint">
                  输出结构化历史大事年表或 GFM 多栏对照表，自动附带角色当日周岁、关联章节、倒叙标识与连续性体检摘要。
                </p>
              </>
            ) : (
              <>
                <ExportRow label="视图">
                  <Segmented
                    value={mode}
                    ariaLabel="时间线视图"
                    options={TIMELINE_VIEW_OPTIONS}
                    onChange={(value: TimelineExportMode) => setMode(value)}
                  />
                </ExportRow>
                <ExportRow label="浓度">
                  <Segmented
                    value={density}
                    ariaLabel="时间线浓度"
                    options={TIMELINE_DENSITY_OPTIONS}
                    onChange={(value: TimelineExportDensity) => setDensity(value)}
                  />
                </ExportRow>
                <p className="text-micro leading-relaxed text-ink-faint">
                  {mode === 'chronicle'
                    ? '按公历日期纵向排开，同日归组并自动折叠空白天数，适合轻小说历史大事年表。'
                    : mode === 'dag'
                      ? '按关系与岔出布局，不按年份；无时间的事件也会出现在图里。'
                      : mode === 'radial'
                        ? '时间映到圆周，世界线层级映到同心环；适合看周期与分支，不适合读精确日期。'
                        : mode === 'narrative'
                          ? '按幕 / 章节与叙事顺序排列，张力与情绪曲线来自事件叙事字段；缺省的事件仍会排在轴上。'
                          : '按时间排布，不聚成桶；太长的轴会压缩像素密度，保证事件都在这张图上。'}
                </p>
              </>
            )}
          </ExportSection>

          <ExportSection title="内容">
            <ExportRow label="跨度">
              <span className="tabular-nums text-caption text-ink">
                {format === 'markdown' ? (chronicleStats?.span ?? '—') : (figure?.span ?? '—')}
              </span>
            </ExportRow>
            <ExportRow label="事件">
              <span className="tabular-nums text-caption text-ink">
                {format === 'markdown' ? (chronicleStats?.events ?? '—') : (figure?.events ?? '—')}
              </span>
            </ExportRow>
            <ExportRow label="时期">
              <span className="tabular-nums text-caption text-ink">
                {format === 'markdown' ? 0 : (figure?.periods ?? '—')}
              </span>
            </ExportRow>
            {/* 预览区出错时已经把那句话写在画面中间了，这里不再重复一遍 */}
            {format === 'png' && onlyUntimed && status !== 'error' ? (
              <p className="text-micro leading-relaxed text-ink-faint">
                {untimedCount} 个事件都没标年份，补上时间才能画到轴上（没标时间的会被列在图底部）。
              </p>
            ) : null}
          </ExportSection>
        </>
      }
      footer={
        format === 'markdown' ? (
          <>
            <span className="min-w-0 flex-1 truncate text-micro text-ink-faint">
              Markdown · {markdownText.length} 字符
            </span>
            <button
              type="button"
              onClick={() => void copyMarkdown()}
              disabled={!loaded || events.length === 0}
              className={`${BTN_QUIET} ${!loaded || events.length === 0 ? 'cursor-not-allowed opacity-50' : ''}`}
            >
              <Copy size={14} strokeWidth={2} />
              复制
            </button>
            <button
              type="button"
              onClick={() => void exportMarkdown()}
              disabled={!loaded || events.length === 0 || busy}
              className={`${BTN_PRIMARY} ${!loaded || events.length === 0 || busy ? 'cursor-not-allowed opacity-50' : ''}`}
            >
              <Download size={14} strokeWidth={2} />
              {busy ? '正在导出…' : '导出 MD'}
            </button>
          </>
        ) : (
          <>
            <span className="min-w-0 flex-1 truncate text-micro text-ink-faint">PNG · {sizeLabel}</span>
            <button
              type="button"
              onClick={() => void exportPng()}
              disabled={exportDisabled}
              className={`${BTN_PRIMARY} ${exportDisabled ? 'cursor-not-allowed opacity-50' : ''}`}
            >
              <Download size={14} strokeWidth={2} />
              {busy ? '正在导出…' : '导出 PNG'}
            </button>
          </>
        )
      }
    />
  )
}
