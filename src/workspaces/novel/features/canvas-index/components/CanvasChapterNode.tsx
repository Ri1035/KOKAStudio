'use client'

import { memo } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { BookText } from 'lucide-react'
import { NODE_HANDLE, NODE_WRAPPER } from '@/lib/ui-tokens'
import { NodeOpenButton } from '@/features/relations/components/NodeOpenButton'
import type { CanvasChapterNodeData } from '../types'
import { CanvasTimeBadgeChip } from './CanvasTimeBadgeChip'

/** 章节卡：引用小说章节，点击打开小说并定位该章。 */
export const CanvasChapterNode = memo(function CanvasChapterNode({ data, selected }: NodeProps) {
  const nodeData = data as CanvasChapterNodeData
  return (
    <div
      className={`${NODE_WRAPPER} group relative ${nodeData.dimmed ? 'opacity-30' : ''}`}
      style={{ width: 96, height: 84 }}
      title={nodeData.title}
    >
      <Handle type="target" position={Position.Left} id="in" className={NODE_HANDLE} />
      <Handle type="source" position={Position.Right} id="out" className={NODE_HANDLE} />
      {selected && nodeData.onOpen ? <NodeOpenButton onOpen={nodeData.onOpen} /> : null}
      <CanvasTimeBadgeChip badge={nodeData.timeBadge} badges={nodeData.timeBadges} className="absolute left-1 top-1 z-10" />
      <div
        className={`flex h-[64px] w-[96px] flex-col items-center justify-center gap-1 rounded-item border bg-paper-card transition-colors ${
          selected ? 'border-ink' : 'border-line group-hover:border-line-hover'
        }`}
      >
        <BookText size={20} strokeWidth={2} className="text-ink-muted" />
        <span className="text-micro text-ink-faint">章节</span>
      </div>
      <span className="graph-node-label block w-full truncate text-center text-caption leading-4 text-ink">
        {nodeData.title}
      </span>
    </div>
  )
})