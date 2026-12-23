import { describe, expect, it } from 'vitest'
import {
  buildChronicleModel,
  durationDaysOf,
  formatGapDays,
} from '@/features/timeline/chronicle-model'
import { buildSubwayGeometry, buildTrackRows } from '@/features/timeline/worldline-layout'
import { assignLanes, dateAtYearFraction, shiftDays } from '@/features/timeline/utils'
import type { TimelineEvent } from '@/features/timeline/types'
import type { Worldline } from '@/features/worldlines/types'

function ev(over: Partial<TimelineEvent> & Pick<TimelineEvent, 'id' | 'title' | 'time'>): TimelineEvent {
  return {
    summary: '',
    isMajor: false,
    ...over,
  }
}

const mainOnly: Worldline[] = [
  { id: 'main', name: '主线', kind: 'main', parentId: null, color: '#333333', direction: 'forward', order: 0 },
]

describe('M64 Chronicle model（历史大事年表）', () => {
  it('按公历天数精确排序、合并同日事件并折叠空白天数', () => {
    const model = buildChronicleModel({
      events: [
        ev({ id: 3, title: '大退潮夜', time: '2026-06-20', isMajor: true }),
        ev({ id: 1, title: '晨雾抵港', time: '2026-04-12', endTime: '2026-04-15', isMajor: true }),
        ev({ id: 2, title: '钟楼会面', time: '2026-04-12' }),
        ev({ id: 4, title: '次日出发', time: '2026-04-13' }),
        ev({ id: 5, title: '未定日期伏笔', time: '' }),
      ],
      worldlines: mainOnly,
    })

    expect(model.totalTimed).toBe(4)
    expect(model.untimed.map((e) => e.id)).toEqual([5])
    expect(model.days).toHaveLength(3)
    expect(model.days[0].isoDate).toBe('2026-04-12')
    expect(model.days[0].events.map((e) => e.id)).toEqual([1, 2])
    expect(model.days[0].durationDaysByEvent[1]).toBe(4)
    // 次日（4/13）与 4/12 连续，不显示空白间隔
    expect(model.days[1].gapBeforeDays).toBe(0)
    expect(model.days[1].gapBeforeLabel).toBe('')
    // 4/13 到 6/20 之间跳过 67 天
    expect(model.days[2].gapBeforeDays).toBe(67)
    expect(model.days[2].gapBeforeLabel).toContain('67 天')
    expect(model.spanDays).toBe(70)
    expect(model.spanLabel).toContain('2026-04-12')
    expect(model.spanLabel).toContain('2026-06-20')
  })

  it('年 / 月精度不伪装成单日，也不制造假空白', () => {
    const model = buildChronicleModel({
      events: [
        ev({ id: 1, title: '某年大事', time: '2026' }),
        ev({ id: 2, title: '某月记录', time: '2028-04' }),
        ev({ id: 3, title: '某日记录', time: '2028-04-12' }),
      ],
      worldlines: mainOnly,
    })

    expect(model.days[0].dateLabel).toBe('全年')
    expect(model.days[0].gapBeforeLabel).toBe('')
    expect(model.days[1].dateLabel).toBe('4月')
    expect(model.days[1].gapBeforeLabel).toBe('')
    expect(model.days[2].gapBeforeLabel).toBe('')
    expect(model.spanLabel).toBe('2026 至 2028-04-12')
    expect(model.spanLabel).not.toContain('单日')
    expect(model.spanLabel).not.toContain('共')

    expect(buildChronicleModel({ events: [ev({ id: 4, title: '全年', time: '2026' })] }).spanLabel).toBe(
      '2026 · 全年',
    )
    expect(
      buildChronicleModel({ events: [ev({ id: 5, title: '整月', time: '2026-04' })] }).spanLabel,
    ).toBe('2026-04 · 整月')
    expect(
      buildChronicleModel({ events: [ev({ id: 6, title: '单日', time: '2026-04-12' })] }).spanLabel,
    ).toBe('2026-04-12 · 单日')
  })

  it('formatGapDays 与 durationDaysOf 边界口径正确', () => {
    expect(formatGapDays(0)).toBe('')
    expect(formatGapDays(1)).toBe('')
    expect(formatGapDays(5)).toBe('间隔 5 天')
    expect(formatGapDays(66)).toContain('66 天')
    expect(formatGapDays(400)).toContain('400 天')
    expect(durationDaysOf('2026-04-12', '2026-04-12')).toBeNull()
    expect(durationDaysOf('2026-04-12', '2026-04-15')).toBe(4)
  })

  it('单世界线作品可按角色 / 标签生成多栏对照列', () => {
    const model = buildChronicleModel({
      events: [
        ev({ id: 1, title: '共同调查', time: '2026-04-12', characters: [1, 2], tags: [10] }),
        ev({ id: 2, title: '单独潜入', time: '2026-04-14', characters: [2] }),
        ev({ id: 3, title: '港口公告', time: '2026-04-15' }),
      ],
      compareBy: 'character',
      characters: [
        { id: 1, name: '林知遥', isMajor: true },
        { id: 2, name: '顾潮生', isMajor: true },
      ],
      worldlines: mainOnly,
    })

    // 同为主角时按出现频次降序排列：顾潮生(2) > 林知遥(1)
    expect(model.columns.map((c) => c.label)).toEqual(['顾潮生', '林知遥', '其他事件'])
    expect(model.eventColumns[1]).toEqual(['char:1', 'char:2'])
    expect(model.eventColumns[2]).toEqual(['char:2'])
    expect(model.eventColumns[3]).toEqual(['char:other'])

    const byTag = buildChronicleModel({
      events: [
        ev({ id: 1, title: '共同调查', time: '2026-04-12', tags: [10] }),
        ev({ id: 3, title: '港口公告', time: '2026-04-15' }),
      ],
      compareBy: 'tag',
      tags: [{ id: 10, name: '主线调查' }],
      worldlines: mainOnly,
    })
    expect(byTag.columns.map((c) => c.label)).toEqual(['主线调查', '未标标签'])
  })
})

