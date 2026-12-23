'use client'

import { Plus } from 'lucide-react'
import {
  SortSelect,
  SortViewControls,
} from '@/components/shared/SortViewControls'
import type { SortOption, ViewMode } from '@/components/shared/SortViewControls'
import { DebouncedSearchInput } from '@/components/shared/DebouncedSearchInput'
import { FilterSelect } from '@/components/shared/FilterSelect'
import type { FilterOption } from '@/components/shared/FilterSelect'
import { MobileFilterBar } from '@/components/layout/MobileFilterBar'
import {
  BTN_PRIMARY,
  FILTER_TRIGGER,
  MOBILE_FILTER_BTN,
  PAGE_TITLE,
  TOOLBAR,
} from '@/lib/ui-tokens'

export interface ListFilterConfig {
  value: number | 'all'
  onChange: (value: number | 'all') => void
  options: FilterOption[]
  fallbackLabel: string
}

export interface ListToolbarProps {
  title: string
  search: string
  onSearchChange: (value: string) => void
  searchPlaceholder: string
  sortKey: string
  onSortChange: (value: string) => void
  sortOptions: SortOption[]
  viewMode: ViewMode
  onViewModeChange: (mode: ViewMode) => void
  createLabel: string
  onCreate: () => void
  filter?: ListFilterConfig
}

/**
 * 角色 / 事件 / 国家列表共用页头。
 *
 * 只收敛「标题 + 搜索 + 筛选 + 排序 + 视图 + 新建」这段重复结构；
 * 各页的文件夹、卡片、空状态和筛选逻辑仍留在自己的 feature 内。
 */
export function ListToolbar({
  title,
  search,
  onSearchChange,
  searchPlaceholder,
  sortKey,
  onSortChange,
  sortOptions,
  viewMode,
  onViewModeChange,
  createLabel,
  onCreate,
  filter,
}: ListToolbarProps) {
  return (
    <>
      <div className={TOOLBAR}>
        <div className="flex items-center gap-4">
          <h2 className={PAGE_TITLE}>{title}</h2>
          <div className="max-md:hidden md:block">
            <DebouncedSearchInput
              value={search}
              onChange={onSearchChange}
              placeholder={searchPlaceholder}
            />
          </div>
          {filter ? (
            <FilterSelect
              value={filter.value}
              onChange={filter.onChange}
              options={filter.options}
              fallbackLabel={filter.fallbackLabel}
              triggerClassName={FILTER_TRIGGER}
              chevronSize={16}
            />
          ) : null}
          <SortViewControls
            sortKey={sortKey}
            onSortChange={onSortChange}
            sortOptions={sortOptions}
            viewMode={viewMode}
            onViewModeChange={onViewModeChange}
          />
        </div>
        <button
          onClick={onCreate}
          className={BTN_PRIMARY}
        >
          <Plus size={16} strokeWidth={2} />
          <span>{createLabel}</span>
        </button>
      </div>

      <MobileFilterBar>
        <div className="flex items-center gap-2">
          {filter ? (
            <FilterSelect
              value={filter.value}
              onChange={filter.onChange}
              options={filter.options}
              fallbackLabel={filter.fallbackLabel}
              triggerClassName={FILTER_TRIGGER}
              chevronSize={16}
            />
          ) : null}
          <SortSelect
            sortKey={sortKey}
            onChange={onSortChange}
            options={sortOptions}
          />
        </div>
        <button
          onClick={onCreate}
          className={MOBILE_FILTER_BTN}
        >
          <Plus size={14} strokeWidth={2} />
          <span>新建</span>
        </button>
      </MobileFilterBar>
    </>
  )
}