import type { WorldEntry } from '@/types'
import { countNovelWords, flattenNovel } from '@/features/novel/export'

export interface ContinueWritingTarget {
  book: WorldEntry
  chapter: WorldEntry
  chapterCount: number
  words: number
  activityAt: number
}

/** 只从现有书库派生续写目标，不新增阅读位置存储。 */
export function findContinueWritingTarget(entries: WorldEntry[]): ContinueWritingTarget | null {
  const byId = new Map(entries.map((entry) => [entry.id, entry]))
  const roots = entries.filter((entry) => entry.parentId === null)
  const rootOf = (entry: WorldEntry): WorldEntry | null => {
    let cursor: WorldEntry | undefined = entry
    const seen = new Set<number>()
    while (cursor && !seen.has(cursor.id)) {
      if (cursor.parentId === null) return cursor
      seen.add(cursor.id)
      cursor = byId.get(cursor.parentId)
    }
    return null
  }

  const targets = roots.flatMap((book): ContinueWritingTarget[] => {
    const chapters = entries.filter((entry) => entry.id !== book.id && rootOf(entry)?.id === book.id)
    const chapter = [...chapters].sort((a, b) => b.updatedAt - a.updatedAt || b.id - a.id)[0] ?? book
    const activityAt = Math.max(book.updatedAt, ...chapters.map((entry) => entry.updatedAt))
    return [{ book, chapter, chapterCount: chapters.length, words: countNovelWords(flattenNovel(chapters)), activityAt }]
  })
  return targets.sort((a, b) => b.activityAt - a.activityAt || b.book.id - a.book.id)[0] ?? null
}
