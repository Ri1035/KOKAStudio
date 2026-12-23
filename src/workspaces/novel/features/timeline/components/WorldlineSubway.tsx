'use client'

/**
 * 地铁图视图（T3-2）：每条世界线一条轨道，事件是站点。
 *
 * 与多线数轴共用同一份 `WorldlineRow` 几何（x 已由年份比例尺算好），
 * 但行高固定、忽略 lane：地铁图读的是「哪条线经过哪些站」，不是防重叠。
 * 同一事件出现在多条线时画换乘竖线；站名按行内最小间距显示，
 * 同一事件只标一次，密集区靠悬停 / 聚焦读取完整标题。
 */
import { useMemo, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { WORLDLINE_KIND_STYLE, worldlineKindMeta } from '@/features/worldlines/types'
import type { SubwayStation, WorldlineRow } from '../worldline-layout'
import {
  buildSubwayGeometry,
  buildWorldlineMergeLinks,
  SUBWAY_ROW_HEIGHT,
  SUBWAY_TRACK_OFFSET,
  WORLDLINE_LABEL_WIDTH,
} from '../worldline-layout'

interface WorldlineSubwayProps {
  rows: WorldlineRow[]
  totalWidth: number
  top: number
  yearRange: { rangeStart: number; totalYears: number }
  pxPerYear: number
  leftPadding: number
  selectedEventId: number | null
  focusedWorldlineId: string | null
  onSelect: (id: number) => void
  onToggleFocus: (id: string) => void
  onContextMenu?: (event: ReactMouseEvent, eventId: number) => void
}

/** 轨道 y：页面与导出共用固定行高，但只有页面需要「行内绝对 y」 */
function trackYOf(index: number): number {
  return index * SUBWAY_ROW_HEIGHT + SUBWAY_TRACK_OFFSET
}

export function WorldlineSubway({
  rows,
  totalWidth,
  top,
  yearRange,
  pxPerYear,
  leftPadding,
  selectedEventId,
  focusedWorldlineId,
  onSelect,
  onToggleFocus,
  onContextMenu,
}: WorldlineSubwayProps) {
  const height = Math.max(SUBWAY_ROW_HEIGHT, rows.length * SUBWAY_ROW_HEIGHT + 8)
  /** 站名密集时靠悬停 / 聚焦读出完整标题与时间 */
  const [hovered, setHovered] = useState<SubwayStation | null>(null)

  /** 站距 / 站名 / 换乘算法在 `worldline-layout`，与 PNG 导出共用 */
  const geometry = useMemo(
    () => buildSubwayGeometry(rows, totalWidth, leftPadding),
    [rows, totalWidth, leftPadding],
  )

  const rowById = useMemo(() => new Map(rows.map((row, index) => [row.worldline.id, { row, index }])), [rows])

  /** 汇合连线：源轨道 → 目标轨道，箭头指向目标 */
  const mergeLinks = useMemo(
    () => buildWorldlineMergeLinks(rows, leftPadding),
    [rows, leftPadding],
  )

  const branches = useMemo(() => {
    const out: { id: string; d: string; color: string; fromX: number; fromY: number }[] = []
    for (const [rowIndex, row] of rows.entries()) {
      const line = row.worldline
      if (line.parentId === null) continue
      const parent = rowById.get(line.parentId)
      if (!parent) continue
      let x = leftPadding
      if (line.forkEventId !== undefined) {
        const forkX = geometry.stationX.get(line.forkEventId)
        if (forkX !== undefined) {
          x = forkX
        } else {
          for (const candidate of rows) {
            const hit = candidate.items.find((item) => item.event.id === line.forkEventId)
            if (hit) {
              x = hit.x
              break
            }
          }
        }
      }
      if (x === leftPadding && row.items.length > 0) {
        x = geometry.stationX.get(row.items[0].event.id) ?? row.items[0].x
      }
      if (x === leftPadding && line.tStart !== undefined) {
        x = leftPadding + (line.tStart - yearRange.rangeStart) * pxPerYear
      }
      x = Math.max(leftPadding, Math.min(x, totalWidth - 8))
      out.push({
        id: line.id,
        d: `M ${x} ${trackYOf(parent.index)} V ${trackYOf(rowIndex)}`,
        color: line.color,
        fromX: x,
        fromY: trackYOf(parent.index),
      })
    }
    return out
  }, [rows, rowById, geometry, leftPadding, totalWidth, yearRange, pxPerYear])

  return (
    <div className="absolute left-0" style={{ top, width: totalWidth, height }}>
      <svg className="pointer-events-none absolute left-0 top-0" width={totalWidth} height={height} aria-hidden>
        {/* 分支 */}
        {branches.map((branch) => (
          <g key={branch.id}>
            <path
              d={branch.d}
              fill="none"
              stroke={branch.color}
              strokeWidth={2}
              strokeDasharray="5 4"
              opacity={0.8}
            />
            <circle cx={branch.fromX} cy={branch.fromY} r={3} fill={branch.color} />
          </g>
        ))}

        {/* 汇合：源轨道在汇合事件处指向目标轨道 */}
        {mergeLinks.map((link) => {
          const source = rowById.get(link.source.worldline.id)
          const target = rowById.get(link.target.worldline.id)
          if (!source || !target) return null
          const x = Math.max(leftPadding, Math.min(link.x, totalWidth - 8))
          const fromY = trackYOf(source.index)
          const toY = trackYOf(target.index)
          const down = toY > fromY
          const dimmed =
            focusedWorldlineId !== null &&
            focusedWorldlineId !== link.source.worldline.id &&
            focusedWorldlineId !== link.target.worldline.id
          return (
            <g key={`merge-${link.source.worldline.id}`} opacity={dimmed ? 0.35 : 0.9}>
              <title>{link.label}</title>
              <path
                d={`M ${x} ${fromY} V ${toY}`}
                fill="none"
                stroke={link.color}
                strokeWidth={2}
                strokeDasharray="5 3"
              />
              <circle cx={x} cy={fromY} r={3} fill={link.color} />
              <path
                d={down ? `M ${x} ${toY} l -4 -8 h 8 z` : `M ${x} ${toY} l -4 8 h 8 z`}
                fill={link.color}
              />
            </g>
          )
        })}

        {/* 换乘竖线在轨道后面 */}
        {geometry.transfers.map((list) => {
          const x = list[0].x
          const ys = list.map((station) => trackYOf(station.rowIndex))
          const minY = Math.min(...ys)
          const maxY = Math.max(...ys)
          const selected = selectedEventId === list[0].eventId
          return (
            <line
              key={`transfer-${list[0].eventId}`}
              x1={x}
              x2={x}
              y1={minY}
              y2={maxY}
              stroke={selected ? 'var(--color-ink)' : 'var(--color-ink-muted)'}
              strokeWidth={selected ? 4 : 3}
              opacity={0.35}
            />
          )
        })}

        {/* 轨道 */}
        {rows.map((row, index) => {
          const line = row.worldline
          const style = WORLDLINE_KIND_STYLE[line.kind]
          const y = trackYOf(index)
          const dimmed = focusedWorldlineId !== null && focusedWorldlineId !== line.id
          return (
            <g key={`track-${line.id}`} opacity={dimmed ? 0.3 : 1}>
              <line
                x1={leftPadding}
                x2={totalWidth}
                y1={y}
                y2={y}
                stroke={line.color}
                strokeWidth={4}
                strokeDasharray={style.dash}
                strokeLinecap="round"
              />
              {style.arrow === 'left' ? (
                <path d={`M ${leftPadding + 2} ${y} l 10 -5 v 10 z`} fill={line.color} />
              ) : (
                <path d={`M ${totalWidth - 3} ${y} l -10 -5 v 10 z`} fill={line.color} />
              )}
            </g>
          )
        })}
      </svg>

      {/* 行标签：每行一个绝对定位包裹层，按钮自身 sticky 在视口左缘 */}
      {rows.map((row, index) => {
        const line = row.worldline
        const meta = worldlineKindMeta(line.kind)
        const dimmed = focusedWorldlineId !== null && focusedWorldlineId !== line.id
        return (
          <div
            key={`label-row-${line.id}`}
            className="pointer-events-none absolute left-0"
            style={{ top: index * SUBWAY_ROW_HEIGHT, width: totalWidth, height: SUBWAY_ROW_HEIGHT }}
          >
            <button
              type="button"
              onClick={() => onToggleFocus(line.id)}
              aria-pressed={focusedWorldlineId === line.id}
              title={`${meta.label}：${line.name}${line.direction === 'reverse' ? '（从右往左读）' : ''}${
                line.mergeIntoId
                  ? `；汇入 ${rowById.get(line.mergeIntoId)?.row.worldline.name ?? '未知世界线'}`
                  : ''
              }`}
              className="pointer-events-auto sticky left-0 z-20 flex flex-col justify-center gap-0.5 border-r border-line bg-paper/95 px-3 text-left backdrop-blur-sm"
              style={{ width: WORLDLINE_LABEL_WIDTH, height: SUBWAY_ROW_HEIGHT, opacity: dimmed ? 0.5 : 1 }}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: line.color }} aria-hidden />
                <span className="truncate text-caption text-ink">{line.name}</span>
              </span>
              <span className="flex min-w-0 items-center gap-1 text-micro text-ink-faint">
                <span className="shrink-0">{meta.label}</span>
                {line.direction === 'reverse' ? <span aria-hidden>←</span> : null}
                {line.mergeIntoId ? (
                  <span className="truncate">
                    → {rowById.get(line.mergeIntoId)?.row.worldline.name ?? '未知'}
                  </span>
                ) : null}
              </span>
            </button>
          </div>
        )
      })}

      {/* 站点：单独 SVG，确保点击与文字可正常渲染 */}
      <svg className="absolute left-0 top-0" width={totalWidth} height={height}>
        {geometry.stations.map((station) => {
          const row = rows[station.rowIndex]
          const dimmed = focusedWorldlineId !== null && focusedWorldlineId !== row.worldline.id
          const selected = selectedEventId === station.eventId
          const labelY = trackYOf(station.rowIndex) + (station.rowIndex % 2 === 0 ? -14 : 24)
          return (
            <g
              key={`station-${row.worldline.id}-${station.eventId}`}
              opacity={dimmed ? 0.3 : 1}
              style={{ cursor: 'pointer' }}
              role="button"
              tabIndex={0}
              aria-label={`${station.title} ${station.time}`}
              onClick={() => onSelect(station.eventId)}
              onContextMenu={(event) => {
                if (!onContextMenu) return
                event.preventDefault()
                event.stopPropagation()
                onContextMenu(event, station.eventId)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelect(station.eventId)
                }
              }}
              onMouseEnter={() => setHovered(station)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(station)}
              onBlur={() => setHovered(null)}
            >
              <circle
                cx={station.x}
                cy={trackYOf(station.rowIndex)}
                r={selected ? 9 : 6}
                fill="var(--color-paper)"
                stroke={selected ? 'var(--color-ink)' : row.worldline.color}
                strokeWidth={selected ? 3 : 2.5}
              />
              {station.showLabel ? (
                <text
                  x={station.x}
                  y={labelY}
                  textAnchor="middle"
                  fontSize={11}
                  fill="var(--color-ink)"
                  fontWeight={selected ? 600 : 400}
                  style={{ userSelect: 'none' }}
                >
                  {station.title.length > 12 ? `${station.title.slice(0, 12)}…` : station.title}
                </text>
              ) : null}
            </g>
          )
        })}
      </svg>

      {/* 悬停 / 聚焦站点的完整站名与时间 */}
      {hovered ? (
        <div
          className="pointer-events-none absolute z-20 whitespace-nowrap rounded-item border border-line bg-paper px-1.5 py-0.5 text-micro text-ink-muted"
          style={{
            left: hovered.x,
            top: trackYOf(hovered.rowIndex) - 12,
            transform: 'translate(-50%, -100%)',
          }}
        >
          {hovered.title}
          {hovered.time ? ` · ${hovered.time}` : ''}
        </div>
      ) : null}
    </div>
  )
}
