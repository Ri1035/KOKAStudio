import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { WritingProgressData } from '@/features/novel/progress'
import type { Worldline } from '@/features/worldlines/types'
import type { CanvasBoard } from '@/features/canvas-index/types'

type Row = { id: number; [key: string]: unknown }
type TableName = 'characters' | 'events' | 'countries' | 'worldEntries' | 'tags' | 'periods'
type Patch = Record<string, unknown>

const h = vi.hoisted(() => {
  const rows: Record<TableName, Row[]> = {
    characters: [], events: [], countries: [], worldEntries: [], tags: [], periods: [],
  }
  const next: Record<TableName, number> = { characters: 1, events: 1, countries: 1, worldEntries: 1, tags: 1, periods: 1 }
  const add = (table: TableName, data: Patch): number => {
    const id = next[table]++
    rows[table].push({ ...data, id })
    return id
  }
  const update = (table: TableName, id: number, patch: Patch): void => {
    const row = rows[table].find((item) => item.id === id)
    if (!row) throw new Error(`missing ${table}#${id}`)
    Object.assign(row, patch)
  }
  return {
    rows, next, add, update,
    boards: [] as CanvasBoard[],
    worldlines: [] as Worldline[],
    inspirations: [] as { id: string; title: string; content: string }[],
    progress: { version: 1, books: {} } as WritingProgressData,
    workspaceKey: 'mock',
    artCalls: 0,
    notify: vi.fn(),
    installedBoard: vi.fn(),
    drain: vi.fn(async () => ({ ok: true })),
  }
})

function table(tableName: TableName) {
  return {
    toArray: async () => h.rows[tableName],
    count: async () => h.rows[tableName].length,
    bulkDelete: async (ids: number[]) => {
      h.rows[tableName] = h.rows[tableName].filter((row) => !ids.includes(row.id))
    },
  }
}

