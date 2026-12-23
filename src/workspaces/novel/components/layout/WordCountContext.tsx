'use client'

import { createContext, useContext, useState, type ReactNode } from 'react'

interface WordCountContextValue {
  wordCount: number
  /** 小说编辑器才有本章口径；离开小说必须清空，不能残留到其它页面。 */
  chapterWordCount: number | null
  setWordCount: (count: number) => void
  setChapterWordCount: (count: number | null) => void
}

const WordCountContext = createContext<WordCountContextValue>({
  wordCount: 0,
  chapterWordCount: null,
  setWordCount: () => {},
  setChapterWordCount: () => {},
})

export function WordCountProvider({ children }: { children: ReactNode }) {
  const [wordCount, setWordCount] = useState(0)
  const [chapterWordCount, setChapterWordCount] = useState<number | null>(null)
  return (
    <WordCountContext.Provider value={{ wordCount, chapterWordCount, setWordCount, setChapterWordCount }}>
      {children}
    </WordCountContext.Provider>
  )
}

export function useWordCount() {
  return useContext(WordCountContext)
}
