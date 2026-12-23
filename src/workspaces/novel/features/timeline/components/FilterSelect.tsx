'use client'

import { FilterSelect as SharedFilterSelect } from '@/components/shared/FilterSelect'
import type { FilterOption } from '../types'

/**
 * 时间线筛选下拉 —— 只是共享 `FilterSelect` 的薄封装。
 * 行为（portal / 点外关闭 / 高亮）与菜单样式只有一份实现，这里只固定时间线的密度。
 * 泛型让角色 / 国家（数字 id）与世界线（字符串 id）共用同一个组件。
 */
export function FilterSelect<T extends string | number>({
  value,
  onChange,
  options,
  placeholder,
}: {
  value: T
  onChange: (val: T) => void
  options: FilterOption<T>[]
  placeholder: string
}) {
  return (
    <SharedFilterSelect
      value={value}
      onChange={onChange}
      options={options}
      fallbackLabel={placeholder}
      triggerClassName="touch-feedback flex h-7 items-center gap-1 px-2 text-caption text-ink transition-colors hover:bg-[var(--oc-hover)] md:h-8 md:px-2 md:text-ui"
      labelClassName="max-w-[120px] truncate"
      chevronSize={16}
    />
  )
}
