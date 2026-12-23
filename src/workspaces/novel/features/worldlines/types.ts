/**
 * 世界线（时间线的多时空 / 多结局）的数据模型。
 *
 * 定义是**库级实体**，与事件是松耦合的多对多：事件只存 id 数组，
 * 世界线本身存在 `.ocstudio/worldlines.json`。这样改名 / 改色不会动任何一篇笔记。
 *
 * 空 / 缺省 = 只属于主线。主线恒存在、不可删除。
 */

export type WorldlineKind = 'main' | 'parallel' | 'good' | 'bad' | 'reverse' | 'branch' | 'merged'

export interface Worldline {
  id: string
  name: string
  kind: WorldlineKind
  /** CSS 颜色；默认取主题令牌，允许用户改成 hex */
  color: string
  /** 从哪条线岔出；主线为 null */
  parentId: string | null
  /** 从哪个事件岔出（可选） */
  forkEventId?: number
  /** 在哪个事件汇入另一条线（可选；只有目标线、没有事件时按源线最后一个事件） */
  mergeIntoId?: string
  /** 汇合事件（可选；缺省 = 源线最后一个事件） */
  mergeEventId?: number
  /** 分叉起点的抽象时间位置（可选；数轴不依赖它，缺省时按首个事件 / 左端） */
  tStart?: number
  /** 逆时间线从右往左读；kind=reverse 时固定 reverse */
  direction: 'forward' | 'reverse'
  /** 同层排序（主线固定 -1） */
  order: number
}

/** 更新世界线时的补丁；`forkEventId / mergeIntoId / mergeEventId: null` = 清掉对应字段 */
export type WorldlinePatch = Partial<
  Omit<Worldline, 'id' | 'forkEventId' | 'mergeIntoId' | 'mergeEventId'>
> & {
  forkEventId?: number | null
  mergeIntoId?: string | null
  mergeEventId?: number | null
}

export const MAIN_WORLDLINE_ID = 'main'
export const WORLDLINES_REL_PATH = '.ocstudio/worldlines.json'

export interface WorldlineKindMeta {
  value: WorldlineKind
  label: string
  color: string
}

/** 七种线的默认色与中文标签；颜色全部复用主题令牌，不新增 CSS 变量 */
export const WORLDLINE_KINDS: readonly WorldlineKindMeta[] = [
  { value: 'main', label: '主线', color: 'var(--oc-accent-1)' },
  { value: 'parallel', label: '平行', color: 'var(--oc-accent-5)' },
  { value: 'good', label: '向好', color: 'var(--oc-accent-3)' },
  { value: 'bad', label: '崩坏', color: 'var(--oc-accent-7)' },
  { value: 'reverse', label: '逆流', color: 'var(--oc-accent-2)' },
  { value: 'branch', label: '分支', color: 'var(--oc-accent-4)' },
  { value: 'merged', label: '汇合', color: 'var(--oc-accent-6)' },
]

export interface WorldlineKindStyle {
  /** 轴线宽度 */
  lineWidth: number
  /** SVG stroke-dasharray；空 = 实线 */
  dash?: string
  /** 轴线箭头方向 */
  arrow: 'left' | 'right'
  /** 是否给整行铺一层极浅底色 */
  tinted: boolean
}

/**
 * 好 / 坏 / 逆流不能只靠颜色：线型、方向箭头、行标签文字一起编码。
 * 行底色由调用方用 `color-mix` 从线色生成，这里只给强度开关。
 */
export const WORLDLINE_KIND_STYLE: Record<WorldlineKind, WorldlineKindStyle> = {
  main: { lineWidth: 1, arrow: 'right', tinted: false },
  parallel: { lineWidth: 1, arrow: 'right', tinted: true },
  good: { lineWidth: 2, arrow: 'right', tinted: true },
  bad: { lineWidth: 1.5, dash: '6 4', arrow: 'right', tinted: true },
  reverse: { lineWidth: 1.5, dash: '2 4', arrow: 'left', tinted: true },
  branch: { lineWidth: 1.5, dash: '10 4', arrow: 'right', tinted: true },
  merged: { lineWidth: 1.5, dash: '2 3', arrow: 'right', tinted: true },
}

export const MAIN_WORLDLINE: Worldline = {
  id: MAIN_WORLDLINE_ID,
  name: '主线',
  kind: 'main',
  color: 'var(--oc-accent-1)',
  parentId: null,
  direction: 'forward',
  order: -1,
}

const KIND_VALUES = new Set<string>(WORLDLINE_KINDS.map((kind) => kind.value))

export function isWorldlineKind(value: unknown): value is WorldlineKind {
  return typeof value === 'string' && KIND_VALUES.has(value)
}

export function worldlineKindMeta(kind: WorldlineKind): WorldlineKindMeta {
  return WORLDLINE_KINDS.find((item) => item.value === kind) ?? WORLDLINE_KINDS[1]
}

function copyWorldline(line: Worldline): Worldline {
  return { ...line }
}

export function defaultWorldlines(): Worldline[] {
  return [copyWorldline(MAIN_WORLDLINE)]
}

