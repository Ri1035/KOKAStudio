'use client'

import { useSyncExternalStore } from 'react'

/**
 * 「版本历史」恢复后的通知：谁在用这个实体的正文，谁就该重读并重挂载。
 *
 * 为什么要单独一个状态：正文编辑器走 `useDocument`，它直接读 Dexie 且**只在挂载时读一次**，
 * 不经过 react-query —— `rescan()` 里的 `invalidateQueries()` 触发不了它。恢复后磁盘和缓存
 * 都是新内容，编辑器却还停在旧正文上；用户再敲一个字，自动保存就把旧正文整篇写回去，
 * 恢复被静默撤销。恢复方只管喊一声，使用方各自决定怎么刷新。
 */

export type RestorableEntityType = 'character' | 'event' | 'country' | 'worldEntry'

/** `${type}:${id}` → 已恢复次数 */
const revisions = new Map<string, number>()
const listeners = new Set<() => void>()

function keyOf(entityType: RestorableEntityType, entityId: number): string {
  return `${entityType}:${entityId}`
}

function emit(): void {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** 版本恢复成功后调用；同一实体的正文订阅方会重读并重挂载编辑器。 */
export function notifyDocumentRestored(entityType: RestorableEntityType, entityId: number): void {
  const key = keyOf(entityType, entityId)
  revisions.set(key, (revisions.get(key) ?? 0) + 1)
  emit()
}

export function documentRestoreRevision(entityType: RestorableEntityType, entityId: number): number {
  return revisions.get(keyOf(entityType, entityId)) ?? 0
}

/** 某个实体的正文被恢复过几次；数字一变，订阅方就要重读。 */
export function useDocumentRestoreRevision(entityType: RestorableEntityType, entityId: number): number {
  const snapshot = () => documentRestoreRevision(entityType, entityId)
  return useSyncExternalStore(subscribe, snapshot, () => 0)
}

/** 笔记库表名 → 正文类型（`meta` / `tags` 等没有正文，返回 null） */
export function restorableTypeOfTable(table: string): RestorableEntityType | null {
  switch (table) {
    case 'characters':
      return 'character'
    case 'events':
      return 'event'
    case 'countries':
      return 'country'
    case 'worldEntries':
      return 'worldEntry'
    default:
      return null
  }
}
