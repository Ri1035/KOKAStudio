'use client'

import { Plus, Trash2 } from 'lucide-react'
import { ICON_BTN, INPUT_BOX, PANEL_SOLID, ROUND_CONTROL } from '@/lib/ui-tokens'
import { Tip } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { createCell, createRow, FIELD_LABELS } from '../card-layout'
import type { CardLayout, CardRow, CanvasEntitySnapshot } from '../types'

interface Props {
  layout: CardLayout
  scale: number
  collapsed: boolean
  snapshot: CanvasEntitySnapshot
  onLayout: (next: CardLayout) => void
  onScale: (next: number) => void
  onCollapsed: (next: boolean) => void
  onClose: () => void
}

const CELL_KINDS: { value: 'image' | 'text' | 'field' | 'tags'; label: string }[] = [
  { value: 'text', label: '文本' },
  { value: 'image', label: '图片' },
  { value: 'field', label: '字段' },
  { value: 'tags', label: '标签' },
]

export function CanvasLayoutEditor({
  layout,
  scale,
  collapsed,
  snapshot,
  onLayout,
  onScale,
  onCollapsed,
  onClose,
}: Props) {
  const fieldOptions = Object.keys(snapshot.fields ?? {})

  const setRow = (rowId: string, updater: (row: CardRow) => CardRow) => {
    onLayout({ ...layout, rows: layout.rows.map((row) => (row.id === rowId ? updater(row) : row)) })
  }

  return (
    <div className={`absolute right-3 top-14 z-20 flex max-h-[75%] w-72 flex-col gap-2 overflow-y-auto p-2 ${PANEL_SOLID}`}>
      <div className="flex items-center justify-between border-b border-line pb-1.5">
        <span className="text-ui font-medium text-ink">卡片布局</span>
        <button type="button" className={`${ROUND_CONTROL} h-7 border border-line px-2 text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]`} onClick={onClose}>
          完成
        </button>
      </div>

      <div className="flex flex-wrap gap-2 text-caption text-ink">
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={layout.header.image}
            onChange={(e) => onLayout({ ...layout, header: { ...layout.header, image: e.target.checked } })}
          />
          头图
        </label>
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={layout.header.title}
            onChange={(e) => onLayout({ ...layout, header: { ...layout.header, title: e.target.checked } })}
          />
          标题
        </label>
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={layout.header.summary}
            onChange={(e) => onLayout({ ...layout, header: { ...layout.header, summary: e.target.checked } })}
          />
          摘要
        </label>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={collapsed} onChange={(e) => onCollapsed(e.target.checked)} />
          折叠
        </label>
      </div>

      <div className="flex items-center gap-2 text-caption text-ink">
        <span>缩放</span>
        <input
          type="range"
          min={0.5}
          max={2}
          step={0.1}
          value={scale}
          onChange={(e) => onScale(Number(e.target.value))}
          className="flex-1"
        />
        <span className="text-ink-faint">{scale.toFixed(1)}</span>
      </div>

      {layout.rows.map((row) => (
        <div key={row.id} className="flex flex-col gap-1 rounded-item border border-line p-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-pressed={row.mode === 'merged'}
              className={`${ROUND_CONTROL} h-6 border px-2 text-micro transition-colors ${
                row.mode === 'merged' ? 'border-ink bg-paper-card text-ink' : 'border-line text-ink-muted'
              }`}
              onClick={() => setRow(row.id, (r) => ({ ...r, mode: r.mode === 'merged' ? 'split' : 'merged' }))}
            >
              {row.mode === 'merged' ? '合并' : '分列'}
            </button>
            {row.mode === 'split' ? (
              <Tip label="加列">
                <button
                  type="button"
                  aria-label="加列"
                  className={ICON_BTN}
                  onClick={() => setRow(row.id, (r) => ({ ...r, cells: [...r.cells, createCell('text')] }))}
                >
                  <Plus size={12} strokeWidth={2} />
                </button>
              </Tip>
            ) : null}
            <Tip label="删行">
              <button
                type="button"
                aria-label="删行"
                className={`${ICON_BTN} ml-auto`}
                onClick={() => onLayout({ ...layout, rows: layout.rows.filter((r) => r.id !== row.id) })}
              >
                <Trash2 size={12} strokeWidth={2} />
              </button>
            </Tip>
          </div>
          {(row.mode === 'merged' ? row.cells.slice(0, 1) : row.cells).map((cell) => (
            <div key={cell.id} className="flex items-center gap-1">
              <select
                className={cn(INPUT_BOX, 'w-16 text-micro')}
                value={cell.kind}
                onChange={(e) =>
                  setRow(row.id, (r) => ({
                    ...r,
                    cells: r.cells.map((c) =>
                      c.id === cell.id ? { ...c, kind: e.target.value as typeof cell.kind } : c,
                    ),
                  }))
                }
              >
                {CELL_KINDS.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </select>
              {cell.kind === 'field' ? (
                <select
                  className={cn(INPUT_BOX, 'flex-1 text-micro')}
                  value={cell.field ?? ''}
                  onChange={(e) =>
                    setRow(row.id, (r) => ({
                      ...r,
                      cells: r.cells.map((c) => (c.id === cell.id ? { ...c, field: e.target.value } : c)),
                    }))
                  }
                >
                  <option value="">字段</option>
                  {fieldOptions.map((f) => (
                    <option key={f} value={f}>
                      {FIELD_LABELS[f] ?? f}
                    </option>
                  ))}
                </select>
              ) : cell.kind === 'text' ? (
                <input
                  className={cn(INPUT_BOX, 'flex-1 text-micro')}
                  value={cell.text ?? ''}
                  placeholder="文本"
                  onChange={(e) =>
                    setRow(row.id, (r) => ({
                      ...r,
                      cells: r.cells.map((c) => (c.id === cell.id ? { ...c, text: e.target.value } : c)),
                    }))
                  }
                />
              ) : (
                <span className="flex-1 text-micro text-ink-faint">
                  {cell.kind === 'image' ? '用实体图' : '用实体标签'}
                </span>
              )}
              {row.mode === 'split' ? (
                <Tip label="删列">
                  <button
                    type="button"
                    aria-label="删列"
                    className={ICON_BTN}
                    disabled={row.cells.length <= 1}
                    onClick={() =>
                      setRow(row.id, (r) => ({ ...r, cells: r.cells.filter((c) => c.id !== cell.id) }))
                    }
                  >
                    <Trash2 size={12} strokeWidth={2} />
                  </button>
                </Tip>
              ) : null}
            </div>
          ))}
        </div>
      ))}

      <button
        type="button"
        className={`${ROUND_CONTROL} h-8 border border-line px-2 text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]`}
        onClick={() => onLayout({ ...layout, rows: [...layout.rows, createRow('merged')] })}
      >
        加行
      </button>
    </div>
  )
}