/**
 * 归一化磁盘 / localStorage / 界面传来的世界线表。
 *
 * 规则：坏条目丢掉、重复 id 丢掉、主线必须存在且排第一；父线指向不存在或自身时清空。
 * 不改写 id，避免事件上的引用失效。
 */
export function normalizeWorldlines(raw: unknown): Worldline[] {
  if (!Array.isArray(raw)) return defaultWorldlines()

  const seen = new Set<string>()
  const rows: { line: Worldline; index: number }[] = []

  for (const [index, item] of raw.entries()) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) continue
    const record = item as Record<string, unknown>
    const id = typeof record.id === 'string' ? record.id.trim() : ''
    if (id === '' || seen.has(id)) continue
    seen.add(id)

    const rawKind = record.kind
    let kind: WorldlineKind = isWorldlineKind(rawKind) ? rawKind : 'parallel'
    if (id === MAIN_WORLDLINE_ID) kind = 'main'
    else if (kind === 'main') kind = 'parallel'

    const name =
      typeof record.name === 'string' && record.name.trim() !== ''
        ? record.name.trim()
        : worldlineKindMeta(kind).label
    const color =
      typeof record.color === 'string' && record.color.trim() !== ''
        ? record.color.trim()
        : worldlineKindMeta(kind).color
    const parentId =
      id === MAIN_WORLDLINE_ID
        ? null
        : typeof record.parentId === 'string' && record.parentId.trim() !== '' && record.parentId !== id
          ? record.parentId
          : null
    const forkEventId =
      typeof record.forkEventId === 'number' && Number.isFinite(record.forkEventId)
        ? record.forkEventId
        : undefined
    const mergeIntoId =
      id === MAIN_WORLDLINE_ID
        ? undefined
        : typeof record.mergeIntoId === 'string' &&
            record.mergeIntoId.trim() !== '' &&
            record.mergeIntoId !== id
          ? record.mergeIntoId.trim()
          : undefined
    const mergeEventId =
      typeof record.mergeEventId === 'number' && Number.isFinite(record.mergeEventId)
        ? record.mergeEventId
        : undefined
    const tStart =
      typeof record.tStart === 'number' && Number.isFinite(record.tStart) ? record.tStart : undefined
    const order =
      id === MAIN_WORLDLINE_ID
        ? -1
        : typeof record.order === 'number' && Number.isFinite(record.order)
          ? record.order
          : index
    const direction: Worldline['direction'] =
      id === MAIN_WORLDLINE_ID
        ? 'forward'
        : kind === 'reverse' || record.direction === 'reverse'
          ? 'reverse'
          : 'forward'

    rows.push({
      line: {
        id,
        name,
        kind,
        color,
        parentId,
        ...(forkEventId === undefined ? {} : { forkEventId }),
        ...(mergeIntoId === undefined ? {} : { mergeIntoId }),
        ...(mergeIntoId !== undefined && mergeEventId !== undefined ? { mergeEventId } : {}),
        ...(tStart === undefined ? {} : { tStart }),
        direction,
        order,
      },
      index,
    })
  }

  if (!seen.has(MAIN_WORLDLINE_ID)) {
    rows.unshift({ line: copyWorldline(MAIN_WORLDLINE), index: -1 })
  }

  const ids = new Set(rows.map(({ line }) => line.id))
  for (const { line } of rows) {
    if (line.parentId !== null && !ids.has(line.parentId)) line.parentId = null
  }

  /**
   * 汇合字段：目标必须存在、不能是自身 / 后代（会和 parentId 形成环），
   * merge 链也不能成环。逐轮清理，直到没有可清项（A→B→C→B 这类环需要多轮）。
   */
  const byId = new Map(rows.map(({ line }) => [line.id, line]))
  let changed = true
  while (changed) {
    changed = false
    for (const { line } of rows) {
      if (line.mergeIntoId === undefined) {
        if (line.mergeEventId !== undefined) {
          delete line.mergeEventId
          changed = true
        }
        continue
      }
      const target = byId.get(line.mergeIntoId)
      const descendant =
        target !== undefined && worldlineDescendants(rows.map((row) => row.line), line.id).has(target.id)
      let cyclic = false
      if (target !== undefined && !descendant) {
        const seen = new Set<string>([line.id])
        let cursor: string | undefined = line.mergeIntoId
        while (cursor !== undefined) {
          if (seen.has(cursor)) {
            cyclic = true
            break
          }
          seen.add(cursor)
          cursor = byId.get(cursor)?.mergeIntoId
        }
      }
      if (line.id === MAIN_WORLDLINE_ID || target === undefined || descendant || cyclic) {
        delete line.mergeIntoId
        delete line.mergeEventId
        changed = true
      }
    }
  }

  rows.sort((a, b) => a.line.order - b.line.order || a.index - b.index)
  return rows.map(({ line }) => line)
}

/**
 * 汇合目标候选：排除自身、父线后代（分支环）以及 merge 链会回到自己的线。
 * 管理弹窗用它渲染「汇入」下拉。
 */
