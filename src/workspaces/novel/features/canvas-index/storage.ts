import Dexie, { type Table } from 'dexie'
import { getVaultSession } from '@/lib/vault/vault-session'
import { createEmptyBoard, hashWorkspaceRoot } from './board-model'
import type { CanvasBoard } from './types'

/**
 * 个人画布独立存储。不改主库 OCStudioDB，不写 vault 文件。
 * 浏览器 Mock 与 Tauri 笔记库按工作区键隔离。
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

export async function listCanvasBoards(workspaceKey = currentCanvasWorkspaceKey()): Promise<CanvasBoard[]> {
  const boards = await canvasBoardsDb.boards.where('workspaceKey').equals(workspaceKey).toArray()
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

export async function ensureCanvasBoard(workspaceKey = currentCanvasWorkspaceKey()): Promise<CanvasBoard> {
  const boards = await listCanvasBoards(workspaceKey)
  if (boards.length > 0) return boards[0]
  const board = createEmptyBoard('画布 1', workspaceKey)
  await saveCanvasBoard(board)
  return board
}