/** 关系图布局模式（展示偏好，存应用设置）。 */
export type RelationLayoutMode = 'force' | 'circular' | 'radial' | 'tree'

export const RELATION_LAYOUT_OPTIONS: ReadonlyArray<{
  value: RelationLayoutMode
  label: string
  short: string
}> = [
  { value: 'force', label: '力导向', short: '力' },
  { value: 'circular', label: '环形', short: '环' },
  { value: 'radial', label: '径向', short: '径' },
  { value: 'tree', label: '树形', short: '树' },
] as const

export function normalizeRelationLayout(value: unknown): RelationLayoutMode {
  return value === 'circular' || value === 'radial' || value === 'tree' ? value : 'force'
}
