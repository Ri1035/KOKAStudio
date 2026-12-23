import type { Caller, CapabilityStore, EntityKind } from './types'
import { createReadOnlyOperations, createWriteOperations, type WriteOptions } from './operations'

export interface McpTool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

export interface McpCallResult {
  content: { type: 'text'; text: string }[]
  isError?: boolean
}

const KIND_ENUM = ['character', 'event', 'country', 'world']

function obj(properties: Record<string, unknown>, required: string[] = []): Record<string, unknown> {
  return { type: 'object', properties, required, additionalProperties: false }
}

/**
 * M14-a MCP 适配层：把 operations 映射为 MCP tools/list + tools/call 形状。
 * 传输（stdio/HTTP + 配对令牌）留 M14-b；本层不持有传输，便于测试与复用。
 */
export function createMcpAdapter(store: CapabilityStore) {
  const ro = createReadOnlyOperations(store)
  const rw = createWriteOperations(store)

  const tools: McpTool[] = [
    { name: 'entity_list', description: '按类型列实体', inputSchema: obj({ kind: { enum: KIND_ENUM }, limit: { type: 'number' } }, ['kind']) },
    { name: 'entity_get', description: '读单实体图鉴切片', inputSchema: obj({ kind: { enum: KIND_ENUM }, id: { type: 'number' } }, ['kind', 'id']) },
    { name: 'entity_search', description: '搜索实体', inputSchema: obj({ query: { type: 'string' }, limit: { type: 'number' } }, ['query']) },
    { name: 'relation_slice', description: '取实体 N 跳关系', inputSchema: obj({ kind: { enum: KIND_ENUM }, id: { type: 'number' }, hops: { type: 'number' } }, ['kind', 'id']) },
    { name: 'entity_patch', description: '改实体字段（需审批+2级）', inputSchema: obj({ kind: { enum: KIND_ENUM }, id: { type: 'number' }, patch: { type: 'object' }, approved: { type: 'boolean' }, idempotencyKey: { type: 'string' }, expectedUpdatedAt: { type: 'number' } }, ['kind', 'id', 'patch', 'approved']) },
    { name: 'chapter_update', description: '写章节正文（需审批+1级）', inputSchema: obj({ id: { type: 'number' }, content: { type: 'string' }, approved: { type: 'boolean' }, idempotencyKey: { type: 'string' }, expectedUpdatedAt: { type: 'number' } }, ['id', 'content', 'approved']) },
    { name: 'relation_add', description: '建关系（需审批+2级）', inputSchema: obj({ sourceKind: { enum: KIND_ENUM }, sourceId: { type: 'number' }, targetKind: { enum: KIND_ENUM }, targetId: { type: 'number' }, relation: { type: 'string' }, approved: { type: 'boolean' }, idempotencyKey: { type: 'string' } }, ['sourceKind', 'sourceId', 'targetKind', 'targetId', 'relation', 'approved']) },
  ]

  const text = (value: unknown, isError?: boolean): McpCallResult => ({
    content: [{ type: 'text', text: JSON.stringify(value) }],
    ...(isError ? { isError: true } : {}),
  })

  return {
    listTools: (): McpTool[] => tools,

    async callTool(name: string, args: Record<string, unknown>, caller: Caller): Promise<McpCallResult> {
      const kind = args.kind as EntityKind
      const id = args.id as number
      const wopts: WriteOptions = {
        approved: args.approved === true,
        idempotencyKey: args.idempotencyKey as string | undefined,
        expectedUpdatedAt: args.expectedUpdatedAt as number | undefined,
      }
      switch (name) {
        case 'entity_list': {
          const r = await ro.listEntities(caller, kind, args.limit as number | undefined)
          return text(r, !r.ok)
        }
        case 'entity_get': {
          const r = await ro.getEntity(caller, kind, id)
          return text(r, !r.ok)
        }
        case 'entity_search': {
          const r = await ro.search(caller, args.query as string, args.limit as number | undefined)
          return text(r, !r.ok)
        }
        case 'relation_slice': {
          const r = await ro.graphSlice(caller, kind, id, args.hops as number | undefined)
          return text(r, !r.ok)
        }
        case 'entity_patch': {
          const r = await rw.entityPatch(caller, kind, id, (args.patch ?? {}) as Record<string, unknown>, wopts)
          return text(r, !r.ok)
        }
        case 'chapter_update': {
          const r = await rw.chapterUpdate(caller, id, args.content as string, wopts)
          return text(r, !r.ok)
        }
        case 'relation_add': {
          const r = await rw.relationAdd(
            caller,
            { entityType: args.sourceKind as EntityKind, entityId: args.sourceId as number },
            { entityType: args.targetKind as EntityKind, entityId: args.targetId as number },
            args.relation as string,
            wopts,
          )
          return text(r, !r.ok)
        }
        default:
          return text({ ok: false, error: `未知工具 ${name}`, code: 'unknown-tool' }, true)
      }
    },
  }
}