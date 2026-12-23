/**
 * 历史大事年表 Markdown / GFM 对照表导出（M66）。
 *
 * 与页面 `ChronicleView` 及导出中心 `TimelinePanel` 共用同一份模型：
 * - 复用 `buildChronicleModel` 的公历精确排序、同日归组、空白天数折叠与多栏对照列；
 * - 复用 `analyzeChronicleContinuity` 的角色当日周岁、关联章节（含倒叙标注）与连续性体检；
 * - 支持「编年列表（list）」与「GFM 对照总表（table）」两种纯文本格式，零新增依赖。
 */
import type { Worldline } from '@/features/worldlines/types'
import type { WorldEntry } from '@/types'
import {
  buildChronicleModel,
  type ChronicleCharacterRef,
  type ChronicleTagRef,
} from './chronicle-model'
import { analyzeChronicleContinuity } from './chronicle-continuity'
import type { ChronicleCompareDimension, TimelineEvent } from './types'

export type ChronicleMarkdownLayout = 'list' | 'table'

export interface ChronicleMarkdownInput {
  title: string
  events: readonly TimelineEvent[]
  characters?: readonly (ChronicleCharacterRef & { birthday?: string })[]
  worldlines?: readonly Worldline[]
  tags?: readonly ChronicleTagRef[]
  novelEntries?: readonly WorldEntry[]
  compareBy?: ChronicleCompareDimension
  layout?: ChronicleMarkdownLayout
  showGaps?: boolean
  includeUntimed?: boolean
  includeContinuity?: boolean
}

function escapeMdCell(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/\|/g, '\\|')
    .replace(/\n+/g, '<br>')
    .trim()
}

function singleLine(value: string): string {
  return value.replace(/\r\n?|\n/g, ' ').replace(/\s+/g, ' ').trim()
}

