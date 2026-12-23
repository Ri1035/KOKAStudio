'use client'

/**
 * 画布内时间轴节点（M64 升级：支持横轴 / 年表 / 多轨三态切换）。
 *
 * - 横轴（axis）：按日计算的刻度 + 可拖动绑定标记 + 事件库投影点；
 * - 年表（chronicle）：紧凑纵向历史大事年表，按年/月/日归组并折叠空白天数；
 * - 多轨（lanes）：按世界线（多线时）或按角色（单世界线时）分轨并行展示。
 *
 * 三种形态均保留顶部隐形 Handle 端口，切换视图不会断开已绑定的画布连线。
 */
import { memo, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react'
import { Maximize2, Star } from 'lucide-react'
import { NODE_HANDLE, ROUND_ITEM } from '@/lib/ui-tokens'
import { accentColorOf } from '@/lib/entity-accent'
import { useTimelineEvents } from '@/features/timeline/hooks/useTimelineEvents'
import { useCharacterList } from '@/features/characters/hooks/useCharacters'
import { useWorldlines } from '@/features/worldlines/store'
import { matchesWorldline } from '@/features/worldlines/types'
import { buildChronicleModel } from '@/features/timeline/chronicle-model'
import {
  TIMELINE_TICKS,
  timelineHandleId,
} from '../timeline-axis'
import {
  autoTimelineScale,
  daysFromCivil,
  formatTimelineDate,
  parseTimelineDate,
  timelineDateAtT,
  timelineDateLabel,
  timelineSnapDate,
  timelineSpanDays,
  timelineTFromDateRaw,
  timelineTicks,
} from '../timeline-date'
import type { CanvasTimelineDisplayMode, CanvasTimelineNodeData } from '../types'

const DEFAULT_WIDTH = 680
const DEFAULT_AXIS_HEIGHT = 156
const DEFAULT_RICH_HEIGHT = 280
/** 横轴实际轴线在标题栏下的 flex 区，Handle 需从整卡中点补回标题栏高度的一半。 */
const AXIS_HANDLE_OFFSET = 16.5

const DISPLAY_MODES: ReadonlyArray<{ id: CanvasTimelineDisplayMode; label: string }> = [
  { id: 'axis', label: '横轴' },
  { id: 'chronicle', label: '年表' },
  { id: 'lanes', label: '多轨' },
]

export const CanvasTimelineNode = memo(function CanvasTimelineNode({ data, selected }: NodeProps) {
  const nodeData = data as CanvasTimelineNodeData
  const displayMode: CanvasTimelineDisplayMode = nodeData.displayMode ?? 'axis'
  const width = nodeData.size?.w ?? DEFAULT_WIDTH
  const height =
    nodeData.size?.h ?? (displayMode === 'axis' ? DEFAULT_AXIS_HEIGHT : DEFAULT_RICH_HEIGHT)
  const effectiveHeight =
    displayMode === 'axis' ? height : Math.max(height, 240)
  const { onResize, bindings = [] } = nodeData
  const startDate = nodeData.startDate ?? String(nodeData.startYear)
  const endDate = nodeData.endDate ?? String(nodeData.endYear)
  const spanDays = Math.max(1, timelineSpanDays(startDate, endDate))
  const scale = nodeData.scale ?? 'auto'
  const resolvedScale = scale === 'auto' ? autoTimelineScale(spanDays) : scale
  const snapDays = nodeData.snapDays && nodeData.snapDays > 0 ? nodeData.snapDays : 1
  const accent = nodeData.accent ?? 'var(--oc-accent-4)'
  const ticks = timelineTicks(startDate, endDate, resolvedScale, 8)
  const minorTicks = timelineTicks(startDate, endDate, resolvedScale, 8, true)
  const handles = Array.from({ length: TIMELINE_TICKS + 1 }, (_, index) => index)
  const axisRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ edgeId: string; pointerId: number; moved: boolean } | null>(null)
  const [dragDate, setDragDate] = useState<{ edgeId: string; date: string } | null>(null)

  const { events } = useTimelineEvents()
  const { characters } = useCharacterList()
  const worldlines = useWorldlines()

  // 合并真实事件（仅取真实事件，不混伪出生点）供年表与多轨投影
  const realEvents = useMemo(
    () => events.filter((item) => item.kind === undefined && Boolean(item.time)),
    [events],
  )

  const chronicleModel = useMemo(() => {
    if (displayMode !== 'chronicle') return null
    return buildChronicleModel({
      events: realEvents,
      characters,
      worldlines,
    })
  }, [displayMode, realEvents, characters, worldlines])

  // 多轨紧凑投影：多世界线时按世界线分轨，单世界线时自动按角色分轨
  const compactLanes = useMemo(() => {
    if (displayMode !== 'lanes') return []
    const timed = realEvents
      .map((event) => {
        const parts = parseTimelineDate(event.time)
        return parts ? { event, dayNum: daysFromCivil(parts) } : null
      })
      .filter((item): item is { event: (typeof realEvents)[number]; dayNum: number } => item !== null)
      .sort((a, b) => a.dayNum - b.dayNum)

    if (timed.length === 0) return []
    const minDay = timed[0].dayNum
    const maxDay = Math.max(minDay + 1, timed[timed.length - 1].dayNum)
    const ratioOf = (dayNum: number): number =>
      Math.min(1, Math.max(0, (dayNum - minDay) / (maxDay - minDay)))

    if (worldlines.length > 1) {
      return [...worldlines]
        .sort((a, b) => a.order - b.order)
        .map((line) => ({
          id: line.id,
          label: line.name,
          color: line.color,
          points: timed
            .filter((item) => matchesWorldline(item.event.worldlines, line.id))
            .map((item) => ({
              id: item.event.id,
              title: item.event.title,
              date: item.event.time,
              t: ratioOf(item.dayNum),
              isMajor: item.event.isMajor,
            })),
        }))
    }

    // 单世界线自动按参与角色分轨
    const counts = new Map<number, number>()
    for (const item of timed) {
      for (const cid of item.event.characters ?? []) {
        counts.set(cid, (counts.get(cid) ?? 0) + 1)
      }
    }
    const activeChars = characters
      .filter((c) => (counts.get(c.id) ?? 0) > 0)
      .sort((a, b) => {
        if (Boolean(a.isMajor) !== Boolean(b.isMajor)) return a.isMajor ? -1 : 1
        return (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0)
      })
      .slice(0, 6)

    const coveredIds = new Set<number>()
    const rows = activeChars.map((char) => {
      const matched = timed.filter((item) => (item.event.characters ?? []).includes(char.id))
      for (const item of matched) coveredIds.add(item.event.id)
      return {
        id: `char:${char.id}`,
        label: char.name,
        color: accentColorOf(char.name),
        points: matched.map((item) => ({
          id: item.event.id,
          title: item.event.title,
          date: item.event.time,
          t: ratioOf(item.dayNum),
          isMajor: item.event.isMajor,
        })),
      }
    })

    const unassigned = timed.filter((item) => !coveredIds.has(item.event.id))
    if (rows.length === 0 || unassigned.length > 0) {
      rows.push({
        id: rows.length === 0 ? 'main' : 'char:other',
        label: rows.length === 0 ? '主线事件' : '其他事件',
        color: rows.length === 0 ? accent : 'var(--oc-ink-muted)',
        points: (rows.length === 0 ? timed : unassigned).map((item) => ({
          id: item.event.id,
          title: item.event.title,
          date: item.event.time,
          t: ratioOf(item.dayNum),
          isMajor: item.event.isMajor,
        })),
      })
    }
    return rows
  }, [displayMode, realEvents, worldlines, characters, accent])

  // 同一天的多条绑定：横向小幅错开，否则圆点完全重合、点不中第二条
  const dateCounts = new Map<string, number>()
  for (const binding of bindings) dateCounts.set(binding.date, (dateCounts.get(binding.date) ?? 0) + 1)
  const laneSeen = new Map<string, number>()

  const pointerDate = (clientX: number): string | null => {
    const rect = axisRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return null
    const t = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    const parts = timelineDateAtT(t, startDate, endDate)
    return timelineSnapDate(formatTimelineDate(parts, 2), snapDays, startDate)
  }

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>, edgeId: string) => {
    if (!nodeData.onMoveBinding) return
    event.preventDefault()
    event.stopPropagation()
    dragRef.current = { edgeId, pointerId: event.pointerId, moved: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const next = pointerDate(event.clientX)
    if (!next) return
    if (!drag.moved) nodeData.onBeginBindingDrag?.()
    drag.moved = true
    setDragDate({ edgeId: drag.edgeId, date: next })
    nodeData.onMoveBinding?.(drag.edgeId, next)
  }

  const handlePointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    event.currentTarget.releasePointerCapture(event.pointerId)
    dragRef.current = null
    setDragDate(null)
    if (!drag.moved) nodeData.onSelectBinding?.(drag.edgeId)
  }

  return (
    <div
      className={`group relative flex flex-col overflow-visible rounded-item border bg-paper-card ${
        selected ? 'border-ink' : 'border-line'
      }`}
      style={{ width, height: effectiveHeight }}
    >
      <NodeResizer
        isVisible={selected}
        minWidth={420}
        minHeight={displayMode === 'axis' ? 120 : 220}
        onResize={(_event, params) => onResize?.(params.width, params.height)}
      />

      {/* 所有形态共用顶部刻度端口，切换视图不会断开已绑定的边 */}
      <div className="pointer-events-none absolute inset-x-4 top-0 h-0">
        {handles.map((tick) => {
          const t = tick / TIMELINE_TICKS
          return (
            <Handle
              key={tick}
              type="target"
              position={Position.Top}
              id={timelineHandleId(tick)}
              className={`${NODE_HANDLE} !pointer-events-auto !absolute !h-3 !w-3 !rounded-full !opacity-0 group-hover:!opacity-60 hover:!opacity-100`}
              style={{
                left: `${t * 100}%`,
                // 横轴真实轴线在标题栏下方；整卡中点会偏上，补回标题栏高度的一半。
                top: displayMode === 'axis' ? `calc(50% + ${AXIS_HANDLE_OFFSET}px)` : 0,
                transform: 'translate(-50%, -50%)',
              }}
            />
          )
        })}
      </div>

      {/* 顶部标题栏 + 形态切换 + 全屏精调 */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: accent }} aria-hidden />
          <span className="text-ui font-medium text-ink">时间轴</span>
          <span className="truncate text-micro tabular-nums text-ink-faint">
            {displayMode === 'chronicle' && chronicleModel
              ? chronicleModel.spanLabel
              : `${timelineDateLabel(startDate)} — ${timelineDateLabel(endDate)}`}
          </span>
        </div>

        <div className="nodrag nopan flex shrink-0 items-center gap-1">
          {DISPLAY_MODES.map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                nodeData.onChangeDisplayMode?.(mode.id)
              }}
              className={`h-5 px-1.5 text-micro transition-colors ${ROUND_ITEM} ${
                displayMode === mode.id
                  ? 'bg-ink text-paper'
                  : 'text-ink-muted hover:bg-[var(--oc-hover)] hover:text-ink'
              }`}
            >
              {mode.label}
            </button>
          ))}
          {nodeData.onOpenStudio ? (
            <button
              type="button"
              className={`ml-1 inline-flex h-5 items-center gap-1 border border-line bg-paper px-1.5 text-micro text-ink-muted transition-colors hover:bg-[var(--oc-hover)] hover:text-ink ${ROUND_ITEM}`}
              onClick={(event) => {
                event.stopPropagation()
                nodeData.onOpenStudio?.()
              }}
            >
              <Maximize2 size={10} strokeWidth={2} />
              精调
            </button>
          ) : null}
        </div>
      </div>

      {/* 形态 1：横轴 */}
      {displayMode === 'axis' ? (
        <div className="relative flex-1">
          <div ref={axisRef} className="pointer-events-none absolute left-4 right-4 top-1/2 h-0">
            <div className="absolute inset-x-0 top-0 h-px bg-line-hover" />

            {minorTicks.map((tick) => (
              <span
                key={`minor-${tick.key}`}
                className="pointer-events-none absolute top-0 h-1.5 w-px -translate-y-1/2 bg-line"
                style={{ left: `${tick.t * 100}%` }}
              />
            ))}
            {ticks.map((tick) => (
              <div key={tick.key} className="pointer-events-none absolute inset-y-0" style={{ left: `${tick.t * 100}%` }}>
                <span className="absolute top-0 h-3 w-px -translate-y-1/2 bg-line-hover" />
                <span className="absolute top-2 -translate-x-1/2 whitespace-nowrap text-micro tabular-nums text-ink-muted">
                  {tick.label}
                </span>
              </div>
            ))}

            {/* 真实事件在横轴上的轻量投影（点开即编辑） */}
            {realEvents.map((ev) => {
              const t = timelineTFromDateRaw(ev.time, startDate, endDate)
              if (t === null || t < 0 || t > 1) return null
              return (
                <button
                  key={`ev-${ev.id}`}
                  type="button"
                  title={`${ev.time} · ${ev.title}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    nodeData.onOpenEvent?.(ev.id)
                  }}
                  className="nodrag nopan pointer-events-auto absolute -top-3.5 h-2 w-2 -translate-x-1/2 rounded-full border border-paper transition-transform hover:scale-125"
                  style={{
                    left: `${t * 100}%`,
                    background: ev.color || (ev.isMajor ? 'var(--oc-ink)' : 'var(--oc-ink-muted)'),
                  }}
                />
              )
            })}

            {bindings.map((binding) => {
              const date = dragDate?.edgeId === binding.edgeId ? dragDate.date : binding.date
              const rawT = timelineTFromDateRaw(date, startDate, endDate)
              if (rawT === null || rawT < 0 || rawT > 1) return null
              const t = Math.min(1, Math.max(0, rawT))
              const rawEndT = binding.endDate ? timelineTFromDateRaw(binding.endDate, startDate, endDate) : null
              const tEnd = rawEndT === null ? null : Math.min(1, Math.max(0, rawEndT))
              const active = dragDate?.edgeId === binding.edgeId
              const color = binding.color || accent
              const lane = laneSeen.get(binding.date) ?? 0
              laneSeen.set(binding.date, lane + 1)
              const laneCount = dateCounts.get(binding.date) ?? 1
              const laneOffset = (lane - (laneCount - 1) / 2) * 10
              return (
                <div key={binding.edgeId}>
                  {tEnd !== null ? (
                    <span
                      className="pointer-events-none absolute top-0 h-1.5 -translate-y-1/2 rounded-full opacity-60"
                      style={{
                        left: `${Math.min(t, tEnd) * 100}%`,
                        width: `${Math.max(0.6, Math.abs(tEnd - t) * 100)}%`,
                        background: color,
                      }}
                    />
                  ) : null}
                  <button
                    type="button"
                    title={`${timelineDateLabel(date)}${binding.endDate ? ` — ${timelineDateLabel(binding.endDate)}` : ''}`}
                    aria-label={`时间绑定 ${timelineDateLabel(date)}`}
                    className="nodrag nopan pointer-events-auto absolute top-0 z-10 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded-full border border-paper outline-none"
                    style={{
                      left: `calc(${t * 100}% + ${laneOffset}px)`,
                      width: active ? 14 : 11,
                      height: active ? 14 : 11,
                      background: color,
                      zIndex: 10 + lane,
                    }}
                    onPointerDown={(event) => handlePointerDown(event, binding.edgeId)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onClick={(event) => event.stopPropagation()}
                  />
                </div>
              )
            })}
          </div>

          {spanDays <= 0 ? (
            <span className="pointer-events-none absolute bottom-1.5 left-3 text-micro text-error">时间范围无效</span>
          ) : null}
          {bindings.length === 0 && realEvents.length === 0 ? (
            <span className="pointer-events-none absolute bottom-1.5 left-3 text-micro text-ink-faint">
              把卡片连到轴上，或切到「年表 / 多轨」查看全库事件
            </span>
          ) : null}
        </div>
      ) : null}

      {/* 形态 2：紧凑历史大事年表卡 */}
      {displayMode === 'chronicle' ? (
        <div className="nodrag nowheel min-h-0 flex-1 overflow-y-auto px-3 py-2">
          {!chronicleModel || chronicleModel.days.length === 0 ? (
            <div className="flex h-full items-center justify-center text-caption text-ink-faint">
              暂无带日期的事件，先在事件库填写日期
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              {chronicleModel.days.map((day) => (
                <div key={day.key} className="flex flex-col">
                  {day.gapBeforeLabel ? (
                    <div className="my-1 flex items-center gap-2 pl-20">
                      <span className="h-px flex-1 border-t border-dashed border-line" />
                      <span className="text-micro tabular-nums text-ink-faint">{day.gapBeforeLabel}</span>
                      <span className="h-px flex-1 border-t border-dashed border-line" />
                    </div>
                  ) : null}
                  <div className="flex items-start gap-2.5 py-0.5">
                    <span className="w-20 shrink-0 pt-0.5 text-right text-micro tabular-nums text-ink-muted">
                      {day.isoDate}
                    </span>
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-muted" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      {day.events.map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            nodeData.onOpenEvent?.(ev.id)
                          }}
                          className={`flex items-center gap-1.5 border border-line bg-paper px-2 py-1 text-left transition-colors hover:bg-[var(--oc-hover)] ${ROUND_ITEM}`}
                        >
                          {ev.isMajor ? (
                            <Star size={10} strokeWidth={2} className="shrink-0 fill-current text-ink" />
                          ) : null}
                          <span className="min-w-0 flex-1 truncate font-serif text-caption text-ink">
                            {ev.title}
                          </span>
                          {day.durationDaysByEvent[ev.id] ? (
                            <span className="shrink-0 text-micro tabular-nums text-ink-faint">
                              {day.durationDaysByEvent[ev.id]}天
                            </span>
                          ) : null}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* 形态 3：紧凑多轨泳道 */}
      {displayMode === 'lanes' ? (
        <div className="nodrag nowheel min-h-0 flex-1 overflow-y-auto px-3 py-2">
          {compactLanes.length === 0 ? (
            <div className="flex h-full items-center justify-center text-caption text-ink-faint">
              暂无带日期的事件
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="text-micro text-ink-faint">
                {worldlines.length > 1 ? '按世界线并行' : '单世界线 · 自动按参与角色分轨'}（点击圆点打开事件）
              </div>
              {compactLanes.map((lane) => (
                <div key={lane.id} className="flex items-center gap-2">
                  <div className="flex w-20 shrink-0 items-center gap-1.5 truncate text-micro text-ink-muted">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: lane.color }} />
                    <span className="truncate">{lane.label}</span>
                  </div>
                  <div className="relative h-6 flex-1">
                    <span
                      className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2"
                      style={{ background: lane.color, opacity: 0.45 }}
                    />
                    {lane.points.map((pt) => (
                      <button
                        key={`${lane.id}-${pt.id}`}
                        type="button"
                        title={`${pt.date} · ${pt.title}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          nodeData.onOpenEvent?.(pt.id)
                        }}
                        className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-paper transition-transform hover:scale-125"
                        style={{
                          left: `${Math.max(2, Math.min(98, pt.t * 100))}%`,
                          width: pt.isMajor ? 11 : 8,
                          height: pt.isMajor ? 11 : 8,
                          background: lane.color,
                        }}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
})
