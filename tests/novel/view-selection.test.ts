import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearViewSelection,
  getViewSelection,
  selectViewEntity,
  selectionKey,
  subscribeViewSelection,
} from '@/lib/view-selection'

afterEach(() => {
  clearViewSelection()
  vi.restoreAllMocks()
})

describe('view selection store', () => {
  it('builds a stable kind:id key', () => {
    expect(selectionKey('event', 42)).toBe('event:42')
  })

  it('selects an entity and notifies subscribers', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeViewSelection(listener)
    selectViewEntity('event', 7, 'references')
    expect(listener).toHaveBeenCalledTimes(1)
    expect(getViewSelection()).toEqual({ kind: 'event', id: 7, origin: 'references' })
    unsubscribe()
  })

  it('does not notify when the same entity and origin are selected twice', () => {
    selectViewEntity('character', 3, 'timeline')
    const first = getViewSelection()
    const listener = vi.fn()
    const unsubscribe = subscribeViewSelection(listener)
    selectViewEntity('character', 3, 'timeline')
    expect(getViewSelection()).toBe(first)
    expect(listener).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('updates origin when the same entity is selected from another view', () => {
    selectViewEntity('world', 9, 'references')
    selectViewEntity('world', 9, 'navigation')
    expect(getViewSelection()).toEqual({ kind: 'world', id: 9, origin: 'navigation' })
  })

  it('clears only when the origin matches', () => {
    selectViewEntity('event', 11, 'timeline')
    clearViewSelection('references')
    expect(getViewSelection()).not.toBeNull()
    clearViewSelection('timeline')
    expect(getViewSelection()).toBeNull()
  })

  it('ignores non-positive and non-integer ids', () => {
    selectViewEntity('event', 0, 'timeline')
    selectViewEntity('event', -1, 'timeline')
    selectViewEntity('event', 1.5, 'timeline')
    expect(getViewSelection()).toBeNull()
  })
})