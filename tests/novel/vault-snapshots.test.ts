import { beforeEach, describe, expect, it, vi } from 'vitest'

const files = new Map<string, string>()
const counters = vi.hoisted(() => ({ reads: 0 }))

vi.mock('@/lib/vault/vault-session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/vault/vault-session')>()
  return {
    ...actual,
    getVaultSession: () => ({ root: '/vault', entries: new Map() }),
  }
})

vi.mock('@/lib/vault/vault-fs', () => ({
  vaultFs: {
    async listAssets(_root: string, subdir: string) {
      return [...files.entries()]
        .filter(([path]) => path.startsWith(`${subdir}/`))
        .map(([path, content], index) => ({
          name: path.slice(subdir.length + 1),
          relPath: path,
          size: content.length,
          mtimeMs: index + 1,
        }))
    },
    async readBytes(_root: string, relPath: string) {
      counters.reads += 1
      return [...new TextEncoder().encode(files.get(relPath) ?? '')]
    },
    async writeTexts(
      _root: string,
      entries: { relPath: string; content: string; createOnly?: boolean }[],
    ) {
      return entries.map((entry) => {
        // 与 Rust 端一致：createOnly 时目标已存在就判冲突，一个字节都不写
        if (entry.createOnly === true && files.has(entry.relPath)) {
          return { relPath: entry.relPath, ok: false, conflict: true }
        }
        files.set(entry.relPath, entry.content)
        return { relPath: entry.relPath, ok: true, mtimeMs: Date.now() }
      })
    },
    async remove(_root: string, relPath: string) {
      files.delete(relPath)
    },
  },
}))

import {
  autoSnapshotDue,
  createSnapshot,
  diffLines,
  importSnapshotFiles,
  listSnapshots,
  listSnapshotIndex,
  parseSnapshot,
  parseSnapshotName,
  readSnapshotFiles,
  restoreSnapshot,
  snapshotEntityKey,
  snapshotFileName,
  snapshotIndexToPrune,
  snapshotsToPrune,
  sortSnapshots,
  type VaultSnapshot,
} from '@/lib/vault/snapshots'

const REL = '小说/第一章.md'

function snapshot(ts: number, kind: VaultSnapshot['kind'], content = `v${ts}`): VaultSnapshot {
  return { version: 1, ts, kind, actor: 'human', relPath: REL, title: '第一章', content }
}

beforeEach(() => {
  files.clear()
  counters.reads = 0
})

