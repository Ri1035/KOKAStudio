'use client'

/**
 * 多线数轴：每条世界线一行，共享同一条年份轴。
 *
 * 这里只负责“画”：行的几何由 `worldline-layout.ts` 算好，事件点击 / 伪节点分发
 * 仍交给 `TimelineView` 的 `handleSelect`。多线模式下不允许拖拽 ——
 * 同一个事件可能出现在多行，拖任何一处都会改掉全局时间，容易误操作。
 */
import { useMemo, type MouseEvent as ReactMouseEvent } from 'react'
import { WORLDLINE_KIND_STYLE, worldlineKindMeta } from '@/features/worldlines/types'
import { LANE_HEIGHT } from '../constants'
import type { WorldlineRow } from '../worldline-layout'
import { buildWorldlineMergeLinks, WORLDLINE_LABEL_WIDTH } from '../worldline-layout'
import { StaticNode } from './EventNode'

interface WorldlineSwimlanesProps {
  rows: WorldlineRow[]
  totalWidth: number
  height: number
  yearRange: { rangeStart: number; totalYears: number }
  pxPerYear: number
  leftPadding: number
  selectedEventId: number | null
  focusedWorldlineId: string | null
  detail: boolean
  participantsByEvent: Map<number, string>
  onSelect: (id: number) => void
  onToggleFocus: (id: string) => void
  onContextMenu?: (event: ReactMouseEvent, eventId: number) => void
}

interface RowConnection {
  id: string
  d: string
  relation: string
  fromId: number
  toId: number
}

/** 行内关系线：两端都在这一行才画；跨行关系留给后续的编织视图 */
function rowConnections(row: WorldlineRow): RowConnection[] {
  const byId = new Map(row.items.map((item) => [item.event.id, item]))
  const seen = new Set<string>()
  const out: RowConnection[] = []
  // SVG 在行容器内部，y 要相对行顶，不能直接用画布绝对坐标
  const y = row.nodeTop - row.top + 16
  for (const item of row.items) {
    if (item.event.kind !== undefined) continue
    for (const relation of item.event.relations ?? []) {
      const target = byId.get(relation.targetId)
      if (!target || target.event.kind !== undefined || target.event.id === item.event.id) continue
      const pair =
        item.event.id < target.event.id
          ? `${item.event.id}-${target.event.id}`
          : `${target.event.id}-${item.event.id}`
      if (seen.has(pair)) continue
      seen.add(pair)
      const forward = target.x >= item.x
      const sx = forward ? item.x + Math.max(item.width, 24) : item.x
      const tx = forward ? target.x : target.x + Math.max(target.width, 24)
      out.push({
        id: pair,
        d: `M ${sx} ${y} H ${tx}`,
        relation: relation.relation,
        fromId: item.event.id,
        toId: target.event.id,
      })
    }
  }
  return out
}

