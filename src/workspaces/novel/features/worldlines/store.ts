'use client'

/**
 * 世界线定义的读写。
 *
 * - 有文件夹：`.ocstudio/worldlines.json`（随库走，换机器一致）
 * - 浏览器预览：localStorage（键 `oc-worldlines-v1`）
 *
 * 与分类表同一套纪律：**先落盘、成功后才换内存**；读失败不覆盖旧快照，
 * 并禁止写回 —— 否则一次 I/O 抖动就会用默认主线把用户的几条世界线冲掉。
 */
import { useSyncExternalStore } from 'react'
import { isVaultSupported, vaultFs } from '@/lib/vault/vault-fs'
import { getVaultSession } from '@/lib/vault/vault-session'
import {
  MAIN_WORLDLINE_ID,
  WORLDLINES_REL_PATH,
  createWorldlineRecord,
  defaultWorldlines,
  normalizeWorldlines,
  worldlineDescendants,
  worldlineKindMeta,
  worldlineMergeTargets,
  type CreateWorldlineInput,
  type Worldline,
  type WorldlinePatch,
} from './types'

const LS_KEY = 'oc-worldlines-v1'
const VERSION = 1

let snapshot: Worldline[] = defaultWorldlines()
let loaded = false
let loading: Promise<void> | null = null
/** 上次成功装载对应的库根；换库 / 启动早于会话就绪时靠它触发重读 */
let loadedRoot: string | null = null
/** 读盘报错（不是「文件不存在」）：此时禁止写回，否则会覆盖用户盘上的世界线 */
let readFailed = false
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

function serialize(worldlines: Worldline[]): string {
  return `${JSON.stringify({ version: VERSION, worldlines }, null, 2)}\n`
}

function readWorldlinePayload(payload: unknown): unknown[] {
  if (
    payload === null ||
    typeof payload !== 'object' ||
    !Array.isArray((payload as { worldlines?: unknown }).worldlines)
  ) {
    throw new Error('世界线文件结构不正确')
  }
  return (payload as { worldlines: unknown[] }).worldlines
}

function vaultRoot(): string | null {
  if (!isVaultSupported()) return null
  return getVaultSession()?.root ?? null
}

/**
 * 装载世界线表。
 *
 * 与分类表一样**按库根判断新鲜度**：启动早于会话就绪时直接返回，
 * 等库根出现后 `VaultConfigSync` 会再喊一次，不能退到 localStorage 拿浏览器那份。
 */
export async function loadWorldlines(force = false): Promise<void> {
  if (loading) return loading
  const root = vaultRoot()
  if (root === null && isVaultSupported()) return
  if (!force && loaded && loadedRoot === root) return

  loading = (async () => {
    let next = snapshot
    let failed = false
    try {
      if (root) {
        if (await vaultFs.exists(root, WORLDLINES_REL_PATH)) {
          const bytes = await vaultFs.readBytes(root, WORLDLINES_REL_PATH)
          const payload = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes))) as unknown
          next = normalizeWorldlines(readWorldlinePayload(payload))
        } else {
          next = defaultWorldlines()
        }
      } else if (typeof window !== 'undefined') {
        const raw = localStorage.getItem(LS_KEY)
        if (raw === null) {
          next = defaultWorldlines()
        } else {
          const parsed = JSON.parse(raw) as unknown
          next = normalizeWorldlines(readWorldlinePayload(parsed))
        }
      } else {
        next = defaultWorldlines()
      }
    } catch {
      failed = true
      next = snapshot.length > 0 ? snapshot : defaultWorldlines()
    } finally {
      snapshot = next
      loadedRoot = root
      readFailed = failed
      loaded = true
      loading = null
      emit()
    }
  })()

  return loading
}

/** 保存世界线表：先落盘，成功后才换内存；失败抛给调用方 */
export async function saveWorldlines(next: Worldline[]): Promise<void> {
  if (readFailed) throw new Error('世界线表上次没有读成功，先刷新笔记库再改')
  const ordered = normalizeWorldlines(next)
  const root = vaultRoot()

  if (root) {
    try {
      await vaultFs.mkdir(root, '.ocstudio')
    } catch {
      // 目录已存在时可能抛错，忽略
    }
    const results = await vaultFs.writeTexts(root, [
      { relPath: WORLDLINES_REL_PATH, content: serialize(ordered) },
    ])
    const failed = results.find((result) => !result.ok)
    if (failed !== undefined) throw new Error(failed.error ?? '写入世界线失败')
  } else if (isVaultSupported()) {
    throw new Error('笔记库还没准备好，稍后再试')
  } else if (typeof window !== 'undefined') {
    localStorage.setItem(LS_KEY, serialize(ordered))
  }

  snapshot = ordered
  loaded = true
  loadedRoot = root
  readFailed = false
  emit()
}

export function getWorldlines(): Worldline[] {
  return snapshot
}

/** 备份读取用的只读状态（不触发加载） */
export interface WorldlinesReadState {
  loaded: boolean
  readFailed: boolean
  root: string | null
  reason?: string
}

