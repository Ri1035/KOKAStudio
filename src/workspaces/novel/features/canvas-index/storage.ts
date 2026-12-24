import Dexie, { type Table } from 'dexie'
import { db } from '@/lib/db'
import { isVaultSupported, vaultFs } from '@/lib/vault/vault-fs'
import { getVaultSession } from '@/lib/vault/vault-session'
import { createEmptyBoard, hashWorkspaceRoot } from './board-model'
import type {
  CanvasBoard,
  CanvasBoardEdge,
  CanvasBoardNode,
  CanvasEntitySnapshot,
  CanvasEntityType,
} from './types'

const PORTABLE_CANVASES_REL_PATH = '.ocstudio/canvases.json'

/**
 * 个人画布独立存储。浏览器 Mock 与 Tauri 笔记库按工作区键隔离；
 * 桌面端打开含 `.ocstudio/canvases.json` 的便携笔记库（例如随包全功能示例）时自动无损导入画布。
 */
class CanvasBoardsDB extends Dexie {
  boards!: Table<CanvasBoard, string>

  constructor() {
    super('OCStudioCanvasBoards')
    this.version(1).stores({
      boards: 'id, workspaceKey, updatedAt',
    })
  }
}

export const canvasBoardsDb = new CanvasBoardsDB()

/** 示例 / 导入在外部事务里写入整块画布后，让已挂载的画布立即切换过去。 */
export const CANVAS_BOARD_INSTALLED_EVENT = 'canvas-board-installed'

export function notifyCanvasBoardInstalled(boardId: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CANVAS_BOARD_INSTALLED_EVENT, { detail: boardId }))
  }
}

export function currentCanvasWorkspaceKey(): string {
  const root = getVaultSession()?.root
  return root ? hashWorkspaceRoot(root) : 'mock'
}

interface PortableCanvasNode {
  id: string
  kind: 'note' | 'entity'
  x?: number
  y?: number
  width?: number
  height?: number
  title?: string
  body?: string
  entityType?: CanvasEntityType
  entityTitle?: string
}

interface PortableCanvasEdge {
  id: string
  source: string
  target: string
  label?: string
}

interface PortableCanvasBoard {
  id: string
  name: string
  updatedAt?: number
  nodes?: PortableCanvasNode[]
  edges?: PortableCanvasEdge[]
}

