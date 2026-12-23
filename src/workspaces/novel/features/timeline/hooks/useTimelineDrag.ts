'use client'

import { useCallback } from 'react'
import { toast } from 'sonner'
import type { DragEndEvent } from '@dnd-kit/core'
import { updateEventTime } from '../services'
import type { TimelineEvent } from '../types'
import { addOneYear } from '@/features/events/utils'
import { shiftDays, shiftYear } from '../utils'

/**
 * 时间线拖拽落位：把横向位移换算成天数（月 / 周 / 日缩放）或年份差（年缩放），
 * 按「移动 / 左边缘 / 右边缘」写回事件时间。
 * 聚合模式下不可拖拽（由调用方通过 `canDrag` 控制）。
 */
export function useTimelineDrag(refresh: () => void) {
  return useCallback(
    async (e: DragEndEvent, pxPerYear: number) => {
      const { active, delta } = e
      const data = active.data.current as
        | { event: TimelineEvent; startX: number; type: 'move' | 'resize-left' | 'resize-right' }
        | undefined
      if (!data) return

      const byDay = pxPerYear >= 480
      const deltaDays = byDay ? Math.round((delta.x / pxPerYear) * 365.2425) : 0
      const deltaYears = byDay ? 0 : Math.round(delta.x / pxPerYear)
      if (byDay ? deltaDays === 0 : deltaYears === 0) return

      const shift = (value: string): string =>
        byDay ? shiftDays(value, deltaDays) : shiftYear(value, deltaYears)

      try {
        if (data.type === 'resize-left') {
          await updateEventTime(data.event.id, shift(data.event.time), data.event.endTime)
        } else if (data.type === 'resize-right') {
          const baseEnd = data.event.endTime || (byDay ? data.event.time : addOneYear(data.event.time))
          await updateEventTime(data.event.id, data.event.time, shift(baseEnd))
        } else {
          const newTime = shift(data.event.time)
          const newEndTime = data.event.endTime ? shift(data.event.endTime) : undefined
          await updateEventTime(data.event.id, newTime, newEndTime)
        }
        refresh()
      } catch (error) {
        toast.error('调整时间失败', {
          description: error instanceof Error ? error.message : String(error),
        })
      }
    },
    [refresh],
  )
}
