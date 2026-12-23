'use client'

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { FLOAT_SHADOW } from '@/lib/ui-tokens'
import { parseYearFraction } from '../utils'
import type { TimelineEvent } from '../types'

interface TimelineMiniMapProps {
  scrollRef: RefObject<HTMLDivElement | null>
  canvasWidth: number
  events: readonly TimelineEvent[]
  minYear: number
  maxYear: number
}

const MAP_WIDTH = 168
const MAP_HEIGHT = 72

const formatYear = (year: number): string =>
  year >= 0 ? `${Math.round(year)}年` : `前${Math.abs(Math.round(year))}年`

/**
 * 时间线缩略轴：用事件密度做背景，矩形表示当前视口。
 * 点击 / 拖动矩形直接滚到对应年份，不改变缩放比例。
 */
export function TimelineMiniMap({
  scrollRef,
  canvasWidth,
  events,
  minYear,
  maxYear,
}: TimelineMiniMapProps) {
  const [viewport, setViewport] = useState({ left: 0, width: 0, total: 0 })
  const draggingRef = useRef(false)

  const readViewport = useCallback(() => {
    const scroller = scrollRef.current
    if (!scroller) return
    setViewport({
      left: scroller.scrollLeft,
      width: scroller.clientWidth,
      total: scroller.scrollWidth,
    })
  }, [scrollRef])

  useEffect(() => {
    readViewport()
    const scroller = scrollRef.current
    if (!scroller) return
    const observer = new ResizeObserver(readViewport)
    observer.observe(scroller)
    scroller.addEventListener('scroll', readViewport, { passive: true })
    return () => {
      observer.disconnect()
      scroller.removeEventListener('scroll', readViewport)
    }
  }, [readViewport, scrollRef])

  const span = Math.max(1, maxYear - minYear)
  const eventMarks = events
    .map((event) => parseYearFraction(event.time))
    .filter((year): year is number => year !== null)
    .map((year) => ((year - minYear) / span) * MAP_WIDTH)

  const total = viewport.total > 0 ? viewport.total : canvasWidth
  const viewportRatio = total > 0 ? viewport.width / total : 1
  const viewportWidth = Math.max(8, Math.min(MAP_WIDTH, viewportRatio * MAP_WIDTH))
  const maxScroll = Math.max(0, total - viewport.width)
  const viewportLeft =
    maxScroll > 0 ? (Math.min(maxScroll, viewport.left) / maxScroll) * (MAP_WIDTH - viewportWidth) : 0

  const scrollToPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const scroller = scrollRef.current
    if (!scroller) return
    const rect = event.currentTarget.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
    const targetWidth = Math.max(0, scroller.scrollWidth - scroller.clientWidth)
    scroller.scrollLeft = ratio * targetWidth
  }

  return (
    <div
      className={`absolute bottom-2 right-2 z-20 hidden overflow-hidden rounded-item border border-line bg-paper/95 backdrop-blur-sm md:block ${FLOAT_SHADOW}`}
      style={{ width: MAP_WIDTH, height: MAP_HEIGHT }}
      aria-label="时间线缩略图"
      data-timeline-minimap
      onPointerDown={(event) => {
        draggingRef.current = true
        event.currentTarget.setPointerCapture(event.pointerId)
        scrollToPointer(event)
      }}
      onPointerMove={(event) => {
        if (draggingRef.current) scrollToPointer(event)
      }}
      onPointerUp={(event) => {
        draggingRef.current = false
        event.currentTarget.releasePointerCapture(event.pointerId)
      }}
    >
      <div className="absolute inset-x-2 top-2 h-px bg-line" />
      <div className="absolute inset-x-2 bottom-2 h-px bg-line" />
      {eventMarks.map((left, index) => (
        <span
          key={`${left}-${index}`}
          className="absolute top-1/2 h-3 w-px -translate-y-1/2 bg-line-hover"
          style={{ left: 2 + left }}
        />
      ))}
      <div
        className="absolute top-2 bottom-2 rounded-control border border-ink-muted bg-ink/10"
        style={{ width: viewportWidth, left: 2 + viewportLeft }}
      />
      <span className="absolute bottom-0.5 left-2 text-micro text-ink-faint">{formatYear(minYear)}</span>
      <span className="absolute bottom-0.5 right-2 text-micro text-ink-faint">{formatYear(maxYear)}</span>
      <span className="absolute top-1 left-2 text-micro text-ink-faint">视口</span>
    </div>
  )
}