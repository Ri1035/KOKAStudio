import { describe, expect, it } from 'vitest'
import {
  clampZoomPercent,
  MAX_ZOOM_PERCENT,
  presetZoomPercent,
  zoomPercentToRatio,
  zoomRatioToPercent,
} from '@/features/timeline/zoom'

describe('timeline zoom contract', () => {
  it('converts percent to ratio and clamps the contract range', () => {
    expect(zoomPercentToRatio(100)).toBe(1)
    expect(zoomPercentToRatio(10)).toBe(0.1)
    expect(zoomPercentToRatio(0)).toBe(0.1)
    expect(zoomPercentToRatio(200000)).toBe(1000)
    expect(zoomPercentToRatio(10, 1)).toBe(1)
  })

  it('converts ratio to percent without drifting', () => {
    expect(zoomRatioToPercent(1)).toBe(100)
    expect(zoomRatioToPercent(0.1)).toBe(10)
    expect(zoomRatioToPercent(2.345)).toBe(235)
    expect(zoomRatioToPercent(Number.NaN)).toBe(100)
  })

  it('clamps slider percentages and respects the long-span floor', () => {
    expect(clampZoomPercent(-1)).toBe(10)
    expect(clampZoomPercent(100.4)).toBe(100)
    expect(clampZoomPercent(Number.POSITIVE_INFINITY)).toBe(100)
    expect(clampZoomPercent(1, 100)).toBe(100)
    expect(clampZoomPercent(MAX_ZOOM_PERCENT + 1)).toBe(MAX_ZOOM_PERCENT)
  })

  it('maps year / month / week to the matching zoom', () => {
    expect(
      presetZoomPercent({ preset: 'year', usableWidth: 1200, autoPxPerYear: 12 }),
    ).toBe(10000)
    expect(
      presetZoomPercent({ preset: 'month', usableWidth: 1200, autoPxPerYear: 12 }),
    ).toBe(MAX_ZOOM_PERCENT)
    expect(
      presetZoomPercent({ preset: 'week', usableWidth: 1200, autoPxPerYear: 12 }),
    ).toBe(MAX_ZOOM_PERCENT)
    expect(
      presetZoomPercent({ preset: 'day', usableWidth: 1200, autoPxPerYear: 500 }),
    ).toBeGreaterThan(
      presetZoomPercent({ preset: 'week', usableWidth: 1200, autoPxPerYear: 500 })!,
    )
    expect(presetZoomPercent({ preset: 'work', usableWidth: 1200, autoPxPerYear: 12 })).toBeNull()
  })

  it('refuses impossible measurements instead of producing NaN', () => {
    expect(presetZoomPercent({ preset: 'year', usableWidth: 0, autoPxPerYear: 12 })).toBeNull()
    expect(presetZoomPercent({ preset: 'year', usableWidth: 1200, autoPxPerYear: 0 })).toBeNull()
  })
})