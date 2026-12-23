'use client'

import { ListToolbar } from '@/components/shared/ListToolbar'
import type { ViewMode } from '@/components/shared/SortViewControls'
import { COUNTRY_SORT_OPTIONS } from './country-list-utils'
import type { CountrySortKey } from './country-list-utils'

interface CountryListToolbarProps {
  search: string
  onSearchChange: (value: string) => void
  sortKey: CountrySortKey
  onSortKeyChange: (key: CountrySortKey) => void
  viewMode: ViewMode
  onViewModeChange: (mode: ViewMode) => void
  onCreateCountry: () => void
}

/** 国家列表页头：共用壳。 */
export function CountryListToolbar({
  search,
  onSearchChange,
  sortKey,
  onSortKeyChange,
  viewMode,
  onViewModeChange,
  onCreateCountry,
}: CountryListToolbarProps) {
  return (
    <ListToolbar
      title="国家"
      search={search}
      onSearchChange={onSearchChange}
      searchPlaceholder="搜索国家..."
      sortKey={sortKey}
      onSortChange={(key) => onSortKeyChange(key as CountrySortKey)}
      sortOptions={COUNTRY_SORT_OPTIONS}
      viewMode={viewMode}
      onViewModeChange={onViewModeChange}
      createLabel="新建国家"
      onCreate={onCreateCountry}
    />
  )
}