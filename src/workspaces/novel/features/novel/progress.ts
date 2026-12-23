/**
 * 写作进度：纯数据与纯函数。
 *
 * 进度不是正文的一部分，存在 `.ocstudio/writing-progress.json`。
 * 这里只做「当天第一次看到的总字数 → 当天峰值」的净增长统计：
 * 首次打开当天从 0 开始，删字不会产生负进度，跨天自然重置。
 */

export interface WritingGoal {
  dailyTarget: number
  totalTarget: number
  deadline: string | null
}

export interface WritingDay {
  /** 当天第一次观察到的全书字数 */
  start: number
  /** 当天观察到的最高全书字数 */
  peak: number
}

export interface BookWritingProgress {
  title: string
  goal: WritingGoal
  days: Record<string, WritingDay>
  updatedAt: number
}

export interface WritingProgressData {
  version: 1
  books: Record<string, BookWritingProgress>
}

export const DEFAULT_WRITING_GOAL: WritingGoal = {
  dailyTarget: 500,
  totalTarget: 80_000,
  deadline: null,
}

export const EMPTY_WRITING_PROGRESS: WritingProgressData = { version: 1, books: {} }

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/
const MAX_DAILY_TARGET = 100_000
const MAX_TOTAL_TARGET = 10_000_000
const MAX_KEEP_DAYS = 3_650

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function clampInt(value: unknown, min: number, max: number): number | null {
  const number = finite(value)
  if (number === null) return null
  return Math.min(max, Math.max(min, Math.round(number)))
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_KEY.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  )
}

