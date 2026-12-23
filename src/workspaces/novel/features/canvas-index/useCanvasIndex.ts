'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { DATA_UPDATED_EVENT } from '@/lib/data-events'
import { loadCanvasEntities } from './entity-refs'
import type { CanvasEntityItem } from './types'

export function useCanvasIndex(visible: boolean) {
  const [entities, setEntities] = useState<CanvasEntityItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  const refresh = useCallback(async (silent = false) => {
    if (!aliveRef.current) return
    if (!silent) setLoading(true)
    setError(null)
    try {
      const next = await loadCanvasEntities()
      if (!aliveRef.current) return
      setEntities(next)
    } catch (e) {
      console.error('[useCanvasIndex] 读取实体失败', e)
      if (aliveRef.current) setError('画布实体加载失败')
    } finally {
      if (aliveRef.current && !silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    const onDataUpdated = () => {
      void refresh(true)
    }
    window.addEventListener(DATA_UPDATED_EVENT, onDataUpdated)
    return () => window.removeEventListener(DATA_UPDATED_EVENT, onDataUpdated)
  }, [refresh])

  useEffect(() => {
    if (visible) void refresh(true)
  }, [visible, refresh])

  return { entities, loading, error, refresh }
}