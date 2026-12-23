'use client'

/**
 * 世界线管理：新建 / 改名 / 改色 / 改类型 / 改父线 / 删除。
 *
 * 删除只摘事件引用（`clearWorldlineReferences`），绝不删事件；
 * 主线不可删除。所有修改都先落盘再换内存（见 store）。
 */
import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { ColorField } from '@/components/shared/ColorField'
import { BTN_PRIMARY, BTN_QUIET, INPUT_BOX, ROUND_CONTROL } from '@/lib/ui-tokens'
import { useEventList } from '@/features/events/hooks/useEvents'
import type { Event } from '@/types'
import { toast } from 'sonner'
import {
  MAIN_WORLDLINE_ID,
  WORLDLINE_KINDS,
  worldlineDescendants,
  worldlineKindMeta,
  worldlineMergeTargets,
  type Worldline,
  type WorldlineKind,
  type WorldlinePatch,
} from '../types'
import {
  createWorldline,
  deleteWorldline,
  updateWorldline,
  useWorldlines,
} from '../store'
import { clearWorldlineReferences } from '../events'

function WorldlineRow({
  line,
  lines,
  events,
  onRequestDelete,
}: {
  line: Worldline
  lines: Worldline[]
  events: Event[]
  onRequestDelete: (line: Worldline) => void
}) {
  const [name, setName] = useState(line.name)
  const [busy, setBusy] = useState(false)
  const isMain = line.id === MAIN_WORLDLINE_ID
  const excluded = worldlineDescendants(lines, line.id)
  const mergeTargets = isMain ? [] : worldlineMergeTargets(lines, line.id)
  const mergeTarget = lines.find((candidate) => candidate.id === line.mergeIntoId)

  useEffect(() => {
    setName(line.name)
  }, [line.name])

  const commitName = async () => {
    const next = name.trim()
    if (next === '' || next === line.name) {
      setName(line.name)
      return
    }
    setBusy(true)
    try {
      await updateWorldline(line.id, { name: next })
    } catch (error) {
      toast.error('改名失败', { description: error instanceof Error ? error.message : String(error) })
      setName(line.name)
    } finally {
      setBusy(false)
    }
  }

  const patch = async (input: WorldlinePatch) => {
    setBusy(true)
    try {
      await updateWorldline(line.id, input)
    } catch (error) {
      toast.error('保存世界线失败', {
        description: error instanceof Error ? error.message : String(error),
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="flex flex-col gap-2 border-b border-line py-3 last:border-b-0">
      <div className="flex items-center gap-2">
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: line.color }}
          aria-hidden
        />
        <input
          value={name}
          aria-label="世界线名称"
          disabled={busy}
          onChange={(event) => setName(event.currentTarget.value)}
          onBlur={() => void commitName()}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              event.currentTarget.blur()
            }
          }}
          className={`${INPUT_BOX} h-8 min-w-0 flex-1`}
        />
        <select
          value={line.kind}
          aria-label="世界线类型"
          disabled={isMain || busy}
          onChange={(event) => void patch({ kind: event.currentTarget.value as WorldlineKind })}
          className={`${INPUT_BOX} h-8 w-24 shrink-0 text-caption`}
        >
          {WORLDLINE_KINDS.filter((kind) => isMain || kind.value !== 'main').map((kind) => (
            <option key={kind.value} value={kind.value}>
              {kind.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => onRequestDelete(line)}
          disabled={isMain || busy}
          aria-label={`删除世界线 ${line.name}`}
          title={isMain ? '主线不能删除' : '删除世界线'}
          className={`grid h-8 w-8 shrink-0 place-items-center ${ROUND_CONTROL} ${
            isMain ? 'cursor-default text-ink-faint' : 'text-ink-muted hover:text-error'
          }`}
        >
          <Trash2 size={14} strokeWidth={2} />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3 pl-4">
        <label className="flex shrink-0 items-center gap-1.5 text-micro text-ink-faint">
          父线
          <select
            value={line.parentId ?? ''}
            aria-label="父线"
            disabled={isMain || busy}
            onChange={(event) => void patch({ parentId: event.currentTarget.value || null })}
            className={`${INPUT_BOX} h-7 w-28 text-caption`}
          >
            <option value="">无</option>
            {lines
              .filter((candidate) => !excluded.has(candidate.id))
              .map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.name}
                </option>
              ))}
          </select>
        </label>
        {!isMain ? (
          <label className="flex shrink-0 items-center gap-1.5 text-micro text-ink-faint">
            岔出事件
            <select
              value={line.forkEventId ?? ''}
              aria-label="岔出事件"
              disabled={busy}
              onChange={(event) =>
                void patch({
                  forkEventId: event.currentTarget.value === '' ? null : Number(event.currentTarget.value),
                })
              }
              className={`${INPUT_BOX} h-7 w-36 text-caption`}
            >
              <option value="">自动（首个事件）</option>
              {line.forkEventId !== undefined && !events.some((event) => event.id === line.forkEventId) ? (
                <option value={line.forkEventId}>已删除的事件</option>
              ) : null}
              {events.map((event) => (
                <option key={event.id} value={event.id}>
                  {event.title}
                  {event.time ? ` · ${event.time}` : ''}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {!isMain ? (
          <label className="flex shrink-0 items-center gap-1.5 text-micro text-ink-faint">
            汇入
            <select
              value={line.mergeIntoId ?? ''}
              aria-label="汇入世界线"
              disabled={busy}
              onChange={(event) =>
                void patch({
                  mergeIntoId: event.currentTarget.value === '' ? null : event.currentTarget.value,
                })
              }
              className={`${INPUT_BOX} h-7 w-28 text-caption`}
            >
              <option value="">不汇合</option>
              {mergeTargets.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {!isMain ? (
          <label className="flex shrink-0 items-center gap-1.5 text-micro text-ink-faint">
            汇合事件
            <select
              value={line.mergeEventId ?? ''}
              aria-label="汇合事件"
              disabled={busy || line.mergeIntoId === undefined}
              onChange={(event) =>
                void patch({
                  mergeEventId:
                    event.currentTarget.value === '' ? null : Number(event.currentTarget.value),
                })
              }
              className={`${INPUT_BOX} h-7 w-36 text-caption`}
            >
              <option value="">自动（源线最后一个事件）</option>
              {line.mergeEventId !== undefined &&
              !events.some((event) => event.id === line.mergeEventId) ? (
                <option value={line.mergeEventId}>已删除的事件</option>
              ) : null}
              {events.map((event) => (
                <option key={event.id} value={event.id}>
                  {event.title}
                  {event.time ? ` · ${event.time}` : ''}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="min-w-0 flex-1">
          <ColorField
            value={line.color}
            options={WORLDLINE_KINDS.map((kind) => ({ name: kind.label, value: kind.color }))}
            onChange={(color) => {
              if (color !== undefined) void patch({ color })
            }}
            allowClear={false}
          />
        </div>
      </div>
      <p className="pl-4 text-micro text-ink-faint">
        {worldlineKindMeta(line.kind).label}
        {line.direction === 'reverse' ? ' · 从右往左读' : ''}
        {mergeTarget ? ` · 汇入 ${mergeTarget.name}` : ''}
        {isMain ? ' · 内置主线，不可删除' : ''}
      </p>
    </li>
  )
}

export function WorldlineManagerDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const lines = useWorldlines()
  const { events } = useEventList()
  const [creating, setCreating] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Worldline | null>(null)
  const [deleting, setDeleting] = useState(false)

  const handleCreate = async () => {
    setCreating(true)
    try {
      let index = lines.length
      let name = `新世界线 ${index}`
      while (lines.some((line) => line.name === name)) {
        index += 1
        name = `新世界线 ${index}`
      }
      await createWorldline({ name, kind: 'parallel', parentId: MAIN_WORLDLINE_ID })
    } catch (error) {
      toast.error('新建世界线失败', {
        description: error instanceof Error ? error.message : String(error),
      })
    } finally {
      setCreating(false)
    }
  }

  const handleDelete = async () => {
    if (deleteTarget === null) return
    setDeleting(true)
    try {
      await deleteWorldline(deleteTarget.id)
      await clearWorldlineReferences(deleteTarget.id)
      toast.success(`已删除世界线「${deleteTarget.name}」`)
      setDeleteTarget(null)
    } catch (error) {
      toast.error('删除世界线失败', {
        description: error instanceof Error ? error.message : String(error),
      })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="flex flex-col overflow-hidden"
          style={{
            width: 'min(680px, calc(100vw - 2rem))',
            maxWidth: 'min(680px, calc(100vw - 2rem))',
            maxHeight: 'min(720px, calc(100vh - 2rem))',
          }}
        >
          <DialogHeader>
            <DialogTitle>世界线</DialogTitle>
            <DialogDescription className="text-caption text-ink-faint">
              每条线在时间线上占一行；事件可以同时属于多条线。删除线不会删除事件。
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <ul className="flex flex-col">
              {lines.map((line) => (
                <WorldlineRow
                  key={line.id}
                  line={line}
                  lines={lines}
                  events={events}
                  onRequestDelete={setDeleteTarget}
                />
              ))}
            </ul>
          </div>

          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line pt-3">
            <button
              type="button"
              onClick={() => void handleCreate()}
              disabled={creating}
              className={`${BTN_QUIET} inline-flex h-8 items-center gap-1.5 px-3 text-caption`}
            >
              <Plus size={14} strokeWidth={2} />
              新建世界线
            </button>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className={`${BTN_PRIMARY} h-8 px-4 text-caption`}
            >
              完成
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(next) => {
          if (!next) setDeleteTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除世界线</AlertDialogTitle>
            <AlertDialogDescription>
              确认删除「{deleteTarget?.name}」？事件会保留，只是不再属于这条线。此操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleDelete()} disabled={deleting}>
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