export function WorldlineSwimlanes({
  rows,
  totalWidth,
  height,
  yearRange,
  pxPerYear,
  leftPadding,
  selectedEventId,
  focusedWorldlineId,
  detail,
  participantsByEvent,
  onSelect,
  onToggleFocus,
  onContextMenu,
}: WorldlineSwimlanesProps) {
  const rowsById = useMemo(() => new Map(rows.map((row) => [row.worldline.id, row])), [rows])

  /** 汇合连线：源行 → 目标行，箭头指向目标 */
  const mergeLinks = useMemo(
    () => buildWorldlineMergeLinks(rows, leftPadding),
    [rows, leftPadding],
  )

  /** 分支连线：父行岔出点 → 子行轴线；没有 forkEvent 时退回首个事件 / tStart / 左端 */
  const branches = useMemo(() => {
    const out: { id: string; d: string; color: string; fromX: number; fromY: number }[] = []
    for (const row of rows) {
      const line = row.worldline
      if (line.parentId === null) continue
      const parent = rowsById.get(line.parentId)
      if (!parent) continue
      let x = leftPadding
      if (line.forkEventId !== undefined) {
        for (const candidate of rows) {
          const hit = candidate.items.find((item) => item.event.id === line.forkEventId)
          if (hit) {
            x = hit.x
            break
          }
        }
      }
      if (x === leftPadding && row.items.length > 0) x = row.items[0].x
      if (x === leftPadding && line.tStart !== undefined) {
        x = leftPadding + (line.tStart - yearRange.rangeStart) * pxPerYear
      }
      x = Math.max(leftPadding, Math.min(x, totalWidth - 8))
      out.push({
        id: line.id,
        d: `M ${x} ${parent.lineY} V ${row.lineY}`,
        color: line.color,
        fromX: x,
        fromY: parent.lineY,
      })
    }
    return out
  }, [rows, rowsById, leftPadding, totalWidth, yearRange, pxPerYear])

  /**
   * 跨行关系线：同一条关系如果目标只在另一行，就画一条虚线穿过行间。
   * 行内关系仍由各行自己的 SVG 画；这里只补「跨世界线」的那部分。
   */
  const crossConnections = useMemo(() => {
    type Position = { rowId: string; x: number; width: number; y: number }
    const positions = new Map<number, Position[]>()
    for (const row of rows) {
      for (const item of row.items) {
        const list = positions.get(item.event.id)
        const position: Position = {
          rowId: row.worldline.id,
          x: item.x,
          width: item.width,
          y: row.nodeTop + item.lane * LANE_HEIGHT + 16,
        }
        if (list) list.push(position)
        else positions.set(item.event.id, [position])
      }
    }

    const out: RowConnection[] = []
    const seen = new Set<string>()
    for (const row of rows) {
      for (const item of row.items) {
        if (item.event.kind !== undefined) continue
        for (const relation of item.event.relations ?? []) {
          const targets = positions.get(relation.targetId)
          if (!targets || targets.length === 0) continue
          // 目标在这一行也有座位：行内线已经画了
          if (targets.some((target) => target.rowId === row.worldline.id)) continue
          const target = targets[0]
          const pair =
            item.event.id < relation.targetId
              ? `${item.event.id}-${relation.targetId}`
              : `${relation.targetId}-${item.event.id}`
          if (seen.has(pair)) continue
          seen.add(pair)
          const sy = row.nodeTop + item.lane * LANE_HEIGHT + 16
          const forward = target.x >= item.x
          const sx = forward ? item.x + Math.max(item.width, 24) : item.x
          const tx = forward ? target.x : target.x + Math.max(target.width, 24)
          const midX = (sx + tx) / 2
          out.push({
            id: `cross-${pair}`,
            d: `M ${sx} ${sy} H ${midX} V ${target.y} H ${tx}`,
            relation: relation.relation,
            fromId: item.event.id,
            toId: relation.targetId,
          })
        }
      }
    }
    return out
  }, [rows])

  return (
    <div className="absolute left-0 top-0" style={{ width: totalWidth, height }}>
      {/* 分支 / 跨行关系线在节点后面 */}
      <svg
        className="pointer-events-none absolute left-0 top-0"
        width={totalWidth}
        height={height}
        aria-hidden
      >
        {branches.map((branch) => (
          <g key={branch.id}>
            <path
              d={branch.d}
              fill="none"
              stroke={branch.color}
              strokeWidth={1.5}
              strokeDasharray="4 3"
              opacity={0.8}
            />
            <circle cx={branch.fromX} cy={branch.fromY} r={2.5} fill={branch.color} />
          </g>
        ))}
        {mergeLinks.map((link) => {
          const x = Math.max(leftPadding, Math.min(link.x, totalWidth - 8))
          const down = link.target.lineY > link.source.lineY
          const dimmed =
            focusedWorldlineId !== null &&
            focusedWorldlineId !== link.source.worldline.id &&
            focusedWorldlineId !== link.target.worldline.id
          return (
            <g key={`merge-${link.source.worldline.id}`} opacity={dimmed ? 0.35 : 0.9}>
              <title>{link.label}</title>
              <path
                d={`M ${x} ${link.source.lineY} V ${link.target.lineY}`}
                fill="none"
                stroke={link.color}
                strokeWidth={1.5}
                strokeDasharray="5 3"
              />
              <circle cx={x} cy={link.source.lineY} r={2.5} fill={link.color} />
              <path
                d={down
                  ? `M ${x} ${link.target.lineY} l -4 -8 h 8 z`
                  : `M ${x} ${link.target.lineY} l -4 8 h 8 z`}
                fill={link.color}
              />
            </g>
          )
        })}
        {crossConnections.map((connection) => {
          const selected =
            selectedEventId !== null &&
            (connection.fromId === selectedEventId || connection.toId === selectedEventId)
          return (
            <path
              key={connection.id}
              d={connection.d}
              fill="none"
              stroke={selected ? 'var(--color-ink)' : 'var(--color-line-hover)'}
              strokeWidth={1}
              strokeDasharray="3 3"
              opacity={selected ? 0.9 : 0.6}
            >
              <title>{connection.relation}</title>
            </path>
          )
        })}
      </svg>

      {rows.map((row) => {
        const line = row.worldline
        const style = WORLDLINE_KIND_STYLE[line.kind]
        const meta = worldlineKindMeta(line.kind)
        const dimmed = focusedWorldlineId !== null && focusedWorldlineId !== line.id
        const connections = rowConnections(row)
        return (
          <div
            key={line.id}
            className="absolute left-0"
            style={{
              top: row.top,
              width: totalWidth,
              height: row.height,
              opacity: dimmed ? 0.35 : 1,
              transition: 'opacity 160ms ease',
            }}
          >
            {style.tinted ? (
              <div
                className="pointer-events-none absolute inset-0"
                style={{ background: `color-mix(in srgb, ${line.color} 8%, transparent)` }}
              />
            ) : null}

            {/* 行轴线 + 方向箭头：逆流从右往左读 */}
            <svg
              className="pointer-events-none absolute left-0 top-0"
              width={totalWidth}
              height={row.height}
              aria-hidden
            >
              <line
                x1={leftPadding}
                x2={totalWidth}
                y1={row.lineY - row.top}
                y2={row.lineY - row.top}
                stroke={line.color}
                strokeWidth={style.lineWidth}
                strokeDasharray={style.dash}
              />
              {style.arrow === 'left' ? (
                <path
                  d={`M ${leftPadding + 2} ${row.lineY - row.top} l 9 -4 v 8 z`}
                  fill={line.color}
                />
              ) : (
                <path
                  d={`M ${totalWidth - 3} ${row.lineY - row.top} l -9 -4 v 8 z`}
                  fill={line.color}
                />
              )}
            </svg>

            {/* 行内关系线 */}
            {connections.length > 0 ? (
              <svg
                className="pointer-events-none absolute left-0 top-0"
                width={totalWidth}
                height={row.height}
                aria-hidden
              >
                {connections.map((connection) => {
                  const selected =
                    selectedEventId !== null &&
                    (connection.fromId === selectedEventId || connection.toId === selectedEventId)
                  return (
                    <path
                      key={connection.id}
                      d={connection.d}
                      fill="none"
                      stroke={selected ? 'var(--color-ink)' : 'var(--color-line-hover)'}
                      strokeWidth={1}
                    >
                      <title>{connection.relation}</title>
                    </path>
                  )
                })}
              </svg>
            ) : null}

            {/* sticky 行标签：横向滚动时留在视口左缘 */}
            <button
              type="button"
              onClick={() => onToggleFocus(line.id)}
              aria-pressed={focusedWorldlineId === line.id}
              title={`${meta.label}：${line.name}${line.direction === 'reverse' ? '（从右往左读）' : ''}${
                line.mergeIntoId
                  ? `；汇入 ${rowsById.get(line.mergeIntoId)?.worldline.name ?? '未知世界线'}`
                  : ''
              }`}
              className="sticky left-0 z-20 flex h-full flex-col justify-center gap-0.5 border-r border-line bg-paper/95 px-3 text-left backdrop-blur-sm"
              style={{ width: WORLDLINE_LABEL_WIDTH, height: row.height }}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ background: line.color }}
                  aria-hidden
                />
                <span className="truncate text-caption text-ink">{line.name}</span>
              </span>
              <span className="flex min-w-0 items-center gap-1 text-micro text-ink-faint">
                <span className="shrink-0">{meta.label}</span>
                {line.direction === 'reverse' ? <span aria-hidden>←</span> : null}
                {line.mergeIntoId ? (
                  <span className="truncate">
                    → {rowsById.get(line.mergeIntoId)?.worldline.name ?? '未知'}
                  </span>
                ) : null}
              </span>
            </button>

            {row.items.map((item) => {
              const nonMain = line.kind !== 'main'
              return (
                <StaticNode
                  key={`${line.id}-${item.event.id}`}
                  event={item.event}
                  x={item.x}
                  y={row.nodeTop - row.top + item.lane * LANE_HEIGHT}
                  width={item.width}
                  onSelect={onSelect}
                  detail={detail}
                  participants={participantsByEvent.get(item.event.id)}
                  selected={selectedEventId === item.event.id}
                  worldlineColor={nonMain ? line.color : undefined}
                  worldlineLabel={nonMain ? line.name : undefined}
                  onContextMenu={onContextMenu}
                />
              )
            })}
          </div>
        )
      })}
    </div>
  )
}
