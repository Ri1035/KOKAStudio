import { useEffect, useMemo, useRef, useState } from 'react'
import { buildRadialLayout } from '../radial-layout'
import type { TimelineEvent } from '../types'
import type { Worldline } from '@/features/worldlines/types'

interface RadialTimelineViewProps {
  events: readonly TimelineEvent[]
  worldlines: readonly Worldline[]
  selectedEventId: number | null
  onSelect: (eventId: number) => void
  onOpenEvent?: (eventId: number) => void
}

function splitTitle(title: string, maxPerLine: number): string[] {
  const chars = Array.from(title)
  if (chars.length <= maxPerLine) return [title]
  return [`${chars.slice(0, maxPerLine).join('')}…`, chars.slice(maxPerLine, maxPerLine * 2).join('')]
}

/**
 * 径向时间轮：角度是时间，半径是世界线层级。
 *
 * 独立于横向滚动轴渲染；不接管拖拽、缩放和关系线。点击事件在中心显示标题与日期。
 */
export function RadialTimelineView({
  events,
  worldlines,
  selectedEventId,
  onSelect,
  onOpenEvent,
}: RadialTimelineViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [side, setSide] = useState(720)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const measure = () => {
      const rect = el.getBoundingClientRect()
      const next = Math.floor(Math.min(rect.width - 32, rect.height - 32))
      if (next >= 240) setSide((current) => (Math.abs(next - current) > 1 ? next : current))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const layout = useMemo(
    () => buildRadialLayout({ events, worldlines, width: side, height: side }),
    [events, worldlines, side],
  )
  const selected = layout.items.find((item) => item.event.id === selectedEventId)
  const centerRadius = Math.max(46, layout.innerRadius * 0.62)
  const labelAngle = Math.PI * 0.75
  const titleLines = selected !== undefined ? splitTitle(selected.event.title, 9) : []

  if (layout.items.length === 0) {
    return (
      <div ref={containerRef} className="flex min-h-0 flex-1 items-center justify-center">
        <p className="text-body leading-5 text-ink-muted">暂无带年份的事件</p>
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4"
      data-radial-view
    >
      <div className="relative" style={{ width: side, height: side }}>
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="h-full w-full"
          role="img"
          aria-label={`径向时间线，${layout.yearStart} 至 ${layout.yearEnd} 年，共 ${layout.items.length} 个事件`}
        >
          <circle
            cx={layout.centerX}
            cy={layout.centerY}
            r={layout.outerRadius + 44}
            fill="var(--color-paper)"
            stroke="var(--color-line)"
            strokeWidth={1}
          />

          {layout.ticks.map((tick) => (
            <g key={tick.year}>
              <line
                x1={tick.x}
                y1={tick.y}
                x2={layout.centerX + Math.cos(tick.angle) * (layout.outerRadius + 16)}
                y2={layout.centerY + Math.sin(tick.angle) * (layout.outerRadius + 16)}
                stroke="var(--color-line)"
                strokeWidth={1}
              />
              <text
                x={tick.labelX}
                y={tick.labelY}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="var(--color-ink-faint)"
                fontSize={11}
              >
                {tick.year}
              </text>
            </g>
          ))}

          {layout.rings.map((ring) => {
            const labelX = layout.centerX + Math.cos(labelAngle) * ring.radius
            const labelY = layout.centerY + Math.sin(labelAngle) * ring.radius
            return (
              <g key={ring.worldline.id}>
                <circle
                  cx={layout.centerX}
                  cy={layout.centerY}
                  r={ring.radius}
                  fill="none"
                  stroke={ring.worldline.color}
                  strokeWidth={1}
                  strokeDasharray={ring.index === 0 ? undefined : '3 5'}
                  opacity={ring.index === 0 ? 0.9 : 0.55}
                />
                <circle cx={labelX} cy={labelY} r={2.5} fill={ring.worldline.color} />
                <text
                  x={labelX - 7}
                  y={labelY}
                  textAnchor="end"
                  dominantBaseline="middle"
                  fill="var(--color-ink-muted)"
                  fontSize={11}
                >
                  {ring.worldline.name}
                </text>
              </g>
            )
          })}

          <circle
            cx={layout.centerX}
            cy={layout.centerY}
            r={centerRadius}
            fill="var(--color-paper)"
            stroke="var(--color-line)"
            strokeWidth={1}
          />
          {selected !== undefined ? (
            <>
              <text
                x={layout.centerX}
                y={layout.centerY - (titleLines.length > 1 ? 12 : 6)}
                textAnchor="middle"
                fill="var(--color-ink)"
                fontSize={16}
                fontWeight={600}
              >
                {titleLines.map((line, index) => (
                  <tspan key={line} x={layout.centerX} dy={index === 0 ? 0 : 19}>
                    {line}
                  </tspan>
                ))}
              </text>
              <text
                x={layout.centerX}
                y={layout.centerY + 17}
                textAnchor="middle"
                fill="var(--color-ink-faint)"
                fontSize={11}
              >
                {selected.event.time}
              </text>
            </>
          ) : (
            <>
              <text
                x={layout.centerX}
                y={layout.centerY - 6}
                textAnchor="middle"
                fill="var(--color-ink)"
                fontSize={18}
                fontWeight={600}
              >
                {layout.yearStart}–{layout.yearEnd}
              </text>
              <text
                x={layout.centerX}
                y={layout.centerY + 16}
                textAnchor="middle"
                fill="var(--color-ink-faint)"
                fontSize={11}
              >
                径向时间轮 · {layout.items.length} 个事件
              </text>
            </>
          )}

          {layout.items.map((item) => {
            const active = item.event.id === selectedEventId
            const radius = item.isMajor ? 6 : 4
            return (
              <g key={item.event.id}>
                {active ? (
                  <circle
                    cx={item.x}
                    cy={item.y}
                    r={radius + 4}
                    fill="none"
                    stroke="var(--color-ink)"
                    strokeWidth={1.5}
                  />
                ) : null}
                <circle
                  cx={item.x}
                  cy={item.y}
                  r={radius}
                  fill={item.color}
                  stroke="var(--color-paper)"
                  strokeWidth={1.5}
                  role="button"
                  tabIndex={0}
                  aria-label={`${item.event.title}，${item.event.time}`}
                  className="cursor-pointer transition-opacity hover:opacity-70 focus:outline-none"
                  onClick={() => onSelect(item.event.id)}
                  onDoubleClick={() => onOpenEvent?.(item.event.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      onSelect(item.event.id)
                    }
                  }}
                >
                  <title>{`${item.event.title} · ${item.event.time}`}</title>
                </circle>
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}
