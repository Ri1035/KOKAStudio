import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, createRef, useLayoutEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useTimelineViewport } from '@/features/timeline/hooks/useTimelineViewport'

declare global { var IS_REACT_ACT_ENVIRONMENT: boolean | undefined }

let container: HTMLDivElement
let root: Root
let frameId = 0
let frames: Map<number, FrameRequestCallback>

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  frameId = 0
  frames = new Map()
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frameId += 1
    frames.set(frameId, callback)
    return frameId
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id) })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

function Harness({ x, scrollRef, reportedWidth = 0 }: { x: number; scrollRef: React.RefObject<HTMLDivElement | null>; reportedWidth?: number }) {
  const [zoomRatio, setZoomRatio] = useState(2)
  useLayoutEffect(() => {
    const node = document.getElementById('timeline-test-scroll') as HTMLDivElement | null
    scrollRef.current = node
    if (!node) return
    Object.defineProperty(node, 'clientWidth', { configurable: true, value: 839 })
    Object.defineProperty(node, 'scrollWidth', { configurable: true, value: 4000 })
  }, [scrollRef])
  useTimelineViewport({
    scrollRef,
    containerWidth: reportedWidth,
    zoomRatio,
    setZoomRatio,
    yearRange: { totalYears: 10 } as never,
    autoPxPerYear: 80,
    displayPxPerYear: 80,
    totalWidth: 4000,
    navTargets: [{ x, event: { kind: undefined } }] as never,
    hasEvents: true,
  })
  return createElement('div', { id: 'timeline-test-scroll' })
}

describe('timeline initial reveal', () => {
  it('retries when the first layout frame is cancelled before scrolling', () => {
    const scrollRef = createRef<HTMLDivElement>()
    act(() => { root.render(createElement(Harness, { x: 1000, scrollRef })) })
    // 布局在首帧前更新：旧实现取消了 RAF，却提前把 initialRevealRef 标成 true。
    act(() => { root.render(createElement(Harness, { x: 1200, scrollRef })) })
    const pending = [...frames.values()]
    frames.clear()
    act(() => { pending.forEach((callback) => callback(0)) })
    expect(scrollRef.current!.scrollLeft).toBe(1200 - 839 / 2)
  })
})
