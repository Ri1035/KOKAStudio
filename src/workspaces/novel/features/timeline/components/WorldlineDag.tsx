'use client'

/**
 * 分支 DAG（T3-3）：事件是节点，关系与世系岔出是边。
 *
 * 只读：位置由 dagre 计算，拖动不改库，也不新增任何表。
 * 数据仍是同一份 `TimelineEvent[]` + `Worldline[]`，点击选中、双击打开事件。
 */
import { useEffect, useMemo, useRef } from 'react'
import {
  Background,
  BackgroundVariant,
  Handle,
  MarkerType,
  Panel,
  Position,
  ReactFlow,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Maximize2 } from 'lucide-react'

import { Tip } from '@/components/ui/tooltip'
import { CENTER_STATE, ICON_BTN_MD } from '@/lib/ui-tokens'
import type { Worldline } from '@/features/worldlines/types'
import type { TimelineEvent } from '../types'
import {
  buildTimelineDag,
  DAG_NODE_HEIGHT,
  DAG_NODE_WIDTH,
} from '../dag-model'

const MIN_ZOOM = 0.2

interface DagNodeData extends Record<string, unknown> {
  eventId: number
  title: string
  time: string
  lineName: string
  color: string
  selected: boolean
  onSelect: () => void
  onOpen: () => void
}

type DagNode = Node<DagNodeData, 'event'>

interface DagEdgeData extends Record<string, unknown> {
  fromId: number
  toId: number
  kind: 'relation' | 'branch' | 'merge' | 'sequence'
  selected: boolean
}

type DagEdge = Edge<DagEdgeData>

interface WorldlineDagProps {
  events: readonly TimelineEvent[]
  worldlines: readonly Worldline[]
  selectedEventId: number | null
  onSelectEvent: (id: number) => void
  onOpenEvent: (id: number) => void
  onClearSelection: () => void
}

function EventDagNode({ data }: NodeProps<DagNode>) {
  return (
    <div
      className="flex h-full w-full cursor-pointer flex-col justify-center gap-1 rounded-item border bg-paper px-3"
      style={{ borderColor: data.selected ? 'var(--color-ink)' : 'var(--color-line)' }}
      role="button"
      tabIndex={0}
      data-dag-event={data.eventId}
      aria-label={`${data.title} ${data.time}`}
      onClick={(event) => {
        event.stopPropagation()
        if (data.selected) data.onOpen()
        else data.onSelect()
      }}
      onDoubleClick={(event) => {
        event.stopPropagation()
        data.onOpen()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          data.onOpen()
        }
      }}
    >
      <Handle
        type="target"
        position={Position.Top}
        isConnectable={false}
        className="!h-1.5 !w-1.5 !border-0 !bg-transparent"
      />
      <div className="flex min-w-0 items-center gap-1.5">
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ background: data.color }}
          aria-hidden
        />
        <span className="truncate text-caption font-medium text-ink" title={data.title}>
          {data.title}
        </span>
      </div>
      <div className="flex min-w-0 items-center justify-between gap-2 text-micro text-ink-faint">
        <span className="truncate">{data.lineName}</span>
        <span className="shrink-0 tabular-nums">{data.time}</span>
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        isConnectable={false}
        className="!h-1.5 !w-1.5 !border-0 !bg-transparent"
      />
    </div>
  )
}

const nodeTypes = { event: EventDagNode }

/** 结构变化（筛选 / 关系变化）后重新适应视图；选中变化不重排 */
function DagFitView({ signature }: { signature: string }) {
  const { fitView } = useReactFlow()
  const last = useRef(signature)

  useEffect(() => {
    if (last.current === signature) return
    last.current = signature
    const timer = setTimeout(() => {
      void fitView({ padding: 0.2, duration: 220, minZoom: MIN_ZOOM })
    }, 120)
    return () => clearTimeout(timer)
  }, [signature, fitView])

  return null
}

