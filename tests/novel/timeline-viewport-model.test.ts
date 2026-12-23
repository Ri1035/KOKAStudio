import { describe, expect, it } from 'vitest'
import { centeredScrollLeft, fitZoomRatio, initialNarrativeX } from '@/features/timeline/viewport-model'

describe('timeline viewport model', () => {
  it('prefers the first author-created event over derived birth or country nodes', () => {
    expect(initialNarrativeX([
      { x: 120, event: { kind: 'birth' } },
      { x: 3600, event: {} },
      { x: 3800, event: {} },
    ])).toBe(3600)
    expect(initialNarrativeX([])).toBeNull()
  })

  it('centers content while respecting both scroll boundaries', () => {
    expect(centeredScrollLeft(100, 800, 4000)).toBe(0)
    expect(centeredScrollLeft(3600, 800, 4000)).toBe(3200)
    expect(centeredScrollLeft(3990, 800, 4000)).toBe(3200)
  })

  it('fits oversized content and never exceeds the normal zoom range', () => {
    expect(fitZoomRatio(2, 4000, 800)).toBe(0.4)
    expect(fitZoomRatio(1, 800, 800)).toBe(1)
    expect(fitZoomRatio(1, 100_000, 100)).toBe(0.1)
  })
})
