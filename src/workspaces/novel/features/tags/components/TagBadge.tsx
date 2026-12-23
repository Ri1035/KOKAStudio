'use client'

import { X } from 'lucide-react'
import { normalizeHexColor } from '@/lib/custom-color'
import type { Tag } from '@/types'

// 色值的唯一源在 `@/lib/tag-colors.ts`（导入 vault 时为新标签分配颜色用）。
// 标签色可能是预设，也可能是自定义 HEX：统一用内联 color-mix 推导，
// 不再为每个预设写死「浅字 + 15% 底」的类名（浅色如暖黄会看不清）。
/** 无色 / 非法色标签与 CHIP 同款：无描边、纸灰底 */
const FALLBACK_CLASS = 'bg-paper-alt text-ink-muted'

interface TagBadgeProps {
  tag: Tag
  onRemove?: () => void
}

export function TagBadge({ tag, onRemove }: TagBadgeProps) {
  const hex = normalizeHexColor(tag.color)
  // 底色 18% + 文字向墨色收敛：任意 HEX 在亮暗主题下都保持可读。
  const style = hex
    ? {
        backgroundColor: `color-mix(in srgb, ${hex} 18%, transparent)`,
        color: `color-mix(in srgb, ${hex} 72%, var(--oc-ink))`,
      }
    : undefined

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-item px-2 py-[3px] text-caption ${hex ? '' : FALLBACK_CLASS}`}
      style={style}
    >
      {tag.name}
      {onRemove ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onRemove()
          }}
          className="ml-0.5 rounded-item p-0.5 transition-colors hover:text-error"
        >
          <X size={12} strokeWidth={2} />
        </button>
      ) : null}
    </span>
  )
}
