'use client'

import { useState, useCallback, useMemo, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Search, Users, Calendar, Flag, type LucideIcon } from 'lucide-react'
import { refreshSearchIndex, searchGlobal, type GlobalSearchGroup, type GlobalSearchHit } from '@/lib/search'
import { searchTerms } from '@/lib/search/matcher'
import { SearchHitRow } from '@/components/shared/search/SearchHitRow'
import { useEntityNavigate } from './EntityNavigateContext'
import { useNavigation } from './NavigationContext'
import { useCategories } from '@/lib/categories/store'
import { categoryItemName } from '@/lib/categories/types'
import { categoryIconOf } from '@/lib/categories/icons'
import { sectionCommands, toolIcon } from '@/lib/nav-sections'
import { toolItem } from '@/lib/entry-kinds'
import { isPluginEnabled, isSidebarTool, usePlugins } from '@/lib/plugins'
import { isPluginHidden, isSectionHidden } from '@/lib/feature-flags'
import { isNovelInteractionActive } from '@/lib/studio-bridge'
import { MENU, MENU_GROUP_LABEL, MENU_ITEM_BASE } from '@/lib/ui-tokens'
import {
  buildPaletteEntries,
  movePaletteIndex,
  type CreateEntityType,
} from './menu-bar-search-model'

const CREATE_COMMANDS: { label: string; type: 'character' | 'event' | 'country'; icon: LucideIcon }[] = [
  { label: '新建角色', type: 'character', icon: Users },
  { label: '新建事件', type: 'event', icon: Calendar },
  { label: '新建国家', type: 'country', icon: Flag },
]

interface CommandItem {
  label: string
  /** 点击后 `setActiveItem` 的值（板块 = 标签本身；工具插件 = `tool:<id>`） */
  value: string
  Icon: LucideIcon
  group: string
}

/**
 * 顶栏搜索（Ctrl/Cmd+K 聚焦）：标题 / 别名 / 字段 / **正文** 全文检索 + 快速新建 / 切换板块。
 * 搜索内核与移动端共用 `lib/search`；两套壳只是版式不同。
 */
