import type { EventNarrative } from '@/types'

/**
 * 归一化叙事补丁。
 * 只保留合法值；空字符串 / 非法数字由调用方视为“删除该键”。
 */
export function cleanNarrative(input: Partial<EventNarrative>): Partial<EventNarrative> {
  const next: Partial<EventNarrative> = {}
  if (input.act === 1 || input.act === 2 || input.act === 3) next.act = input.act
  if (typeof input.chapter === 'string' && input.chapter.trim() !== '') next.chapter = input.chapter.trim()
  if (typeof input.beat === 'string' && input.beat.trim() !== '') next.beat = input.beat.trim()
  if (typeof input.order === 'number' && Number.isFinite(input.order)) next.order = input.order
  if (typeof input.tension === 'number' && Number.isFinite(input.tension)) {
    next.tension = Math.max(0, Math.min(100, Math.round(input.tension)))
  }
  if (typeof input.emotion === 'number' && Number.isFinite(input.emotion)) {
    next.emotion = Math.max(-100, Math.min(100, Math.round(input.emotion)))
  }
  return next
}

function isEmptyNarrativeValue(key: keyof EventNarrative, value: EventNarrative[keyof EventNarrative]): boolean {
  if (value === undefined) return true
  if (key === 'chapter' || key === 'beat') {
    return typeof value !== 'string' || value.trim() === ''
  }
  if (key === 'act') return value !== 1 && value !== 2 && value !== 3
  if (key === 'order' || key === 'tension' || key === 'emotion') {
    return typeof value !== 'number' || !Number.isFinite(value)
  }
  return false
}

/**
 * 合并旧叙事字段与一次侧栏补丁。
 * 补丁里显式传空字符串 / 非法数字时删除对应键，避免旧值被悄悄保留。
 */
export function mergeNarrative(
  existing: EventNarrative | undefined,
  patch: Partial<EventNarrative>,
): EventNarrative | undefined {
  const next: EventNarrative = { ...(existing ?? {}), ...cleanNarrative(patch) }
  for (const key of Object.keys(patch) as (keyof EventNarrative)[]) {
    if (isEmptyNarrativeValue(key, patch[key])) delete next[key]
  }
  return Object.keys(next).length > 0 ? next : undefined
}