/** 从当前 Vault 的 `.ocstudio/canvases.json` 便携格式导入画布并按实体名称绑定到当前会话实体 ID。 */
async function importPortableVaultBoardsIfNeeded(workspaceKey: string): Promise<CanvasBoard[]> {
  if (!isVaultSupported()) return []
  const session = getVaultSession()
  if (!session || hashWorkspaceRoot(session.root) !== workspaceKey) return []

  try {
    if (!(await vaultFs.exists(session.root, PORTABLE_CANVASES_REL_PATH))) return []
    const bytes = await vaultFs.readBytes(session.root, PORTABLE_CANVASES_REL_PATH)
    const raw = JSON.parse(new TextDecoder('utf-8').decode(new Uint8Array(bytes))) as {
      boards?: PortableCanvasBoard[]
    }
    if (!Array.isArray(raw?.boards) || raw.boards.length === 0) return []

    const [characters, countries, events, worldEntries] = await Promise.all([
      db.characters.filter((r) => !r.deleted).toArray(),
      db.countries.filter((r) => !r.deleted).toArray(),
      db.events.filter((r) => !r.deleted).toArray(),
      db.worldEntries.filter((r) => !r.deleted).toArray(),
    ])

    const lookupEntity = (
      entityType: CanvasEntityType,
      title: string,
    ): { id: number; snapshot: CanvasEntitySnapshot } | null => {
      const target = title.trim()
      if (!target) return null
      if (entityType === 'character') {
        const hit = characters.find((c) => c.name === target)
        if (!hit) return null
        return {
          id: hit.id,
          snapshot: {
            label: hit.name,
            subtitle: hit.occupation || hit.faction || hit.bio,
            imageUrl: hit.avatarUrl,
            imageKind: 'avatar',
          },
        }
      }
      if (entityType === 'country') {
        const hit = countries.find((c) => c.name === target)
        if (!hit) return null
        return {
          id: hit.id,
          snapshot: {
            label: hit.name,
            subtitle: hit.description,
            imageUrl: hit.flagUrl || hit.headerUrl,
            imageKind: 'flag',
          },
        }
      }
      if (entityType === 'event') {
        const hit = events.find((e) => e.title === target)
        if (!hit) return null
        return {
          id: hit.id,
          snapshot: {
            label: hit.title,
            subtitle: hit.time || hit.summary,
            imageUrl: hit.headerUrl,
            imageKind: 'header',
          },
        }
      }
      const hit = worldEntries.find((w) => w.title === target)
      if (!hit) return null
      return {
        id: hit.id,
        snapshot: {
          label: hit.title,
          subtitle: hit.category || hit.summary,
          imageUrl: hit.cover || hit.avatar,
          imageKind: 'cover',
        },
      }
    }

    const imported: CanvasBoard[] = []
    for (const item of raw.boards) {
      if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') continue
      const nodes: CanvasBoardNode[] = []
      const nodeIdSet = new Set<string>()
      for (const n of item.nodes ?? []) {
        if (!n || typeof n.id !== 'string') continue
        const position = { x: Number(n.x ?? 80), y: Number(n.y ?? 80) }
        if (n.kind === 'note') {
          const text = [n.title, n.body].filter(Boolean).join('\n\n')
          nodes.push({ kind: 'note', id: n.id, position, text })
          nodeIdSet.add(n.id)
        } else if (n.kind === 'entity' && n.entityType && n.entityTitle) {
          const matched = lookupEntity(n.entityType, n.entityTitle)
          if (!matched) continue
          nodes.push({
            kind: 'entity',
            id: n.id,
            position,
            ref: { entityType: n.entityType, entityId: matched.id },
            snapshot: matched.snapshot,
            size:
              typeof n.width === 'number' && typeof n.height === 'number'
                ? { w: n.width, h: n.height }
                : undefined,
          })
          nodeIdSet.add(n.id)
        }
      }

      const edges: CanvasBoardEdge[] = (item.edges ?? [])
        .filter((e) => e && nodeIdSet.has(e.source) && nodeIdSet.has(e.target))
        .map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          data: { kind: 'reference', label: e.label },
        }))

      const now = item.updatedAt ?? Date.now()
      const board: CanvasBoard = {
        schemaVersion: 1,
        id: `${workspaceKey}:${item.id}`,
        workspaceKey,
        name: item.name,
        createdAt: now,
        updatedAt: now,
        viewport: { x: 40, y: 40, zoom: 0.92 },
        nodes,
        edges,
        worldlines: [],
        placements: [],
      }
      await canvasBoardsDb.boards.put(board)
      imported.push(board)
    }

    return imported.sort((a, b) => b.updatedAt - a.updatedAt)
  } catch {
    return []
  }
}

export async function listCanvasBoards(workspaceKey = currentCanvasWorkspaceKey()): Promise<CanvasBoard[]> {
  const boards = await canvasBoardsDb.boards.where('workspaceKey').equals(workspaceKey).toArray()
  if (boards.length === 0) {
    const imported = await importPortableVaultBoardsIfNeeded(workspaceKey)
    if (imported.length > 0) return imported
  }
  return boards.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function getCanvasBoard(id: string): Promise<CanvasBoard | undefined> {
  return canvasBoardsDb.boards.get(id)
}

export async function saveCanvasBoard(board: CanvasBoard): Promise<void> {
  await canvasBoardsDb.boards.put({ ...board, updatedAt: Date.now() })
}

export async function deleteCanvasBoard(id: string): Promise<void> {
  await canvasBoardsDb.boards.delete(id)
}

export async function clearWorkspaceCanvasBoards(workspaceKey = currentCanvasWorkspaceKey()): Promise<void> {
  await canvasBoardsDb.boards.where('workspaceKey').equals(workspaceKey).delete()
}

export async function ensureCanvasBoard(workspaceKey = currentCanvasWorkspaceKey()): Promise<CanvasBoard> {
  const boards = await listCanvasBoards(workspaceKey)
  if (boards.length > 0) return boards[0]
  const board = createEmptyBoard('画布 1', workspaceKey)
  await saveCanvasBoard(board)
  return board
}
