import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, mergeSettings } from '@/plugins/agent/state/settings'

describe('writing stage settings', () => {
  it('旧设置缺 writingStage 时回落到全部阶段', () => {
    const merged = mergeSettings(DEFAULT_SETTINGS, {
      writingSkills: ['scene'],
      userSkills: [],
    })
    expect(merged.writingStage).toBe('all')
  })

  it('保留用户选择的写作阶段', () => {
    const merged = mergeSettings(DEFAULT_SETTINGS, { writingStage: 'review' })
    expect(merged.writingStage).toBe('review')
  })

  it('非法阶段值回落到默认值', () => {
    const merged = mergeSettings(DEFAULT_SETTINGS, { writingStage: 'unknown' })
    expect(merged.writingStage).toBe('all')
  })
})