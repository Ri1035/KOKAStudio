'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, PencilLine } from 'lucide-react'
import { toast } from 'sonner'
import { updateEventNarrative } from '@/features/events/services'
import type { EventNarrative } from '@/types'
import type { TimelineEvent } from '../types'
import {
  buildNarrativeLayout,
  NARRATIVE_BEATS,
  type NarrativeLayout,
  type NarrativePoint,
} from '../narrative-layout'

interface NarrativeBeatViewProps {
  events: TimelineEvent[]
  selectedEventId: number | null
  onSelect: (id: number) => void
  onOpenEvent: (id: number) => void
  onChanged?: () => void
}

interface Draft {
  act: '' | '1' | '2' | '3'
  chapter: string
  beat: string
  order: string
  tension: string
  emotion: string
}

function draftFrom(event: TimelineEvent | undefined): Draft {
  const narrative = event?.narrative
  return {
    act: narrative?.act ? (String(narrative.act) as Draft['act']) : '',
    chapter: narrative?.chapter ?? '',
    beat: narrative?.beat ?? '',
    order: narrative?.order === undefined ? '' : String(narrative.order),
    tension: narrative?.tension === undefined ? '' : String(narrative.tension),
    emotion: narrative?.emotion === undefined ? '' : String(narrative.emotion),
  }
}