export function getWorldlinesReadState(): WorldlinesReadState {
  return {
    loaded,
    readFailed,
    root: loadedRoot,
    ...(readFailed ? { reason: '世界线文件读取失败（权限 / 坏 JSON）' } : {}),
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** 订阅世界线表；管理弹窗里改完，时间线立刻跟着变 */
export function useWorldlines(): Worldline[] {
  return useSyncExternalStore(subscribe, getWorldlines, getWorldlines)
}

export async function createWorldline(input: CreateWorldlineInput): Promise<Worldline> {
  const name = input.name.trim()
  if (name === '') throw new Error('世界线名称不能为空')
  if (snapshot.some((line) => line.name === name)) throw new Error(`已经有叫「${name}」的世界线了`)
  const maxOrder = snapshot.reduce((max, line) => Math.max(max, line.order), -1)
  const line = createWorldlineRecord({ ...input, name, order: maxOrder + 1 })
  await saveWorldlines([...snapshot, line])
  return line
}

export async function updateWorldline(
  id: string,
  patch: WorldlinePatch,
): Promise<void> {
  const current = snapshot.find((line) => line.id === id)
  if (!current) return

  const isMain = id === MAIN_WORLDLINE_ID
  const name = patch.name === undefined ? current.name : patch.name.trim()
  if (name === '') throw new Error('世界线名称不能为空')
  if (snapshot.some((line) => line.id !== id && line.name === name)) {
    throw new Error(`已经有叫「${name}」的世界线了`)
  }

  const kind = isMain ? 'main' : (patch.kind ?? current.kind)
  // 换类型时，如果颜色仍是旧类型的默认色，就跟着换到新类型的默认色；
  // 用户手挑过的颜色不动。
  const previousDefaultColor = worldlineKindMeta(current.kind).color
  const nextDefaultColor = worldlineKindMeta(kind).color
  const color =
    patch.color?.trim() ||
    (current.color === previousDefaultColor ? nextDefaultColor : current.color)
  const parentId = isMain
    ? null
    : patch.parentId === undefined
      ? current.parentId
      : patch.parentId === null ||
          patch.parentId === id ||
          worldlineDescendants(snapshot, id).has(patch.parentId) ||
          !snapshot.some((line) => line.id === patch.parentId)
        ? null
        : patch.parentId
  const direction: Worldline['direction'] = kind === 'reverse' ? 'reverse' : 'forward'
  const forkEventId =
    patch.forkEventId === undefined
      ? current.forkEventId
      : patch.forkEventId === null || !Number.isFinite(patch.forkEventId)
        ? undefined
        : patch.forkEventId

  let mergeIntoId = current.mergeIntoId
  if (isMain) {
    if (patch.mergeIntoId !== undefined && patch.mergeIntoId !== null) {
      throw new Error('主线不能汇入其它世界线')
    }
    mergeIntoId = undefined
  } else if (patch.mergeIntoId === null) {
    mergeIntoId = undefined
  } else if (patch.mergeIntoId !== undefined) {
    const targetId = patch.mergeIntoId.trim()
    if (targetId === '') {
      mergeIntoId = undefined
    } else if (!worldlineMergeTargets(snapshot, id).some((line) => line.id === targetId)) {
      throw new Error('不能汇入这条世界线（会形成环）')
    } else {
      mergeIntoId = targetId
    }
  }

  const targetChanged = mergeIntoId !== current.mergeIntoId
  const mergeEventId =
    mergeIntoId === undefined
      ? undefined
      : patch.mergeEventId === undefined
        ? targetChanged
          ? undefined
          : current.mergeEventId
        : patch.mergeEventId === null || !Number.isFinite(patch.mergeEventId)
          ? undefined
          : patch.mergeEventId

  // forkEventId / 汇合字段单独处理（null = 清掉）；其余字段按补丁直接覆盖。
  // 显式写出 undefined，避免 `...line` 把旧值留下（JSON 与 normalize 会忽略 undefined）。
  const {
    forkEventId: _forkEventIdPatch,
    mergeIntoId: _mergeIntoIdPatch,
    mergeEventId: _mergeEventIdPatch,
    ...patchRest
  } = patch

  const next = snapshot.map((line) =>
    line.id === id
      ? {
          ...line,
          ...patchRest,
          id,
          name,
          kind,
          parentId,
          direction,
          color,
          forkEventId,
          mergeIntoId,
          mergeEventId,
          order: isMain ? -1 : line.order,
        }
      : line,
  )
  await saveWorldlines(next)
}

/**
 * 删除世界线。主线不能删；子线的父指针就地清空（不连坐删线）。
 * 事件上的引用由 `clearWorldlineReferences` 负责，调用方必须接着调用。
 */
export async function deleteWorldline(id: string): Promise<Worldline | null> {
  if (id === MAIN_WORLDLINE_ID) throw new Error('主线不能删除')
  const removed = snapshot.find((line) => line.id === id)
  if (!removed) return null
  const next = snapshot
    .filter((line) => line.id !== id)
    .map((line) => {
      if (line.parentId === id) {
        return { ...line, parentId: null }
      }
      if (line.mergeIntoId === id) {
        return { ...line, mergeIntoId: undefined, mergeEventId: undefined }
      }
      return line
    })
  await saveWorldlines(next)
  return removed
}
