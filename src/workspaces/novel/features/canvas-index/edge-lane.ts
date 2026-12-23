/**
 * 画布连线的车道偏移。
 *
 * 同一对节点允许重复连线（用户明确要求「可以重复」），但两条完全重合的
 * 贝塞尔曲线既看不出来也点不中，所以在**控制点**上做垂直偏移：
 * 端点仍落在原来的连接点上，弯曲部分分开，标签也跟着错开。
 *
 * 这里保持纯函数，方便单测；React Flow 的 `getBezierPath` 只负责无偏移的基线。
 */

export type LanePosition = 'left' | 'right' | 'top' | 'bottom' | string

const CURVATURE = 0.25
/** 相邻车道的间距（px）。太小会互相盖住命中区，太大在画布上像散开的扇形 */
export const LANE_SPACING = 32

function controlOffset(distance: number, curvature = CURVATURE): number {
  if (distance >= 0) return 0.5 * distance
  return curvature * 25 * Math.sqrt(-distance)
}

function controlWithCurvature(
  pos: LanePosition,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): [number, number] {
  switch (pos) {
    case 'left':
      return [x1 - controlOffset(x1 - x2), y1]
    case 'right':
      return [x1 + controlOffset(x2 - x1), y1]
    case 'top':
      return [x1, y1 - controlOffset(y1 - y2)]
    case 'bottom':
      return [x1, y1 + controlOffset(y2 - y1)]
    default:
      return [x1, y1]
  }
}

/** 第 index 条（共 count 条）相对中线的偏移；单条时为 0 */
export function laneOffset(index: number, count: number, spacing = LANE_SPACING): number {
  if (count <= 1) return 0
  return (index - (count - 1) / 2) * spacing
}

/**
 * 端口扇出：同一个 handle 上的多条边在节点侧边方向错开。
 *
 * 与 `laneOffset` 的区别：那是「同源同目标」的重复线在中间弯开，端点仍收束；
 * 这里是**端点本身**沿节点边界错开，解决节点附近所有线扎成一束的问题。
 * 条数越多间距越小，总跨度不超过 `maxSpan`。
 */
export function fanOffset(
  index: number,
  count: number,
  maxSpan = 64,
  maxSpacing = 10,
): number {
  if (count <= 1) return 0
  const spacing = Math.min(maxSpacing, maxSpan / (count - 1))
  return (index - (count - 1) / 2) * spacing
}

/** 端点沿所在边平移：左右侧偏移 y，上下侧偏移 x */
export function shiftAlongSide(
  x: number,
  y: number,
  position: LanePosition,
  offset: number,
): [number, number] {
  if (offset === 0) return [x, y]
  if (position === 'left' || position === 'right') return [x, y + offset]
  return [x + offset, y]
}

export interface LaneBezierInput {
  sourceX: number
  sourceY: number
  sourcePosition?: LanePosition
  targetX: number
  targetY: number
  targetPosition?: LanePosition
  /** 垂直偏移量（px）；0 时与 React Flow 的默认贝塞尔一致 */
  offset?: number
  /** 起点沿节点侧边的错位（端口扇出） */
  sourceOffset?: number
  /** 终点沿节点侧边的错位（端口扇出） */
  targetOffset?: number
}

/** 返回 [path, labelX, labelY]；标签取三次贝塞尔 t=0.5 的点 */
export function laneBezierPath({
  sourceX,
  sourceY,
  sourcePosition = 'bottom',
  targetX,
  targetY,
  targetPosition = 'top',
  offset = 0,
  sourceOffset = 0,
  targetOffset = 0,
}: LaneBezierInput): [string, number, number] {
  const [startX, startY] = shiftAlongSide(sourceX, sourceY, sourcePosition, sourceOffset)
  const [endX, endY] = shiftAlongSide(targetX, targetY, targetPosition, targetOffset)
  const [baseSourceX, baseSourceY] = controlWithCurvature(
    sourcePosition,
    startX,
    startY,
    endX,
    endY,
  )
  const [baseTargetX, baseTargetY] = controlWithCurvature(
    targetPosition,
    endX,
    endY,
    startX,
    startY,
  )

  // 法线方向：连线整体方向的垂直方向；起终点重合时退化为竖直偏移
  const dx = endX - startX
  const dy = endY - startY
  const length = Math.hypot(dx, dy) || 1
  const nx = -dy / length
  const ny = dx / length

  const sourceControlX = baseSourceX + nx * offset
  const sourceControlY = baseSourceY + ny * offset
  const targetControlX = baseTargetX + nx * offset
  const targetControlY = baseTargetY + ny * offset

  const labelX =
    startX * 0.125 + sourceControlX * 0.375 + targetControlX * 0.375 + endX * 0.125
  const labelY =
    startY * 0.125 + sourceControlY * 0.375 + targetControlY * 0.375 + endY * 0.125

  return [
    `M${startX},${startY} C${sourceControlX},${sourceControlY} ${targetControlX},${targetControlY} ${endX},${endY}`,
    labelX,
    labelY,
  ]
}
