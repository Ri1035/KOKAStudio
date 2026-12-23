import { describe, expect, it } from 'vitest'
import { NAV_GROUPS, sectionCommands } from '@/lib/nav-sections'

describe('nav sections', () => {
  it('groups navigation by task instead of storage type', () => {
    expect(NAV_GROUPS.map((group) => group.label)).toEqual([
      '写作',
      '人物与事件',
      '关系与时间',
      '资料',
    ])
  })

  it('keeps the visible light-novel entries in the new groups', () => {
    const labels = NAV_GROUPS.flatMap((group) => group.items.map((item) => item.label))
    expect(labels).toEqual(['小说', '角色', '事件', '时间线', '关系图', '表格', '引用中心'])
    expect(labels).not.toContain('世界观')
    expect(labels).not.toContain('国家')
    expect(labels).not.toContain('地图')
  })

  it('feeds the command palette from the same ordered table', () => {
    expect(sectionCommands().map((item) => item.label)).toEqual([
      '画布',
      '小说',
      '角色',
      '事件',
      '时间线',
      '关系图',
      '表格',
      '引用中心',
      '相册',
    ])
  })
})