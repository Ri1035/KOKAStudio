'use client'

import { useState, type FormEvent } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { BTN_PRIMARY, BTN_QUIET, FIELD_INPUT, FIELD_LABEL, FIELD_ROW } from '@/lib/ui-tokens'
import { normalizeGoal, type WritingGoal } from '../progress'

type WritingGoalValidation =
  | { ok: true; goal: WritingGoal }
  | { ok: false; error: string }

/** Number('') 会静默得到 0；先校验原始输入，再沿用既有 normalizeGoal 业务边界。 */
export function validateWritingGoalInput(daily: string, total: string, deadline: string): WritingGoalValidation {
  if (daily.trim() === '' || total.trim() === '') {
    return { ok: false, error: '请填写每日目标和全书目标字数' }
  }
  const dailyTarget = Number(daily)
  const totalTarget = Number(total)
  if (!Number.isFinite(dailyTarget) || dailyTarget < 0 || !Number.isFinite(totalTarget) || totalTarget < 0) {
    return { ok: false, error: '目标字数需要是 0 或正数' }
  }
  return {
    ok: true,
    goal: normalizeGoal({ dailyTarget, totalTarget, deadline: deadline || null }),
  }
}

/**
 * 写作目标编辑。组件只在打开时挂载（父级条件渲染），
 * 所以初始值直接用 props 初始化即可，不需要 effect 回灌。
 */
export function WritingGoalDialog({
  onOpenChange,
  goal,
  onSave,
}: {
  onOpenChange: (open: boolean) => void
  goal: WritingGoal
  onSave: (goal: WritingGoal) => void
}) {
  const [daily, setDaily] = useState(String(goal.dailyTarget))
  const [total, setTotal] = useState(String(goal.totalTarget))
  const [deadline, setDeadline] = useState(goal.deadline ?? '')
  const [error, setError] = useState<string | null>(null)

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const result = validateWritingGoalInput(daily, total, deadline)
    if (!result.ok) {
      setError(result.error)
      return
    }
    onSave(result.goal)
    onOpenChange(false)
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>写作目标</DialogTitle>
            <DialogDescription>
              只记录进度，不会改变正文。每日目标设为 0 表示不设每日目标。
            </DialogDescription>
          </DialogHeader>

          <label className={FIELD_ROW}>
            <span className={FIELD_LABEL}>每日目标</span>
            <span className="flex items-center gap-1.5">
              <input
                type="number"
                required
                min={0}
                max={100000}
                step={100}
                value={daily}
                onChange={(event) => { setDaily(event.target.value); setError(null) }}
                className={`${FIELD_INPUT} w-28 text-right tabular-nums`}
                aria-label="每日目标字数"
              />
              <span className="text-caption text-ink-faint">字</span>
            </span>
          </label>

          <label className={FIELD_ROW}>
            <span className={FIELD_LABEL}>全书目标</span>
            <span className="flex items-center gap-1.5">
              <input
                type="number"
                required
                min={0}
                max={10000000}
                step={1000}
                value={total}
                onChange={(event) => { setTotal(event.target.value); setError(null) }}
                className={`${FIELD_INPUT} w-32 text-right tabular-nums`}
                aria-label="全书目标字数"
              />
              <span className="text-caption text-ink-faint">字</span>
            </span>
          </label>

          <label className={FIELD_ROW}>
            <span className={FIELD_LABEL}>截止日期</span>
            <input
              type="date"
              value={deadline}
              onChange={(event) => { setDeadline(event.target.value); setError(null) }}
              className={`${FIELD_INPUT} w-40 tabular-nums`}
              aria-label="写作截止日期"
            />
          </label>

          {error ? <p role="alert" className="text-caption text-error">{error}</p> : null}

          <DialogFooter>
            <button type="button" className={BTN_QUIET} onClick={() => onOpenChange(false)}>
              取消
            </button>
            <button type="submit" className={BTN_PRIMARY}>
              保存目标
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}