/**
 * 历史大事年表连续性体检、角色当日周岁推算与章节双向联动模型（M65）。
 *
 * 纯函数、零副作用、零新增存储：
 * - 角色周岁：直接读取既有 `Character.birthday` 与事件发生日期，按公历精确计算；
 * - 逻辑体检：检查起止日期倒挂、未出生参演、同日异地冲突、倒叙提示、重要事件缺日期；
 * - 章节联动：复用 `buildEntryTree` 按真实书架/卷/章顺序匹配 `linkedEventIds`（及 `narrative.chapter` 只读回退），
 *   标记叙事倒叙（info，非报错），支撑年表内一键跳入章节正文编辑。
 */
import {
  daysFromCivil,
  formatTimelineDate,
  parseTimelineDate,
  timelineDatePrecision,
} from '@/features/canvas-index/timeline-date'
import { buildEntryTree, type WorldTreeNode } from '@/lib/world-tree'
import type { WorldEntry } from '@/types'
import type { TimelineEvent } from './types'

export interface ContinuityCharacterRef {
  id: number
  name: string
  birthday?: string
}

export interface EventCharacterAge {
  characterId: number
  name: string
  age: number
  beforeBirth: boolean
  label: string
}

export interface OrderedChapterRef {
  id: number
  title: string
  orderIndex: number
  linkedEventIds: number[]
}

export interface LinkedChapterBadge {
  chapterId: number
  title: string
  orderIndex: number
  /** 当该章按书序排在后面，但关联事件在时间线上早于前面已出现的章节时为 true */
  isFlashback: boolean
}

export type ContinuitySeverity = 'error' | 'warning' | 'info'

export type ContinuityIssueKind =
  | 'inverted-range'
  | 'before-birth'
  | 'same-day-multi-location'
  | 'chapter-flashback'
  | 'untimed-major'

export interface ContinuityIssue {
  id: string
  kind: ContinuityIssueKind
  severity: ContinuitySeverity
  eventId: number
  eventTitle: string
  message: string
  relatedEventIds?: number[]
  characterId?: number
  chapterId?: number
}

export interface ChronicleContinuityReport {
  characterAgesByEvent: Record<number, EventCharacterAge[]>
  chaptersByEvent: Record<number, LinkedChapterBadge[]>
  issues: ContinuityIssue[]
  issuesByEvent: Record<number, ContinuityIssue[]>
  counts: {
    error: number
    warning: number
    info: number
    total: number
  }
}

/**
 * 计算角色在事件发生日的精确周岁。
 * - 若事件日期早于出生日期，返回负数（调用方据此触发 `before-birth` 告警）；
 * - 若生日或事件日期不可解析，返回 `null`（绝不伪造年龄）。
 */
export function computeAgeAtDate(
  birthday: string | undefined | null,
  eventDate: string | undefined | null,
): number | null {
  const birth = parseTimelineDate(birthday)
  const ev = parseTimelineDate(eventDate)
  if (!birth || !ev) return null

  const birthPrec = timelineDatePrecision(birthday)
  const evPrec = timelineDatePrecision(eventDate)

  if (ev.year < birth.year) return ev.year - birth.year

  if (ev.year === birth.year) {
    if (birthPrec >= 1 && evPrec >= 1) {
      if (ev.month < birth.month) return -1
      if (ev.month === birth.month && birthPrec === 2 && evPrec === 2 && ev.day < birth.day) {
        return -1
      }
    }
    return 0
  }

  let age = ev.year - birth.year
  if (birthPrec >= 1 && evPrec >= 1) {
    if (ev.month < birth.month) {
      age -= 1
    } else if (ev.month === birth.month && birthPrec === 2 && evPrec === 2 && ev.day < birth.day) {
      age -= 1
    }
  }
  return age
}

export function formatAgeLabel(age: number): string {
  if (age < 0) return '未出生'
  return `${age}岁`
}

/** 按书架/卷/章树顺序展开所有章节（与目录树、大纲、导出同一顺序源）。 */
export function orderNovelChapters(entries: readonly WorldEntry[]): OrderedChapterRef[] {
  const alive = entries.filter((entry) => !entry.deleted)
  if (alive.length === 0) return []

  const roots = buildEntryTree([...alive])
  const out: OrderedChapterRef[] = []

  const walk = (nodes: WorldTreeNode[], depth: number) => {
    for (const node of nodes) {
      const linked = Array.isArray(node.entry.linkedEventIds) ? node.entry.linkedEventIds : []
      // 跳过纯书名根节点（有子级且未直接挂事件），保留卷下章节与直挂事件的条目
      if (depth > 0 || node.children.length === 0 || linked.length > 0) {
        out.push({
          id: node.entry.id,
          title: node.entry.title.trim() || '未命名章节',
          orderIndex: out.length + 1,
          linkedEventIds: linked,
        })
      }
      if (node.children.length > 0) walk(node.children, depth + 1)
    }
  }

  walk(roots, 0)
  return out
}

