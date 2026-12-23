import { createCapabilities } from './index'
import { CapabilityError, type Caller, type CapabilityStore, type EntityKind, type EntityFilter, type SearchOptions } from './types'
import { updateCharacter } from '@/features/characters/services'
import { updateEvent } from '@/features/events/services'
import { updateCountry } from '@/features/countries/services'
import { updateEntry } from '@/features/world/services'
import { createRelationBetween } from '@/features/relations/services'
import { runAsActorTransaction } from '@/lib/vault/actor'

export type OpResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: string }

export interface OpAuditEntry {
  ts: number
  actor: string
  op: string
  ok: boolean
}

const audit: OpAuditEntry[] = []

export function getOperationsAudit(): readonly OpAuditEntry[] {
  return audit
}

export function clearOperationsAudit(): void {
  audit.length = 0
}

function record(actor: string, op: string, ok: boolean): void {
  audit.push({ ts: Date.now(), actor, op, ok })
  if (audit.length > 500) audit.shift()
}

async function wrap<T>(caller: Caller, op: string, fn: () => Promise<T>): Promise<OpResult<T>> {
  try {
    const data = await fn()
    record(caller?.actor ?? 'unknown', op, true)
    return { ok: true, data }
  } catch (error) {
    const code = error instanceof CapabilityError ? error.code : 'internal'
    const message = error instanceof Error ? error.message : '未知错误'
    record(caller?.actor ?? 'unknown', op, false)
    return { ok: false, error: message, code }
  }
}

/**
 * M13-a 只读操作注册表：统一信封 + Caller 权限 + 审计。
 * 复用 capabilities 能力层，不另起业务读取；写操作留 M13-b。
 */
export function createReadOnlyOperations(store: CapabilityStore) {
  const caps = createCapabilities(store)
  return {
    listEntities: (caller: Caller, kind: EntityKind, limit?: number, filter?: EntityFilter) =>
      wrap(caller, 'entity.list', () => caps.listEntities(caller, kind, limit, filter)),
    getEntity: (caller: Caller, kind: EntityKind, id: number) =>
      wrap(caller, 'entity.get', () => caps.getEntity(caller, kind, id)),
    search: (caller: Caller, query: string, limit?: number, options?: SearchOptions) =>
      wrap(caller, 'entity.search', () => caps.search(caller, query, limit, options)),
    graphSlice: (caller: Caller, kind: EntityKind, id: number, hops?: number) =>
      wrap(caller, 'relation.slice', () => caps.graphSlice(caller, kind, id, hops)),
  }
}

// ── M13-b 受控写 ────────────────────────────────────────────────────────────

export interface WriteOptions {
  approved: boolean
  idempotencyKey?: string
  expectedUpdatedAt?: number
}

const idempotency = new Map<string, OpResult<unknown>>()

export function clearWriteIdempotency(): void {
  idempotency.clear()
}

/** 写入口守卫：权限 / 审批 / 版本冲突。返回错误信封或 null（放行）。 */
export function guardWrite(
  caller: Caller,
  opts: WriteOptions & { minPermission: number; currentUpdatedAt?: number },
): OpResult<never> | null {
  if (!caller || typeof caller.permissions !== 'number') {
    return { ok: false, error: '调用方必须带 permissions', code: 'invalid-caller' }
  }
  if (caller.permissions < opts.minPermission) {
    return { ok: false, error: '当前权限不足（需要写权限）', code: 'forbidden' }
  }
  if (!opts.approved) {
    return { ok: false, error: '写操作需要用户审批', code: 'approval-required' }
  }
  if (
    opts.expectedUpdatedAt !== undefined &&
    opts.currentUpdatedAt !== undefined &&
    opts.expectedUpdatedAt !== opts.currentUpdatedAt
  ) {
    return { ok: false, error: '版本冲突：实体已被修改，拒绝覆盖', code: 'conflict' }
  }
  return null
}

const ENTITY_KINDS: readonly EntityKind[] = ['character', 'event', 'country', 'world']

function isEntityKind(value: unknown): value is EntityKind {
  return ENTITY_KINDS.includes(value as EntityKind)
}

function updateFor(kind: EntityKind): (id: number, patch: never) => Promise<unknown> {
  if (kind === 'character') return updateCharacter as never
  if (kind === 'event') return updateEvent as never
  if (kind === 'country') return updateCountry as never
  return updateEntry as never
}

function failure<T = never>(error: unknown, code = 'internal'): OpResult<T> {
  return {
    ok: false,
    error: error instanceof Error ? error.message : '未知错误',
    code,
  }
}

