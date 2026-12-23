import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { TreeRow } from '@/components/shared/TreeRow'

declare global { var IS_REACT_ACT_ENVIRONMENT: boolean | undefined }

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

function press(element: Element, key: string): void {
  act(() => {
    element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
}

describe('TreeRow', () => {
  it('exposes a focusable tree item and selects with Enter', () => {
    const onSelect = vi.fn()
    act(() => {
      root.render(createElement('div', { 'data-tree-root': 'test', role: 'tree' },
        createElement(TreeRow, { depth: 0, selected: false, title: '序章', onClick: onSelect }),
        createElement(TreeRow, { depth: 0, selected: false, title: '第一章', onClick: () => {} }),
      ))
    })
    const rows = container.querySelectorAll<HTMLElement>('[role="treeitem"]')
    expect(rows).toHaveLength(2)
    expect(rows[0].tabIndex).toBe(0)
    act(() => rows[0].focus())
    press(rows[0], 'Enter')
    expect(onSelect).toHaveBeenCalledOnce()
    press(rows[0], 'ArrowDown')
    expect(document.activeElement).toBe(rows[1])
  })

  it('does not steal Enter from the rename input', () => {
    const onSelect = vi.fn()
    act(() => {
      root.render(createElement(TreeRow, {
        depth: 0,
        selected: false,
        title: '旧章名',
        editing: true,
        onClick: onSelect,
        onCommitRename: () => {},
        onCancelRename: () => {},
      }))
    })
    const input = container.querySelector('input')!
    press(input, 'Enter')
    expect(onSelect).not.toHaveBeenCalled()
  })
})
