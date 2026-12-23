/**
 * 关系图边型（docs/关系图.md §2）—— **唯一源**。
 *
 * 三种线型是**展示偏好**，存应用设置（`settings.edgeStyle`），不落实体：
 * - `straight`（默认）：节点边缘直连，最接近 Graph Studio 的阅读感
 * - `orthogonal`：四向落点折线
 * - `curve`：从节点形状边缘发散的贝塞尔
 *
 * 几何在 `features/relations/components/floating-edge.ts`，画布与 PNG 导出共用。
 */
export type EdgeStyle = 'straight' | 'orthogonal' | 'curve'

export const EDGE_STYLE_OPTIONS: ReadonlyArray<{ value: EdgeStyle; label: string }> = [
  { value: 'straight', label: '直线' },
  { value: 'orthogonal', label: '正交' },
  { value: 'curve', label: '曲线' },
] as const

/** 收敛非法值（手改 localStorage / 旧版本数据）：不认识的一律回默认的直线 */
export function normalizeEdgeStyle(value: unknown): EdgeStyle {
  return value === 'curve' || value === 'orthogonal' ? value : 'straight'
}

/** 关系图线型 / 线宽：与画布边的样式语言保持一致 */
export type RelationLineStyle = 'solid' | 'dashed' | 'dotted'

export const RELATION_LINE_STYLE_OPTIONS: ReadonlyArray<{
  value: RelationLineStyle
  label: string
}> = [
  { value: 'solid', label: '实线' },
  { value: 'dashed', label: '虚线' },
  { value: 'dotted', label: '点线' },
] as const

export function normalizeRelationLineStyle(value: unknown): RelationLineStyle {
  return value === 'dashed' || value === 'dotted' ? value : 'solid'
}

export type RelationLineWidth = 1 | 2 | 3

export const RELATION_LINE_WIDTH_OPTIONS: ReadonlyArray<{
  value: RelationLineWidth
  label: string
}> = [
  { value: 1, label: '细' },
  { value: 2, label: '中' },
  { value: 3, label: '粗' },
] as const

export function normalizeRelationLineWidth(value: unknown): RelationLineWidth {
  return value === 1 || value === 3 ? value : 2
}

/** 线型 → SVG strokeDasharray（画布边与关系边共用同一套节奏） */
export function lineDashArray(style: RelationLineStyle): string | undefined {
  if (style === 'dashed') return '7 4'
  if (style === 'dotted') return '1 3'
  return undefined
}
