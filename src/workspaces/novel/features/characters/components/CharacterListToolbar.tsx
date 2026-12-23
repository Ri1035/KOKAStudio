'use client'

import { ListToolbar } from '@/components/shared/ListToolbar'
import type { ViewMode } from '@/components/shared/SortViewControls'
import type { FilterOption } from '@/components/shared/FilterSelect'
import { SORT_OPTIONS } from './character-list-utils'
import type { SortKey } from './character-list-utils'

interface CharacterListToolbarProps {
  search: string
  onSearchChange: (value: string) => void
  countryFilter: number | 'all'
  onCountryFilterChange: (value: number | 'all') => void
  countryOptions: FilterOption[]
  sortKey: SortKey
  onSortKeyChange: (key: SortKey) => void
  viewMode: ViewMode
  onViewModeChange: (mode: ViewMode) => void
  onCreateCharacter: () => void
}

/** 角色列表页头：共用壳 + 国家筛选。 */
export function CharacterListToolbar({
  search,
  onSearchChange,
  countryFilter,
  onCountryFilterChange,
  countryOptions,
  sortKey,
  onSortKeyChange,
  viewMode,
  onViewModeChange,
  onCreateCharacter,
}: CharacterListToolbarProps) {
  return (
    <ListToolbar
      title="角色"
      search={search}
      onSearchChange={onSearchChange}
      searchPlaceholder="搜索角色..."
      filter={{
        value: countryFilter,
        onChange: onCountryFilterChange,
        options: countryOptions,
        fallbackLabel: '全部国家',
      }}
      sortKey={sortKey}
      onSortChange={(key) => onSortKeyChange(key as SortKey)}
      sortOptions={SORT_OPTIONS}
      viewMode={viewMode}
      onViewModeChange={onViewModeChange}
      createLabel="新建角色"
      onCreate={onCreateCharacter}
    />
  )
}