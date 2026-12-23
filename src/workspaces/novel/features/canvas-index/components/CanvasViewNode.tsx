'use client'

import { memo } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { Clock, GitBranch, Images, Table2 } from 'lucide-react'
import { NODE_HANDLE, NODE_WRAPPER } from '@/lib/ui-tokens'
import { NodeOpenButton } from '@/features/relations/components/NodeOpenButton'
import { VIEW_LABELS, type CanvasViewNodeData } from '../types'
import { CanvasTimeBadgeChip } from './CanvasTimeBadgeChip'

const VIEW_ICONS = {
  table: Table2,
  album: Images,
  timeline: Clock,
  relations: GitBranch,
} as const

/** 视图引用卡：指向表格/相册/时间线/关系图，点击打开对应板块。 */
export const CanvasViewNode = memo(function CanvasViewNode({ data, selected }: NodeProps) {
  const nodeData = data as CanvasViewNodeData
  const Icon = VIEW_ICONS[nodeData.view] ?? Table2
  const label = VIEW_LABELS[nodeData.view] ?? '视图'

  return (
    <div className={`${NODE_WRAPPER} group relative ${nodeData.dimmed ? 'opacity-30' : ''}`} style={{ width: 96, height: 84 }}>
      <Handle type="target" position={Position.Left} id="in" className={NODE_HANDLE} />
      <Handle type="source" position={Position.Right} id="out" className={NODE_HANDLE} />
      {selected && nodeData.onOpen ? <NodeOpenButton onOpen={nodeData.onOpen} /> : null}
      <CanvasTimeBadgeChip badge={nodeData.timeBadge} badges={nodeData.timeBadges} className="absolute left-1 top-1 z-10" />
      <div
        className={`flex h-[64px] w-[96px] flex-col items-center justify-center gap-1 rounded-item border bg-paper-card transition-colors ${
          selected ? 'border-ink' : 'border-line group-hover:border-line-hover'
        }`}
      >
        <Icon size={20} strokeWidth={2} className="text-ink-muted" />
        <span className="text-micro text-ink-faint">视图引用</span>
      </div>
      <span className="graph-node-label block w-full truncate text-center text-caption leading-4 text-ink">
        {label}
      </span>
    </div>
  )
})