function DagTools() {
  const { fitView } = useReactFlow()
  return (
    <Panel position="top-right">
      <Tip label="适应视图">
        <button
          type="button"
          onClick={() => void fitView({ padding: 0.2, duration: 220, minZoom: MIN_ZOOM })}
          className={`${ICON_BTN_MD} bg-paper/90 backdrop-blur-sm`}
          aria-label="适应视图"
        >
          <Maximize2 size={14} strokeWidth={2} />
        </button>
      </Tip>
    </Panel>
  )
}

export function WorldlineDag({
  events,
  worldlines,
  selectedEventId,
  onSelectEvent,
  onOpenEvent,
  onClearSelection,
}: WorldlineDagProps) {
  /** 布局 / 边构造在 `dag-model`，与 PNG 导出共用；这里只注入交互回调与选中态 */
  const structure = useMemo(() => buildTimelineDag(events, worldlines), [events, worldlines])

  const nodes = useMemo<DagNode[]>(
    () =>
      structure.nodes.map((node) => ({
        id: String(node.eventId),
        type: 'event',
        position: { x: node.x, y: node.y },
        data: {
          eventId: node.eventId,
          title: node.title,
          time: node.time,
          lineName: node.lineName,
          color: node.color,
          selected: selectedEventId !== null && node.eventId === selectedEventId,
          onSelect: () => onSelectEvent(node.eventId),
          onOpen: () => onOpenEvent(node.eventId),
        },
        style: { width: DAG_NODE_WIDTH, height: DAG_NODE_HEIGHT },
        draggable: false,
        connectable: false,
      })),
    [structure, selectedEventId, onSelectEvent, onOpenEvent],
  )

  const edges = useMemo<DagEdge[]>(
    () =>
      structure.edges.map((edge) => {
        const selected =
          selectedEventId !== null &&
          (edge.fromId === selectedEventId || edge.toId === selectedEventId)
        const color = selected
          ? 'var(--color-ink)'
          : edge.kind === 'branch' || edge.kind === 'merge'
            ? (edge.color ?? 'var(--color-line-hover)')
            : edge.kind === 'sequence'
              ? 'var(--color-line)'
              : 'var(--color-line-hover)'
        const dash =
          edge.kind === 'branch'
            ? '4 3'
            : edge.kind === 'merge'
              ? '2 2'
              : edge.kind === 'sequence'
                ? '2 3'
                : undefined
        return {
          id: edge.id,
          source: String(edge.fromId),
          target: String(edge.toId),
          label: edge.kind === 'sequence' ? undefined : edge.label,
          type: 'smoothstep',
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: edge.kind === 'sequence' ? 10 : 14,
            height: edge.kind === 'sequence' ? 10 : 14,
            color,
          },
          style: {
            stroke: color,
            strokeWidth:
              edge.kind === 'branch' || edge.kind === 'merge'
                ? 1.5
                : edge.kind === 'sequence'
                  ? 1
                  : 1.2,
            strokeDasharray: dash,
            opacity: selected ? 1 : edge.kind === 'sequence' ? 0.45 : 0.85,
          },
          labelStyle: { fill: 'var(--color-ink-muted)', fontSize: 11 },
          labelBgStyle: { fill: 'var(--color-paper)', fillOpacity: 0.9 },
          labelBgPadding: [4, 2],
          labelBgBorderRadius: 4,
          data: {
            fromId: edge.fromId,
            toId: edge.toId,
            kind: edge.kind,
            selected,
          },
        }
      }),
    [structure, selectedEventId],
  )

  if (structure.nodes.length === 0) {
    return (
      <div className={CENTER_STATE}>
        <p className="text-body leading-5 text-ink-muted">暂无可展示的事件</p>
      </div>
    )
  }

  return (
    <div className="relative min-h-0 flex-1">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.2, minZoom: MIN_ZOOM }}
        minZoom={MIN_ZOOM}
        maxZoom={1.6}
        nodesDraggable={false}
        nodesConnectable={false}
        onPaneClick={onClearSelection}
        proOptions={{ hideAttribution: true }}
        className="bg-paper"
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="var(--color-line)" />
        <DagFitView signature={structure.signature} />
        <DagTools />
      </ReactFlow>
    </div>
  )
}
