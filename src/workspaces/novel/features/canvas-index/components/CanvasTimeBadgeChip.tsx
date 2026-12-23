import type { CanvasTimeBadge } from '../types'

function textOf(badge: CanvasTimeBadge): string {
  return badge.label ?? (badge.date ? badge.date : `t=${badge.t}`)
}

/** 同一日期只出现一次；不同轴上的同日期绑定通过 +N 保留数量信息。 */
export function uniqueTimeBadges(badges: CanvasTimeBadge[]): CanvasTimeBadge[] {
  const seen = new Set<string>()
  return badges.filter((badge) => {
    const key = textOf(badge)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * 卡片上的时间徽标：画布时间轴绑定与旧版世界线共用。
 *
 * 同一张卡可以有多条绑定 —— 依次排开；超过两枚收成 `+N`，
 * 悬停能看到全部日期。只画一枚会让用户以为「一张卡只能连一条线」。
 */
export function CanvasTimeBadgeChip({
  badge,
  badges,
  className = '',
}: {
  badge?: CanvasTimeBadge
  badges?: CanvasTimeBadge[]
  className?: string
}) {
  const all = badges && badges.length > 0 ? badges : badge ? [badge] : []
  if (all.length === 0) return null
  const visible = uniqueTimeBadges(all).slice(0, 2)
  const hidden = all.length - visible.length
  const fullTitle = all.map(textOf).join(' · ')
  return (
    <span className={`flex min-w-0 max-w-full flex-wrap items-center gap-0.5 ${className}`}>
      {visible.map((item, index) => (
        <span
          key={`${item.timelineEdgeId ?? item.worldlineId ?? textOf(item)}-${index}`}
          className="w-fit shrink-0 rounded-item px-1 text-micro text-paper-fixed"
          style={{ background: item.color }}
          title={fullTitle}
        >
          {textOf(item)}
        </span>
      ))}
      {hidden > 0 ? (
        <span
          className="w-fit shrink-0 rounded-item border border-line px-1 text-micro text-ink-muted"
          title={fullTitle}
        >
          +{hidden}
        </span>
      ) : null}
    </span>
  )
}
