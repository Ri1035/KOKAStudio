/**
 * 删除世界线时摘掉事件上的引用。
 *
 * 世界线是库级配置，事件是正文数据；删配置绝不能删事件。这里只做一件事：
 * 把还引用该 id 的事件改成「不写这个键」，其余字段原样保留。
 */
import { db } from '@/lib/db'
import { logOperation, pendingStamp } from '@/lib/sync'
import { notifyDataUpdated } from '@/lib/data-events'
import { normalizeWorldlineSelection } from './types'

/** 纯函数：从事件的 worldlines 里剔掉一个 id；剔空 / 只剩 main 时回 undefined */
export function stripWorldline(
  ids: string[] | undefined,
  id: string,
): string[] | undefined {
  if (!Array.isArray(ids) || !ids.includes(id)) return ids
  return normalizeWorldlineSelection(ids.filter((item) => item !== id))
}

/** 把库内所有事件上的某个世界线引用摘掉，返回改动的事件数 */
export async function clearWorldlineReferences(worldlineId: string): Promise<number> {
  if (worldlineId === 'main') return 0
  const all = await db.events.toArray()
  const now = Date.now()
  let changed = 0

  for (const event of all) {
    if (!Array.isArray(event.worldlines) || !event.worldlines.includes(worldlineId)) continue
    const next = stripWorldline(event.worldlines, worldlineId)
    await db.events.update(event.id, {
      worldlines: next,
      updatedAt: now,
      ...pendingStamp(now),
    })
    await logOperation(
      'events',
      event.id,
      'worldlines',
      JSON.stringify(event.worldlines),
      JSON.stringify(next ?? []),
    )
    changed += 1
  }

  if (changed > 0) notifyDataUpdated()
  return changed
}
