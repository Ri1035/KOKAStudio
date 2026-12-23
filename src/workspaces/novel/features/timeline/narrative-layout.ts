import type { EventNarrative } from '@/types'
import type { TimelineEvent } from './types'
import { compareTimelineEvents } from './time-order'

/** 画布留白：左侧放幕名，右侧留呼吸，上下给章节 / 节拍标签 */
export const NARRATIVE_LEFT = 64
export const NARRATIVE_RIGHT = 32
export const NARRATIVE_TOP = 64
export const NARRATIVE_BOTTOM = 56

/** 三幕固定等宽；点在某幕内按叙事顺序等距排。 */
export const NARRATIVE_ACT_LABELS = ['第一幕', '第二幕', '第三幕'] as const

/** Save the Cat 的 15 拍只作为建议标签，不强制三幕比例。 */
export const NARRATIVE_BEATS = [
  '开场画面',
  '主题陈述',
  '铺垫',
  '催化剂',
  '争辩',
  '进入第二幕',
  'B 故事',
  '游戏与乐趣',
  '中点',
  '坏人逼近',
  '一无所有',
  '灵魂黑夜',
  '进入第三幕',
  '终局',
  '终场画面',
] as const

export interface NarrativePoint {
  event: TimelineEvent
  /** 叙事顺序（显式值或回退后的值） */
  order: number
  act: 1 | 2 | 3
  x: number
  /** 0–100；缺省 = 没填，不画张力点 */
  tension: number | null
  emotion: number | null
  tensionY: number | null
  emotionY: number | null
  color: string
}

export interface NarrativeActBand {
  act: 1 | 2 | 3
  label: string
  startX: number
  endX: number
}

export interface NarrativeLayout {
  points: NarrativePoint[]
  acts: NarrativeActBand[]
  width: number
  height: number
  plotTop: number
  plotBottom: number
  /** 情绪 0 的中线 */
  zeroY: number
  minOrder: number
  maxOrder: number
}

const ACT_COLORS = ['var(--oc-accent-1)', 'var(--oc-accent-2)', 'var(--oc-accent-3)'] as const

function validAct(value: unknown): value is 1 | 2 | 3 {
  return value === 1 || value === 2 || value === 3
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function narrativeOrder(event: TimelineEvent, index: number): number {
  const order = event.narrative?.order
  if (typeof order === 'number' && Number.isFinite(order)) return order
  // 没有叙事顺序时用时间排序的“名次”，而不是年份本身：不同年代的间隔不该把叙事压成一团。
  return index
}

function cleanTension(value: number | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return clamp(Math.round(value), 0, 100)
}

function cleanEmotion(value: number | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return clamp(Math.round(value), -100, 100)
}

function defaultAct(index: number, count: number): 1 | 2 | 3 {
  if (count <= 1) return 1
  return (Math.min(3, Math.floor((index * 3) / count) + 1) as 1 | 2 | 3)
}

/**
 * 叙事视图的纯几何：三幕等宽把横轴分成三段，幕内按叙事顺序等距；
 * 张力占上半区（越高越靠近顶端），情绪围绕下半区中线（正向上、负向下）。
 */
export function buildNarrativeLayout({
  events,
  width,
  height,
}: {
  events: TimelineEvent[]
  width: number
  height: number
}): NarrativeLayout {
  const safeWidth = Math.max(320, Math.round(width))
  const safeHeight = Math.max(260, Math.round(height))
  const plotTop = NARRATIVE_TOP
  const plotBottom = Math.max(plotTop + 80, safeHeight - NARRATIVE_BOTTOM)
  const zeroY = plotTop + (plotBottom - plotTop) * 0.62
  const plotLeft = NARRATIVE_LEFT
  const plotRight = Math.max(plotLeft + 80, safeWidth - NARRATIVE_RIGHT)
  const plotWidth = plotRight - plotLeft

  const realEvents = events.filter((event) => event.kind === undefined)
  if (realEvents.length === 0) {
    return {
      points: [],
      acts: [],
      width: safeWidth,
      height: safeHeight,
      plotTop,
      plotBottom,
      zeroY,
      minOrder: 0,
      maxOrder: 0,
    }
  }

  // 先用时间稳定排序，再给缺省 order 的事件编号；显式 order 不会因为时间而丢。
  const sorted = [...realEvents].sort(compareTimelineEvents)
  const withOrder = sorted.map((event, index) => ({
    event,
    order: narrativeOrder(event, index),
    index,
  }))

  const count = withOrder.length
  const effectiveActs = withOrder.map(({ event, index }) => {
    const explicit = event.narrative?.act
    return validAct(explicit) ? explicit : defaultAct(index, count)
  })

  const byAct = new Map<1 | 2 | 3, typeof withOrder>()
  for (let i = 0; i < withOrder.length; i += 1) {
    const act = effectiveActs[i]
    const group = byAct.get(act) ?? []
    group.push(withOrder[i])
    byAct.set(act, group)
  }

  const acts: NarrativeActBand[] = ([1, 2, 3] as const).map((act) => ({
    act,
    label: NARRATIVE_ACT_LABELS[act - 1],
    startX: plotLeft + ((act - 1) / 3) * plotWidth,
    endX: plotLeft + (act / 3) * plotWidth,
  }))

  const points: NarrativePoint[] = []
  for (const act of [1, 2, 3] as const) {
    const group = byAct.get(act) ?? []
    const band = acts[act - 1]
    const bandWidth = band.endX - band.startX
    group
      .sort((a, b) => a.order - b.order || a.index - b.index)
      .forEach(({ event, order }, index) => {
        const x = band.startX + ((index + 1) / (group.length + 1)) * bandWidth
        const tension = cleanTension(event.narrative?.tension)
        const emotion = cleanEmotion(event.narrative?.emotion)
        const tensionY =
          tension === null
            ? null
            : plotTop + 12 + (1 - tension / 100) * Math.max(1, zeroY - plotTop - 24)
        const emotionY =
          emotion === null
            ? null
            : zeroY - (emotion / 100) * Math.max(1, plotBottom - zeroY - 12)
        points.push({
          event,
          order,
          act,
          x,
          tension,
          emotion,
          tensionY,
          emotionY,
          color: ACT_COLORS[act - 1],
        })
      })
  }

  points.sort((a, b) => a.x - b.x || a.event.id - b.event.id)
  return {
    points,
    acts,
    width: safeWidth,
    height: safeHeight,
    plotTop,
    plotBottom,
    zeroY,
    minOrder: Math.min(...withOrder.map((item) => item.order)),
    maxOrder: Math.max(...withOrder.map((item) => item.order)),
  }
}

/** 给侧栏显示用的按事件 id 索引。 */
export function narrativeById(layout: NarrativeLayout): Map<number, NarrativePoint> {
  return new Map(layout.points.map((point) => [point.event.id, point]))
}

export type { EventNarrative }