/** 本地日期键；不要用 `toISOString()`，否则晚上会被算到第二天。 */
export function localDateKey(now: Date = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function shiftDateKey(date: string, delta: number): string {
  const [year, month, day] = date.split('-').map(Number)
  return localDateKey(new Date(year, month - 1, day + delta))
}

export function normalizeGoal(raw: unknown): WritingGoal {
  const record = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const daily = clampInt(record.dailyTarget, 0, MAX_DAILY_TARGET)
  const total = clampInt(record.totalTarget, 0, MAX_TOTAL_TARGET)
  const deadline = isDateKey(record.deadline) ? record.deadline : null
  return {
    dailyTarget: daily ?? DEFAULT_WRITING_GOAL.dailyTarget,
    totalTarget: total ?? DEFAULT_WRITING_GOAL.totalTarget,
    deadline,
  }
}

export function normalizeProgress(raw: unknown): WritingProgressData {
  if (raw === null || typeof raw !== 'object') return EMPTY_WRITING_PROGRESS
  const record = raw as Record<string, unknown>
  const booksRaw = record.books
  if (booksRaw === null || typeof booksRaw !== 'object' || Array.isArray(booksRaw)) {
    return EMPTY_WRITING_PROGRESS
  }
  const books: Record<string, BookWritingProgress> = {}
  for (const [key, value] of Object.entries(booksRaw)) {
    if (key === '' || value === null || typeof value !== 'object') continue
    const entry = value as Record<string, unknown>
    const daysRaw = entry.days
    const days: Record<string, WritingDay> = {}
    if (daysRaw !== null && typeof daysRaw === 'object' && !Array.isArray(daysRaw)) {
      for (const [date, dayValue] of Object.entries(daysRaw)) {
        if (!isDateKey(date) || dayValue === null || typeof dayValue !== 'object') continue
        const day = dayValue as Record<string, unknown>
        const start = clampInt(day.start, 0, Number.MAX_SAFE_INTEGER)
        const peak = clampInt(day.peak, 0, Number.MAX_SAFE_INTEGER)
        if (start === null || peak === null) continue
        days[date] = { start, peak: Math.max(start, peak) }
      }
    }
    const sortedDays = Object.keys(days).sort()
    while (sortedDays.length > MAX_KEEP_DAYS) {
      const oldest = sortedDays.shift()
      if (oldest !== undefined) delete days[oldest]
    }
    const updatedAt = finite(entry.updatedAt)
    books[key] = {
      title: typeof entry.title === 'string' && entry.title.trim() !== '' ? entry.title.trim() : '未命名作品',
      goal: normalizeGoal(entry.goal),
      days,
      updatedAt: updatedAt === null ? 0 : Math.max(0, Math.round(updatedAt)),
    }
  }
  return { version: 1, books }
}

export function dayWords(day: WritingDay | undefined): number {
  if (!day) return 0
  return Math.max(0, Math.round(day.peak) - Math.round(day.start))
}

export function bookDayWords(book: BookWritingProgress | null, date: string): number {
  return book ? dayWords(book.days[date]) : 0
}

export function todayWords(book: BookWritingProgress | null, now: Date = new Date()): number {
  if (!book) return 0
  return bookDayWords(book, localDateKey(now))
}

/**
 * 观察一次全书总字数。
 *
 * - 当天第一次观察：建立 `start = peak = total`，今日从 0 开始；
 * - 后续：只抬高 `peak`，不把删字算成负进度；
 * - 没有变化时返回原对象，调用方可以据此跳过写盘。
 */
export function observeWriting(
  data: WritingProgressData,
  key: string,
  title: string,
  totalWords: number,
  now: Date = new Date(),
): { data: WritingProgressData; book: BookWritingProgress; todayWords: number; changed: boolean } {
  const total = Math.max(0, Math.round(totalWords))
  const date = localDateKey(now)
  const previous = data.books[key]
  const previousDay = previous?.days[date]
  const days = previous ? { ...previous.days } : {}
  const day = previousDay
    ? { start: previousDay.start, peak: Math.max(previousDay.peak, total) }
    : { start: total, peak: total }
  // 标题比较用归一后的值：传入带首尾空格的标题不能让每次观察都判定「变了」而反复写盘
  const nextTitle = title.trim() || previous?.title || '未命名作品'
  const changed =
    previous === undefined ||
    previousDay === undefined ||
    day.peak !== previousDay.peak ||
    previous.title !== nextTitle
  if (changed) days[date] = day
  const book: BookWritingProgress = previous
    ? {
        ...previous,
        title: nextTitle,
        days,
        updatedAt: changed ? now.getTime() : previous.updatedAt,
      }
    : {
        title: nextTitle,
        goal: { ...DEFAULT_WRITING_GOAL },
        days,
        updatedAt: now.getTime(),
      }
  return {
    data: changed ? { ...data, books: { ...data.books, [key]: book } } : data,
    book,
    todayWords: dayWords(day),
    changed,
  }
}

export function setBookGoal(
  data: WritingProgressData,
  key: string,
  title: string,
  goal: WritingGoal,
  now: Date = new Date(),
): { data: WritingProgressData; book: BookWritingProgress } {
  const previous = data.books[key]
  const normalized = normalizeGoal(goal)
  const book: BookWritingProgress = {
    title: title.trim() || previous?.title || '未命名作品',
    goal: normalized,
    days: previous?.days ?? {},
    updatedAt: now.getTime(),
  }
  return { data: { ...data, books: { ...data.books, [key]: book } }, book }
}

/** 这本书有没有「真的写过字」的记录：只要有一天净增长 > 0 就算 */
export function hasRecordedWords(book: BookWritingProgress | undefined): boolean {
  if (!book) return false
  return Object.values(book.days).some((day) => day.peak > day.start)
}

/**
 * 把备份里的写作进度并进当前进度（导入是合并语义，不能拿旧备份覆盖更新的记录）。
 *
 * 逐本书判断：目标没有这本书，或者目标这本书**从来没有写过字**（只是打开过小说页、
 * 留下一条当天起点的空记录）→ 采用备份里的历史；目标已有真实写作记录 → 保留目标。
 *
 * 为什么不能只看「目标有没有这本书」：小说页是常驻挂载的，只要开过含小说的库，
 * 进度文件里就会先出现一条空记录，备份里的历史就永远恢复不进来。
 */
export function mergeImportedProgress(
  existing: WritingProgressData,
  incoming: WritingProgressData,
): { data: WritingProgressData; restoredBooks: number } {
  const books: Record<string, BookWritingProgress> = { ...existing.books }
  let restoredBooks = 0
  for (const [key, book] of Object.entries(normalizeProgress(incoming).books)) {
    const current = existing.books[key]
    if (current !== undefined && hasRecordedWords(current)) continue
    books[key] = book
    restoredBooks += 1
  }
  return { data: { ...existing, books }, restoredBooks }
}

/** 连续写作天数：今天为 0 时从昨天往前数，不把“今天还没写”当成断签。 */
export function writingStreak(book: BookWritingProgress | null, now: Date = new Date()): number {
  if (!book) return 0
  const today = localDateKey(now)
  let cursor = bookDayWords(book, today) > 0 ? today : shiftDateKey(today, -1)
  let streak = 0
  while (streak < MAX_KEEP_DAYS && bookDayWords(book, cursor) > 0) {
    streak += 1
    cursor = shiftDateKey(cursor, -1)
  }
  return streak
}

export function lastNDays(
  book: BookWritingProgress | null,
  now: Date = new Date(),
  count = 7,
): Array<{ date: string; words: number }> {
  const today = localDateKey(now)
  const out: Array<{ date: string; words: number }> = []
  for (let index = Math.max(0, count - 1); index >= 0; index -= 1) {
    const date = shiftDateKey(today, -index)
    out.push({ date, words: bookDayWords(book, date) })
  }
  return out
}

export function remainingWords(totalWords: number, goal: WritingGoal): number {
  return Math.max(0, Math.round(goal.totalTarget) - Math.max(0, Math.round(totalWords)))
}

export function progressPercent(totalWords: number, goal: WritingGoal): number {
  if (goal.totalTarget <= 0) return 0
  return Math.min(100, Math.max(0, (totalWords / goal.totalTarget) * 100))
}

/** 距截止日的剩余天数（含今天）；没有截止日期返回 null。 */
export function daysUntil(deadline: string | null, now: Date = new Date()): number | null {
  if (!isDateKey(deadline)) return null
  const [year, month, day] = deadline.split('-').map(Number)
  // 比较「日历日」而不是本地午夜的毫秒差：夏令时切换日的 23/25 小时会让 ceil 偏 1 天。
  const target = Date.UTC(year, month - 1, day)
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((target - today) / 86_400_000)
}