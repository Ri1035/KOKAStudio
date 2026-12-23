/**
 * 分支 DAG 的纯几何层（T3-3 抽出，T3-4 与导出共用）。
 *
 * 事件 = 节点，关系 / 世界线岔出 / 同线时间顺序 = 边；位置由 dagre 计算。
 * 页面（`WorldlineDag`）与 PNG 导出都调用这里，避免两套布局算法给出不同结论。
 */
import dagre from '@dagrejs/dagre'

import {
  MAIN_WORLDLINE_ID,
  matchesWorldline,
  type Worldline,
} from '@/features/worldlines/types'
import { compareTimelineEvents, compareTimelineTime } from './time-order'
import type { TimelineEvent } from './types'

export const DAG_NODE_WIDTH = 200
export const DAG_NODE_HEIGHT = 64

export interface DagGraphNode {
  eventId: number
  title: string
  time: string
  /** 事件所属世界线的显示名（多条用 / 连接） */
  lineName: string
  color: string
  /** dagre 布局后的左上角 */
  x: number
  y: number
}

export interface DagGraphEdge {
  id: string
  fromId: number
  toId: number
  label: string
  /** relation = 用户写的关系；branch = 世界线岔出；merge = 世界线汇合；sequence = 同线时间顺序 */
  kind: 'relation' | 'branch' | 'merge' | 'sequence'
  color?: string
}

export interface TimelineDagGraph {
  nodes: DagGraphNode[]
  edges: DagGraphEdge[]
  /** 结构签名：只有节点集合变化才需要重新 fitView */
  signature: string
}

/** 事件的主色与线名：多条线时取第一条副线做颜色，线名全部列出 */
export function lineOfEvent(
  event: TimelineEvent,
  lineById: ReadonlyMap<string, Worldline>,
): { color: string; name: string } {
  const lines = (event.worldlines ?? [])
    .map((id) => lineById.get(id))
    .filter((line): line is Worldline => line !== undefined)
  const unique = [...new Map(lines.map((line) => [line.id, line])).values()]
  const primary = unique.find((line) => line.id !== MAIN_WORLDLINE_ID) ?? unique[0]
  const main = lineById.get(MAIN_WORLDLINE_ID)
  return {
    color: primary?.color ?? main?.color ?? 'var(--oc-accent-1)',
    name: unique.length > 0 ? unique.map((line) => line.name).join(' / ') : (main?.name ?? '主线'),
  }
}

function pairKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`
}

export function buildTimelineDag(
  events: readonly TimelineEvent[],
  worldlines: readonly Worldline[],
): TimelineDagGraph {
  const realEvents = events.filter((event) => event.kind === undefined)
  const lineById = new Map(worldlines.map((line) => [line.id, line]))
  const nodeById = new Map<number, DagGraphNode>()
  const nodes: DagGraphNode[] = []

  for (const event of realEvents) {
    const line = lineOfEvent(event, lineById)
    const node: DagGraphNode = {
      eventId: event.id,
      title: event.title,
      time: event.time,
      lineName: line.name,
      color: line.color,
      x: 0,
      y: 0,
    }
    nodeById.set(event.id, node)
    nodes.push(node)
  }

  const edges: DagGraphEdge[] = []
  const seenPairs = new Set<string>()

  // 关系边：两端都在视图里才画；同一对事件只留一条
  for (const event of realEvents) {
    for (const relation of event.relations ?? []) {
      if (relation.targetId === event.id || !nodeById.has(relation.targetId)) continue
      const key = pairKey(event.id, relation.targetId)
      if (seenPairs.has(key)) continue
      seenPairs.add(key)
      edges.push({
        id: `rel:${event.id}-${relation.targetId}`,
        fromId: event.id,
        toId: relation.targetId,
        label: relation.relation,
        kind: 'relation',
      })
    }
  }

  // 岔出边：父线的岔出事件 → 子线最早的事件；没有岔出事件就不猜
  for (const line of worldlines) {
    if (line.parentId === null || line.forkEventId === undefined) continue
    if (!nodeById.has(line.forkEventId)) continue
    const childEvents = realEvents
      .filter(
        (event) =>
          event.id !== line.forkEventId && matchesWorldline(event.worldlines, line.id),
      )
      .sort(compareTimelineEvents)
    const first = childEvents[0]
    if (!first || !nodeById.has(first.id)) continue
    const key = pairKey(line.forkEventId, first.id)
    if (seenPairs.has(key)) continue
    seenPairs.add(key)
    edges.push({
      id: `branch:${line.id}`,
      fromId: line.forkEventId,
      toId: first.id,
      label: '岔出',
      kind: 'branch',
      color: line.color,
    })
  }

  // 汇合边：源线在汇合事件（缺省最后一个事件）处 → 目标线之后最早的事件
  for (const line of worldlines) {
    if (line.mergeIntoId === undefined || line.mergeIntoId === line.id) continue
    const targetLine = lineById.get(line.mergeIntoId)
    if (!targetLine) continue
    const sourceEvents = realEvents
      .filter((event) => matchesWorldline(event.worldlines, line.id))
      .sort(compareTimelineEvents)
    const mergeEvent =
      line.mergeEventId !== undefined
        ? sourceEvents.find((event) => event.id === line.mergeEventId)
        : undefined
    const from = mergeEvent ?? sourceEvents[sourceEvents.length - 1]
    if (!from || !nodeById.has(from.id)) continue

    const targetNext = realEvents
      .filter((event) => {
        if (event.id === from.id || !matchesWorldline(event.worldlines, targetLine.id)) {
          return false
        }
        const order = compareTimelineTime(event.time, from.time)
        return order > 0 || (order === 0 && event.id > from.id)
      })
      .sort(compareTimelineEvents)[0]
    if (!targetNext || !nodeById.has(targetNext.id)) continue

    const key = pairKey(from.id, targetNext.id)
    if (seenPairs.has(key)) continue
    seenPairs.add(key)
    edges.push({
      id: `merge:${line.id}`,
      fromId: from.id,
      toId: targetNext.id,
      label: '汇合',
      kind: 'merge',
      color: targetLine.color,
    })
  }

  // 同线时间顺序：浅色细边，给分支 / 结局一条叙事骨架；已有关系、岔出或汇合边时让位
  for (const line of worldlines) {
    const lineEvents = realEvents
      .filter((event) => matchesWorldline(event.worldlines, line.id))
      .sort(compareTimelineEvents)
    for (let index = 1; index < lineEvents.length; index += 1) {
      const from = lineEvents[index - 1]
      const to = lineEvents[index]
      if (from.id === to.id) continue
      const key = pairKey(from.id, to.id)
      if (seenPairs.has(key)) continue
      seenPairs.add(key)
      edges.push({
        id: `seq:${line.id}:${from.id}-${to.id}`,
        fromId: from.id,
        toId: to.id,
        label: '',
        kind: 'sequence',
      })
    }
  }

  if (nodes.length > 0) {
    const graph = new dagre.graphlib.Graph()
    graph.setDefaultEdgeLabel(() => ({}))
    graph.setGraph({
      rankdir: 'TB',
      nodesep: 28,
      ranksep: 70,
      marginx: 24,
      marginy: 24,
    })
    for (const node of nodes) {
      graph.setNode(String(node.eventId), {
        width: DAG_NODE_WIDTH,
        height: DAG_NODE_HEIGHT,
      })
    }
    for (const edge of edges) {
      graph.setEdge(String(edge.fromId), String(edge.toId))
    }
    dagre.layout(graph)
    for (const node of nodes) {
      const point = graph.node(String(node.eventId))
      node.x = point.x - DAG_NODE_WIDTH / 2
      node.y = point.y - DAG_NODE_HEIGHT / 2
    }
  }

  return {
    nodes,
    edges,
    signature: nodes.map((node) => node.eventId).join('|'),
  }
}
