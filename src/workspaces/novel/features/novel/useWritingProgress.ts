'use client'

import { useCallback, useEffect, useSyncExternalStore, useRef, useState } from 'react'
import {
  observeWriting,
  setBookGoal,
  type BookWritingProgress,
  type WritingGoal,
  type WritingProgressData,
} from './progress'
import {
  loadWritingProgress,
  saveWritingProgress,
  subscribeWritingProgressReplaced,
  writingProgressRevision,
} from './progress-store'

const SAVE_DELAY_MS = 400

function useWritingProgressRevision(): number {
  return useSyncExternalStore(subscribeWritingProgressReplaced, writingProgressRevision, () => 0)
}

/**
 * 观察一本书的总字数，并把「当天起点 / 峰值」写进 `.ocstudio/writing-progress.json`。
 *
 * 只在小说页启用；加载前不写，避免把 0 字当成当天起点。
 * 写盘失败只告警：统计坏掉不能影响正文保存。
 */
export function useWritingProgress({
  bookKey,
  title,
  totalWords,
  enabled,
}: {
  bookKey: string | null
  title: string
  totalWords: number
  enabled: boolean
}): {
  book: BookWritingProgress | null
  loading: boolean
  error: string | null
  setGoal: (goal: WritingGoal) => void
} {
  const [data, setData] = useState<WritingProgressData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const dataRef = useRef<WritingProgressData | null>(null)
  const latestRef = useRef({ title, totalWords })
  const timerRef = useRef<number | null>(null)
  /** 防抖窗口里等着写盘的那份数据：卸载时用它把最后一笔补写出去 */
  const pendingRef = useRef<WritingProgressData | null>(null)
  const loadIdRef = useRef(0)
  const replacedRevision = useWritingProgressRevision()

  const fail = useCallback((cause: unknown) => {
    setError(cause instanceof Error ? cause.message : String(cause))
  }, [])

  const cancelPending = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    pendingRef.current = null
  }, [])

  const persist = useCallback(
    (next: WritingProgressData) => {
      if (typeof window === 'undefined') return
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      pendingRef.current = next
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null
        pendingRef.current = null
        void saveWritingProgress(next).catch((cause) => {
          console.warn('[writing-progress] 写入失败', cause)
        })
      }, SAVE_DELAY_MS)
    },
    [],
  )

  useEffect(() => {
    latestRef.current = { title, totalWords }
  }, [title, totalWords])

  // 卸载：防抖还没到期的最后一笔不能跟着计时器一起消失
  useEffect(() => {
    const pendingAtUnmount = pendingRef
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      const last = pendingAtUnmount.current
      pendingAtUnmount.current = null
      if (last === null) return
      void saveWritingProgress(last).catch((cause) => {
        console.warn('[writing-progress] 卸载前补写失败', cause)
      })
    }
  }, [])

  useEffect(() => {
    if (!enabled || !bookKey) return
    const loadId = loadIdRef.current + 1
    loadIdRef.current = loadId
    let cancelled = false
    // 进度文件被导入整体替换过：手里这份已经是旧的，待写的也要作废，一切以磁盘为准
    if (replacedRevision > 0 && pendingRef.current !== null) cancelPending()
    void loadWritingProgress()
      .then((raw) => {
        if (cancelled || loadIdRef.current !== loadId) return
        const latest = latestRef.current
        const observed = observeWriting(raw, bookKey, latest.title, latest.totalWords, new Date())
        dataRef.current = observed.data
        setData(observed.data)
        setError(null)
        if (observed.changed) persist(observed.data)
      })
      .catch((cause) => {
        if (!cancelled) fail(cause)
      })
    return () => {
      cancelled = true
    }
  }, [enabled, bookKey, fail, persist, replacedRevision, cancelPending])

  useEffect(() => {
    if (!enabled || !bookKey || dataRef.current === null) return
    const observed = observeWriting(dataRef.current, bookKey, title, totalWords, new Date())
    if (!observed.changed) return
    dataRef.current = observed.data
    setData(observed.data)
    persist(observed.data)
  }, [enabled, bookKey, title, totalWords, persist])

  const setGoal = useCallback(
    (goal: WritingGoal) => {
      if (!bookKey || dataRef.current === null) return
      const next = setBookGoal(dataRef.current, bookKey, latestRef.current.title, goal)
      dataRef.current = next.data
      setData(next.data)
      setError(null)
      persist(next.data)
    },
    [bookKey, persist],
  )

  return {
    book: data !== null && bookKey !== null ? (data.books[bookKey] ?? null) : null,
    loading: enabled && data === null && error === null,
    error,
    setGoal,
  }
}