vi.mock('@/lib/db', () => ({
  db: {
    characters: table('characters'), events: table('events'), countries: table('countries'),
    worldEntries: table('worldEntries'), tags: table('tags'), periods: table('periods'),
  },
}))
vi.mock('@/lib/data-events', () => ({ notifyDataUpdated: h.notify }))
vi.mock('@/lib/vault/vault-persist', () => ({ drainVaultWrites: h.drain }))
vi.mock('@/features/characters/services', () => ({
  createCharacter: vi.fn(async (data: Patch) => {
    const created = { ...data }
    delete created.headerUrl // 与真实 buildDefaultCharacter 白名单一致。
    return h.add('characters', created)
  }),
  updateCharacter: vi.fn(async (id: number, data: Patch) => h.update('characters', id, data)),
}))
vi.mock('@/features/countries/services', () => ({
  createCountry: vi.fn(async (data: Patch) => {
    const created = { ...data }
    delete created.flagUrl
    delete created.headerUrl // 与真实 buildDefaultCountry 白名单一致。
    return h.add('countries', created)
  }),
  updateCountry: vi.fn(async (id: number, data: Patch) => h.update('countries', id, data)),
}))
vi.mock('@/features/events/services', () => ({
  createEvent: vi.fn(async (data: Patch) => h.add('events', data)),
  updateEvent: vi.fn(async (id: number, data: Patch) => h.update('events', id, data)),
  updateEventNarrative: vi.fn(async (id: number, data: Patch) => h.update('events', id, { narrative: data })),
}))
vi.mock('@/features/tags/services', () => ({ createTag: vi.fn(async (data: Patch) => h.add('tags', data)) }))
vi.mock('@/features/periods/services', () => ({ createPeriod: vi.fn(async (data: Patch) => h.add('periods', data)) }))
vi.mock('@/features/world/services', () => ({
  createEntry: vi.fn(async (data: Patch) => h.add('worldEntries', data)),
  updateEntry: vi.fn(async (id: number, data: Patch) => h.update('worldEntries', id, data)),
  saveEntryContent: vi.fn(async (id: number, title: string, document: unknown) => {
    h.update('worldEntries', id, { title, document, content: '' })
    return { updatedAt: 1 }
  }),
}))
vi.mock('@/features/novel/services', () => ({
  createNovelRoot: vi.fn(async (title: string) => h.add('worldEntries', { title, category: '小说', parentId: null, order: h.rows.worldEntries.length + 1 })),
  createNovelChapter: vi.fn(async (parentId: number | null, title: string) => h.add('worldEntries', { title, category: '小说', parentId, order: h.rows.worldEntries.length + 1 })),
  updateNovelMeta: vi.fn(async (id: number, data: Patch) => h.update('worldEntries', id, data)),
  updateChapterOutline: vi.fn(async (id: number, chapterOutline: string) => h.update('worldEntries', id, { chapterOutline })),
  updateChapterEvents: vi.fn(async (id: number, linkedEventIds: number[]) => h.update('worldEntries', id, { linkedEventIds })),
}))
vi.mock('@/features/map/services', () => ({
  createNamedMap: vi.fn(async (name: string) => {
    const id = h.add('worldEntries', { title: name, category: '地图', parentId: null, order: h.rows.worldEntries.length + 1 })
    return { id, name }
  }),
  setMapBackground: vi.fn(async (id: number, mapImage: string | null, size?: { width: number; height: number }) =>
    h.update('worldEntries', id, { mapImage, mapWidth: size?.width, mapHeight: size?.height }),
  ),
  setMapAnnotations: vi.fn(async (id: number, mapAnnotations: string | undefined) =>
    h.update('worldEntries', id, { mapAnnotations }),
  ),
  setAnchor: vi.fn(async (kind: 'country' | 'event' | 'worldEntry', id: number, mapPosition: unknown, mapId?: string) => {
    const tableName: TableName = kind === 'country' ? 'countries' : kind === 'event' ? 'events' : 'worldEntries'
    h.update(tableName, id, { mapPosition, mapId })
  }),
}))
vi.mock('@/features/inspirations/store', () => ({
  createInspiration: vi.fn(async () => {
    const item = { id: `inspiration-${h.inspirations.length + 1}`, title: '', content: '' }
    h.inspirations.unshift(item)
    return item
  }),
  updateInspiration: vi.fn(async (id: string, data: { title?: string; content?: string }) => {
    const item = h.inspirations.find((entry) => entry.id === id)
    if (!item) throw new Error('missing inspiration')
    Object.assign(item, data)
  }),
}))
vi.mock('@/features/novel/progress-store', () => ({
  loadWritingProgress: vi.fn(async () => h.progress),
  saveWritingProgress: vi.fn(async (data: WritingProgressData) => { h.progress = data }),
}))
vi.mock('@/features/worldlines/store', () => ({
  loadWorldlines: vi.fn(async () => {}),
  getWorldlines: vi.fn(() => h.worldlines),
  saveWorldlines: vi.fn(async (lines: Worldline[]) => { h.worldlines = lines }),
}))
vi.mock('@/features/canvas-index/storage', () => ({
  currentCanvasWorkspaceKey: vi.fn(() => h.workspaceKey),
  listCanvasBoards: vi.fn(async (key: string) => h.boards.filter((board) => board.workspaceKey === key)),
  saveCanvasBoard: vi.fn(async (board: CanvasBoard) => {
    h.boards = [...h.boards.filter((item) => item.id !== board.id), structuredClone(board)]
  }),
  notifyCanvasBoardInstalled: h.installedBoard,
  deleteCanvasBoard: vi.fn(async (id: string) => { h.boards = h.boards.filter((board) => board.id !== id) }),
}))
vi.mock('@/features/canvas-index/demo-art', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/canvas-index/demo-art')>()
  return {
    ...actual,
    createDemoArtwork: vi.fn(async () => {
      h.artCalls += 1
      await new Promise((resolve) => setTimeout(resolve, 15))
      return Object.fromEntries(actual.DEMO_ART_SPECS.map((spec) => [spec.key, `data:image/png;base64,${spec.key}`]))
    }),
  }
})

