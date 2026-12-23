/**
 * 外部 Agent 写入开关。
 *
 * v0.27 起**取消审批**：外部写入默认开启，写入直接用 `agent:external`
 * 身份走能力层 / 落盘链路；用户仍可在 设置 › Agent 关闭外部写入，关闭后只读。
 * 所有写入继续通过 `runAsActorTransaction('agent:external')` 留痕。
 */
import { resolveLibraryTool } from '@/plugins/agent/host/library-tools'
import { RpcError } from './rpc'

const SETTING_KEY = 'woc-external-agent-writes'

export const EXTERNAL_WRITE_TOOLS = new Set([
  'library_set_fields',
  'library_set_body',
  'library_link',
  'library_create',
  'library_delete',
  'library_set_tags',
  'library_set_media',
  'library_rename',
  'library_set_placement',
  'library_create_category',
  'library_set_novel',
  // 别名入口也要拦：bridge 在解析别名之前就判审批
  'library_set_custom',
  'library_import_image',
])

/** 默认开启：没有显式写入 `'0'` 就视为允许。 */
export function externalWritesEnabled(): boolean {
  if (typeof window === 'undefined') return true
  return window.localStorage.getItem(SETTING_KEY) !== '0'
}

export function setExternalWritesEnabled(value: boolean): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(SETTING_KEY, value ? '1' : '0')
}

export function isExternalWriteTool(name: string): boolean {
  return EXTERNAL_WRITE_TOOLS.has(name)
}

/** 兼容旧调用方：现在写入直接执行，不再排队。 */
export async function runExternalWrite(
  name: string,
  args: Record<string, unknown>,
): Promise<{ data?: unknown; content: string; isError?: boolean }> {
  if (!externalWritesEnabled()) {
    throw new RpcError('forbidden', '外部 Agent 写入已关闭：设置 › Agent 可以重新打开')
  }
  const result = await resolveLibraryTool(name, args, {
    actor: 'agent:external',
    requireAssistant: false,
  })
  if (!result) throw new RpcError('unknown-tool', `未知工具：${name}`)
  return result
}