function numeric(value: string): number | undefined {
  if (value.trim() === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function toNarrative(draft: Draft): Partial<EventNarrative> {
  return {
    act: draft.act === '' ? undefined : (Number(draft.act) as 1 | 2 | 3),
    chapter: draft.chapter.trim() === '' ? undefined : draft.chapter.trim(),
    beat: draft.beat.trim() === '' ? undefined : draft.beat.trim(),
    order: numeric(draft.order),
    tension: numeric(draft.tension),
    emotion: numeric(draft.emotion),
  }
}

function pathFor(
  points: NarrativePoint[],
  y: (point: NarrativePoint) => number | null,
): string {
  const segments: string[] = []
  let started = false
  for (const point of points) {
    const nextY = y(point)
    if (nextY === null) {
      started = false
      continue
    }
    segments.push(`${started ? 'L' : 'M'} ${point.x.toFixed(1)} ${nextY.toFixed(1)}`)
    started = true
  }
  return segments.join(' ')
}

interface NarrativeInspectorProps {
  event: TimelineEvent
  onOpenEvent: (id: number) => void
  onChanged?: () => void
}

function NarrativeInspector({ event, onOpenEvent, onChanged }: NarrativeInspectorProps) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(event))
  const [saving, setSaving] = useState(false)

  const save = async (): Promise<void> => {
    if (saving) return
    setSaving(true)
    try {
      await updateEventNarrative(event.id, toNarrative(draft))
      toast.success('叙事字段已保存')
      onChanged?.()
    } catch (reason) {
      toast.error('叙事字段保存失败', {
        description: reason instanceof Error ? reason.message : String(reason),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="mb-3 border-b border-line pb-2">
        <p className="truncate text-body font-medium text-ink">{event.title}</p>
        <p className="mt-0.5 text-micro text-ink-faint">{event.time || '未标注时间'}</p>
      </div>
      <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-1">
        <label className="flex flex-col gap-1">
          <span className="text-micro text-ink-muted">幕</span>
          <select
            value={draft.act}
            onChange={(event) => setDraft((prev) => ({ ...prev, act: event.target.value as Draft['act'] }))}
            className="h-8 rounded-control border border-line bg-paper px-2 text-caption text-ink"
          >
            <option value="">未指定</option>
            <option value="1">第一幕</option>
            <option value="2">第二幕</option>
            <option value="3">第三幕</option>
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-micro text-ink-muted">章节</span>
          <input
            value={draft.chapter}
            onChange={(event) => setDraft((prev) => ({ ...prev, chapter: event.target.value }))}
            placeholder="例如：第一章"
            className="h-8 rounded-control border border-line bg-paper px-2 text-caption text-ink"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-micro text-ink-muted">节拍</span>
          <input
            list="narrative-beats"
            value={draft.beat}
            onChange={(event) => setDraft((prev) => ({ ...prev, beat: event.target.value }))}
            placeholder="可输入任意节拍名"
            className="h-8 rounded-control border border-line bg-paper px-2 text-caption text-ink"
          />
          <datalist id="narrative-beats">
            {NARRATIVE_BEATS.map((beat) => (
              <option key={beat} value={beat} />
            ))}
          </datalist>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-micro text-ink-muted">叙事顺序</span>
          <input
            type="number"
            value={draft.order}
            onChange={(event) => setDraft((prev) => ({ ...prev, order: event.target.value }))}
            placeholder="留空按时间排序"
            className="h-8 rounded-control border border-line bg-paper px-2 text-caption text-ink"
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-micro text-ink-muted">张力 0–100</span>
            <input
              type="number"
              min={0}
              max={100}
              value={draft.tension}
              onChange={(event) => setDraft((prev) => ({ ...prev, tension: event.target.value }))}
              className="h-8 rounded-control border border-line bg-paper px-2 text-caption text-ink"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-micro text-ink-muted">情绪 -100–100</span>
            <input
              type="number"
              min={-100}
              max={100}
              value={draft.emotion}
              onChange={(event) => setDraft((prev) => ({ ...prev, emotion: event.target.value }))}
              className="h-8 rounded-control border border-line bg-paper px-2 text-caption text-ink"
            />
          </label>
        </div>
      </div>

      <div className="mt-3 flex gap-2 border-t border-line pt-3">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-control bg-ink px-3 text-caption text-paper transition-opacity disabled:opacity-50"
        >
          <Check size={13} />
          {saving ? '保存中…' : '保存叙事字段'}
        </button>
        <button
          type="button"
          onClick={() => onOpenEvent(event.id)}
          className="flex h-8 items-center justify-center gap-1 rounded-control border border-line px-2 text-caption text-ink-muted transition-colors hover:bg-[var(--oc-hover)] hover:text-ink"
        >
          <PencilLine size={13} />
          编辑
        </button>
      </div>
    </>
  )
}

/** 张力 / 情绪曲线、三幕带和右侧叙事字段编辑。 */
export function NarrativeBeatView({
  events,
  selectedEventId,
  onSelect,
  onOpenEvent,
  onChanged,
}: NarrativeBeatViewProps) {
  const chartRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 900, height: 620 })

  useEffect(() => {
    const chart = chartRef.current
    if (chart === null) return
    const measure = (): void => {
      const rect = chart.getBoundingClientRect()
      setSize({
        width: Math.max(560, Math.round(rect.width)),
        height: Math.max(420, Math.round(rect.height)),
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(chart)
    return () => observer.disconnect()
  }, [])

  const layout: NarrativeLayout = useMemo(
    () => buildNarrativeLayout({ events, width: size.width, height: size.height }),
    [events, size.width, size.height],
  )
  const selected = useMemo(
    () =>
      selectedEventId === null
        ? undefined
        : events.find((event) => event.id === selectedEventId && event.kind === undefined),
    [events, selectedEventId],
  )

  const tensionPath = pathFor(layout.points, (point) => point.tensionY)
  const emotionPath = pathFor(layout.points, (point) => point.emotionY)

  if (layout.points.length === 0) {
    return (
      <div className="flex h-full items-center justify-center px-6 text-caption text-ink-faint">
        还没有可以排入叙事视图的事件。
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 gap-4 px-6 py-4 max-md:flex-col">
      <div ref={chartRef} className="min-h-0 min-w-0 flex-1" data-narrative-view>
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="h-full w-full"
          role="img"
          aria-label="叙事节拍视图"
        >
          {layout.acts.map((band, index) => (
            <g key={band.act}>
              <rect
                x={band.startX}
                y={layout.plotTop}
                width={band.endX - band.startX}
                height={layout.plotBottom - layout.plotTop}
                fill={index % 2 === 0 ? 'var(--oc-paper-alt)' : 'var(--oc-paper)'}
                opacity={0.7}
              />
              <line
                x1={band.startX}
                y1={layout.plotTop}
                x2={band.startX}
                y2={layout.plotBottom}
                stroke="var(--oc-line)"
                strokeWidth={1}
              />
              <text
                x={band.startX + 10}
                y={layout.plotTop - 14}
                fill="var(--oc-ink-muted)"
                fontSize={12}
                fontWeight={600}
              >
                {band.label}
              </text>
            </g>
          ))}
          <line
            x1={layout.acts[2].endX}
            y1={layout.plotTop}
            x2={layout.acts[2].endX}
            y2={layout.plotBottom}
            stroke="var(--oc-line)"
            strokeWidth={1}
          />

          {[0, 50, 100].map((value) => {
            const y =
              layout.plotTop +
              12 +
              (1 - value / 100) * (layout.zeroY - layout.plotTop - 24)
            return (
              <g key={value}>
                <line
                  x1={layout.acts[0].startX}
                  y1={y}
                  x2={layout.acts[2].endX}
                  y2={y}
                  stroke="var(--oc-line)"
                  strokeWidth={1}
                  strokeDasharray={value === 50 ? '4 6' : undefined}
                  opacity={value === 50 ? 0.5 : 0.3}
                />
                <text x={layout.acts[0].startX - 8} y={y + 3} textAnchor="end" fill="var(--oc-ink-faint)" fontSize={10}>
                  张力 {value}
                </text>
              </g>
            )
          })}

          <line
            x1={layout.acts[0].startX}
            y1={layout.zeroY}
            x2={layout.acts[2].endX}
            y2={layout.zeroY}
            stroke="var(--oc-ink-faint)"
            strokeWidth={1}
            strokeDasharray="2 5"
            opacity={0.5}
          />
          <text
            x={layout.acts[0].startX - 8}
            y={layout.zeroY + 3}
            textAnchor="end"
            fill="var(--oc-ink-faint)"
            fontSize={10}
          >
            情绪 0
          </text>

          <path d={tensionPath} fill="none" stroke="var(--oc-accent-1)" strokeWidth={1.6} opacity={0.55} />
          <path d={emotionPath} fill="none" stroke="var(--oc-accent-2)" strokeWidth={1.6} opacity={0.55} />

          {selected !== undefined ? (
            <line
              x1={layout.points.find((point) => point.event.id === selected.id)?.x ?? 0}
              y1={layout.plotTop}
              x2={layout.points.find((point) => point.event.id === selected.id)?.x ?? 0}
              y2={layout.plotBottom}
              stroke="var(--oc-ink)"
              strokeWidth={1}
              strokeDasharray="3 5"
              opacity={0.45}
            />
          ) : null}

          {layout.points.map((point) => {
            const isSelected = point.event.id === selectedEventId
            return (
              <g
                key={point.event.id}
                role="button"
                tabIndex={0}
                aria-label={`${point.event.title} · ${point.event.time}`}
                data-narrative-point={point.event.id}
                className="cursor-pointer outline-none"
                onClick={() => onSelect(point.event.id)}
                onDoubleClick={() => onOpenEvent(point.event.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelect(point.event.id)
                  }
                }}
              >
                {point.tensionY !== null ? (
                  <circle
                    cx={point.x}
                    cy={point.tensionY}
                    r={point.event.isMajor ? 5 : 4}
                    fill={point.color}
                    stroke={isSelected ? 'var(--oc-ink)' : 'var(--oc-paper)'}
                    strokeWidth={isSelected ? 2 : 1.5}
                  />
                ) : null}
                {point.emotionY !== null ? (
                  <circle
                    cx={point.x}
                    cy={point.emotionY}
                    r={point.event.isMajor ? 4 : 3}
                    fill="var(--oc-paper)"
                    stroke={point.color}
                    strokeWidth={1.5}
                  />
                ) : null}
                <text
                  x={point.x}
                  y={layout.plotBottom + 17}
                  textAnchor="middle"
                  fill={isSelected ? 'var(--oc-ink)' : 'var(--oc-ink-muted)'}
                  fontSize={10}
                >
                  {point.event.narrative?.beat ?? point.event.title.slice(0, 8)}
                </text>
                <title>{`${point.event.title} · ${point.event.time}`}</title>
              </g>
            )
          })}
        </svg>
      </div>

      <aside className="flex w-64 shrink-0 flex-col border-l border-line pl-4 max-md:w-full max-md:border-l-0 max-md:border-t max-md:pl-0 max-md:pt-3">
        {selected === undefined ? (
          <p className="text-caption leading-relaxed text-ink-faint">
            选中一个事件，在这里填写幕、章节、节拍与张力。叙事字段只影响这一张视图，不改真实时间。
          </p>
        ) : (
          <NarrativeInspector
            key={selected.id}
            event={selected}
            onOpenEvent={onOpenEvent}
            onChanged={onChanged}
          />
        )}
      </aside>
    </div>
  )
}