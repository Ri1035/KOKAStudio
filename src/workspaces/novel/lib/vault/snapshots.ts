import { getVaultSession, entityKey } from './vault-session'
import { vaultFs } from './vault-fs'

// ── 文档快照（`.ocstudio/snapshots`） ─────────────────────────────────────
// 和 journal 分开：journal 只证明“改过”，这里保存完整 Markdown，能真的恢复。
// 快照失败绝不能影响保存；调用方一律 fire-and-forget 或让 UI 显示“历史暂不可用”。

export const SNAPSHOT_DIR = '.ocstudio/snapshots'
export const SNAPSHOT_VERSION = 1
export const AUTO_SNAPSHOT_INTERVAL_MS = 5 * 60 * 1000
export const MAX_AUTO_SNAPSHOTS = 30
export const MAX_MANUAL_SNAPSHOTS = 30
export const MAX_BEFORE_RESTORE_SNAPSHOTS = 10

export type SnapshotKind = 'manual' | 'auto' | 'before-restore'

export interface VaultSnapshot {
  version: 1
  ts: number
  kind: SnapshotKind
  actor: string
  relPath: string
  title: string
  content: string
  /** 磁盘上的真实文件名；只有 `listSnapshots()` 读目录时会带上，不写进文件 */
  fileName?: string
}

export interface SnapshotDiffLine {
  kind: 'same' | 'add' | 'remove'
  text: string
}

/** 备份里的快照文件（文件名 + 原始 JSON），不解释内容，导入时原样放回。 */
export interface SnapshotFile {
  name: string
  content: string
}

export interface CreateSnapshotInput {
  relPath: string
  title: string
  content: string
  kind: SnapshotKind
  actor?: string
  /** 测试 / 导入用；默认当前时间 */
  now?: number
  /** 服务端根目录；默认读当前 vault session */
  root?: string
  /** 跳过自动快照的 5 分钟节流 */
  force?: boolean
}

/** relPath → 稳定短键。FNV-1a 32bit，够区分单个 vault 内的文件。 */
export function snapshotEntityKey(relPath: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < relPath.length; i += 1) {
    hash ^= relPath.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function snapshotFileName(snapshot: Pick<VaultSnapshot, 'ts' | 'kind' | 'relPath'>, seq = 0): string {
  const stamp = new Date(snapshot.ts).toISOString().replace(/[:.]/g, '-')
  const suffix = seq > 0 ? `-${seq}` : ''
  return `${snapshotEntityKey(snapshot.relPath)}-${stamp}-${snapshot.kind}${suffix}.json`
}

const SNAPSHOT_NAME_RE =
  /^([0-9a-f]{8})-(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z-(manual|auto|before-restore)(?:-(\d+))?\.json$/

/** 目录里的一个快照文件：只靠文件名就能知道是谁的、什么时候、哪一类，不必读内容 */
export interface SnapshotIndexEntry {
  /** 真实文件名（含 `-${seq}` 后缀）；删除时必须用它，不能用 `snapshotFileName()` 重建 */
  name: string
  key: string
  ts: number
  kind: SnapshotKind
}

export function parseSnapshotName(name: string): SnapshotIndexEntry | null {
  const match = SNAPSHOT_NAME_RE.exec(name)
  if (match === null) return null
  const [, key, year, month, day, hour, minute, second, ms, kind] = match
  const ts = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
    Number(ms),
  )
  return { name, key, ts, kind: kind as SnapshotKind }
}

/**
 * 只列文件名不读内容：节流 / 去重 / 裁剪都只需要「最新一份是谁」和「每类各有多少」。
 * 以前每次自动快照都要把这个实体的全部快照（最多 70 份全文）读两遍。
 */
export async function listSnapshotIndex(relPath: string, root?: string): Promise<SnapshotIndexEntry[]> {
  const vaultRoot = rootOf(root)
  if (vaultRoot === null || relPath === '') return []
  const prefix = `${snapshotEntityKey(relPath)}-`
  let assets
  try {
    assets = await vaultFs.listAssets(vaultRoot, SNAPSHOT_DIR)
  } catch {
    return []
  }
  const out: SnapshotIndexEntry[] = []
  for (const asset of assets) {
    if (!asset.name.startsWith(prefix)) continue
    const parsed = parseSnapshotName(asset.name)
    if (parsed !== null) out.push(parsed)
  }
  return out.sort((a, b) => b.ts - a.ts)
}

/** 索引里超过上限、该删的文件；保留最新的 limit 条 */
export function snapshotIndexToPrune(index: SnapshotIndexEntry[], kind: SnapshotKind, limit: number): SnapshotIndexEntry[] {
  if (limit < 0) return []
  return index.filter((entry) => entry.kind === kind).sort((a, b) => b.ts - a.ts).slice(limit)
}

export function parseSnapshot(text: string): VaultSnapshot | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (raw === null || typeof raw !== 'object') return null
  const value = raw as Partial<VaultSnapshot>
  if (value.version !== SNAPSHOT_VERSION) return null
  if (typeof value.ts !== 'number' || !Number.isFinite(value.ts)) return null
  if (value.kind !== 'manual' && value.kind !== 'auto' && value.kind !== 'before-restore') return null
  if (typeof value.relPath !== 'string' || value.relPath === '') return null
  if (typeof value.content !== 'string') return null
  return {
    version: SNAPSHOT_VERSION,
    ts: value.ts,
    kind: value.kind,
    actor: typeof value.actor === 'string' && value.actor !== '' ? value.actor : 'human',
    relPath: value.relPath,
    title: typeof value.title === 'string' && value.title.trim() !== '' ? value.title : value.relPath,
    content: value.content,
  }
}

