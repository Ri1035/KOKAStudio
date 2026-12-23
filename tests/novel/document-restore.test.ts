import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, Fragment, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  documentRestoreRevision,
  notifyDocumentRestored,
  restorableTypeOfTable,
  useDocumentRestoreRevision,
  type RestorableEntityType,
} from '@/lib/document-restore'

interface RestoreProbeProps {
  entityType: RestorableEntityType
  entityId: number
  onRead: (revision: number) => void
}

/** 模拟 useDocument：恢复次数或实体身份变化时重读一次。 */
function RestoreProbe({ entityType, entityId, onRead }: RestoreProbeProps) {
  const revision = useDocumentRestoreRevision(entityType, entityId)
  useEffect(() => {
    onRead(revision)
  }, [entityId, entityType, onRead, revision])
  return createElement('span', { 'data-entity': `${entityType}:${entityId}` }, revision)
}

let container: HTMLDivElement
let root: Root | null

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  if (root) await act(async () => root?.unmount())
  root = null
  container.remove()
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = undefined
})

function renderedRevision(entityType: RestorableEntityType, entityId: number): string | null | undefined {
  return container.querySelector(`[data-entity="${entityType}:${entityId}"]`)?.textContent
}

describe('document restore notifications', () => {
  it('increments and rereads only the notified entity', async () => {
    const targetReads = vi.fn()
    const otherIdReads = vi.fn()
    const otherTypeReads = vi.fn()
    await act(async () => {
      root?.render(createElement(Fragment, null,
        createElement(RestoreProbe, { entityType: 'character', entityId: 8101, onRead: targetReads }),
        createElement(RestoreProbe, { entityType: 'character', entityId: 8102, onRead: otherIdReads }),
        createElement(RestoreProbe, { entityType: 'event', entityId: 8101, onRead: otherTypeReads }),
      ))
    })

    expect(documentRestoreRevision('character', 8101)).toBe(0)
    expect(targetReads).toHaveBeenCalledTimes(1)
    expect(otherIdReads).toHaveBeenCalledTimes(1)
    expect(otherTypeReads).toHaveBeenCalledTimes(1)

    await act(async () => notifyDocumentRestored('character', 8101))

    expect(renderedRevision('character', 8101)).toBe('1')
    expect(renderedRevision('character', 8102)).toBe('0')
    expect(renderedRevision('event', 8101)).toBe('0')
    expect(targetReads).toHaveBeenCalledTimes(2)
    expect(targetReads).toHaveBeenLastCalledWith(1)
    expect(otherIdReads).toHaveBeenCalledTimes(1)
    expect(otherTypeReads).toHaveBeenCalledTimes(1)

    await act(async () => notifyDocumentRestored('character', 8101))
    await act(async () => notifyDocumentRestored('event', 8101))

    expect(documentRestoreRevision('character', 8101)).toBe(2)
    expect(documentRestoreRevision('character', 8102)).toBe(0)
    expect(documentRestoreRevision('event', 8101)).toBe(1)
    expect(targetReads).toHaveBeenCalledTimes(3)
    expect(otherIdReads).toHaveBeenCalledTimes(1)
    expect(otherTypeReads).toHaveBeenCalledTimes(2)
  })

  it('cleans up the old subscription and a fresh mount reads the latest revision once', async () => {
    const staleReads = vi.fn()
    await act(async () => {
      root?.render(createElement(RestoreProbe, { entityType: 'worldEntry', entityId: 8201, onRead: staleReads }))
    })
    expect(staleReads).toHaveBeenCalledTimes(1)

    await act(async () => root?.unmount())
    root = null
    notifyDocumentRestored('worldEntry', 8201)
    notifyDocumentRestored('worldEntry', 8201)

    expect(staleReads).toHaveBeenCalledTimes(1)
    expect(documentRestoreRevision('worldEntry', 8201)).toBe(2)

    const freshReads = vi.fn()
    root = createRoot(container)
    await act(async () => {
      root?.render(createElement(RestoreProbe, { entityType: 'worldEntry', entityId: 8201, onRead: freshReads }))
    })
    expect(freshReads).toHaveBeenCalledTimes(1)
    expect(freshReads).toHaveBeenLastCalledWith(2)

    await act(async () => notifyDocumentRestored('worldEntry', 8201))
    expect(freshReads).toHaveBeenCalledTimes(2)
    expect(freshReads).toHaveBeenLastCalledWith(3)
    expect(staleReads).toHaveBeenCalledTimes(1)
  })
})

describe('restorableTypeOfTable', () => {
  it.each([
    ['characters', 'character'],
    ['events', 'event'],
    ['countries', 'country'],
    ['worldEntries', 'worldEntry'],
  ] as const)('maps %s to %s', (table, entityType) => {
    expect(restorableTypeOfTable(table)).toBe(entityType)
  })

  it.each(['meta', 'tags', '', 'unknown'])('returns null for %s', (table) => {
    expect(restorableTypeOfTable(table)).toBeNull()
  })
})
