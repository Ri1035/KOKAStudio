'use client'

import { memo, useState } from 'react'
import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react'
import { getImageUrl } from '@/lib/image-service'
import { entityTypeAccent } from '@/lib/entity-accent'
import { useSettings } from '@/lib/settings'
import { NODE_HANDLE, NODE_WRAPPER } from '@/lib/ui-tokens'
import { NODE_AVATAR_SIZE, NODE_CARD_SIZE, NODE_SIZE } from '@/features/relations/layout'
import { NodeOpenButton } from '@/features/relations/components/NodeOpenButton'
import { FIELD_LABELS } from '../card-layout'
import { CanvasTimeBadgeChip } from './CanvasTimeBadgeChip'
import type { CanvasEntityNodeData, CardCell, CardRow } from '../types'

function CellView({ cell, data }: { cell: CardCell; data: CanvasEntityNodeData }) {
  const { snapshot } = data
  if (cell.kind === 'image') {
    const url = snapshot.imageUrl ? getImageUrl(snapshot.imageUrl, snapshot.imageKind) : ''
    return url ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt="" className="h-16 w-full rounded-item object-cover" />
    ) : (
      <div className="grid h-16 w-full place-items-center rounded-item bg-paper-card font-serif text-ink-faint">
        {snapshot.label.slice(0, 1)}
      </div>
    )
  }
  if (cell.kind === 'field') {
    const value = snapshot.fields?.[cell.field ?? ''] ?? ''
    return (
      <div className="min-w-0 text-caption leading-4 text-ink">
        <span className="text-ink-faint">{FIELD_LABELS[cell.field ?? ''] ?? cell.field}：</span>
        <span className="truncate">{value || '—'}</span>
      </div>
    )
  }
  if (cell.kind === 'tags') {
    const tags = snapshot.tags ?? []
    return (
      <div className="flex min-w-0 flex-wrap gap-1">
        {tags.length === 0 ? (
          <span className="text-caption text-ink-faint">—</span>
        ) : (
          tags.slice(0, 6).map((tag) => (
            <span key={tag} className="rounded-item bg-paper-card px-1 text-micro text-ink-muted">
              {tag}
            </span>
          ))
        )}
      </div>
    )
  }
  return (
    <div className="min-w-0 whitespace-pre-wrap text-caption leading-4 text-ink">
      {cell.text || '—'}
    </div>
  )
}

function RowView({ row, data }: { row: CardRow; data: CanvasEntityNodeData }) {
  const cells = row.mode === 'merged' ? row.cells.slice(0, 1) : row.cells
  const columns = row.mode === 'merged' ? 1 : Math.max(1, cells.length)
  return (
    <div
      className="grid gap-1 border-t border-line pt-1"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {cells.map((cell) => (
        <CellView key={cell.id} cell={cell} data={data} />
      ))}
    </div>
  )
}

/**
 * 画布实体卡。M7 起支持卡片排版（头部 + 无限行/列）、缩放、折叠、resize。
 * 无 layout 时回退到关系图口径的简单视图。
 */
