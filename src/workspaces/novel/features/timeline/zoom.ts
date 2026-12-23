import { MAX_ZOOM_RATIO } from './constants'

/** 滑杆的百分比刻度；10% = 0.1×，100% = 1×，100000% = 1000×。 */
export const MIN_ZOOM_PERCENT = 10
export const MAX_ZOOM_PERCENT = MAX_ZOOM_RATIO * 100

export type TimelineZoomPreset = 'work' | 'year' | 'month' | 'week' | 'day'

export function zoomPercentToRatio(percent: number, minRatio = 0.1): number {
  const ratio = Number.isFinite(percent) ? percent / 100 : 1
  return Math.min(MAX_ZOOM_RATIO, Math.max(minRatio, ratio))
}

export function zoomRatioToPercent(ratio: number): number {
  if (!Number.isFinite(ratio)) return 100
  return Math.round(Math.min(MAX_ZOOM_RATIO, Math.max(0, ratio)) * 100)
}

export function clampZoomPercent(percent: number, minPercent = MIN_ZOOM_PERCENT): number {
  if (!Number.isFinite(percent)) return Math.max(minPercent, 100)
  return Math.min(MAX_ZOOM_PERCENT, Math.max(minPercent, Math.round(percent)))
}

/**
 * “作品 / 年 / 月 / 周 / 日”按钮的百分比。
 *
 * `work` 不是固定比例，调用方要用 fitToContent；这里返回 null。
 * 其余档位让一个目标跨度刚好铺满可用宽度，再换算成相对 autoPxPerYear 的
 * 百分比（`day` 以 5 天铺满视口，保证每天有充足像素排日刻度与同日事件）。
 */
export function presetZoomPercent({
  preset,
  usableWidth,
  autoPxPerYear,
}: {
  preset: TimelineZoomPreset
  usableWidth: number
  autoPxPerYear: number
}): number | null {
  if (preset === 'work') return null
  if (!Number.isFinite(usableWidth) || usableWidth <= 0) return null
  if (!Number.isFinite(autoPxPerYear) || autoPxPerYear <= 0) return null

  const years =
    preset === 'year'
      ? 1
      : preset === 'month'
        ? 1 / 12
        : preset === 'week'
          ? 7 / 365.2425
          : 5 / 365.2425
  return clampZoomPercent((Math.max(240, usableWidth) / years / autoPxPerYear) * 100)
}