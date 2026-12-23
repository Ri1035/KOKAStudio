import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ListToolbar } from '@/components/shared/ListToolbar'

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

describe('ListToolbar', () => {
  it('renders the title, search, sort, view and create actions', () => {
    const onCreate = vi.fn()
    act(() => {
      root.render(createElement(ListToolbar, {
        title: '角色',
        search: '',
        onSearchChange: vi.fn(),
        searchPlaceholder: '搜索角色...',
        sortKey: 'name',
        onSortChange: vi.fn(),
        sortOptions: [{ value: 'name', label: '名称' }],
        viewMode: 'grid',
        onViewModeChange: vi.fn(),
        createLabel: '新建角色',
        onCreate,
      }))
    })

    expect(container.textContent).toContain('角色')
    expect(container.textContent).toContain('新建角色')
    const create = Array.from(container.querySelectorAll('button'))
      .find((button) => button.textContent?.includes('新建角色'))
    expect(create).toBeDefined()
    act(() => create!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(onCreate).toHaveBeenCalledTimes(1)
  })
})