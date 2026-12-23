'use client'

import { memo } from 'react'
import type { NodeProps } from '@xyflow/react'
import { Handle, Position } from '@xyflow/react'
import { X } from 'lucide-react'
import { ICON_BTN, NODE_HANDLE } from '@/lib/ui-tokens'
import { Tip } from '@/components/ui/tooltip'
import { useDevice } from '@/lib/use-device'
import { CanvasTimeBadgeChip } from './CanvasTimeBadgeChip'
import type { CanvasNoteNodeData } from '../types'

export const CanvasNoteNode = memo(function CanvasNoteNode({ data, selected }: NodeProps) {
  const nodeData = data as CanvasNoteNodeData
  const { isMobile } = useDevice()

  return (
    <div
      className={`group relative flex h-[120px] w-[180px] flex-col rounded-item border bg-paper-card p-2 transition-colors ${
        selected ? 'border-ink' : 'border-line'
      } ${nodeData.dimmed ? 'opacity-30' : ''}`}
    >
      <Handle type="target" position={Position.Left} id="in" className={NODE_HANDLE} />
      <Handle type="source" position={Position.Right} id="out" className={NODE_HANDLE} />
      <div className="mb-1 flex items-center justify-between">
        <span className="flex items-center gap-1 text-micro text-ink-faint">
          便签
          <CanvasTimeBadgeChip badge={nodeData.timeBadge} badges={nodeData.timeBadges} />
        </span>
        <Tip label="删除便签">
          <button
            type="button"
            aria-label="删除便签"
            className={`${ICON_BTN} nodrag h-5 w-5 max-md:hidden`}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation()
              nodeData.onRemove()
            }}
          >
            <X size={12} strokeWidth={2} />
          </button>
        </Tip>
      </div>
      <textarea
        className="nodrag nowheel h-full w-full resize-none bg-transparent text-body leading-5 text-ink placeholder:text-ink-faint focus:outline-none"
        value={nodeData.text}
        placeholder="写一句提示"
        readOnly={isMobile}
        onChange={(event) => nodeData.onChange(event.target.value)}
        onPointerDown={(event) => event.stopPropagation()}
      />
    </div>
  )
})