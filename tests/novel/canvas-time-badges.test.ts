import { describe, expect, it } from 'vitest'
import { uniqueTimeBadges } from '@/features/canvas-index/components/CanvasTimeBadgeChip'
import type { CanvasTimeBadge } from '@/features/canvas-index/types'

function badge(date: string, worldlineId: string): CanvasTimeBadge {
  return { t: 0.5, date, worldlineId, color: '#777777' }
}

describe('canvas time badges', () => {
  it('collapses identical dates while retaining distinct dates and binding data', () => {
    const badges = [badge('1294-03-01', 'main'), badge('1294-03-01', 'branch'), badge('1294-04-02', 'main')]
    expect(uniqueTimeBadges(badges).map((item) => item.date)).toEqual(['1294-03-01', '1294-04-02'])
    // 原数组不变；完整绑定仍可用于 title / 详情。
    expect(badges).toHaveLength(3)
  })
})
