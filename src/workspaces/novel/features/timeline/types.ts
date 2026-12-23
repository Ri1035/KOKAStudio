import type { Event, EventNarrative } from '@/types'

export interface TimelineEvent {
  id: number
  title: string
  time: string
  endTime?: string
  /** 发生地点（用于年表展示与同日异地冲突体检，不改数据） */
  location?: string
  summary: string
  isMajor: boolean
  /** 事件之间的关系（只在该时间线视图里画连线，不改数据） */
  relations?: { targetId: number; relation: string }[]
  /** 参与者（只用于时间线的参与者轨道，不改数据） */
  characters?: number[]
  countries?: number[]
  /** 标签 id（用于年表对照与按标签分轨，不改数据） */
  tags?: number[]
  /** 世界线 id（空 = 只属于主线；见 features/worldlines） */
  worldlines?: string[]
  /** 作者填写的叙事节拍；缺省 = 还没排过 */
  narrative?: EventNarrative
  /** 事件自定义颜色；缺省 = 沿用世界线 / 视图默认色 */
  color?: string
  /**
   * 节点来源。缺省 = 真事件。
   * `birth` 是由角色生日合成的伪节点；`country` 是由国家时间字段合成的建国 / 亡国节点。
   * 两者都不进关系线、参与者轨道，也不可拖拽（拖了会去改事件的时间）。
   */
  kind?: 'birth' | 'country'
  /** `kind === 'birth'` 时指向的角色 id */
  characterId?: number
  /** `kind === 'country'` 时指向的国家 id */
  countryId?: number
  /** `kind === 'country'` 时那个时间字段的显示名（建立时间 / 结束时间） */
  countryField?: string
}

export function pickTimelineFields(event: Event): TimelineEvent {
  return {
    id: event.id,
    title: event.title,
    time: event.time,
    endTime: event.endTime,
    location: event.location,
    summary: event.summary,
    isMajor: event.isMajor,
    relations: event.relations,
    characters: event.characters,
    countries: event.countries,
    tags: event.tags,
    worldlines: event.worldlines,
    narrative: event.narrative,
    color: event.color,
  }
}

/** 时间线七档视图：年表 / 单线 / 多线 / 地铁 / DAG / 径向 / 叙事 */
export type TimelineAxisMode =
  | 'chronicle'
  | 'single'
  | 'multi'
  | 'subway'
  | 'dag'
  | 'radial'
  | 'narrative'

/** 多线 / 地铁视图的分轨维度 */
export type TimelineTrackDimension = 'worldline' | 'character' | 'tag'

/** 年表视图的多栏对照维度 */
export type ChronicleCompareDimension = 'none' | 'character' | 'worldline' | 'tag'

export type TimelineScale = 'year' | 'month' | 'day'

export interface ComputedEvent {
  event: TimelineEvent
  x: number
  width: number
  lane: number
}

export interface FilterOption<T extends string | number = number | 'all'> {
  value: T
  label: string
}