/** M13-b 受控写操作：审批 + 幂等 + mtime 冲突 + actor 留痕，走现有落盘链路。 */
export function createWriteOperations(store: CapabilityStore) {
  const cacheKeyOf = (op: string, key?: string): string | undefined =>
    key ? `${op}:${key}` : undefined
  const cached = (key?: string): OpResult<unknown> | undefined =>
    key ? idempotency.get(key) : undefined

  return {
    async entityPatch(
      caller: Caller,
      kind: EntityKind,
      id: number,
      patch: Record<string, unknown>,
      opts: WriteOptions,
    ): Promise<OpResult<{ id: number }>> {
      const cacheKey = cacheKeyOf('entity.patch', opts.idempotencyKey)
      const hit = cached(cacheKey)
      if (hit) return hit as OpResult<{ id: number }>
      if (!isEntityKind(kind)) return failure(new Error(`未知实体类型：${String(kind)}`), 'invalid-kind')
      if (!Number.isFinite(id)) return failure(new Error('id 必须是数字'), 'invalid-argument')
      try {
        const current = await store.get(kind, id)
        if (!current) return failure(new Error(`找不到实体 #${id}`), 'not-found')
        const guard = guardWrite(caller, {
          ...opts,
          minPermission: 2,
          currentUpdatedAt: (current as { updatedAt?: number }).updatedAt,
        })
        if (guard) return guard
        await runAsActorTransaction(caller.actor, () => updateFor(kind)(id, patch as never))
        const res: OpResult<{ id: number }> = { ok: true, data: { id } }
        if (cacheKey) idempotency.set(cacheKey, res)
        record(caller.actor, 'entity.patch', true)
        return res
      } catch (error) {
        record(caller.actor, 'entity.patch', false)
        return failure(error)
      }
    },

    async chapterUpdate(
      caller: Caller,
      id: number,
      content: string,
      opts: WriteOptions,
    ): Promise<OpResult<{ id: number }>> {
      const cacheKey = cacheKeyOf('chapter.update', opts.idempotencyKey)
      const hit = cached(cacheKey)
      if (hit) return hit as OpResult<{ id: number }>
      if (typeof content !== 'string') return failure(new Error('content 必须是字符串'), 'invalid-argument')
      try {
        const current = await store.get('world', id)
        if (!current) return failure(new Error(`找不到词条 #${id}`), 'not-found')
        const guard = guardWrite(caller, {
          ...opts,
          minPermission: 1,
          currentUpdatedAt: (current as { updatedAt?: number }).updatedAt,
        })
        if (guard) return guard
        await runAsActorTransaction(caller.actor, () => updateEntry(id, { content } as never))
        const res: OpResult<{ id: number }> = { ok: true, data: { id } }
        if (cacheKey) idempotency.set(cacheKey, res)
        record(caller.actor, 'chapter.update', true)
        return res
      } catch (error) {
        record(caller.actor, 'chapter.update', false)
        return failure(error)
      }
    },

    async relationAdd(
      caller: Caller,
      source: { entityType: EntityKind; entityId: number },
      target: { entityType: EntityKind; entityId: number },
      relation: string,
      opts: WriteOptions,
    ): Promise<OpResult<null>> {
      const cacheKey = cacheKeyOf('relation.add', opts.idempotencyKey)
      const hit = cached(cacheKey)
      if (hit) return hit as OpResult<null>
      if (!isEntityKind(source.entityType) || !isEntityKind(target.entityType)) {
        return failure(new Error('未知实体类型'), 'invalid-kind')
      }
      if (!Number.isFinite(source.entityId) || !Number.isFinite(target.entityId)) {
        return failure(new Error('entityId 必须是数字'), 'invalid-argument')
      }
      const guard = guardWrite(caller, { ...opts, minPermission: 2 })
      if (guard) return guard
      try {
        const result = await runAsActorTransaction(caller.actor, () =>
          createRelationBetween(source, target, relation),
        )
        if (result && typeof result === 'object' && 'ok' in result && result.ok === false) {
          return { ok: false, error: '该实体组合不支持关系', code: 'unsupported' }
        }
        const res: OpResult<null> = { ok: true, data: null }
        if (cacheKey) idempotency.set(cacheKey, res)
        record(caller.actor, 'relation.add', true)
        return res
      } catch (error) {
        record(caller.actor, 'relation.add', false)
        return failure(error)
      }
    },
  }
}
