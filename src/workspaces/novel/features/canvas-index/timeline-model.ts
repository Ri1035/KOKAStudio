export type WorldlineKind = 'main' | 'parallel' | 'good' | 'bad'

export interface Worldline {
  id: string
  name: string
  parentId: string | null
  kind: WorldlineKind
  color: string
  /** 分叉起点（抽象时间） */
  tStart: number
}

export interface TimelinePlacement {
  id: string
  worldlineId: string
  t: number
  nodeId?: string
  eventId?: number
  label?: string
}

export const WORLDLINE_KINDS: { value: WorldlineKind; label: string; color: string }[] = [
  { value: 'main', label: '主线', color: 'var(--oc-accent-1)' },
  { value: 'parallel', label: '平行', color: 'var(--oc-accent-5)' },
  { value: 'good', label: '好', color: 'var(--oc-accent-3)' },
  { value: 'bad', label: '坏', color: 'var(--oc-accent-7)' },
]

let seq = 0
function wlUid(prefix: string): string {
  seq += 1
  return `${prefix}-${Date.now().toString(36)}-${seq}`
}

export function createWorldline(
  name: string,
  kind: WorldlineKind,
  parentId: string | null,
  tStart: number,
): Worldline {
  return {
    id: wlUid('wl'),
    name,
    parentId,
    kind,
    color: WORLDLINE_KINDS.find((k) => k.value === kind)?.color ?? 'var(--oc-accent-1)',
    tStart,
  }
}

export function defaultWorldlines(): Worldline[] {
  return [createWorldline('主线', 'main', null, 0)]
}

/** 在 t 处分叉出子世界线（平行/好/坏）。 */
export function forkWorldline(parent: Worldline, kind: WorldlineKind, t: number): Worldline {
  const label = WORLDLINE_KINDS.find((k) => k.value === kind)?.label ?? '分支'
  return createWorldline(`${parent.name}·${label}`, kind, parent.id, t)
}

export function placementAt(placements: readonly TimelinePlacement[], t: number): TimelinePlacement[] {
  return placements.filter((p) => Math.abs(p.t - t) < 0.5)
}

/**
 * 从 placements + worldlines 反推每个节点最近一次绑定的徽标。
 * placements 是已持久化的真源；旧板没存 timeBadge 时也能恢复显示。
 */
export function timeBadgesByNode(
  placements: readonly TimelinePlacement[],
  worldlines: readonly Worldline[],
): Map<string, { t: number; color: string; worldlineId: string }> {
  const lineById = new Map(worldlines.map((line) => [line.id, line]))
  const result = new Map<string, { t: number; color: string; worldlineId: string }>()
  for (const placement of placements) {
    if (!placement.nodeId) continue
    const line = lineById.get(placement.worldlineId)
    if (!line) continue
    result.set(placement.nodeId, { t: placement.t, color: line.color, worldlineId: line.id })
  }
  return result
}