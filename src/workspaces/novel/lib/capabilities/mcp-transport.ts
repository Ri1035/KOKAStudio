import type { CapabilityStore } from './types'
import { createMcpAdapter, type McpCallResult } from './mcp'

export interface McpRequest {
  id?: string | number
  method: string
  params?: Record<string, unknown>
}

export interface McpResponse {
  id?: string | number
  result?: unknown
  error?: { code: number; message: string }
}

const WRITE_TOOLS = new Set(['entity_patch', 'chapter_update', 'relation_add'])

export interface TransportOptions {
  store: CapabilityStore
  /** 只读配对令牌 */
  token: string
  /** 写配对令牌（可选；缺省则外部永远只读） */
  writeToken?: string
  /**
   * 只读宿主（当前 stdio 桥）：不暴露写工具，也不接受写调用。
   * Node 侧没有 Dexie / vault 写回链路，硬开写只会抛 MissingAPIError。
   */
  readOnly?: boolean
}

function toolError(message: string, code: string): McpCallResult {
  return {
    content: [{ type: 'text', text: JSON.stringify({ ok: false, error: message, code }) }],
    isError: true,
  }
}

/**
 * M14-b MCP JSON-RPC 传输层（stdio/HTTP 共用）。
 * 配对令牌鉴权；默认只读 caller；写工具需 writeToken 且 args.approved。
 * 宿主进程（Node stdio / Tauri sidecar）接线留 M14-c。
 */
export function createMcpTransport({ store, token, writeToken, readOnly = false }: TransportOptions) {
  const adapter = createMcpAdapter(store)

  return {
    async handle(req: McpRequest, auth?: string): Promise<McpResponse> {
      const id = req.id
      const readAuthorized = auth === token
      const writeAuthorized = !readOnly && writeToken !== undefined && auth === writeToken
      // 不能写成 `auth !== writeToken`：writeToken 缺省时 undefined 会把空 auth 放进来
      if (!readAuthorized && !writeAuthorized) {
        return { id, error: { code: -32001, message: 'unauthorized：配对令牌无效' } }
      }
      const isWriteSession = writeAuthorized

      if (req.method === 'initialize') {
        return {
          id,
          result: {
            protocolVersion: '2025-06-18',
            capabilities: { tools: {} },
            serverInfo: { name: 'woc-studio-ri', version: '0.1.0' },
          },
        }
      }
      if (req.method === 'tools/list') {
        const tools = readOnly
          ? adapter.listTools().filter((tool) => !WRITE_TOOLS.has(tool.name))
          : adapter.listTools()
        return { id, result: { tools } }
      }
      if (req.method === 'tools/call') {
        const params = req.params ?? {}
        const name = params.name as string
        const args = (params.arguments ?? {}) as Record<string, unknown>
        if (readOnly && WRITE_TOOLS.has(name)) {
          return {
            id,
            result: toolError('该宿主为只读：写操作请在应用内走审批', 'read-only'),
          }
        }
        const caller = isWriteSession && WRITE_TOOLS.has(name)
          ? { actor: 'agent:mcp' as const, permissions: 2 as const }
          : { actor: 'agent:mcp' as const, permissions: 0 as const }
        try {
          const result = await adapter.callTool(name, args, caller)
          return { id, result }
        } catch (error) {
          // 传输层必须回 JSON-RPC 结果，不能让异常冒到宿主进程（曾把写失败伪装成 parse error）
          return {
            id,
            result: toolError(
              error instanceof Error ? error.message : '工具执行失败',
              'internal',
            ),
          }
        }
      }
      return { id, error: { code: -32601, message: `method not found: ${req.method}` } }
    },
  }
}