describe('M64 多轨分维与按日引擎', () => {
  it('单世界线按角色分轨后，地铁几何自动生成同场事件换乘连线', () => {
    const events = [
      ev({ id: 1, title: '初遇', time: '2026-04-12', characters: [1, 2] }),
      ev({ id: 2, title: '各自行动', time: '2026-04-15', characters: [1] }),
    ]
    const built = buildTrackRows({
      trackBy: 'character',
      worldlines: mainOnly,
      characters: [
        { id: 1, name: '林知遥', isMajor: true },
        { id: 2, name: '顾潮生', isMajor: true },
      ],
      events,
      yearRange: { rangeStart: 2026.25, totalYears: 0.1 },
      pxPerYear: 12000,
      leftPadding: 176,
      top: 56,
    })

    expect(built.rows).toHaveLength(2)
    const subway = buildSubwayGeometry(built.rows, 1400, 176)
    expect(subway.transfers).toHaveLength(1)
    expect(subway.transfers[0].map((s) => s.eventId)).toEqual([1, 1])
  })

  it('assignLanes 只按像素防重叠，同年相邻事件放大后不再强行叠成阶梯', () => {
    const placed = assignLanes([
      { event: ev({ id: 1, title: 'A', time: '2026-04-12' }), x: 100, width: 144, lane: 0 },
      { event: ev({ id: 2, title: 'B', time: '2026-04-15' }), x: 260, width: 144, lane: 0 },
      { event: ev({ id: 3, title: 'C', time: '2026-04-15' }), x: 270, width: 144, lane: 0 },
    ])
    expect(placed[0].lane).toBe(0)
    expect(placed[1].lane).toBe(0)
    expect(placed[2].lane).toBe(1)
  })

  it('shiftDays 与 dateAtYearFraction 精确到日并正确跨月跨年', () => {
    expect(shiftDays('2026-04-30', 2)).toBe('2026-05-02')
    expect(shiftDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(dateAtYearFraction(2026.5, 600)).toBe('2026-07-03')
    expect(dateAtYearFraction(2026.4, 120)).toBe('2026')
  })
})
