/**
 * Agent HTTP 的 RPC 协议工具（纯函数）。
 *
 * 约定：
 * - 业务错误一律 HTTP 200 + `{ ok:false, error, code }`（JSON-RPC over HTTP 的常规做法）；
 *   HTTP 4xx / 5xx 只表示传输层问题（JSON 坏、鉴权失败、接口不存在、超时）。
 * - `code` 让客户端不必猜错误类型；`tool` 执行失败也走 `ok:false`，
 *   与 RPC 层同一个错误通道。
 */
import type { EntityKind } from '@/lib/capabilities/types'

export type RpcErrorCode =
  | 'bad-request'
  | 'invalid-params'
  | 'not-found'
  | 'unknown-method'
  | 'unknown-tool'
  | 'tool-error'
  | 'unauthorized'
  | 'forbidden'
  | 'timeout'
  | 'internal'

export class RpcError extends Error {
  readonly code: RpcErrorCode
  readonly details?: unknown

  constructor(code: RpcErrorCode, message: string, details?: unknown) {
    super(message)
    this.name = 'RpcError'
    this.code = code
    this.details = details
  }
}

export const ENTITY_KINDS: readonly EntityKind[] = ['character', 'event', 'country', 'world']

/** 解析 kind；非法值抛错，不再静默回退 `all`。 */
export function parseKind(value: unknown, allowAll: boolean): EntityKind | 'all' {
  if (value === undefined || value === null || value === '') {
    if (allowAll) return 'all'
    throw new RpcError('invalid-params', '缺少 kind；可用 character / event / country / world')
  }
  if (typeof value !== 'string') {
    throw new RpcError('invalid-params', 'kind 需要字符串')
  }
  const clean = value.trim()
  if (clean === 'all' && allowAll) return 'all'
  if ((ENTITY_KINDS as readonly string[]).includes(clean)) return clean as EntityKind
  const allowed = allowAll ? 'character / event / country / world / all' : 'character / event / country / world'
  throw new RpcError('invalid-params', `未知 kind：${clean}；可用 ${allowed}`)
}

/** 关系跳数：0 = 只看起点，1–2 = 向外扩展；其他值直接报错。 */
export function normalizeHops(value: unknown): number {
  if (value === undefined || value === null || value === '') return 1
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 2) {
    throw new RpcError('invalid-params', 'hops 需要 0–2 的整数（0 = 只返回起点）')
  }
  return parsed
}

export interface ReadBodyMeta {
  /** includeBody=true 时为完整正文 */
  included: boolean
  /** 正文总字符数 */
  length: number
  /** 是否真的截断了 */
  truncated: boolean
  /** 截断上限；完整正文时为 null */
  limit: number | null
}

export const READ_BODY_LIMIT = 4000

export function readBodyMeta(body: string, includeBody: boolean): ReadBodyMeta {
  const length = body.length
  if (includeBody) return { included: true, length, truncated: false, limit: null }
  return {
    included: false,
    length,
    truncated: length > READ_BODY_LIMIT,
    limit: READ_BODY_LIMIT,
  }
}

/** 把未知异常收成稳定 code；能力层 / RPC 自己带的 code 原样保留。 */
export function errorCodeOf(error: unknown): RpcErrorCode {
  if (error instanceof RpcError) return error.code
  const code = (error as { code?: unknown } | null)?.code
  if (typeof code === 'string') {
    if (code === 'not-found' || code === 'forbidden' || code === 'invalid-caller') {
      return code === 'invalid-caller' ? 'invalid-params' : code
    }
  }
  return 'internal'
}