describe('snapshot primitives', () => {
  it('entity key 稳定且区分路径', () => {
    expect(snapshotEntityKey(REL)).toBe(snapshotEntityKey(REL))
    expect(snapshotEntityKey(REL)).not.toBe(snapshotEntityKey('小说/第二章.md'))
    expect(snapshotEntityKey(REL)).toMatch(/^[0-9a-f]{8}$/)
  })

  it('文件名是 UTC 且不含冒号/点', () => {
    const name = snapshotFileName({ ts: Date.UTC(2026, 11, 1, 12, 3, 4, 5), kind: 'auto', relPath: REL })
    expect(name).toContain('2026-12-01T12-03-04-005Z-auto.json')
    expect(name).not.toContain(':')
    expect(name).not.toContain('.json.json')
  })

  it('解析合法快照并拒绝坏数据', () => {
    const parsed = parseSnapshot(JSON.stringify(snapshot(10, 'manual')))
    expect(parsed?.relPath).toBe(REL)
    expect(parsed?.content).toBe('v10')
    expect(parseSnapshot('not json')).toBeNull()
    expect(parseSnapshot(JSON.stringify({ ...snapshot(10, 'manual'), version: 2 }))).toBeNull()
    expect(parseSnapshot(JSON.stringify({ ...snapshot(10, 'manual'), content: 1 }))).toBeNull()
  })

  it('排序新的在前，同时间按 kind 稳定', () => {
    const sorted = sortSnapshots([
      snapshot(10, 'auto'),
      snapshot(20, 'manual'),
      snapshot(10, 'before-restore'),
    ])
    expect(sorted.map((item) => item.ts)).toEqual([20, 10, 10])
  })

  it('自动快照 5 分钟节流', () => {
    const now = 1_000_000
    expect(autoSnapshotDue([], now, 300_000)).toBe(true)
    expect(autoSnapshotDue([snapshot(now - 300_000, 'auto')], now, 300_000)).toBe(true)
    expect(autoSnapshotDue([snapshot(now - 299_999, 'auto')], now, 300_000)).toBe(false)
  })

  it('裁剪按 kind 保留最新 N 条', () => {
    const all = [snapshot(1, 'auto'), snapshot(2, 'auto'), snapshot(3, 'auto'), snapshot(4, 'manual')]
    expect(snapshotsToPrune(all, 'auto', 2).map((item) => item.ts)).toEqual([1])
  })

  it('diffLines 标出增删与相同行', () => {
    const diff = diffLines('a\nb\nc', 'a\nB\nc\nd')
    expect(diff.filter((line) => line.kind === 'remove').map((line) => line.text)).toEqual(['b'])
    expect(diff.filter((line) => line.kind === 'add').map((line) => line.text)).toEqual(['B', 'd'])
  })

  it('diffLines 两侧长度悬殊时只裁长的一侧，短侧不出现虚假新增', () => {
    const before = Array.from({ length: 2500 }, (_, i) => `L${i}`).join('\n')
    const after = Array.from({ length: 100 }, (_, i) => `L${i}`).join('\n')
    const diff = diffLines(before, after)
    // 真实差异只有「删掉后 2400 行」：短侧每一行都是未变化内容，不该被标成新增
    expect(diff.filter((line) => line.kind === 'add')).toHaveLength(0)
    expect(diff.filter((line) => line.kind === 'remove').length).toBeGreaterThan(1000)
    expect(diff.slice(0, 100).every((line) => line.kind === 'same')).toBe(true)
  })

  it('文件名解析：时间、类型与 -N 后缀都能读回来', () => {
    const ts = Date.UTC(2026, 11, 1, 12, 3, 4, 5)
    const plain = parseSnapshotName(snapshotFileName({ ts, kind: 'before-restore', relPath: REL }))
    expect(plain).toMatchObject({ ts, kind: 'before-restore', key: snapshotEntityKey(REL) })
    const suffixed = parseSnapshotName(snapshotFileName({ ts, kind: 'auto', relPath: REL }, 3))
    expect(suffixed).toMatchObject({ ts, kind: 'auto' })
    expect(suffixed?.name.endsWith('-auto-3.json')).toBe(true)
    expect(parseSnapshotName('../evil.json')).toBeNull()
    expect(parseSnapshotName('deadbeef-2026-12-01T12-00-00-000Z-auto.json.zip')).toBeNull()
  })

  it('按索引裁剪：每类保留最新 N 条，带后缀的文件按真实名字删', () => {
    const names = [
      snapshotFileName({ ts: 1, kind: 'auto', relPath: REL }, 1),
      snapshotFileName({ ts: 2, kind: 'auto', relPath: REL }),
      snapshotFileName({ ts: 3, kind: 'auto', relPath: REL }),
      snapshotFileName({ ts: 4, kind: 'manual', relPath: REL }),
    ]
    const index = names.map((name) => parseSnapshotName(name)!)
    const stale = snapshotIndexToPrune(index, 'auto', 2)
    expect(stale.map((entry) => entry.name)).toEqual([names[0]])
  })
})

