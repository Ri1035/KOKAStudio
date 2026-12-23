import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

vi.mock('@/features/world/hooks/useWorldEntries', () => ({
  // 设定列表故意为空：续写必须从不过滤小说的完整列表派生。
  useEntryList: () => ({ entries: [], loading: false, error: null, refresh: vi.fn() }),
  useAllEntryList: () => ({
    entries: [
      { id: 1, parentId: null, title: '纸上港', category: '小说', content: '', updatedAt: 10, order: 1, novelCover: 'demo-cover.png' },
      { id: 2, parentId: 1, title: '序章', category: '小说', content: '正文', updatedAt: 20, order: 2 },
    ],
    loading: false,
  }),
}))
vi.mock('@/features/project', () => ({
  useProjectMeta: () => ({ meta: { coverUrl: '', worldName: '测试世界', tagline: '' } }),
}))
vi.mock('@/features/characters/hooks/useCharacters', () => ({ useCharacterList: () => ({ characters: [] }) }))
vi.mock('@/features/events/hooks/useEvents', () => ({ useEventList: () => ({ events: [] }) }))
vi.mock('@/features/countries/hooks/useCountries', () => ({ useCountryList: () => ({ countries: [] }) }))
vi.mock('@/features/dashboard/hooks/useOverviewCounts', () => ({ useOverviewCounts: () => ({ novels: 1, maps: 0 }) }))

import { Dashboard } from '@/features/dashboard/components/Dashboard'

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

describe('Dashboard overview behavior', () => {
  it('does not render the old continue-writing card and includes novel entries in recent updates', () => {
    const onNavigate = vi.fn()
    act(() => {
      root.render(createElement(Dashboard, {
        onNavigate,
        onOpenSection: vi.fn(),
      }))
    })
    expect(container.textContent).not.toContain('继续写作')
    expect(container.textContent).toContain('测试世界')
    expect(container.textContent).toContain('序章')
    expect(container.querySelector('img')).toBeNull()
    const stat = Array.from(container.querySelectorAll('button')).find((item) =>
      item.textContent?.trim().startsWith('角色'),
    )
    expect(stat).toBeDefined()
    // 已有小说内容时不再视为完全空库，统计行保留底线
    expect(stat!.className).toContain('row-rule')
    const novelRow = Array.from(container.querySelectorAll('button')).find((item) =>
      item.textContent?.includes('序章'),
    )
    expect(novelRow).toBeDefined()
    act(() => novelRow!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(onNavigate).toHaveBeenCalledWith(2, 'world')
  })
})
