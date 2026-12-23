/**
 * 本机 Agent HTTP 的前端桥。
 *
 * Rust 侧的 HTTP 线程只做传输；这里把 `woc-agent-request` 事件翻成能力层调用，
 * 再用 `agent_http_respond` 回包。读取直接走能力层；写入默认直接执行
 * （`agent:external` 身份，落盘与 journal 留痕），可在设置里关成只读。
 */
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { isTauri } from '@/lib/env'
import { APP_VERSION } from '@/lib/version'
import { createCapabilities } from '@/lib/capabilities'
import { createDexieCapabilityStore } from '@/lib/capabilities/dexie-store'
import { READ_PERMISSION, type EntityFilter, type EntityKind } from '@/lib/capabilities/types'
import { getVaultSession } from '@/lib/vault/vault-session'
import { resolveLibraryTool } from '@/plugins/agent/host/library-tools'
import {
  externalWritesEnabled,
  isExternalWriteTool,
  runExternalWrite,
} from './approvals'
import {
  READ_BODY_LIMIT,
  RpcError,
  errorCodeOf,
  normalizeHops,
  parseKind,
  readBodyMeta,
} from './rpc'

type Caller = { actor: 'agent:external'; permissions: typeof READ_PERMISSION }

const CALLER: Caller = { actor: 'agent:external', permissions: READ_PERMISSION }
const KINDS: EntityKind[] = ['character', 'event', 'country', 'world']

interface AgentRequest {
  id: string
  method: string
  params?: Record<string, unknown>
}

interface RpcResult {
  ok: boolean
  result?: unknown
  error?: string
  code?: string
  details?: unknown
}

let started = false

function asNumber(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function asFilter(value: unknown): EntityFilter | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const raw = value as Record<string, unknown>
  const filter: EntityFilter = {}
  if (typeof raw.category === 'string') filter.category = raw.category
  if (typeof raw.tag === 'string') filter.tag = raw.tag
  if (raw.isMajor === true) filter.isMajor = true
  return Object.keys(filter).length > 0 ? filter : undefined
}

async function dispatch(method: string, params: Record<string, unknown>): Promise<unknown> {
  if (method === 'status') {
    return {
      ok: true,
      app: 'WOC Studio Ri',
      version: APP_VERSION,
      vault: getVaultSession()?.root ?? null,
      writes: externalWritesEnabled(),
    }
  }

  const capabilities = createCapabilities(createDexieCapabilityStore())

  if (method === 'list') {
    const kind = parseKind(params.kind, true)
    const limit = Math.max(1, Math.min(200, asNumber(params.limit, 50)))
    const filter = asFilter(params.filter)
    if (kind === 'all') {
      // 一律返回数组：kind=all 时每项自己带 kind，透传 filter 并按最近更新统一截断到 limit
      const groups = await Promise.all(
        KINDS.map((item) => capabilities.listEntities(CALLER, item, limit, filter)),
      )
      return groups
        .flat()
        .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
        .slice(0, limit)
    }
    return capabilities.listEntities(CALLER, kind, limit, filter)
  }

  if (method === 'read') {
    const kind = parseKind(params.kind, false)
    if (kind === 'all') throw new RpcError('invalid-params', 'read 需要具体 kind')
    const id = asNumber(params.id, Number.NaN)
    if (!Number.isFinite(id)) throw new RpcError('invalid-params', 'read 需要数字 id')
    const entry = await capabilities.getEntity(CALLER, kind, id)
    const includeBody = params.includeBody === true
    return {
      entry,
      markdown: capabilities.buildCodexSlice(entry, includeBody ? {} : { bodyLimit: READ_BODY_LIMIT }),
      body: readBodyMeta(entry.body, includeBody),
    }
  }

  if (method === 'search') {
    const query = typeof params.query === 'string' ? params.query : ''
    if (query.trim() === '') return []
    return capabilities.search(CALLER, query, Math.max(1, Math.min(50, asNumber(params.limit, 20))))
  }

  if (method === 'graph') {
    const kind = parseKind(params.kind, false)
    if (kind === 'all') throw new RpcError('invalid-params', 'graph 需要具体 kind')
    const id = asNumber(params.id, Number.NaN)
    if (!Number.isFinite(id)) throw new RpcError('invalid-params', 'graph 需要数字 id')
    return capabilities.graphSlice(CALLER, kind, id, normalizeHops(params.hops))
  }

  if (method === 'tool') {
    const name = typeof params.name === 'string' ? params.name : ''
    if (name === '') throw new RpcError('invalid-params', 'tool 需要 name')
    const args =
      typeof params.arguments === 'object' && params.arguments !== null
        ? (params.arguments as Record<string, unknown>)
        : {}
    const result = isExternalWriteTool(name)
      ? // 取消审批：默认直接写；只有用户在设置里关掉外部写入时才拒绝
        await runExternalWrite(name, args)
      : await resolveLibraryTool(name, args, {
          actor: 'agent:external',
          requireAssistant: false,
        })
    if (!result) throw new RpcError('unknown-tool', `未知工具：${name}`)
    // 工具执行失败与 RPC 层同一个错误通道：客户端只看 ok 也不会误判成功
    if (result.isError) {
      throw new RpcError('tool-error', result.content || `工具执行失败：${name}`, result.data)
    }
    return result
  }

  if (method === 'approval') {
    // 兼容旧客户端：没有排队中的请求了，写入是同步完成的
    throw new RpcError('unknown-method', '审批已取消：写入会直接执行，请改用 tool 的返回值')
  }

  throw new RpcError('unknown-method', `未知方法：${method}`)
}

async function handleRequest(payload: unknown): Promise<void> {
  const request = payload as AgentRequest
  if (!request || typeof request.id !== 'string' || typeof request.method !== 'string') return
  let result: RpcResult
  try {
    result = { ok: true, result: await dispatch(request.method, request.params ?? {}) }
  } catch (error) {
    result = {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      code: errorCodeOf(error),
      ...(error instanceof RpcError && error.details !== undefined ? { details: error.details } : {}),
    }
  }
  try {
    await invoke('agent_http_respond', { id: request.id, payload: result })
  } catch {
    // 应用正在退出 / 请求已超时：Rust 侧会自己收尾
  }
}

/** 幂等：AppShell 重挂载 / StrictMode 双执行都只挂一份监听。 */
export async function startAgentHttpBridge(): Promise<void> {
  if (!isTauri() || started) return
  started = true
  syncAgentHttpWrites(externalWritesEnabled())
  try {
    await listen<unknown>('woc-agent-request', (event) => {
      void handleRequest(event.payload)
    })
  } catch {
    started = false
  }
}

/**
 * 把「外部写入」开关同步给 Rust。
 *
 * GET /api/woc/status 由 Rust 直接回包（不经过前端事件），它必须缓存同一个开关；
 * 否则会出现 status.writes=false、写入却仍可执行的矛盾。
 */
export function syncAgentHttpWrites(enabled: boolean): void {
  if (!isTauri()) return
  void invoke('agent_http_set_writes', { enabled }).catch(() => {})
}

/** 笔记库切换时把根目录写进发现文件（只用于告知外部 Agent，不参与读取）。 */
export function syncAgentHttpVault(root: string | null): void {
  if (!isTauri()) return
  void invoke('agent_http_set_vault', { path: root }).catch(() => {})
}