/** 新的在前。时间相同按 kind 稳定排序，避免列表抖动。 */
export function sortSnapshots(snapshots: VaultSnapshot[]): VaultSnapshot[] {
  return [...snapshots].sort((a, b) => {
    if (b.ts !== a.ts) return b.ts - a.ts
    return a.kind.localeCompare(b.kind)
  })
}

/** 自动快照节流：最近一条 auto 在窗口内就不再抓。 */
export function autoSnapshotDue(
  snapshots: VaultSnapshot[],
  now = Date.now(),
  intervalMs = AUTO_SNAPSHOT_INTERVAL_MS,
): boolean {
  const lastAuto = snapshots.find((snapshot) => snapshot.kind === 'auto')
  if (lastAuto === undefined) return true
  return now - lastAuto.ts >= intervalMs
}

/** 计算要删掉的旧快照；保留最新的 limit 条（新的在前）。 */
export function snapshotsToPrune(
  snapshots: VaultSnapshot[],
  kind: SnapshotKind,
  limit: number,
): VaultSnapshot[] {
  if (limit < 0) return []
  const sameKind = sortSnapshots(snapshots.filter((snapshot) => snapshot.kind === kind))
  return sameKind.slice(limit)
}

/**
 * 行级 diff：先做公共前后缀裁剪，再在中段做 LCS。
 * 大文件（> 2000 行）只保留前后各 800 行，避免 O(n²) 卡死 UI。
 *
 * 裁剪必须**逐侧判断**：只有自己超长的那一侧才裁。以前是「任一侧超长就两侧都裁」，
 * 短的那侧被切成「前 800 + 省略标记 + 后 800」，不足 1600 行时整篇重复一遍，
 * 预览里会出现大段虚假的「新增」——而这正是「用旧版覆盖长文」的恢复场景。
 */
export function diffLines(before: string, after: string): SnapshotDiffLine[] {
  const clip = (lines: string[]): string[] =>
    lines.length > 2000
      ? [...lines.slice(0, 800), '…（中间内容过长，已省略）…', ...lines.slice(-800)]
      : lines
  const a = clip(before.split('\n'))
  const b = clip(after.split('\n'))
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1
  let endA = a.length - 1
  let endB = b.length - 1
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA -= 1
    endB -= 1
  }

  const prefix = a.slice(0, start).map<SnapshotDiffLine>((text) => ({ kind: 'same', text }))
  const suffix = a.slice(endA + 1).map<SnapshotDiffLine>((text) => ({ kind: 'same', text }))
  const left = a.slice(start, endA + 1)
  const right = b.slice(start, endB + 1)

  // LCS 表；中段通常远小于整篇。极端情况下仍限制在 1200×1200。
  const n = Math.min(left.length, 1200)
  const m = Math.min(right.length, 1200)
  const table: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i][j] = left[i] === right[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
    }
  }
  const middle: SnapshotDiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (left[i] === right[j]) {
      middle.push({ kind: 'same', text: left[i] })
      i += 1
      j += 1
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      middle.push({ kind: 'remove', text: left[i] })
      i += 1
    } else {
      middle.push({ kind: 'add', text: right[j] })
      j += 1
    }
  }
  while (i < n) {
    middle.push({ kind: 'remove', text: left[i] })
    i += 1
  }
  while (j < m) {
    middle.push({ kind: 'add', text: right[j] })
    j += 1
  }
  if (left.length > n) middle.push({ kind: 'remove', text: `…还有 ${left.length - n} 行未显示…` })
  if (right.length > m) middle.push({ kind: 'add', text: `…还有 ${right.length - m} 行未显示…` })
  return [...prefix, ...middle, ...suffix]
}

