'use client'

import { memo } from 'react'
import {
  BaseEdge,
  EdgeLabelRenderer,
  Position,
  getSmoothStepPath,
  useStore,
  type EdgeProps,
} from '@xyflow/react'
import { EDGE_KINDS, type CanvasEdgeArrow, type CanvasFlowEdge } from '../types'
import { fanOffset, laneBezierPath, laneOffset, shiftAlongSide } from '../edge-lane'
import { CANVAS_LINE_FALLBACK } from '../line-colors'

/**
 * 画布连线：端口扇出 + 线型 / 线宽 / 箭头 / 走线 + 颜色覆盖。
 *
 * 之前所有边都从同一个 handle 点出发，靠近节点时收成一束；这里按
 * 「同节点同 handle」的序号把端点沿节点边界错开，再叠上同对节点的
 * 车道偏移。样式全部来自边数据，刷新后保留。
 */
export const CanvasEdge = memo(function CanvasEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps<CanvasFlowEdge>) {
  // 端口扇出：同源同 handle / 同目标同 handle 的序号与总数
  const portKey = useStore((state) => {
    const edge = state.edges.find((item) => item.id === id)
    const sourceHandle = edge?.sourceHandle ?? null
    const targetHandle = edge?.targetHandle ?? null
    let sourceIndex = -1
    let sourceCount = 0
    let targetIndex = -1
    let targetCount = 0
    for (const item of state.edges) {
      if (item.source === source && (item.sourceHandle ?? null) === sourceHandle) {
        if (item.id === id) sourceIndex = sourceCount
        sourceCount += 1
      }
      if (item.target === target && (item.targetHandle ?? null) === targetHandle) {
        if (item.id === id) targetIndex = targetCount
        targetCount += 1
      }
    }
    return `${sourceIndex}:${sourceCount}:${targetIndex}:${targetCount}`
  })
  const [sourceIndex, sourceCount, targetIndex, targetCount] = portKey.split(':').map(Number)
  const sourceFan = fanOffset(sourceIndex < 0 ? 0 : sourceIndex, sourceCount)
  const targetFan = fanOffset(targetIndex < 0 ? 0 : targetIndex, targetCount)

  // 同源同目标的重复线：中间弯开，标签也跟着分开
  const laneKey = useStore((state) => {
    let index = -1
    let count = 0
    for (const edge of state.edges) {
      if (edge.source !== source || edge.target !== target) continue
      if (edge.id === id) index = count
      count += 1
    }
    return `${index}:${count}`
  })
  const [laneIndex, laneCount] = laneKey.split(':').map(Number)
  const lane = laneOffset(laneIndex < 0 ? 0 : laneIndex, laneCount)

  const kind = data?.kind ?? 'reference'
  const isTimeline = kind === 'timeline'
  const routing = data?.routing ?? 'curve'
  const sourceSide = sourcePosition ?? Position.Bottom
  const targetSide = targetPosition ?? Position.Top
  const [startX, startY] = shiftAlongSide(sourceX, sourceY, sourceSide, sourceFan)
  const [endX, endY] = shiftAlongSide(targetX, targetY, targetSide, targetFan)

  let path = ''
  let labelX = (startX + endX) / 2
  let labelY = (startY + endY) / 2
  if (routing === 'straight') {
    path = `M${startX},${startY} L${endX},${endY}`
  } else if (routing === 'orthogonal') {
    const [stepPath, stepLabelX, stepLabelY] = getSmoothStepPath({
      sourceX: startX,
      sourceY: startY,
      sourcePosition: sourceSide,
      targetX: endX,
      targetY: endY,
      targetPosition: targetSide,
      borderRadius: 12,
    })
    path = stepPath
    labelX = stepLabelX
    labelY = stepLabelY
  } else {
    // 曲线：端点只做扇出，弯度用 lane 分离
    const [curvePath, curveLabelX, curveLabelY] = laneBezierPath({
      sourceX,
      sourceY,
      sourcePosition: sourceSide,
      targetX,
      targetY,
      targetPosition: targetSide,
      offset: lane,
      sourceOffset: sourceFan,
      targetOffset: targetFan,
    })
    path = curvePath
    labelX = curveLabelX
    labelY = curveLabelY
  }

  const color = data?.color?.trim() || EDGE_KINDS.find((item) => item.value === kind)?.color || CANVAS_LINE_FALLBACK
  const lineStyle = data?.lineStyle ?? (isTimeline ? 'dashed' : 'solid')
  const dash =
    lineStyle === 'dashed' ? '7 4' : lineStyle === 'dotted' ? '1 3' : undefined
  const width = Math.min(3, Math.max(1, data?.width ?? (isTimeline ? 2 : 1.5)))
  const arrow: CanvasEdgeArrow = data?.arrow ?? (isTimeline ? 'none' : 'forward')
  const arrowStart = arrow === 'reverse' || arrow === 'both'
  const arrowEnd = arrow === 'forward' || arrow === 'both'
  const startMarker = `canvas-arrow-start-${id}`
  const endMarker = `canvas-arrow-end-${id}`
  const label = data?.label
  const dimmed = data?.dimmed === true

  return (
    <>
      {arrowStart || arrowEnd ? (
        <defs>
          {arrowStart ? (
            <marker
              id={startMarker}
              viewBox="0 0 10 10"
              refX="1"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto"
            >
              <path d="M 10 0 L 0 5 L 10 10 z" fill={color} />
            </marker>
          ) : null}
          {arrowEnd ? (
            <marker
              id={endMarker}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill={color} />
            </marker>
          ) : null}
        </defs>
      ) : null}
      <BaseEdge
        id={id}
        path={path}
        style={{
          stroke: color,
          strokeWidth: selected ? width + 1 : width,
          strokeDasharray: dash,
          opacity: dimmed ? 0.12 : kind === 'reference' ? 0.9 : 1,
        }}
        markerStart={arrowStart ? `url(#${startMarker})` : undefined}
        markerEnd={arrowEnd ? `url(#${endMarker})` : undefined}
        interactionWidth={18}
      />
      {label ? (
        <EdgeLabelRenderer>
          <div
            className={`nodrag nopan pointer-events-none absolute flex items-center gap-1 rounded-item border bg-paper px-1 text-micro text-ink ${
              selected ? 'border-ink' : 'border-line'
            } ${dimmed ? 'opacity-30' : ''}`}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} />
            <span className="max-w-40 truncate">{label}</span>
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  )
})
