'use client'

import { useCallback, useRef, useState } from 'react'
import type { CanvasFlowEdge, CanvasIndexNode } from './types'
import type { TimelinePlacement, Worldline } from './timeline-model'

const LIMIT = 50

/** 一次撤销快照：节点、连线、世界线、放置必须一起回退，否则会出现「节点回来了、线没回来」。 */
export interface CanvasHistorySnapshot {
  nodes: CanvasIndexNode[]
  edges: CanvasFlowEdge[]
  worldlines: Worldline[]
  placements: TimelinePlacement[]
}

/** 画布快照式撤销 / 重做（参考 React Flow 官方 undo-redo 示例，不引新依赖）。 */
export function useCanvasHistory(
  getSnapshot: () => CanvasHistorySnapshot,
  restore: (snapshot: CanvasHistorySnapshot) => void,
) {
  const past = useRef<CanvasHistorySnapshot[]>([])
  const future = useRef<CanvasHistorySnapshot[]>([])
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)

  const syncAvailability = useCallback(() => {
    setCanUndo(past.current.length > 0)
    setCanRedo(future.current.length > 0)
  }, [])

  const push = useCallback(() => {
    past.current.push(getSnapshot())
    if (past.current.length > LIMIT) past.current.shift()
    future.current = []
    syncAvailability()
  }, [getSnapshot, syncAvailability])

  const undo = useCallback(() => {
    const prev = past.current.pop()
    if (!prev) return
    future.current.push(getSnapshot())
    restore(prev)
    syncAvailability()
  }, [getSnapshot, restore, syncAvailability])

  const redo = useCallback(() => {
    const next = future.current.pop()
    if (!next) return
    past.current.push(getSnapshot())
    restore(next)
    syncAvailability()
  }, [getSnapshot, restore, syncAvailability])

  const reset = useCallback(() => {
    past.current = []
    future.current = []
    syncAvailability()
  }, [syncAvailability])

  return {
    push,
    undo,
    redo,
    reset,
    canUndo,
    canRedo,
  }
}
