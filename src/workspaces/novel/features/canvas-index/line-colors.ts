/**
 * 画布线色卡。
 *
 * 用户给的 7 色（彩虹色卡）+ 一根墨线；自定义色走 `ColorField`，
 * 不在这里另开一套。颜色值可以直接写进画布板，跨主题不变。
 */
export interface CanvasLineColor {
  name: string
  value: string
}

export const CANVAS_LINE_COLORS: readonly CanvasLineColor[] = [
  { name: '绯红', value: '#E73649' },
  { name: '落日橙', value: '#EE7D09' },
  { name: '琥珀黄', value: '#F8BD00' },
  { name: '青柠', value: '#96C535' },
  { name: '青碧', value: '#00A496' },
  { name: '湖蓝', value: '#0091D8' },
  { name: '桃粉', value: '#D45F9D' },
  { name: '墨线', value: 'var(--oc-line-hover)' },
] as const

/** 没有显式颜色时的兜底：先看类型色，再看中性线色 */
export const CANVAS_LINE_FALLBACK = 'var(--oc-line-hover)'
