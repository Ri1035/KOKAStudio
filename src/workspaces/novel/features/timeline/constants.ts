/**
 * 时间线画布几何常量。
 * 单独成文件：布局计算（hooks/组件）与渲染都依赖这些数值，集中一处便于调整比例。
 */

export const LEFT_PADDING = 64
export const RIGHT_PADDING = 64
export const TOP_AXIS_Y = 40
export const LANE_HEIGHT = 48
export const YEAR_TICK_HEIGHT = 8
export const MAX_LANES = 24
export const DEFAULT_PX_PER_YEAR = 120
export const MIN_PX_PER_YEAR = 12
export const MAX_PX_PER_YEAR = 200_000
/** 横向画布硬上限：防止 1000 年 × 高倍缩放把 SVG/滚动区拉成几十万像素 */
export const MAX_TIMELINE_WIDTH = 1_200_000
/** 最大缩放比：周档在百年作品上也需要约 800×，不能停在 100× */
export const MAX_ZOOM_RATIO = 1_000
export const ZOOM_SNAP_STEP = 10
export const minBarWidth = 80
/** 单点事件卡片的碰撞宽度：卡片实际按内容撑开，不能按 8px 的“时间点宽度”排 lane。 */
export const EVENT_CARD_MIN_WIDTH = 144