function rootOf(root?: string): string | null {
  return root ?? getVaultSession()?.root ?? null
}

async function readText(root: string, relPath: string): Promise<string | null> {
  try {
    const bytes = await vaultFs.readBytes(root, relPath)
    return new TextDecoder().decode(new Uint8Array(bytes))
  } catch {
    return null
  }
}

/** 读一个实体的全部快照，新的在前。坏文件直接跳过。 */
export async function listSnapshots(relPath: string, root?: string): Promise<VaultSnapshot[]> {
  const vaultRoot = rootOf(root)
  if (vaultRoot === null || relPath === '') return []
  const prefix = `${snapshotEntityKey(relPath)}-`
  let assets
  try {
    assets = await vaultFs.listAssets(vaultRoot, SNAPSHOT_DIR)
  } catch {
    return []
  }
  const snapshots: VaultSnapshot[] = []
  for (const asset of assets) {
    if (!asset.name.startsWith(prefix) || !asset.name.endsWith('.json')) continue
    const text = await readText(vaultRoot, asset.relPath)
    if (text === null) continue
    const snapshot = parseSnapshot(text)
    if (snapshot !== null && snapshot.relPath === relPath) snapshots.push({ ...snapshot, fileName: asset.name })
  }
  return sortSnapshots(snapshots)
}

/** 读当前磁盘正文；不存在返回 null。 */
export async function readCurrentMarkdown(relPath: string, root?: string): Promise<string | null> {
  const vaultRoot = rootOf(root)
  if (vaultRoot === null) return null
  return readText(vaultRoot, relPath)
}

/** 备份用：读取整个快照目录的原始 JSON 文件。 */
export async function readSnapshotFiles(root?: string): Promise<SnapshotFile[]> {
  const vaultRoot = rootOf(root)
  if (vaultRoot === null) return []
  let assets
  try {
    assets = await vaultFs.listAssets(vaultRoot, SNAPSHOT_DIR)
  } catch {
    return []
  }
  const result: SnapshotFile[] = []
  for (const asset of assets) {
    if (!asset.name.endsWith('.json')) continue
    const content = await readText(vaultRoot, asset.relPath)
    if (content === null) continue
    result.push({ name: asset.name, content })
  }
  return result.sort((a, b) => a.name.localeCompare(b.name))
}

/** 导入备份用：只接受纯文件名，避免备份里的路径穿越。已存在的快照跳过。 */
export async function importSnapshotFiles(files: SnapshotFile[], root?: string): Promise<number> {
  const vaultRoot = rootOf(root)
  if (vaultRoot === null || files.length === 0) return 0
  const safe = files.filter(
    (file) =>
      /^[0-9a-f]{8}-[0-9TZ-]+-(manual|auto|before-restore)(-\d+)?\.json$/.test(file.name) &&
      typeof file.content === 'string',
  )
  if (safe.length === 0) return 0
  let added = 0
  for (const file of safe) {
    try {
      const [result] = await vaultFs.writeTexts(vaultRoot, [
        { relPath: `${SNAPSHOT_DIR}/${file.name}`, content: file.content, createOnly: true },
      ])
      if (result?.ok) added += 1
    } catch {
      // 单个坏快照不影响整次导入
    }
  }
  return added
}

/**
 * 创建快照并裁剪旧版本。自动快照有 5 分钟节流 + 相同内容去重。
 * 返回 null 表示“这次不需要抓”（节流 / 内容没变），不是失败。
 *
 * 只读目录名 + 至多一份最新全文：自动快照每次保存后都会走到这里，
 * 以前要把这个实体的全部快照读两遍（几十次 IPC），现在最多读一次。
 */