const SEVERITY_RANK: Record<ContinuitySeverity, number> = {
  error: 0,
  warning: 1,
  info: 2,
}

export function analyzeChronicleContinuity({
  events,
  characters = [],
  novelEntries = [],
}: {
  events: readonly TimelineEvent[]
  characters?: readonly ContinuityCharacterRef[]
  novelEntries?: readonly WorldEntry[]
}): ChronicleContinuityReport {
  const realEvents = events.filter((event) => event.kind === undefined)
  const charById = new Map(characters.map((c) => [c.id, c]))
  const orderedChapters = orderNovelChapters(novelEntries)

  const characterAgesByEvent: Record<number, EventCharacterAge[]> = {}
  const chaptersByEvent: Record<number, LinkedChapterBadge[]> = {}
  const issues: ContinuityIssue[] = []

  // 预解析每个真实事件的日期与公历天数
  const eventDayNum = new Map<number, number>()
  const eventPrecision = new Map<number, 0 | 1 | 2>()
  const eventIsoDay = new Map<number, string>()

  for (const event of realEvents) {
    const startParts = parseTimelineDate(event.time)
    if (startParts) {
      const startDay = daysFromCivil(startParts)
      const prec = timelineDatePrecision(event.time)
      eventDayNum.set(event.id, startDay)
      eventPrecision.set(event.id, prec)
      eventIsoDay.set(event.id, formatTimelineDate(startParts, prec))

      // 1) 起止日期倒挂
      if (event.endTime) {
        const endParts = parseTimelineDate(event.endTime)
        if (endParts && daysFromCivil(endParts) < startDay) {
          issues.push({
            id: `inverted:${event.id}`,
            kind: 'inverted-range',
            severity: 'error',
            eventId: event.id,
            eventTitle: event.title,
            message: `结束日期（${event.endTime}）早于开始日期（${event.time}）`,
          })
        }
      }

      // 2) 参与角色当日周岁 & 未出生即参演检测
      const ages: EventCharacterAge[] = []
      const seenChars = new Set<number>()
      for (const cid of event.characters ?? []) {
        if (seenChars.has(cid)) continue
        seenChars.add(cid)
        const char = charById.get(cid)
        if (!char || !char.birthday) continue
        const age = computeAgeAtDate(char.birthday, event.time)
        if (age === null) continue
        const beforeBirth = age < 0
        ages.push({
          characterId: char.id,
          name: char.name,
          age,
          beforeBirth,
          label: formatAgeLabel(age),
        })
        if (beforeBirth) {
          issues.push({
            id: `before-birth:${event.id}:${char.id}`,
            kind: 'before-birth',
            severity: 'error',
            eventId: event.id,
            eventTitle: event.title,
            characterId: char.id,
            message: `${char.name}生于 ${char.birthday}，在「${event.title}」（${event.time}）时尚未出生`,
          })
        }
      }
      if (ages.length > 0) characterAgesByEvent[event.id] = ages
    }
  }

  // 3) 同日异地冲突（仅对精确到「日」且填写了地点的事件检测，避免误报）
  const charDayLocations = new Map<
    string,
    { charName: string; charId: number; isoDay: string; entries: Array<{ event: TimelineEvent; location: string }> }
  >()
  for (const event of realEvents) {
    if (eventPrecision.get(event.id) !== 2) continue
    const loc = event.location?.trim()
    if (!loc) continue
    const isoDay = eventIsoDay.get(event.id)
    if (!isoDay) continue
    for (const cid of new Set(event.characters ?? [])) {
      const char = charById.get(cid)
      if (!char) continue
      const key = `${cid}:${isoDay}`
      const bucket = charDayLocations.get(key)
      if (bucket) {
        bucket.entries.push({ event, location: loc })
      } else {
        charDayLocations.set(key, {
          charName: char.name,
          charId: cid,
          isoDay,
          entries: [{ event, location: loc }],
        })
      }
    }
  }

  for (const [, bucket] of charDayLocations) {
    const distinctLocations = [...new Set(bucket.entries.map((entry) => entry.location))]
    if (distinctLocations.length < 2) continue
    const primary = bucket.entries[0].event
    issues.push({
      id: `same-day-loc:${bucket.charId}:${bucket.isoDay}`,
      kind: 'same-day-multi-location',
      severity: 'warning',
      eventId: primary.id,
      eventTitle: primary.title,
      characterId: bucket.charId,
      relatedEventIds: bucket.entries.map((entry) => entry.event.id),
      message: `${bucket.charName}在 ${bucket.isoDay} 同时出现在「${distinctLocations.join('」「')}」`,
    })
  }

  // 4) 章节 ↔ 事件双向匹配 + 叙事倒叙识别（按书序扫描）
  const chapterByTitle = new Map<string, OrderedChapterRef>()
  for (const chapter of orderedChapters) {
    if (!chapterByTitle.has(chapter.title)) chapterByTitle.set(chapter.title, chapter)
  }

  const chapterEventsMap = new Map<number, Set<number>>()
  for (const chapter of orderedChapters) {
    const set = new Set<number>()
    for (const eid of chapter.linkedEventIds) set.add(eid)
    chapterEventsMap.set(chapter.id, set)
  }
  for (const event of realEvents) {
    const narrativeTitle = event.narrative?.chapter?.trim()
    if (!narrativeTitle) continue
    const matched = chapterByTitle.get(narrativeTitle)
    if (matched) chapterEventsMap.get(matched.id)?.add(event.id)
  }

  let maxChronoDaySeen: number | null = null
  let maxChronoChapterTitle = ''
  const flashbackPairs = new Set<string>()

  for (const chapter of orderedChapters) {
    const linkedIds = [...(chapterEventsMap.get(chapter.id) ?? [])]
    const chapterTimedDays: number[] = []

    for (const eid of linkedIds) {
      const ev = realEvents.find((item) => item.id === eid)
      if (!ev) continue
      const dayNum = eventDayNum.get(eid)
      const isFlashback =
        dayNum !== undefined && maxChronoDaySeen !== null && dayNum < maxChronoDaySeen

      const list = chaptersByEvent[eid] ?? []
      if (!list.some((item) => item.chapterId === chapter.id)) {
        list.push({
          chapterId: chapter.id,
          title: chapter.title,
          orderIndex: chapter.orderIndex,
          isFlashback,
        })
        chaptersByEvent[eid] = list
      }

      if (isFlashback && !flashbackPairs.has(`${chapter.id}:${eid}`)) {
        flashbackPairs.add(`${chapter.id}:${eid}`)
        issues.push({
          id: `flashback:${chapter.id}:${eid}`,
          kind: 'chapter-flashback',
          severity: 'info',
          eventId: ev.id,
          eventTitle: ev.title,
          chapterId: chapter.id,
          message: `「${chapter.title}」讲述的「${ev.title}」（${ev.time}）早于前序章节「${maxChronoChapterTitle}」（倒叙 / 插叙）`,
        })
      }

      if (dayNum !== undefined) chapterTimedDays.push(dayNum)
    }

    for (const d of chapterTimedDays) {
      if (maxChronoDaySeen === null || d > maxChronoDaySeen) {
        maxChronoDaySeen = d
        maxChronoChapterTitle = chapter.title
      }
    }
  }

  // 5) 重要事件或已关联章节的事件缺少日期
  for (const event of realEvents) {
    if (eventDayNum.has(event.id)) continue
    const linkedCount = chaptersByEvent[event.id]?.length ?? 0
    if (!event.isMajor && linkedCount === 0) continue
    issues.push({
      id: `untimed:${event.id}`,
      kind: 'untimed-major',
      severity: 'info',
      eventId: event.id,
      eventTitle: event.title,
      message:
        linkedCount > 0
          ? `「${event.title}」已关联 ${linkedCount} 个章节，但尚未标注日期`
          : `重要事件「${event.title}」尚未标注日期`,
    })
  }

  issues.sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      a.eventId - b.eventId ||
      a.id.localeCompare(b.id),
  )

  const issuesByEvent: Record<number, ContinuityIssue[]> = {}
  const counts = { error: 0, warning: 0, info: 0, total: issues.length }
  for (const issue of issues) {
    counts[issue.severity] += 1
    const bucket = issuesByEvent[issue.eventId]
    if (bucket) bucket.push(issue)
    else issuesByEvent[issue.eventId] = [issue]
  }

  return {
    characterAgesByEvent,
    chaptersByEvent,
    issues,
    issuesByEvent,
    counts,
  }
}
