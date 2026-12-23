'use client'

import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'

interface KeyboardState {
  visible: boolean
  viewportHeight: number
}

const KeyboardContext = createContext<KeyboardState>({ visible: false, viewportHeight: 0 })

function scrollElementIntoView(el: HTMLElement) {
  const vvH = document.documentElement.clientHeight
  const rect = el.getBoundingClientRect()
  if (rect.bottom <= vvH) return

  const scroller = el.closest('.section-fade') as HTMLElement | null
  if (scroller) {
    scroller.scrollTop += rect.bottom - vvH + 48
  }
}

export function KeyboardProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<KeyboardState>({ visible: false, viewportHeight: 0 })

  // Web / 桌面环境使用 visualViewport 兜底监听（无移动端 Capacitor Keyboard 依赖）
  useEffect(() => {
    if (typeof window === 'undefined') return
    const isInput = (el: Element | null) => el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)

    let rafId = 0
    const handleViewportResize = () => {
      if (rafId) return
      rafId = requestAnimationFrame(() => {
        rafId = 0
        if (window.visualViewport) {
          const kbHeight = Math.max(0, window.innerHeight - window.visualViewport.height)
          setState(prev => {
            if (prev.viewportHeight === kbHeight) return prev
            return { visible: kbHeight > 0, viewportHeight: kbHeight }
          })
          const el = document.activeElement as HTMLElement | null
          if (el && isInput(el)) scrollElementIntoView(el)
        }
      })
    }

    const handleFocusIn = () => {
      setTimeout(() => {
        const el = document.activeElement as HTMLElement | null
        if (!el || !isInput(el)) return
        scrollElementIntoView(el)
      }, 180)
    }

    window.visualViewport?.addEventListener('resize', handleViewportResize)
    document.addEventListener('focusin', handleFocusIn)
    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      window.visualViewport?.removeEventListener('resize', handleViewportResize)
      document.removeEventListener('focusin', handleFocusIn)
    }
  }, [])

  return (
    <KeyboardContext.Provider value={state}>
      {children}
    </KeyboardContext.Provider>
  )
}

export function useKeyboard() {
  return useContext(KeyboardContext)
}
