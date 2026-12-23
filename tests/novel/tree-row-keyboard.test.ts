import { describe, expect, it } from 'vitest'
import { treeKeyAction } from '@/components/shared/tree-row-keyboard'

describe('tree row keyboard contract', () => {
  it('moves through rows with arrow keys', () => {
    expect(treeKeyAction('ArrowDown', { editing: false, expandable: false, expanded: false })).toEqual({ move: 1 })
    expect(treeKeyAction('ArrowUp', { editing: false, expandable: false, expanded: false })).toEqual({ move: -1 })
  })

  it('selects with Enter or Space instead of requiring a mouse click', () => {
    expect(treeKeyAction('Enter', { editing: false, expandable: false, expanded: false })).toEqual({ select: true })
    expect(treeKeyAction(' ', { editing: false, expandable: false, expanded: false })).toEqual({ select: true })
  })

  it('only expands or collapses in the valid direction', () => {
    expect(treeKeyAction('ArrowRight', { editing: false, expandable: true, expanded: false })).toEqual({ toggle: true })
    expect(treeKeyAction('ArrowRight', { editing: false, expandable: true, expanded: true })).toEqual({})
    expect(treeKeyAction('ArrowLeft', { editing: false, expandable: true, expanded: true })).toEqual({ toggle: true })
    expect(treeKeyAction('ArrowLeft', { editing: false, expandable: false, expanded: false })).toEqual({})
  })

  it('never turns rename keystrokes into row actions', () => {
    expect(treeKeyAction('Enter', { editing: true, expandable: true, expanded: true })).toEqual({})
    expect(treeKeyAction('ArrowDown', { editing: true, expandable: true, expanded: true })).toEqual({})
  })
})
