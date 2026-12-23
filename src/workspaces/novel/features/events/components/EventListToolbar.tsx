'use client'

import { ListToolbar } from '@/components/shared/ListToolbar'
import type { ViewMode } from '@/components/shared/SortViewControls'
import { SORT_OPTIONS } from './event-list-utils'
import type { SortKey } from './event-list-utils'

interface EventListToolbarProps {
  search: string
  onSearchChange: (value: string) => void
  sortKey: SortKey
  onSortKeyChange: (key: SortKey) => void
  viewMode: ViewMode
  onViewModeChange: (mode: ViewMode) => void
  onCreateEvent: () => void
}

/** 事件列表页头：共用壳。 */
export function EventListToolbar({
  search,
  onSearchChange,
  sortKey,
  onSortKeyChange,
  viewMode,
  onViewModeChange,
  onCreateEvent,
}: EventListToolbarProps) {
  return (
    <ListToolbar
      title="事件"
      search={search}
      onSearchChange={onSearchChange}
      searchPlaceholder="搜索事件..."
      sortKey={sortKey}
      onSortChange={(key) => onSortKeyChange(key as SortKey)}
      sortOptions={SORT_OPTIONS}
      viewMode={viewMode}
      onViewModeChange={onViewModeChange}
      createLabel="新建事件"
      onCreate={onCreateEvent}
    />
  )
}