export function renderChronicleMarkdown({
  title,
  events,
  characters = [],
  worldlines = [],
  tags = [],
  novelEntries = [],
  compareBy = 'none',
  layout = 'list',
  showGaps = true,
  includeUntimed = true,
  includeContinuity = true,
}: ChronicleMarkdownInput): string {
  const cleanTitle = title.trim() || '历史大事年表'
  const model = buildChronicleModel({
    events,
    compareBy,
    characters,
    worldlines,
    tags,
  })
  const continuity = analyzeChronicleContinuity({
    events,
    characters,
    novelEntries,
  })

  const charNameById = new Map(characters.map((c) => [c.id, c.name]))
  const tagNameById = new Map(tags.map((t) => [t.id, t.name]))

  const peopleTextOf = (event: TimelineEvent): string => {
    const ages = continuity.characterAgesByEvent[event.id] ?? []
    const agedIds = new Set(ages.map((item) => item.characterId))
    const parts = ages.map((item) =>
      item.beforeBirth ? `${item.name}（未出生）` : `${item.name}（${item.label}）`,
    )
    for (const cid of event.characters ?? []) {
      if (agedIds.has(cid)) continue
      const name = charNameById.get(cid)
      if (name) parts.push(name)
    }
    return parts.join('、')
  }

  const chapterTextOf = (event: TimelineEvent): string => {
    const linked = continuity.chaptersByEvent[event.id] ?? []
    return linked
      .map((ch) => (ch.isFlashback ? `${ch.title}（倒叙）` : ch.title))
      .join('、')
  }

  const lines: string[] = []
  lines.push(`# ${cleanTitle}`)
  lines.push('')

  const metaBits = [
    `跨度：${model.spanLabel}`,
    `有日期事件：${model.totalTimed} 条`,
  ]
  if (model.untimed.length > 0) metaBits.push(`未标日期：${model.untimed.length} 条`)
  if (includeContinuity && continuity.counts.error + continuity.counts.warning > 0) {
    metaBits.push(
      `体检告警：${continuity.counts.error} 冲突 / ${continuity.counts.warning} 注意`,
    )
  }
  lines.push(`> ${metaBits.join(' · ')}`)
  lines.push('')

  if (model.days.length === 0) {
    lines.push('_暂无已标注日期的事件。_')
    lines.push('')
  } else if (layout === 'table' && compareBy !== 'none' && model.columns.length > 0) {
    // GFM 多栏历史对照表
    const header = ['日期', ...model.columns.map((c) => escapeMdCell(c.label))]
    lines.push(`| ${header.join(' | ')} |`)
    lines.push(`| ${header.map(() => ':---').join(' | ')} |`)

    for (const day of model.days) {
      if (showGaps && day.gapBeforeLabel) {
        lines.push(
          `| *${escapeMdCell(day.gapBeforeLabel)}* | ${model.columns.map(() => '—').join(' | ')} |`,
        )
      }
      const cells = model.columns.map((column) => {
        const matched = day.events.filter((event) =>
          (model.eventColumns[event.id] ?? []).includes(column.id),
        )
        if (matched.length === 0) return '—'
        return matched
          .map((event) => {
            const loc = event.location?.trim()
            const star = event.isMajor ? '★ ' : ''
            const tail = loc ? `（${loc}）` : ''
            return escapeMdCell(`${star}**${event.title}**${tail}`)
          })
          .join('<br>')
      })
      lines.push(`| ${escapeMdCell(day.isoDate)} | ${cells.join(' | ')} |`)
    }
    lines.push('')
  } else if (layout === 'table') {
    // GFM 单栏总表（Master Chronology Ledger）
    lines.push('| 日期 | 事件 | 地点 | 人物与周岁 | 关联章节 | 摘要 |')
    lines.push('| :--- | :--- | :--- | :--- | :--- | :--- |')

    for (const day of model.days) {
      if (showGaps && day.gapBeforeLabel) {
        lines.push(`| *${escapeMdCell(day.gapBeforeLabel)}* | — | — | — | — | — |`)
      }
      for (const event of day.events) {
        const duration = day.durationDaysByEvent[event.id]
        const dateCell = duration
          ? `${day.isoDate}（共 ${duration} 天）`
          : day.isoDate
        const titleCell = `${event.isMajor ? '★ ' : ''}**${event.title}**`
        const locCell = event.location?.trim() || '—'
        const peopleCell = peopleTextOf(event) || '—'
        const chCell = chapterTextOf(event) || '—'
        const summaryCell = singleLine(event.summary) || '—'
        lines.push(
          `| ${escapeMdCell(dateCell)} | ${escapeMdCell(titleCell)} | ${escapeMdCell(locCell)} | ${escapeMdCell(peopleCell)} | ${escapeMdCell(chCell)} | ${escapeMdCell(summaryCell)} |`,
        )
      }
    }
    lines.push('')
  } else {
    // 经典编年大事记列表（年 › 月 › 日）
    for (const yearGroup of model.years) {
      lines.push(`## ${yearGroup.label}`)
      lines.push('')
      for (const monthGroup of yearGroup.months) {
        lines.push(`### ${monthGroup.label}`)
        lines.push('')
        for (const day of monthGroup.days) {
          if (showGaps && day.gapBeforeLabel) {
            lines.push(`> ── ${day.gapBeforeLabel} ──`)
            lines.push('')
          }
          for (const event of day.events) {
            const duration = day.durationDaysByEvent[event.id]
            const spanNote =
              event.endTime && duration
                ? `（至 ${event.endTime}，共 ${duration} 天）`
                : event.endTime
                  ? `（至 ${event.endTime}）`
                  : ''
            const star = event.isMajor ? '★ ' : ''
            lines.push(
              `- **${day.dateLabel}（${day.isoDate}）** ${star}**${event.title}**${spanNote}`,
            )

            const detailParts: string[] = []
            const loc = event.location?.trim()
            if (loc) detailParts.push(`地点：${loc}`)
            const people = peopleTextOf(event)
            if (people) detailParts.push(`人物：${people}`)
            const chapters = chapterTextOf(event)
            if (chapters) detailParts.push(`章节：${chapters}`)
            const tagList = (event.tags ?? [])
              .map((tid) => tagNameById.get(tid))
              .filter((name): name is string => Boolean(name))
              .map((name) => `#${name}`)
            if (tagList.length > 0) detailParts.push(tagList.join(' '))

            if (detailParts.length > 0) {
              lines.push(`  - ${detailParts.join(' · ')}`)
            }
            const summary = singleLine(event.summary)
            if (summary) {
              lines.push(`  - ${summary}`)
            }
          }
        }
        lines.push('')
      }
    }
  }

  if (includeUntimed && model.untimed.length > 0) {
    lines.push(`## 未标注日期（${model.untimed.length}）`)
    lines.push('')
    for (const event of model.untimed) {
      const summary = singleLine(event.summary)
      lines.push(summary ? `- **${event.title}**：${summary}` : `- **${event.title}**`)
    }
    lines.push('')
  }

  if (includeContinuity && continuity.issues.length > 0) {
    lines.push(`## 连续性体检摘要（${continuity.issues.length}）`)
    lines.push('')
    const severityLabel = { error: '冲突', warning: '注意', info: '提示' } as const
    for (const issue of continuity.issues) {
      lines.push(`- [${severityLabel[issue.severity]}] ${issue.message}`)
    }
    lines.push('')
  }

  return `${lines.join('\n').trimEnd()}\n`
}
