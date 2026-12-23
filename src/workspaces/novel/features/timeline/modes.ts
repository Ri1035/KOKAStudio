import type { TimelineAxisMode } from './types'

/**
 * 时间线视图的单一注册表。
 *
 * 这里只描述“有哪几档、各界面怎么叫”，不包含布局实现。
 * 设置校验、工具栏、移动端菜单、导出面板都从这张表派生，避免新增/删除
 * 视图时只改到其中一处。
 */
export interface TimelineModeDefinition {
  id: TimelineAxisMode
  /** 工具栏上的短标签：单线 / 多线 / 地铁 … */
  shortLabel: string
  /** 下拉 / 移动端菜单里的完整标签：单线视图 / 多线视图 … */
  menuLabel: string
  /** 导出面板与导出图里的标签：单轴 / 多线 / 分支图 … */
  exportLabel: string
  description: string
}

export const TIMELINE_MODES = [
  {
    id: 'chronicle',
    shortLabel: '年表',
    menuLabel: '年表视图',
    exportLabel: '大事年表',
    description: '按年 / 月 / 日纵向排列历史大事表，自动折叠空白期，支持按角色 / 世界线 / 标签多栏对照。',
  },
  {
    id: 'single',
    shortLabel: '单线',
    menuLabel: '单线视图',
    exportLabel: '单轴',
    description: '所有事件共用一条时间轴，世界线只做筛选与色点。',
  },
  {
    id: 'multi',
    shortLabel: '多线',
    menuLabel: '多线视图',
    exportLabel: '多线',
    description: '每条世界线一行，共享同一时间轴，适合看分支并行。',
  },
  {
    id: 'subway',
    shortLabel: '地铁',
    menuLabel: '地铁视图',
    exportLabel: '地铁',
    description: '每条世界线一条轨道，共享事件作为换乘站。',
  },
  {
    id: 'dag',
    shortLabel: 'DAG',
    menuLabel: 'DAG 视图',
    exportLabel: '分支图',
    description: '事件作为节点，关系 / 岔出 / 汇合作为边，只读布局。',
  },
  {
    id: 'radial',
    shortLabel: '径向',
    menuLabel: '径向视图',
    exportLabel: '径向',
    description: '时间映到圆周，世界线层级映到同心环。',
  },
  {
    id: 'narrative',
    shortLabel: '叙事',
    menuLabel: '叙事视图',
    exportLabel: '叙事',
    description: '按幕 / 章节与叙事顺序排布，张力与情绪曲线来自事件叙事字段。',
  },
] as const satisfies readonly TimelineModeDefinition[]

export const TIMELINE_MODE_IDS: readonly TimelineAxisMode[] = TIMELINE_MODES.map(
  (mode) => mode.id,
)

const modeById = new Map<TimelineAxisMode, TimelineModeDefinition>(
  TIMELINE_MODES.map((mode) => [mode.id, mode]),
)

/** 设置文件 / 导入数据可能来自旧版本，只接受注册表里的 id。 */
export function isTimelineMode(value: unknown): value is TimelineAxisMode {
  return typeof value === 'string' && modeById.has(value as TimelineAxisMode)
}

export function timelineModeDefinition(id: TimelineAxisMode): TimelineModeDefinition {
  return modeById.get(id) ?? TIMELINE_MODES[0]
}

export function timelineModeLabel(
  id: TimelineAxisMode,
  surface: 'short' | 'menu' | 'export',
): string {
  const mode = timelineModeDefinition(id)
  if (surface === 'menu') return mode.menuLabel
  if (surface === 'export') return mode.exportLabel
  return mode.shortLabel
}

/**
 * 把用户设置折算成真正生效的一档。
 * `auto` 不属于注册表：单世界线默认进历史大事年表，多世界线默认进多线并行。
 */
export function resolveTimelineMode(
  setting: TimelineAxisMode | 'auto' | undefined,
  hasMultipleLines: boolean,
): TimelineAxisMode {
  if (isTimelineMode(setting)) return setting
  return hasMultipleLines ? 'multi' : 'chronicle'
}