import { describe, expect, it } from 'vitest'
import { isCodexHidden, isSectionHidden, isSourceTypeHidden } from '@/lib/feature-flags'

describe('轻小说模式的可见性', () => {
  it('隐藏国家 / 地图 / 世界观', () => {
    expect(isSectionHidden('国家')).toBe(true)
    expect(isSectionHidden('地图')).toBe(true)
    expect(isSectionHidden('世界观')).toBe(true)
  })

  it('保留角色 / 事件 / 小说 / 表格 / 时间线 / 关系图', () => {
    for (const label of ['角色', '事件', '小说', '表格', '时间线', '关系图', '相册', '画布']) {
      expect(isSectionHidden(label)).toBe(false)
    }
  })

  it('设定词条隐藏，但小说章节与地图数据不删', () => {
    expect(isCodexHidden()).toBe(true)
  })

  it('相册 / 搜索按来源类型收敛', () => {
    expect(isSourceTypeHidden('character')).toBe(false)
    expect(isSourceTypeHidden('event')).toBe(false)
    expect(isSourceTypeHidden('country')).toBe(true)
    expect(isSourceTypeHidden('worldEntry')).toBe(true)
    expect(isSourceTypeHidden('world')).toBe(true)
  })
})