import { installDemoProject, seedDemoProject } from '@/features/canvas-index/demo-project'
import { DEMO_CHAPTERS, DEMO_MAIN_BOARD_NAME, DEMO_NOVEL_TITLE, DEMO_SECOND_BOARD_NAME, LEGACY_DEMO_WORKSPACE_KEY } from '@/features/canvas-index/demo-content'

function mainWorldline(): Worldline {
  return { id: 'main', name: '主线', kind: 'main', color: 'var(--oc-accent-1)', parentId: null, direction: 'forward', order: -1 }
}

function rows(title: string): Row | undefined {
  return h.rows.worldEntries.find((row) => row.title === title)
}

beforeEach(() => {
  vi.clearAllMocks()
  for (const key of Object.keys(h.rows) as TableName[]) {
    h.rows[key] = []
    h.next[key] = 1
  }
  h.boards = []
  h.worldlines = [mainWorldline()]
  h.inspirations = []
  h.progress = { version: 1, books: {} }
  h.workspaceKey = 'mock'
  h.artCalls = 0
})

describe('纸上港安装数据足迹', () => {
  it('经服务 API 安装完整内容，双板真实保存并等待 drain', async () => {
    const board = await installDemoProject()
    expect(h.rows.characters).toHaveLength(5)
    expect(h.rows.events).toHaveLength(11)
    expect(h.rows.countries).toHaveLength(2)
    expect(h.rows.countries[0].flagUrl).toMatch(/^data:image\/png;base64,/)
    expect(h.rows.countries[0].headerUrl).toMatch(/^data:image\/png;base64,/)
    expect(h.rows.tags).toHaveLength(6)
    expect(h.rows.periods).toHaveLength(3)
    expect(h.rows.worldEntries).toHaveLength(21)
    expect(h.inspirations).toHaveLength(2)
    expect(h.inspirations.every((item) => item.title !== '' && item.content.includes('"type":"doc"'))).toBe(true)
    expect(board.name).toBe(DEMO_MAIN_BOARD_NAME)
    expect(h.boards.map((item) => item.name).sort()).toEqual([DEMO_MAIN_BOARD_NAME, DEMO_SECOND_BOARD_NAME].sort())
    expect(h.notify).toHaveBeenCalledTimes(1)
    expect(h.drain).toHaveBeenCalledTimes(1)
    expect(h.installedBoard).toHaveBeenCalledWith(board.id)
    expect(h.installedBoard.mock.invocationCallOrder[0]).toBeGreaterThan(h.drain.mock.invocationCallOrder[0])

    const novel = h.rows.worldEntries.filter((row) => row.category === '小说').sort((a, b) => Number(a.order) - Number(b.order))
    expect(novel.map((row) => row.title)).toEqual([
      '纸上港', '序卷·未寄出的地址', '序章·寄往明天的信', '第一卷·潮水记得',
      '第一章·没有名字的船', '第二章·七分钟黑夜', '第三章·记忆的价钱', '第四章·还没轮到我',
      '第二卷·把名字写回来', '第五章·潮下书库', '第六章·另一个没有熄灯的港', '第七章·满城都是名字',
      '第八章·把灯交给谁', '终章·纸上黎明',
    ])
    expect(rows(DEMO_NOVEL_TITLE)?.novelTargetWords).toBe(36_000)
    for (const chapter of DEMO_CHAPTERS) {
      const row = rows(chapter.title)
      const volume = h.rows.worldEntries.find((entry) => entry.title === (chapter.volume === 'prologue' ? '序卷·未寄出的地址' : chapter.volume === 'tide' ? '第一卷·潮水记得' : '第二卷·把名字写回来'))
      expect(row?.parentId).toBe(volume?.id)
      expect(row?.chapterOutline).toBe(chapter.outline)
      const document = JSON.parse(String(row?.document)) as { content: { type: string; content?: { type: string; attrs?: Record<string, unknown> }[] }[] }
      expect(document.content.filter((node) => node.type === 'paragraph').length).toBeGreaterThanOrEqual(6)
    }
    const prologueDocument = JSON.parse(String(rows('序章·寄往明天的信')?.document)) as {
      content: { content?: { type: string; attrs?: Record<string, unknown> }[] }[]
    }
    const links = prologueDocument.content.flatMap((node) => node.content ?? []).filter((node) => node.type === 'mention' || node.type === 'wikiLink')
    expect(links).toHaveLength(3)
    expect(links.map((node) => node.attrs?.label)).toEqual(['沈砚', '莫铃', '白鸦邮局'])
    expect(links[0].attrs).toMatchObject({ entityType: 'character', id: String(h.rows.characters.find((character) => character.name === '沈砚')?.id) })
    expect(links[2].type).toBe('wikiLink')
    expect(links[2].attrs?.entityType).toBeUndefined()
    const chapterOneDocument = JSON.parse(String(rows('第一章·没有名字的船')?.document)) as {
      content: { content?: { type: string; attrs?: Record<string, unknown> }[] }[]
    }
    const eventLink = chapterOneDocument.content.flatMap((node) => node.content ?? []).find((node) => node.type === 'mention')
    expect(eventLink?.attrs).toMatchObject({ entityType: 'event', id: String(h.rows.events.find((event) => event.title === '空白船籍')?.id) })
    for (const character of h.rows.characters) {
      expect(character.avatarUrl).toMatch(/^data:image\/png;base64,/)
      expect(character.headerUrl).toMatch(/^data:image\/png;base64,/)
      expect(character.countryId).toBe(h.rows.countries[0].id)
      expect((character.relatedCharacters as unknown[]).length).toBeGreaterThanOrEqual(3)
      expect((character.relatedNotes as { targetId: number }[])[0].targetId).toBeGreaterThan(0)
    }
    expect(h.rows.events.map((event) => (event.narrative as { order: number }).order).sort((a, b) => a - b)).toEqual(Array.from({ length: 11 }, (_, index) => index + 1))
    expect(h.rows.events.every((event) => event.headerUrl !== undefined && (event.images as unknown[]).length === 1)).toBe(true)
    expect(h.rows.worldEntries.filter((row) => row.category !== '小说' && row.category !== '地图').every((entry) => entry.cover !== undefined && Object.keys(entry.custom as object).length > 0)).toBe(true)
    expect(h.rows.worldEntries.some((row) => row.category === '地图' && typeof row.mapImage === 'string')).toBe(true)
    expect(JSON.stringify(h.rows)).not.toContain('data:image/svg+xml')
    expect(JSON.stringify(h.rows)).not.toContain('blob:')

    expect(h.worldlines).toHaveLength(5)
    expect(h.worldlines.map((line) => line.kind).sort()).toEqual(['bad', 'good', 'main', 'parallel', 'reverse'])
    expect(h.worldlines.filter((line) => line.forkEventId !== undefined)).toHaveLength(4)
    expect(h.worldlines.find((line) => line.id === 'paper-good')).toMatchObject({ mergeIntoId: 'main', mergeEventId: expect.any(Number) })
    expect(h.worldlines.find((line) => line.id === 'paper-reverse')?.direction).toBe('reverse')
    const progress = h.progress.books[`novel:${rows(DEMO_NOVEL_TITLE)?.id}`]
    expect(progress.goal.totalTarget).toBe(36_000)
    expect(Object.keys(progress.days)).toHaveLength(3)
    expect(Object.values(progress.days).every((day) => day.peak > day.start)).toBe(true)
  })

  it('同 workspaceKey 并发只播种一次，finally 后再次检查不会重装', async () => {
    const first = seedDemoProject('shared-workspace')
    const second = seedDemoProject('shared-workspace')
    const [a, b] = await Promise.all([first, second])
    expect(a).toBe(b)
    expect(h.artCalls).toBe(1)
    expect(h.rows.characters).toHaveLength(5)
    expect(h.boards).toHaveLength(1)
    expect(h.boards[0].workspaceKey).toBe('shared-workspace')
    await expect(seedDemoProject('shared-workspace')).resolves.toBeNull()
    expect(h.artCalls).toBe(1)
  })

  it('旧 key 与旧《星声》可升级，旧世界线和旧板被精确替换', async () => {
    h.workspaceKey = LEGACY_DEMO_WORKSPACE_KEY
    h.rows.characters.push({ id: 1, name: '林知遥', bio: '能听见星光落地的声音。', tags: [1] })
    h.rows.events.push({ id: 1, title: '初遇', summary: '林知遥在雨夜听到第一声星响。', tags: [1] })
    h.rows.worldEntries.push(
      { id: 1, title: '示例小说·星声', category: '小说', parentId: null, content: '星火市与星声', tags: [1] },
      { id: 2, title: '第一章·星声', category: '小说', parentId: 1, content: '林知遥在星火市醒来', tags: [1] },
    )
    h.rows.tags.push({ id: 1, name: '主角', category: '角色', color: 'red' })
    h.worldlines.push({ id: 'wl-demo-good', name: '星声不灭', kind: 'good', color: 'red', parentId: 'main', direction: 'forward', order: 1 })
    h.boards.push({ id: 'old-board', name: '示例·星声', workspaceKey: LEGACY_DEMO_WORKSPACE_KEY, nodes: [{ kind: 'note', id: 'note-demo-1', position: { x: 0, y: 0 }, text: '旧' }], edges: [], viewport: { x: 0, y: 0, zoom: 1 }, worldlines: [], placements: [], schemaVersion: 1, createdAt: 1, updatedAt: 1 })
    const board = await installDemoProject()
    expect(board.workspaceKey).toBe(LEGACY_DEMO_WORKSPACE_KEY)
    expect(h.rows.characters.map((row) => row.name)).not.toContain('林知遥')
    expect(h.rows.events.map((row) => row.title)).not.toContain('初遇')
    expect(h.rows.worldEntries.map((row) => row.title)).not.toContain('示例小说·星声')
    expect(h.rows.tags.map((row) => row.name)).not.toContain('主角')
    expect(h.worldlines.map((line) => line.id)).not.toContain('wl-demo-good')
    expect(h.boards.map((item) => item.name)).not.toContain('示例·星声')
    expect(rows(DEMO_NOVEL_TITLE)).toBeDefined()
  })

  it('清理旧示例时保留用户内容；非空库拒绝覆盖且不生成图片', async () => {
    h.rows.characters.push(
      { id: 1, name: '林知遥', bio: '能听见星光落地的声音。', tags: [] },
      { id: 2, name: '我的角色', bio: '用户正文', tags: [] },
    )
    h.boards.push({ id: 'user-board', name: '示例·星声', workspaceKey: 'mock', nodes: [{ kind: 'note', id: 'user-note', position: { x: 0, y: 0 }, text: '用户笔记' }], edges: [], viewport: { x: 0, y: 0, zoom: 1 }, worldlines: [], placements: [], schemaVersion: 1, createdAt: 1, updatedAt: 1 })
    await expect(seedDemoProject('mock')).resolves.toBeNull()
    expect(h.rows.characters).toHaveLength(1)
    expect(h.rows.characters[0].name).toBe('我的角色')
    expect(h.boards.map((board) => board.id)).toEqual(['user-board'])
    expect(h.artCalls).toBe(0)
    await expect(installDemoProject()).rejects.toThrow('已有内容')
    expect(h.drain).not.toHaveBeenCalled()
  })
})