export async function createSnapshot(input: CreateSnapshotInput): Promise<VaultSnapshot | null> {
  const vaultRoot = rootOf(input.root)
  if (vaultRoot === null || input.relPath === '') return null
  const now = input.now ?? Date.now()
  const index = await listSnapshotIndex(input.relPath, vaultRoot)

  if (input.kind === 'auto') {
    if (input.force !== true) {
      const newestAuto = index.find((entry) => entry.kind === 'auto')
      if (newestAuto !== undefined && now - newestAuto.ts < AUTO_SNAPSHOT_INTERVAL_MS) return null
    }
    const newest = index[0]
    if (newest !== undefined) {
      const latest = parseSnapshot((await readText(vaultRoot, `${SNAPSHOT_DIR}/${newest.name}`)) ?? '')
      if (latest !== null && latest.content === input.content) return null
    }
  }

  const snapshot: VaultSnapshot = {
    version: SNAPSHOT_VERSION,
    ts: now,
    kind: input.kind,
    actor: input.actor ?? 'human',
    relPath: input.relPath,
    title: input.title,
    content: input.content,
  }
  const text = JSON.stringify(snapshot)

  let writtenName: string | null = null
  for (let seq = 0; seq < 20; seq += 1) {
    const fileName = snapshotFileName(snapshot, seq)
    const relPath = `${SNAPSHOT_DIR}/${fileName}`
    try {
      const [result] = await vaultFs.writeTexts(vaultRoot, [
        { relPath, content: text, createOnly: true },
      ])
      if (result?.ok) {
        writtenName = fileName
        break
      }
    } catch {
      return null
    }
  }
  if (writtenName === null) return null

  // 裁剪按真实文件名删：同一毫秒的同类快照会带 `-1` / `-2` 后缀，
  // 用 `snapshotFileName()` 重建出来的名字会把不带后缀的另一份删掉
  const after: SnapshotIndexEntry[] = [
    ...index,
    { name: writtenName, key: snapshotEntityKey(input.relPath), ts: now, kind: input.kind },
  ]
  const limits: Record<SnapshotKind, number> = {
    auto: MAX_AUTO_SNAPSHOTS,
    manual: MAX_MANUAL_SNAPSHOTS,
    'before-restore': MAX_BEFORE_RESTORE_SNAPSHOTS,
  }
  for (const kind of ['auto', 'manual', 'before-restore'] as const) {
    for (const stale of snapshotIndexToPrune(after, kind, limits[kind])) {
      try {
        await vaultFs.remove(vaultRoot, `${SNAPSHOT_DIR}/${stale.name}`)
      } catch {
        // 旧文件删不掉不影响新快照
      }
    }
  }
  return snapshot
}

/**
 * 恢复快照。调用方必须先 `flush()`；这里会先给当前内容留 before-restore。
 * 传入 expectedMtimeMs 时，磁盘被外部改过会冲突而不是覆盖。
 */
export async function restoreSnapshot(
  snapshot: VaultSnapshot,
  options?: { root?: string; expectedMtimeMs?: number; actor?: string },
): Promise<void> {
  const vaultRoot = rootOf(options?.root)
  if (vaultRoot === null) throw new Error('当前没有打开的笔记库')
  const current = await readCurrentMarkdown(snapshot.relPath, vaultRoot)
  if (current !== null) {
    await createSnapshot({
      relPath: snapshot.relPath,
      title: snapshot.title,
      content: current,
      kind: 'before-restore',
      actor: options?.actor ?? 'human',
      root: vaultRoot,
      now: Date.now(),
    })
  }
  const [result] = await vaultFs.writeTexts(vaultRoot, [
    {
      relPath: snapshot.relPath,
      content: snapshot.content,
      expectedMtimeMs: options?.expectedMtimeMs,
    },
  ])
  if (result === undefined || !result.ok) {
    throw new Error(result?.error ?? (result?.conflict === true ? '文件已被外部修改，恢复已中止' : '恢复失败'))
  }
}

/** 当前实体快照标题：优先调用方给的名字，否则 relPath 最后一段。 */
export function fallbackSnapshotTitle(relPath: string): string {
  const base = relPath.split(/[\\/]/).pop() ?? relPath
  return base.replace(/\.md$/i, '') || relPath
}

/** 测试/兼容：把 table+id 转成 session 里的 relPath。 */
export function relPathOfEntity(table: Parameters<typeof entityKey>[0], id: number): string | null {
  return getVaultSession()?.entries.get(entityKey(table, id))?.relPath ?? null
}