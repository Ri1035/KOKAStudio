import { describe, expect, it } from 'vitest'

import { PRODUCT_AI_ENTRIES, PRODUCT_IDENTITY, PRODUCT_PLAY_STEPS } from '@/lib/product-identity'

describe('product identity', () => {
  it('names the author as the protagonist', () => {
    expect(PRODUCT_IDENTITY.protagonist).toBe('你')
    expect(PRODUCT_IDENTITY.protagonistLine).toContain('主角不是某张角色卡')
  })

  it('keeps the five playable steps in order', () => {
    expect(PRODUCT_PLAY_STEPS.map((step) => step.title)).toEqual([
      '造世界',
      '连关系',
      '排时间',
      '写故事',
      '导出',
    ])
    expect(PRODUCT_PLAY_STEPS.every((step) => step.body.length > 10)).toBe(true)
  })

  it('points at both AI entries', () => {
    expect(PRODUCT_AI_ENTRIES.map((entry) => entry.title)).toEqual([
      '工具 › 助手',
      '设置 › Agent',
    ])
    expect(PRODUCT_AI_ENTRIES.every((entry) => entry.body.length > 10)).toBe(true)
  })
})