describe('snapshot service', () => {
  it('写入 manual 快照并能列出', async () => {
    const created = await createSnapshot({
      relPath: REL,
      title: '第一章',
      content: '# 一\n',
      kind: 'manual',
      now: 1000,
    })
    expect(created?.ts).toBe(1000)
    const list = await listSnapshots(REL)
    expect(list).toHaveLength(1)
    expect(list[0]?.content).toBe('# 一\n')
    expect(list[0]?.fileName).toBeTruthy()
  })

  it('自动快照只读最新一份，不再把全部快照读两遍', async () => {
    for (let index = 0; index < 5; index += 1) {
      await createSnapshot({
        relPath: REL,
        title: '第一章',
        content: `v${index}`,
        kind: 'auto',
        now: 1000 + index * 600_000,
        force: true,
      })
    }
    expect(counters.reads).toBe(4)
    counters.reads = 0
    // 节流命中：连最新那份都不用读
    await createSnapshot({ relPath: REL, title: '第一章', content: 'v9', kind: 'auto', now: 2_500_000 })
    expect(counters.reads).toBe(0)
    // 节流放行：只读最新一份做去重
    await createSnapshot({
      relPath: REL,
      title: '第一章',
      content: 'v9',
      kind: 'auto',
      now: 1000 + 5 * 600_000,
    })
    expect(counters.reads).toBe(1)
    expect((await listSnapshotIndex(REL)).map((entry) => entry.ts)[0]).toBe(1000 + 5 * 600_000)
  })

  it('同一毫秒的同类快照各自成文件，裁剪按真实文件名删最旧的那份', async () => {
    const ts = Date.UTC(2026, 11, 1, 0, 0, 0, 0)
    // 上限 30：先正好放满
    for (let index = 0; index < 30; index += 1) {
      await createSnapshot({
        relPath: REL,
        title: '第一章',
        content: `v${index}`,
        kind: 'auto',
        now: ts + index,
        force: true,
      })
    }
    const names = (): string[] => [...files.keys()].map((path) => path.slice(path.lastIndexOf('/') + 1))
    // 第 31 份与最新那份同一毫秒：只能以 `-1` 后缀落盘；随后裁剪应删掉最旧的 ts+0
    const dup = await createSnapshot({
      relPath: REL,
      title: '第一章',
      content: 'dup',
      kind: 'auto',
      now: ts + 29,
      force: true,
    })
    expect(dup).not.toBeNull()
    const after = names()
    expect(after.some((name) => name.endsWith('-auto-1.json'))).toBe(true)
    expect(after).toHaveLength(30)
    expect(after.some((name) => name === snapshotFileName({ ts, kind: 'auto', relPath: REL }))).toBe(false)
    expect((await listSnapshots(REL)).some((item) => item.fileName?.endsWith('-auto-1.json'))).toBe(true)
  })

  it('auto 相同内容去重、不同内容 5 分钟内仍节流', async () => {
    await createSnapshot({ relPath: REL, title: '第一章', content: 'a', kind: 'auto', now: 1000 })
    expect(
      await createSnapshot({ relPath: REL, title: '第一章', content: 'a', kind: 'auto', now: 2000 }),
    ).toBeNull()
    expect(
      await createSnapshot({ relPath: REL, title: '第一章', content: 'b', kind: 'auto', now: 2000 }),
    ).toBeNull()
    expect(
      await createSnapshot({ relPath: REL, title: '第一章', content: 'b', kind: 'auto', now: 301_000 }),
    ).not.toBeNull()
  })

  it('恢复前先留 before-restore，再写回目标', async () => {
    files.set(REL, '# 旧\n')
    const target = snapshot(100, 'manual', '# 新\n')
    await restoreSnapshot(target)
    expect(files.get(REL)).toBe('# 新\n')
    const list = await listSnapshots(REL)
    expect(list.some((item) => item.kind === 'before-restore' && item.content === '# 旧\n')).toBe(true)
  })

  it('备份读写的快照文件保持原样，导入拒绝路径穿越', async () => {
    await createSnapshot({ relPath: REL, title: '第一章', content: '# 一\n', kind: 'manual', now: 1000 })
    const exported = await readSnapshotFiles()
    expect(exported).toHaveLength(1)
    expect(exported[0]?.name.endsWith('.json')).toBe(true)
    expect(JSON.parse(exported[0]?.content ?? '{}').content).toBe('# 一\n')

    files.clear()
    const added = await importSnapshotFiles([
      exported[0]!,
      { name: '../evil.json', content: '{}' },
      { name: 'deadbeef-2026-12-01T12-00-00-000Z-auto.json', content: '{}' },
    ])
    expect(added).toBe(2)
    expect([...files.keys()].some((path) => path.includes('..'))).toBe(false)
  })
})