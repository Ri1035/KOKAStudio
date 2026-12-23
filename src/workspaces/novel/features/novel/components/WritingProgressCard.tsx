'use client'

import { useState } from 'react'
import { CalendarDays, ChevronDown, Flame, Target } from 'lucide-react'
import { Tip } from '@/components/ui/tooltip'
import {
  DEFAULT_WRITING_GOAL,
  daysUntil,
  lastNDays,
  progressPercent,
  remainingWords,
  todayWords,
  writingStreak,
  type BookWritingProgress,
} from '../progress'

/**
 * 写作进度的默认形态是一行摘要；趋势与剩余字数按需展开。
 * 目录树是主操作区，低频目标信息不能持续占用它的首屏。
 */
export function WritingProgressCard({
  book,
  totalWords,
  loading,
  error,
  onOpenGoal,
}: {
  book: BookWritingProgress | null
  totalWords: number
  loading: boolean
  error: string | null
  onOpenGoal: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const goal = book?.goal ?? DEFAULT_WRITING_GOAL
  const now = new Date()
  const today = todayWords(book, now)
  const week = lastNDays(book, now, 7)
  const streak = writingStreak(book, now)
  const percent = progressPercent(totalWords, goal)
  const remaining = remainingWords(totalWords, goal)
  const deadlineDays = daysUntil(goal.deadline, now)
  const maxDay = Math.max(1, ...week.map((day) => day.words))
  const todayPercent = goal.dailyTarget > 0 ? Math.min(100, (today / goal.dailyTarget) * 100) : 0

  return (
    <section className="shrink-0 border-b border-line bg-paper-alt" aria-label="写作进度">
      <div className="flex h-9 items-center gap-1 px-3">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 rounded-control px-1 text-left"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          aria-label={expanded ? '收起写作进度' : '展开写作进度'}
        >
          <ChevronDown size={12} strokeWidth={2} className={`shrink-0 text-ink-faint transition-transform ${expanded ? '' : '-rotate-90'}`} />
          {loading ? (
            <span className="truncate text-caption text-ink-faint">正在读取进度…</span>
          ) : error ? (
            <span className="truncate text-caption text-error">进度读取失败</span>
          ) : (
            <span className="truncate text-caption tabular-nums text-ink-muted">
              今日 {today.toLocaleString('zh-CN')} / {goal.dailyTarget > 0 ? goal.dailyTarget.toLocaleString('zh-CN') : '—'}
              <span className="text-ink-faint"> · 全书 {totalWords.toLocaleString('zh-CN')} / {goal.totalTarget > 0 ? goal.totalTarget.toLocaleString('zh-CN') : '—'}</span>
            </span>
          )}
        </button>
        <Tip label="设置写作目标">
          <button
            type="button"
            onClick={onOpenGoal}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-control text-ink-faint transition-colors hover:bg-[var(--oc-hover)] hover:text-ink"
            aria-label="设置写作目标"
          >
            <Target size={13} strokeWidth={2} />
          </button>
        </Tip>
      </div>

      {expanded && !loading && !error ? (
        <div className="px-4 pb-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex h-6 items-end gap-0.5" aria-label="最近七天写作量">
              {week.map((day) => (
                <span
                  key={day.date}
                  className="w-1.5 rounded-full bg-[var(--oc-accent-1)]/55"
                  style={{ height: `${Math.max(2, (day.words / maxDay) * 24)}px` }}
                  title={`${day.date} · ${day.words.toLocaleString('zh-CN')} 字`}
                />
              ))}
            </div>
            <span className="text-caption tabular-nums text-ink-faint">最近七天</span>
          </div>

          <div className="mt-2 flex items-baseline justify-between gap-2 text-caption text-ink-faint">
            <span>今日</span>
            <span className="text-ui tabular-nums text-ink">{today.toLocaleString('zh-CN')} / {goal.dailyTarget > 0 ? goal.dailyTarget.toLocaleString('zh-CN') : '未设'}</span>
          </div>
          <div className="mt-1 h-1 overflow-hidden rounded-full bg-line" role="progressbar" aria-label="今日写作目标" aria-valuemin={0} aria-valuemax={Math.max(1, goal.dailyTarget)} aria-valuenow={Math.min(today, Math.max(1, goal.dailyTarget))}>
            <div className="h-full rounded-full bg-[var(--oc-accent-1)] transition-[width]" style={{ width: `${todayPercent}%` }} />
          </div>

          <div className="mt-2 flex items-baseline justify-between gap-2 text-caption text-ink-faint">
            <span>全书</span>
            <span className="text-ui tabular-nums text-ink">{totalWords.toLocaleString('zh-CN')} / {goal.totalTarget > 0 ? goal.totalTarget.toLocaleString('zh-CN') : '未设'}</span>
          </div>
          <div className="mt-1 h-1 overflow-hidden rounded-full bg-line" role="progressbar" aria-label="全书写作目标" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}>
            <div className="h-full rounded-full bg-ink/70 transition-[width]" style={{ width: `${percent}%` }} />
          </div>

          <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-faint">
            <span className="flex items-center gap-1 whitespace-nowrap tabular-nums" title={`连续写作 ${streak} 天`}>
              <Flame size={12} strokeWidth={2} className={streak > 0 ? 'text-[var(--oc-accent-3)]' : ''} />
              连续 {streak} 天
            </span>
            <span className="tabular-nums">{Math.round(percent)}%</span>
            {goal.deadline ? (
              <span className="flex items-center gap-1 whitespace-nowrap" title={`截止 ${goal.deadline}`}>
                <CalendarDays size={12} strokeWidth={2} />
                {deadlineDays !== null && deadlineDays >= 0 ? `${deadlineDays} 天` : '已到期'}
              </span>
            ) : null}
          </div>
          {remaining > 0 && goal.totalTarget > 0 ? (
            <p className="mt-1.5 text-micro text-ink-faint">还差 {remaining.toLocaleString('zh-CN')} 字</p>
          ) : goal.totalTarget > 0 ? (
            <p className="mt-1.5 text-micro text-success">全书目标已达成</p>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
