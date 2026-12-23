/**
 * 画布焦点：选中节点 + 直接邻接节点保持可见，其余淡化。
 *
 * 纯函数，不碰 ReactFlow state；显示层克隆不能进入 setNodes / 持久化。
 */

export interface CanvasFocusEdge {
  source: string
  target: string
}

export function canvasFocusIds(
  selectedIds: ReadonlySet<string>,
  edges: readonly CanvasFocusEdge[],
): ReadonlySet<string> | null {
  if (selectedIds.size === 0) return null
  const visible = new Set(selectedIds)
  for (const edge of edges) {
    if (selectedIds.has(edge.source)) visible.add(edge.target)
    if (selectedIds.has(edge.target)) visible.add(edge.source)
  }
  return visible
}