export const CanvasEntityNode = memo(function CanvasEntityNode({ data, selected }: NodeProps) {
  const nodeData = data as CanvasEntityNodeData
  const { settings } = useSettings()
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const { snapshot, unavailable, onOpen, layout, scale = 1, collapsed, size, onResize, timeBadge, timeBadges, dimmed } = nodeData
  const label = snapshot.label
  const src = snapshot.imageUrl
  const url = src ? getImageUrl(src, snapshot.imageKind) : ''
  const showImage = Boolean(url) && url !== failedSrc
  const entityType = nodeData.ref.entityType
  const typeAccent = entityTypeAccent(entityType)
  const isAvatar = entityType === 'character'
  const imgLoading = settings.performanceMode ? 'lazy' : 'eager'
  const imgDecoding = settings.performanceMode ? 'async' : 'sync'

  const openButton = selected && onOpen && !unavailable ? <NodeOpenButton onOpen={onOpen} /> : null

  if (layout) {
    const width = size?.w ?? 220
    const height = size?.h
    return (
      <div
        className={`${NODE_WRAPPER} relative ${unavailable ? 'opacity-60' : ''} ${dimmed ? 'opacity-30' : ''}`}
        style={{ width, ...(height ? { height } : {}) }}
        title={unavailable ? `${label} · 原条目不可用` : label}
      >
        <Handle type="target" position={Position.Left} id="in" className={NODE_HANDLE} />
        <Handle type="source" position={Position.Right} id="out" className={NODE_HANDLE} />
        <NodeResizer
          isVisible={selected}
          minWidth={140}
          minHeight={80}
          onResize={(_event, params) => onResize?.(params.width, params.height)}
        />
        {openButton}
        <div
          className="flex w-full flex-col gap-1 rounded-item border border-line bg-paper-card p-2"
          style={{
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            borderLeftColor: typeAccent,
            borderLeftWidth: 3,
            // resize 的高度要真的落在卡片上，否则垂直拖拽只是改了个存起来没人用的数
            ...(height ? { minHeight: '100%' } : {}),
          }}
        >
          {layout.header.image ? (
            showImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={url}
                alt=""
                loading={imgLoading}
                decoding={imgDecoding}
                onError={() => setFailedSrc(url)}
                className="h-24 w-full rounded-item object-cover"
              />
            ) : (
              <div className="grid h-24 w-full place-items-center rounded-item bg-paper font-serif text-2xl" style={{ color: typeAccent }}>
                {label.slice(0, 1)}
              </div>
            )
          ) : null}
          {layout.header.title ? (
            <div className={`truncate text-body leading-5 ${unavailable ? 'text-ink-faint line-through' : 'text-ink'}`}>
              {label}
            </div>
          ) : null}
          {layout.header.summary && snapshot.subtitle && ![...(timeBadges ?? []), ...(timeBadge ? [timeBadge] : [])].some((badge) => (badge.label ?? badge.date) === snapshot.subtitle) ? (
            <div className="truncate text-caption text-ink-muted">{snapshot.subtitle}</div>
          ) : null}
          <CanvasTimeBadgeChip badge={timeBadge} badges={timeBadges} />
          {!collapsed
            ? layout.rows.map((row) => <RowView key={row.id} row={row} data={nodeData} />)
            : null}
        </div>
      </div>
    )
  }

  const nodeSize = NODE_SIZE[entityType]
  return (
    <div
      className={`${NODE_WRAPPER} relative ${unavailable ? 'opacity-60' : ''} ${dimmed ? 'opacity-30' : ''}`}
      style={{ width: nodeSize.w, height: nodeSize.h }}
      title={
        unavailable
          ? `${label} · 原条目不可用`
          : snapshot.subtitle
            ? `${label} · ${snapshot.subtitle}`
            : label
      }
    >
      <Handle type="target" position={Position.Left} id="in" className={NODE_HANDLE} />
      <Handle type="source" position={Position.Right} id="out" className={NODE_HANDLE} />
      {openButton}
      {isAvatar ? (
        <div
          style={{ width: NODE_AVATAR_SIZE, height: NODE_AVATAR_SIZE, borderColor: selected ? undefined : typeAccent }}
          className={`shrink-0 overflow-hidden rounded-full border bg-paper-card transition-colors ${
            selected ? 'border-ink' : 'border-line group-hover:border-line-hover'
          }`}
        >
          {showImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={url}
              alt=""
              loading={imgLoading}
              decoding={imgDecoding}
              onError={() => setFailedSrc(url)}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="grid h-full w-full place-items-center font-serif text-xl" style={{ color: typeAccent }}>
              {label.slice(0, 1)}
            </span>
          )}
        </div>
      ) : (
        <div
          style={{ width: NODE_CARD_SIZE.w, height: NODE_CARD_SIZE.h, borderColor: selected ? undefined : typeAccent }}
          className={`shrink-0 overflow-hidden rounded-item border bg-paper-card transition-colors ${
            selected ? 'border-ink' : 'border-line group-hover:border-line-hover'
          }`}
        >
          {showImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={url}
              alt=""
              loading={imgLoading}
              decoding={imgDecoding}
              onError={() => setFailedSrc(url)}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="grid h-full w-full place-items-center font-serif text-2xl" style={{ color: typeAccent }}>
              {label.slice(0, 1)}
            </span>
          )}
        </div>
      )}
      <span
        className={`graph-node-label block w-full truncate text-center text-caption leading-4 ${
          unavailable ? 'text-ink-faint line-through' : 'text-ink'
        }`}
      >
        {label}
      </span>
      <CanvasTimeBadgeChip badge={timeBadge} badges={timeBadges} className="mt-0.5 justify-center" />
    </div>
  )
})