export function worldlineMergeTargets(
  lines: readonly Worldline[],
  id: string,
): Worldline[] {
  const blocked = worldlineDescendants(lines, id)
  const byId = new Map(lines.map((line) => [line.id, line]))
  return lines.filter((candidate) => {
    if (candidate.id === id || blocked.has(candidate.id)) return false
    const seen = new Set<string>()
    let cursor: string | undefined = candidate.id
    while (cursor !== undefined) {
      if (cursor === id) return false
      if (seen.has(cursor)) break
      seen.add(cursor)
      cursor = byId.get(cursor)?.mergeIntoId
    }
    return true
  })
}

/** 清洗事件上的世界线 id；空 = 只属于主线 */
export function eventWorldlineIds(eventWorldlines?: string[]): string[] {
  if (!Array.isArray(eventWorldlines)) return [MAIN_WORLDLINE_ID]
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of eventWorldlines) {
    if (typeof item !== 'string') continue
    const id = item.trim()
    if (id === '' || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out.length === 0 ? [MAIN_WORLDLINE_ID] : out
}

/** 事件是否显示在某条线 / 全部线里；`main` 包含所有未标记事件 */
export function matchesWorldline(
  eventWorldlines: string[] | undefined,
  filter: string | 'all',
): boolean {
  if (filter === 'all') return true
  return eventWorldlineIds(eventWorldlines).includes(filter)
}

/** 编辑器里存下来的选择：只选主线 / 什么都没选 = 不写键 */
export function normalizeWorldlineSelection(selected: string[]): string[] | undefined {
  if (!Array.isArray(selected)) return undefined
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of selected) {
    if (typeof item !== 'string') continue
    const id = item.trim()
    if (id === '' || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  if (out.length === 0) return undefined
  if (out.length === 1 && out[0] === MAIN_WORLDLINE_ID) return undefined
  return out
}

/**
 * 编辑器 chip 的点击语义。
 *
 * 空选择在语义上等于「只有主线」。所以从默认状态点一条副线，
 * 应当**切换**到那条线，而不是变成「主线 + 副线」；要共享再到主线 chip 上补。
 */
export function toggleWorldlineSelection(current: string[], id: string): string[] {
  if (id.trim() === '') return current
  const active = new Set(current.length > 0 ? current : [MAIN_WORLDLINE_ID])

  if (id === MAIN_WORLDLINE_ID) {
    // 已经是「只有主线」：再点不产生变化
    if (active.size === 1 && active.has(MAIN_WORLDLINE_ID)) return []
    if (active.has(MAIN_WORLDLINE_ID)) active.delete(MAIN_WORLDLINE_ID)
    else active.add(MAIN_WORLDLINE_ID)
    return [...active]
  }

  // 默认只有主线时点副线 = 切换过去，而不是相加
  if (active.size === 1 && active.has(MAIN_WORLDLINE_ID)) return [id]

  if (active.has(id)) active.delete(id)
  else active.add(id)
  return [...active]
}

let seq = 0

export interface CreateWorldlineInput {
  name: string
  kind: WorldlineKind
  parentId?: string | null
  forkEventId?: number
  tStart?: number
  color?: string
  order?: number
}

export function createWorldlineRecord(input: CreateWorldlineInput): Worldline {
  seq += 1
  const kind = input.kind
  const meta = worldlineKindMeta(kind)
  const forkEventId =
    typeof input.forkEventId === 'number' && Number.isFinite(input.forkEventId)
      ? input.forkEventId
      : undefined
  const tStart =
    typeof input.tStart === 'number' && Number.isFinite(input.tStart) ? input.tStart : undefined
  return {
    id: `wl-${Date.now().toString(36)}-${seq}`,
    name: input.name.trim() === '' ? meta.label : input.name.trim(),
    kind,
    color: input.color?.trim() || meta.color,
    parentId: input.parentId ?? null,
    ...(forkEventId === undefined ? {} : { forkEventId }),
    ...(tStart === undefined ? {} : { tStart }),
    direction: kind === 'reverse' ? 'reverse' : 'forward',
    order: typeof input.order === 'number' && Number.isFinite(input.order) ? input.order : 0,
  }
}

/** 自己 + 全部后代（父线选项要排除它们，避免环） */
export function worldlineDescendants(lines: readonly Worldline[], id: string): Set<string> {
  const out = new Set<string>([id])
  let changed = true
  while (changed) {
    changed = false
    for (const line of lines) {
      if (line.parentId !== null && out.has(line.parentId) && !out.has(line.id)) {
        out.add(line.id)
        changed = true
      }
    }
  }
  return out
}

/** 父线链（不含自身；坏数据里的环会自然截断） */
export function worldlineAncestors(lines: readonly Worldline[], id: string): string[] {
  const byId = new Map(lines.map((line) => [line.id, line]))
  const out: string[] = []
  const seen = new Set<string>()
  let current = byId.get(id)?.parentId ?? null
  while (current !== null && !seen.has(current)) {
    seen.add(current)
    out.push(current)
    current = byId.get(current)?.parentId ?? null
  }
  return out
}