export function MenuBarSearch() {
  const { navigateToEntity } = useEntityNavigate()
  const { setActiveItem } = useNavigation()
  const categories = useCategories()
  const { plugins } = usePlugins()
  const [query, setQuery] = useState('')
  const [groups, setGroups] = useState<GlobalSearchGroup[]>([])
  const [searching, setSearching] = useState(false)
  const [isOpen, setIsOpen] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState(0)

  const terms = useMemo(() => searchTerms(query), [query])

  /**
   * 空白态与输入时都用的「板块 / 工具」命令表。
   * 板块清单来自 `lib/nav-sections.ts`（与侧栏同一份），工具插件来自插件表 ——
   * 面板不再自己维护一张会过期的列表。
   */
  const sectionItems = useMemo<CommandItem[]>(() => {
    const sections: CommandItem[] = sectionCommands().map((item) => ({
      label: item.label,
      value: item.label,
      Icon: item.icon,
      group: '切换板块',
    }))
    const tools: CommandItem[] = plugins
      .filter((plugin) => isSidebarTool(plugin) && isPluginEnabled(plugin) && !isPluginHidden(plugin.id))
      .map((plugin) => ({
        label: plugin.name,
        value: toolItem(plugin.id),
        Icon: toolIcon(plugin.id),
        group: '工具',
      }))
    return [...sections, ...tools]
  }, [plugins])

  /** 输入时也把板块 / 分类命令带出来：搜「宠物」不该只有实体，还得能直接切过去 */
  const sectionMatches = useMemo<CommandItem[]>(() => {
    const needle = query.trim().toLowerCase()
    if (needle === '') return []
    const matched = sectionItems.filter((cmd) => cmd.label.toLowerCase().includes(needle))
    const used = new Set(matched.map((item) => item.label))
    const categoryMatches: CommandItem[] = categories
      .filter((category) => category.enabled && category.name.toLowerCase().includes(needle))
      .filter((category) => !used.has(category.name))
      .map((category) => ({
        label: category.name,
        value: categoryItemName(category.id),
        Icon: categoryIconOf(category.icon),
        group: '自定义分类',
      }))
    return [...matched, ...categoryMatches]
  }, [query, categories, sectionItems])

  const categoryCommands = useMemo<CommandItem[]>(() => categories
    .filter((category) => category.enabled)
    .map((category) => ({
      label: category.name,
      value: categoryItemName(category.id),
      Icon: categoryIconOf(category.icon),
      group: '自定义分类',
    })), [categories])

  const blankCommands = useMemo(() => [...sectionItems, ...categoryCommands], [sectionItems, categoryCommands])

  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const searchWrapperRef = useRef<HTMLDivElement>(null)
  const [panelPos, setPanelPos] = useState({ x: 0, y: 0, width: 320 })

  // 位置必须和「打开」在同一次更新里算好：先按 (0,0) 渲染、再在 effect 里量真实坐标，
  // 面板会先在左上角画一帧再跳回来（下拉「闪现再归位」）。
  const placePanel = useCallback(() => {
    const wrapper = searchWrapperRef.current
    if (!wrapper) return
    const rect = wrapper.getBoundingClientRect()
    // 结果是两行（标题 + 摘要），面板比输入框宽一点才装得下
    const width = Math.min(Math.max(rect.width, 320), window.innerWidth - 16)
    const left = Math.min(
      Math.max(8, rect.left - (width - rect.width) / 2),
      window.innerWidth - width - 8,
    )
    setPanelPos({ x: left, y: rect.bottom + 4, width })
  }, [])

  const openPanel = useCallback(() => {
    placePanel()
    setSelectedIndex(0)
    setIsOpen(true)
  }, [placePanel])

  /** 每次打开面板强制刷一次索引：刚改过的正文也要立刻搜得到 */
  useEffect(() => {
    if (isOpen) void refreshSearchIndex().catch(() => {})
  }, [isOpen])

  const isBlankQuery = query.trim() === ''
  const paletteEntries = useMemo(() => buildPaletteEntries({
    blank: isBlankQuery,
    groups,
    commands: isBlankQuery ? blankCommands : sectionMatches,
    createTypes: isBlankQuery
      ? CREATE_COMMANDS
          .filter((cmd) => cmd.type !== 'country' || !isSectionHidden('国家'))
          .map((cmd) => cmd.type)
      : [],
  }), [isBlankQuery, groups, blankCommands, sectionMatches])
  const selectedEntry = paletteEntries[selectedIndex] ?? null
  const paletteIndexByKey = useMemo(
    () => new Map(paletteEntries.map((entry, index) => [entry.key, index])),
    [paletteEntries],
  )

  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      if (!query.trim()) {
        setGroups([])
        setSearching(false)
        return
      }
      setSearching(true)
      void searchGlobal(query)
        .then((found) => {
          if (cancelled) return
          setGroups(found)
          setSelectedIndex(0)
          setSearching(false)
        })
        .catch(() => {
          if (cancelled) return
          setGroups([])
          setSearching(false)
        })
    }, 180)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query])

  const closeSearch = useCallback(() => {
    setIsOpen(false)
  }, [])

  const handleSelect = useCallback((hit: GlobalSearchHit) => {
    navigateToEntity(hit.id, hit.kind)
    setIsOpen(false)
    setQuery('')
    inputRef.current?.blur()
  }, [navigateToEntity])

  const handleSectionSelect = useCallback((label: string) => {
    setActiveItem(label)
    setIsOpen(false)
    setQuery('')
    inputRef.current?.blur()
  }, [setActiveItem])

  const handleCreateSelect = useCallback((type: CreateEntityType) => {
    window.dispatchEvent(new CustomEvent('oc:create-entity', { detail: { type } }))
    setIsOpen(false)
    setQuery('')
    inputRef.current?.blur()
  }, [])

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const delta = e.key === 'ArrowDown' ? 1 : -1
      setSelectedIndex((prev) => movePaletteIndex(prev, delta, paletteEntries.length))
    } else if (e.key === 'Home' && paletteEntries.length > 0) {
      e.preventDefault()
      setSelectedIndex(0)
    } else if (e.key === 'End' && paletteEntries.length > 0) {
      e.preventDefault()
      setSelectedIndex(paletteEntries.length - 1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (selectedEntry?.kind === 'hit') handleSelect(selectedEntry.hit)
      else if (selectedEntry?.kind === 'command') handleSectionSelect(selectedEntry.value)
      else if (selectedEntry?.kind === 'create') handleCreateSelect(selectedEntry.value)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      closeSearch()
      // Esc 只收起面板；焦点留在搜索框这个触发器上，下一次 Ctrl/Cmd+K 与输入都连续。
      inputRef.current?.focus()
    }
  }, [paletteEntries, selectedEntry, handleSelect, handleSectionSelect, handleCreateSelect, closeSearch])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!isNovelInteractionActive()) return
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
        openPanel()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [openPanel])

  useEffect(() => {
    const el = panelRef.current
    if (!el) return
    const activeEl = el.querySelector('[data-selected="true"]') as HTMLElement | null
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' })
    }
  }, [selectedIndex, paletteEntries])

  const optionState = (key: string) => {
    const index = paletteIndexByKey.get(key) ?? -1
    return { index, selected: index === selectedIndex }
  }

  return (
    <div className="flex min-w-0 flex-1 justify-center px-2">
      <div className="relative" ref={searchWrapperRef}>
        <Search size={13} strokeWidth={2} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-ink-faint" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => { setQuery(e.target.value); openPanel(); setSelectedIndex(0) }}
          onFocus={openPanel}
          /*
           * 关面板：只看**焦点去了哪**，不用 `setTimeout(150)`。
           * 定时器版本点得慢一点就会点空（面板已在计时器里关掉，点击落到别处）。面板项自己
           * `onMouseDown={preventDefault}`，所以点面板不会让输入框失焦。
           */
          onBlur={(event) => {
            const next = event.relatedTarget as Node | null
            if (next && panelRef.current?.contains(next)) return
            setIsOpen(false)
          }}
          onKeyDown={handleKeyDown}
          placeholder="搜索标题、正文…"
          className="h-6 w-40 border-b border-transparent bg-transparent pl-7 pr-3 text-caption text-ink placeholder:text-ink-faint transition-colors focus:border-line-hover focus:outline-none sm:w-56 lg:w-64 xl:w-96"
        />

        {isOpen
          ? createPortal(
              <div
                ref={panelRef}
                className={`fixed max-h-[min(560px,calc(100vh-140px))] overflow-auto pointer-events-auto ${MENU}`}
                style={{
                  left: panelPos.x,
                  top: panelPos.y,
                  width: panelPos.width,
                }}
              >
                {query.trim() === '' ? (
                  <div>
                    <div className={MENU_GROUP_LABEL}>快速新建</div>
                    {CREATE_COMMANDS.filter((cmd) => cmd.type !== 'country' || !isSectionHidden('国家')).map((cmd) => {
                      const Icon = cmd.icon
                      const option = optionState(`create:${cmd.type}`)
                      return (
                        <button
                          key={cmd.label}
                          data-selected={option.selected ? 'true' : undefined}
                          className={`${MENU_ITEM_BASE} ${option.selected ? 'bg-[var(--oc-hover)] text-ink' : 'text-ink-muted hover:bg-[var(--oc-hover)] hover:text-ink'}`}
                          onMouseEnter={() => setSelectedIndex(option.index)}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleCreateSelect(cmd.type)}
                        >
                          <Icon size={14} strokeWidth={2} className="shrink-0 text-ink-faint" />
                          <span>{cmd.label}</span>
                        </button>
                      )
                    })}
                    {[...new Set(sectionItems.map((item) => item.group))].map((groupName) => (
                      <div key={groupName}>
                        <div className={`mt-1 ${MENU_GROUP_LABEL}`}>{groupName}</div>
                        {sectionItems
                          .filter((item) => item.group === groupName)
                          .map((item) => {
                            const option = optionState(`command:${item.group}:${item.value}`)
                            return (
                              <button
                                key={`${groupName}-${item.value}`}
                                data-selected={option.selected ? 'true' : undefined}
                                className={`${MENU_ITEM_BASE} ${option.selected ? 'bg-[var(--oc-hover)] text-ink' : 'text-ink-muted hover:bg-[var(--oc-hover)] hover:text-ink'}`}
                                onMouseEnter={() => setSelectedIndex(option.index)}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleSectionSelect(item.value)}
                              >
                                <item.Icon size={14} strokeWidth={2} className="shrink-0 text-ink-faint" />
                                <span>{item.label}</span>
                              </button>
                            )
                          })}
                      </div>
                    ))}
                    {categoryCommands.length > 0 ? (
                      <>
                        <div className={`mt-1 ${MENU_GROUP_LABEL}`}>自定义分类</div>
                        {categoryCommands.map((item) => {
                          const option = optionState(`command:${item.group}:${item.value}`)
                          return (
                            <button
                              key={item.value}
                              data-selected={option.selected ? 'true' : undefined}
                              className={`${MENU_ITEM_BASE} ${option.selected ? 'bg-[var(--oc-hover)] text-ink' : 'text-ink-muted hover:bg-[var(--oc-hover)] hover:text-ink'}`}
                              onMouseEnter={() => setSelectedIndex(option.index)}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => handleSectionSelect(item.value)}
                            >
                              <item.Icon size={14} strokeWidth={2} className="shrink-0 text-ink-faint" />
                              <span>{item.label}</span>
                            </button>
                          )
                        })}
                      </>
                    ) : null}
                  </div>
                ) : groups.length === 0 && sectionMatches.length === 0 ? (
                  <div className="px-3 py-4 text-center text-body leading-5 text-ink-faint">
                    {searching ? '搜索中…' : '无匹配结果'}
                  </div>
                ) : (
                  <>
                    {groups.map((group, groupIndex) => {
                      const groupStartIndex = groups
                        .slice(0, groupIndex)
                        .reduce((sum, item) => sum + item.hits.length, 0)
                      return (
                        <div key={group.kind}>
                          <div className={MENU_GROUP_LABEL}>
                            {group.label} · {group.total > group.hits.length ? `${group.hits.length}+` : group.total}
                          </div>
                          {group.hits.map((hit, index) => {
                            const globalIdx = groupStartIndex + index
                            return (
                              <SearchHitRow
                                key={`${hit.kind}:${hit.id}`}
                                hit={hit}
                                terms={terms}
                                variant="menu"
                                active={globalIdx === selectedIndex}
                                onSelect={() => handleSelect(hit)}
                              />
                            )
                          })}
                        </div>
                      )
                    })}
                    {[...new Set(sectionMatches.map((item) => item.group))].map((groupName) => (
                      <div key={groupName}>
                        <div className={MENU_GROUP_LABEL}>{groupName}</div>
                        {sectionMatches
                          .filter((item) => item.group === groupName)
                          .map((item) => {
                            const option = optionState(`command:${item.group}:${item.value}`)
                            return (
                              <button
                                key={`${groupName}-${item.label}`}
                                data-selected={option.selected ? 'true' : undefined}
                                className={`${MENU_ITEM_BASE} ${option.selected ? 'bg-[var(--oc-hover)] text-ink' : 'text-ink-muted hover:bg-[var(--oc-hover)] hover:text-ink'}`}
                                onMouseEnter={() => setSelectedIndex(option.index)}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleSectionSelect(item.value)}
                              >
                                <item.Icon size={14} strokeWidth={2} className="shrink-0 text-ink-faint" />
                                <span className="truncate">{item.label}</span>
                              </button>
                            )
                          })}
                      </div>
                    ))}
                  </>
                )}
              </div>,
              document.getElementById('overlay-root') ?? document.body,
            )
          : null}
      </div>
    </div>
  )
}
