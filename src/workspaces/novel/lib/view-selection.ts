'use client'

import { useSyncExternalStore } from 'react'

/**
 * 跨视图的「当前选中实体」。
 *
 * 只活在当前窗口会话里，不写库、不进 URL：它解决的是「从引用中心打开事件，
 * 回到时间线还能定位到它」这类同会话联动，不是可分享的深链。
 */
export type ViewSelectionKind = 'character' | 'event' | 'country' | 'world'

export interface ViewSelection {
  kind: ViewSelectionKind
  id: number
  origin: string
}

let current: ViewSelection | null = null
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

export function getViewSelection(): ViewSelection | null {
  return current
}

export function selectionKey(kind: ViewSelectionKind, id: number): string {
  return `${kind}:${id}`
}

export function selectViewEntity(kind: ViewSelectionKind, id: number, origin: string): void {
  if (!Number.isInteger(id) || id <= 0) return
  if (current?.kind === kind && current.id === id && current.origin === origin) return
  current = { kind, id, origin }
  emit()
}

export function clearViewSelection(origin?: string): void {
  if (current === null) return
  if (origin !== undefined && current.origin !== origin) return
  current = null
  emit()
}

export function subscribeViewSelection(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function subscribe(listener: () => void): () => void {
  return subscribeViewSelection(listener)
}

function getServerSnapshot(): ViewSelection | null {
  return null
}

export function useViewSelection(): ViewSelection | null {
  return useSyncExternalStore(subscribe, getViewSelection, getServerSnapshot)
}