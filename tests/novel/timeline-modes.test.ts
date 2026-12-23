import { describe, expect, it } from 'vitest'
import {
  TIMELINE_MODES,
  TIMELINE_MODE_IDS,
  isTimelineMode,
  resolveTimelineMode,
  timelineModeLabel,
} from '@/features/timeline/modes'

describe('timeline mode registry', () => {
  it('has one unique id per visible mode', () => {
    expect(TIMELINE_MODE_IDS).toHaveLength(7)
    expect(new Set(TIMELINE_MODE_IDS).size).toBe(7)
    expect(TIMELINE_MODES.map((mode) => mode.id)).toEqual([
      'chronicle',
      'single',
      'multi',
      'subway',
      'dag',
      'radial',
      'narrative',
    ])
  })

  it('rejects removed and non-mode values', () => {
    expect(isTimelineMode('weave')).toBe(false)
    expect(isTimelineMode('band')).toBe(false)
    expect(isTimelineMode('auto')).toBe(false)
    expect(isTimelineMode(undefined)).toBe(false)
    expect(isTimelineMode(2)).toBe(false)
    expect(isTimelineMode('narrative')).toBe(true)
  })

  it('derives labels for each surface', () => {
    expect(timelineModeLabel('chronicle', 'short')).toBe('年表')
    expect(timelineModeLabel('chronicle', 'menu')).toBe('年表视图')
    expect(timelineModeLabel('chronicle', 'export')).toBe('大事年表')
    expect(timelineModeLabel('single', 'short')).toBe('单线')
    expect(timelineModeLabel('single', 'menu')).toBe('单线视图')
    expect(timelineModeLabel('single', 'export')).toBe('单轴')
    expect(timelineModeLabel('narrative', 'export')).toBe('叙事')
  })

  it('resolves auto by worldline count and keeps explicit modes', () => {
    expect(resolveTimelineMode('auto', false)).toBe('chronicle')
    expect(resolveTimelineMode('auto', true)).toBe('multi')
    expect(resolveTimelineMode('subway', true)).toBe('subway')
    expect(resolveTimelineMode(undefined, false)).toBe('chronicle')
  })
})