import { describe, expect, it } from 'vitest'
import { exportCanvasPolicy, untimedEventTitles } from '@/features/timeline/export-timeline'
import type { TimelineEvent } from '@/features/timeline/types'

function event(id: number, time: string): TimelineEvent {
  return { id, title: `事件 ${id}`, time, summary: '', isMajor: false }
}

describe('时间线导出高度策略', () => {
  it('常规高度原样导出，超过 2160 也不再截断', () => {
    expect(exportCanvasPolicy(900, 0)).toEqual({ height: 900, truncated: false })
    expect(exportCanvasPolicy(3000, 0)).toEqual({ height: 3000, truncated: false })
  })

  it('「未标注时间」那一行计入高度', () => {
    expect(exportCanvasPolicy(900, 3)).toEqual({ height: 918, truncated: false })
  })

  it('超过硬上限才截断，并明确告知', () => {
    expect(exportCanvasPolicy(9000, 0)).toEqual({ height: 8192, truncated: true })
    expect(exportCanvasPolicy(8180, 1)).toEqual({ height: 8192, truncated: true })
    expect(exportCanvasPolicy(8174, 1)).toEqual({ height: 8192, truncated: false })
  })

  it('未标注时间的事件只列在页脚，不丢', () => {
    expect(untimedEventTitles([event(1, '2020'), event(2, ''), event(3, '不详')])).toEqual(['事件 2', '事件 3'])
  })
})
