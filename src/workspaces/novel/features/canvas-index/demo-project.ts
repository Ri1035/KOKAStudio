'use client'

import { createCharacter, updateCharacter } from '@/features/characters/services'
import { createCountry, updateCountry } from '@/features/countries/services'
import { createEvent, updateEvent, updateEventNarrative } from '@/features/events/services'
import { createInspiration, updateInspiration } from '@/features/inspirations/store'
import {
  createNovelChapter,
  createNovelRoot,
  updateChapterEvents,
  updateChapterOutline,
  updateNovelMeta,
} from '@/features/novel/services'
import { loadWritingProgress, saveWritingProgress } from '@/features/novel/progress-store'
import {
  createNamedMap,
  setAnchor,
  setMapAnnotations,
  setMapBackground,
} from '@/features/map/services'
import { createPeriod } from '@/features/periods/services'
import { createTag } from '@/features/tags/services'
import { createEntry, saveEntryContent, updateEntry } from '@/features/world/services'
import { getWorldlines, loadWorldlines, saveWorldlines } from '@/features/worldlines/store'
import { worldlineKindMeta } from '@/features/worldlines/types'
import type { Worldline } from '@/features/worldlines/types'
import {
  newCharacterData,
  newCountryData,
  newEventData,
  newWorldEntryData,
} from '@/lib/entity-defaults'
import { notifyDataUpdated } from '@/lib/data-events'
import { drainVaultWrites } from '@/lib/vault/vault-persist'
import { createDemoArtwork } from './demo-art'
import {
  DEMO_CHAPTERS,
  DEMO_CHARACTERS,
  DEMO_ENTRIES,
  DEMO_EVENTS,
  DEMO_INSPIRATIONS,
  DEMO_NOVEL_TITLE,
  DEMO_PERIODS,
  DEMO_TAGS,
  DEMO_VOLUMES,
  DEMO_WORLDLINE_IDS,
  LEGACY_DEMO_CHARACTERS,
  LEGACY_DEMO_ENTRIES,
  LEGACY_DEMO_EVENTS,
  LEGACY_DEMO_TAGS,
  LEGACY_DEMO_WORLDLINES,
  createDemoBoards,
  createDemoWritingProgress,
  demoEntityId,
  demoEntityLabel,
} from './demo-content'
import type {
  DemoChapterKey,
  DemoArtwork,
  DemoCharacterKey,
  DemoEntityIds,
  DemoEntryKey,
  DemoEventKey,
  DemoMentionSpec,
  DemoTagKey,
  DemoVolumeKey,
} from './demo-content'
import { currentCanvasWorkspaceKey, deleteCanvasBoard, listCanvasBoards, notifyCanvasBoardInstalled, saveCanvasBoard } from './storage'
import type { CanvasBoard } from './types'

const seeding = new Map<string, Promise<CanvasBoard | null>>()

function richDocument(paragraphs: readonly string[], mentions: readonly DemoMentionSpec[] = [], ids?: DemoEntityIds): string {
  const content: Record<string, unknown>[] = paragraphs.map((text) => ({
    type: 'paragraph',
    content: [{ type: 'text', text }],
  }))
  if (ids && mentions.length > 0) {
    content.push({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '相关人物与设定' }] })
    for (const mention of mentions) {
      const entityId = demoEntityId(ids, mention)
      const label = demoEntityLabel(ids, mention)
      content.push({
        type: 'paragraph',
        content: [mention.entityType === 'world'
          ? { type: 'wikiLink', attrs: { id: String(entityId), label, raw: label } }
          : { type: 'mention', attrs: { id: String(entityId), label, entityType: mention.entityType, raw: label } }],
      })
    }
  }
  return JSON.stringify({ type: 'doc', content })
}

function artwork(art: DemoArtwork, key: string): string {
  const value = art[key]
  if (!value) throw new Error(`示例图片缺失：${key}`)
  return value
}

const LEGACY_EVENT_FINGERPRINTS: Readonly<Record<string, string>> = {
  初遇: '林知遥在雨夜听到第一声星响。',
  星声觉醒: '她终于听清：那不是神谕，是求救。',
  追猎: '灰羽把消息卖了两边，钟摆会的人连夜封城。',
  抉择: '阿岩必须选择：保住矿脉，还是救林知遥。',
  失约: '钟楼之约无人赴约，只剩一枚温热的齿轮。',
  回声: '矿难遗址里，所有逝者的声音同时响起。',
  星火: '全城灯灭，星语者们同时抬头。',
  星声不灭: '【向好线】阿岩醒来，林知遥没有失去声音。',
  回声吞城: '【崩坏线】钟摆会赢了，但矿脉吞掉了整座城。',
  尾声: '每个结局都是另一次讲述的开始。',
}

function entryText(entry: { content?: string; document?: unknown }): string {
  return `${entry.content ?? ''} ${typeof entry.document === 'string' ? entry.document : ''}`
}

/**
 * 只永久移除旧种子的精确指纹；软删服务会留下记录，使空库契约永远无法恢复。
 * 用户改过文案、改过标题、或自建在同名小说之外的条目都保留，并阻止覆盖安装。
 */
async function removeLegacyDemoData(
  database: typeof import('@/lib/db').db,
  workspaceKey: string,
): Promise<void> {
  const characters = await database.characters.toArray()
  const characterIds = characters
    .filter((row) => LEGACY_DEMO_CHARACTERS[row.name] !== undefined && row.bio === LEGACY_DEMO_CHARACTERS[row.name])
    .map((row) => row.id)
  if (characterIds.length > 0) await database.characters.bulkDelete(characterIds)

  const events = await database.events.toArray()
  const eventIds = events
    .filter((row) => LEGACY_DEMO_EVENTS.includes(row.title as (typeof LEGACY_DEMO_EVENTS)[number]) && row.summary === LEGACY_EVENT_FINGERPRINTS[row.title])
    .map((row) => row.id)
  if (eventIds.length > 0) await database.events.bulkDelete(eventIds)

  const entries = await database.worldEntries.toArray()
  const legacyRoot = entries.find((row) => row.title === '示例小说·星声' && row.category === '小说' && /星声|星火市/.test(entryText(row)))
  const entryIds = entries.filter((row) => {
    if (row.id === legacyRoot?.id) return true
    if (!LEGACY_DEMO_ENTRIES.includes(row.title as (typeof LEGACY_DEMO_ENTRIES)[number]) || row.category !== '小说') return false
    return row.parentId === legacyRoot?.id || /星火市|林知遥|阿岩|星声/.test(entryText(row))
  }).map((row) => row.id)
  if (entryIds.length > 0) await database.worldEntries.bulkDelete(entryIds)

  const [remainingCharacters, remainingEvents, remainingEntries, remainingCountries] = await Promise.all([
    database.characters.toArray(), database.events.toArray(), database.worldEntries.toArray(), database.countries.toArray(),
  ])
  const usedTagIds = new Set([
    ...remainingCharacters.flatMap((row) => row.tags),
    ...remainingEvents.flatMap((row) => row.tags),
    ...remainingEntries.flatMap((row) => row.tags),
    ...remainingCountries.flatMap((row) => row.tags),
  ])
  const tags = await database.tags.toArray()
  const tagIds = tags
    .filter((row) => LEGACY_DEMO_TAGS.includes(row.name as (typeof LEGACY_DEMO_TAGS)[number]) && !usedTagIds.has(row.id))
    .map((row) => row.id)
  if (tagIds.length > 0) await database.tags.bulkDelete(tagIds)

  await loadWorldlines()
  const lines = getWorldlines()
  const nextLines = lines.filter((line) => !LEGACY_DEMO_WORLDLINES.includes(line.id as (typeof LEGACY_DEMO_WORLDLINES)[number]))
  if (nextLines.length !== lines.length) await saveWorldlines(nextLines)

  const boards = await listCanvasBoards(workspaceKey)
  for (const board of boards) {
    const legacyBoard = board.name === '示例·星声' && board.nodes.some((node) =>
      node.id === 'note-demo-1' || node.id === 'timeline-demo' || node.id.startsWith('canvas-character-') || node.id.startsWith('canvas-event-'),
    )
    if (legacyBoard) await deleteCanvasBoard(board.id)
  }
}

function makeWorldlines(ids: DemoEntityIds, existing: readonly Worldline[]): Worldline[] {
  const main = existing.find((line) => line.id === 'main') ?? {
    id: 'main', name: '主线', kind: 'main', color: worldlineKindMeta('main').color,
    parentId: null, direction: 'forward', order: -1,
  } satisfies Worldline
  const branch = (
    id: string,
    name: string,
    kind: Worldline['kind'],
    forkEventId: number,
    order: number,
    extra: Partial<Worldline> = {},
  ): Worldline => ({
    id, name, kind, color: worldlineKindMeta(kind).color, parentId: 'main', forkEventId,
    direction: kind === 'reverse' ? 'reverse' : 'forward', order, ...extra,
  })
  return [
    main,
    branch(DEMO_WORLDLINE_IDS.good, '向好·名字被记住', 'good', ids.events.passenger, 1, {
      mergeIntoId: 'main', mergeEventId: ids.events.dawn,
    }),
    branch(DEMO_WORLDLINE_IDS.bad, '崩坏·唯一底稿', 'bad', ids.events.passenger, 2),
    branch(DEMO_WORLDLINE_IDS.parallel, '平行·不熄灯的港', 'parallel', ids.events.registry, 3, {
      mergeIntoId: 'main', mergeEventId: ids.events.dawn,
    }),
    branch(DEMO_WORLDLINE_IDS.reverse, '逆流·向昨日退去', 'reverse', ids.events.reverse, 4),
  ]
}

async function createTags(): Promise<Record<DemoTagKey, number>> {
  const result = {} as Record<DemoTagKey, number>
  for (const [index, tag] of DEMO_TAGS.entries()) {
    result[tag.key] = await createTag({ name: tag.name, category: tag.category, color: `var(--oc-accent-${(index % 7) + 1})` })
  }
  return result
}

async function createCountryRecord(ids: DemoEntityIds, art: DemoArtwork): Promise<number> {
  ids.country = await createCountry({
    ...newCountryData(),
    name: '澜屿联邦',
    description: '由十二座主岛组成的港城联邦，各岛共享海图，却保留各自的记忆制度。',
    system: '岛议会与港务公所双轨治理；重大灯务决策须公开听证。',
    geography: '主岛环抱一片会随逆潮改变形状的平静海湾。',
    culture: '居民把未寄出的信折成白鸦，视为允许他人保留秘密的礼貌。',
    flagUrl: artwork(art, 'country-flag'),
    headerUrl: artwork(art, 'event-dawn'),
    gallery: [{ url: artwork(art, 'gallery-dock'), caption: '联邦主岛与浮动船台' }],
    tags: [ids.tags.ensemble, ids.tags.editable],
    custom: { 首都: '纸上港', 主岛: '12', 联邦纪念日: '雨潮历·第一留岸日' },
  })
  await updateCountry(ids.country, {
    // createCountry 只接收 buildDefaultCountry 白名单；旗帜与头图必须走更新入口。
    flagUrl: artwork(art, 'country-flag'),
    headerUrl: artwork(art, 'event-dawn'),
    document: richDocument([
      '澜屿联邦不是统一的记忆国家。各岛可以决定自己的档案制度，但不得替其他岛删除历史。',
      '纸上港是联邦首都，也是熄灯公约最后一次适用的港口。',
    ]),
  })
  const secondCountryId = await createCountry({
    ...newCountryData(),
    name: '北汐盟港',
    description: '位于内海东北方的自由港城联盟，从未签署熄灯公约，以公共记忆馆保存历代航海史。',
    system: '行业行会联席议事制，记忆馆馆员拥有独立档案封存权。',
    geography: '群岛地势高峻，天然深水良港无需依赖灯塔改写海象。',
    culture: '每年雨潮末夜举办灯船纪念祭，公开朗读所有沉船与失踪者的姓名。',
    flagUrl: artwork(art, 'country-flag'),
    headerUrl: artwork(art, 'gallery-lighthouse'),
    gallery: [{ url: artwork(art, 'gallery-post'), caption: '北汐盟港公共记忆馆外廊' }],
    tags: [ids.tags.mystery, ids.tags.editable],
    custom: { 首都: '北汐港', 制度特征: '公共记忆馆' },
  })
  await updateCountry(secondCountryId, {
    flagUrl: artwork(art, 'country-flag'),
    headerUrl: artwork(art, 'gallery-lighthouse'),
    document: richDocument([
      '北汐盟港是澜屿联邦在镜面锚地另一侧的现实对照：这里从未通过删除记忆换取风平浪静。',
      '莫铃在白鸦邮局收到的跨线来信中，反复记录着北汐盟港的潮位与天气。',
    ]),
  })
  return secondCountryId
}

async function createCharacters(ids: DemoEntityIds, art: DemoArtwork): Promise<void> {
  for (const item of DEMO_CHARACTERS) {
    ids.characters[item.key] = await createCharacter({
      ...newCharacterData(),
      name: item.name,
      aliases: item.aliases,
      race: item.race,
      occupation: item.occupation,
      faction: item.faction,
      countryId: ids.country,
      nationalityLegacy: '澜屿联邦',
      height: item.height,
      birthday: item.birthday,
      bio: item.bio,
      lifeStory: item.lifeStory,
      avatarUrl: artwork(art, item.avatarArt),
      headerUrl: artwork(art, item.headerArt),
      gallery: item.gallery.map((entry) => ({ url: artwork(art, entry.art), caption: entry.caption })),
      avatars: [
        { url: artwork(art, item.avatarArt), type: 'portrait' },
        { url: artwork(art, item.headerArt), type: 'fullbody' },
      ],
      custom: item.custom,
      tags: item.tags.map((key) => ids.tags[key]),
      isMajor: true,
      element: item.key === 'mo' ? '潮' : '纸',
    })
  }
  for (const item of DEMO_CHARACTERS) {
    const id = ids.characters[item.key]
    await updateCharacter(id, {
      // createCharacter 不持久化 headerUrl；与关系、正文一起在第二次服务调用补齐。
      headerUrl: artwork(art, item.headerArt),
      relatedCharacters: item.relations.map((relation) => ({
        characterId: ids.characters[relation.target],
        name: DEMO_CHARACTERS.find((target) => target.key === relation.target)?.name ?? relation.target,
        relation: relation.relation,
      })),
      relatedNotes: item.relatedEntries.map((relation) => ({
        targetId: ids.entries[relation.target],
        name: DEMO_ENTRIES.find((target) => target.key === relation.target)?.title ?? relation.target,
        relation: relation.relation,
      })),
      document: richDocument(item.paragraphs),
    })
  }
}

async function createEvents(ids: DemoEntityIds, art: DemoArtwork): Promise<void> {
  for (const item of DEMO_EVENTS) {
    ids.events[item.key] = await createEvent({
      ...newEventData(),
      title: item.title,
      time: item.time,
      endTime: item.endTime,
      location: item.location,
      summary: item.summary,
      isMajor: item.tags.includes('main') || item.tags.includes('turn'),
      content: item.paragraphs.join('\n\n'),
      characters: item.characters.map((key) => ids.characters[key]),
      countries: [ids.country],
      tags: item.tags.map((key) => ids.tags[key]),
      worldlines: item.worldlines,
      custom: item.custom,
    })
  }
  for (const item of DEMO_EVENTS) {
    const id = ids.events[item.key]
    await updateEvent(id, {
      headerUrl: artwork(art, item.headerArt),
      images: [{ url: artwork(art, item.headerArt), caption: `${item.title} · 场景图` }],
      relations: item.relations.map((relation) => ({ targetId: ids.events[relation.target], relation: relation.relation })),
      document: richDocument(item.paragraphs),
    })
    await updateEventNarrative(id, item.narrative)
  }
}

async function createWorldEntries(ids: DemoEntityIds, art: DemoArtwork): Promise<void> {
  for (const item of DEMO_ENTRIES) {
    ids.entries[item.key] = await createEntry({
      ...newWorldEntryData(),
      title: item.title,
      summary: item.summary,
      content: item.paragraphs.join('\n\n'),
      cover: artwork(art, item.coverArt),
      avatar: artwork(art, item.coverArt),
      gallery: [{ url: artwork(art, item.coverArt), caption: `${item.title} · 设定场景` }],
      category: item.category,
      custom: item.custom,
      tags: item.tags.map((key) => ids.tags[key]),
    })
  }
  for (const item of DEMO_ENTRIES) {
    const id = ids.entries[item.key]
    await updateEntry(id, {
      relations: item.relations.map((relation) => ({
        targetId: ids.entries[relation.target],
        name: DEMO_ENTRIES.find((target) => target.key === relation.target)?.title ?? relation.target,
        relation: relation.relation,
      })),
    })
    await saveEntryContent(id, item.title, richDocument(item.paragraphs))
  }
}

const DEMO_CHAPTER_EVENTS: Readonly<Record<DemoChapterKey, readonly DemoEventKey[]>> = {
  prologue: ['letter'],
  one: ['registry'],
  two: ['blackout'],
  three: ['auction'],
  four: ['passenger'],
  five: ['archive'],
  six: ['reunion'],
  seven: ['whale'],
  eight: ['covenant'],
  finale: ['reverse', 'dawn'],
}

async function createWorldMapDemo(
  ids: DemoEntityIds,
  art: DemoArtwork,
  secondCountryId: number,
): Promise<void> {
  const { id: mapId, name: mapName } = await createNamedMap('纸上港海湾全图')
  await setMapBackground(mapId, artwork(art, 'world-map'), { width: 1200, height: 780 })
  await setMapAnnotations(
    mapId,
    JSON.stringify([
      {
        id: 'border-lanyu',
        kind: 'border',
        color: '蓝',
        fill: '蓝',
        points: [
          { x: 0.16, y: 0.34 },
          { x: 0.42, y: 0.26 },
          { x: 0.56, y: 0.42 },
          { x: 0.52, y: 0.77 },
          { x: 0.24, y: 0.76 },
          { x: 0.14, y: 0.54 },
        ],
      },
      {
        id: 'border-beixi',
        kind: 'border',
        color: '青',
        fill: '青',
        points: [
          { x: 0.61, y: 0.17 },
          { x: 0.87, y: 0.14 },
          { x: 0.92, y: 0.38 },
          { x: 0.82, y: 0.48 },
          { x: 0.62, y: 0.39 },
        ],
      },
      {
        id: 'road-cross-sea',
        kind: 'road',
        color: '金',
        points: [
          { x: 0.33, y: 0.58 },
          { x: 0.44, y: 0.49 },
          { x: 0.56, y: 0.41 },
          { x: 0.68, y: 0.34 },
          { x: 0.77, y: 0.28 },
        ],
      },
    ]),
  )
  await setAnchor('country', ids.country, { x: 0.36, y: 0.48 }, mapName)
  await setAnchor('country', secondCountryId, { x: 0.77, y: 0.28 }, mapName)
  await setAnchor('worldEntry', ids.entries.harbor, { x: 0.31, y: 0.42 }, mapName)
  await setAnchor('worldEntry', ids.entries.lighthouse, { x: 0.44, y: 0.31 }, mapName)
  await setAnchor('worldEntry', ids.entries.shipyard, { x: 0.33, y: 0.58 }, mapName)
  await setAnchor('worldEntry', ids.entries.post, { x: 0.63, y: 0.64 }, mapName)
  await setAnchor('event', ids.events.letter, { x: 0.61, y: 0.61 }, mapName)
  await setAnchor('event', ids.events.blackout, { x: 0.47, y: 0.34 }, mapName)
  await setAnchor('event', ids.events.archive, { x: 0.39, y: 0.52 }, mapName)
  await setAnchor('event', ids.events.reunion, { x: 0.56, y: 0.41 }, mapName)
}

async function createNovel(ids: DemoEntityIds, art: DemoArtwork): Promise<void> {
  ids.novel = await createNovelRoot(DEMO_NOVEL_TITLE)
  await updateNovelMeta(ids.novel, {
    novelAuthor: '纸上港示例工坊',
    novelSynopsis: '一座靠删去记忆维持航线的港城，一群把名字重新写回纸上的人。十章完整短篇，可从任何一章继续改写。',
    novelTargetWords: 36_000,
    novelNotes: '建议先读第四章与第八章：它们是分岔和公共选择的两个改写入口。点击每章顶部的关联事件可直接跳转时间线详情。',
    novelCover: artwork(art, 'event-dawn'),
  })
  await saveEntryContent(ids.novel, DEMO_NOVEL_TITLE, richDocument([
    '《纸上港》是一部关于记忆、公共规则与互相修改的港城群像小说。',
    '序章至终章均为可读正文；章节大纲、章节关联事件、世界地图、画布 ChapterWorkflow 与事件叙事字段均已打通联动。',
  ]))
  for (const volume of DEMO_VOLUMES) {
    ids.volumes[volume.key] = await createNovelChapter(ids.novel, volume.title)
    await saveEntryContent(ids.volumes[volume.key], volume.title, richDocument([volume.summary]))
    for (const chapter of DEMO_CHAPTERS.filter((item) => item.volume === volume.key)) {
      const id = await createNovelChapter(ids.volumes[volume.key], chapter.title)
      ids.chapters[chapter.key] = id
      await updateChapterOutline(id, chapter.outline)
      await updateChapterEvents(
        id,
        DEMO_CHAPTER_EVENTS[chapter.key].map((eventKey) => ids.events[eventKey]),
      )
      await saveEntryContent(id, chapter.title, richDocument(chapter.paragraphs, chapter.mentions, ids))
    }
  }
}

async function createInspirationsAndProgress(ids: DemoEntityIds): Promise<void> {
  for (const item of DEMO_INSPIRATIONS) {
    const inspiration = await createInspiration()
    await updateInspiration(inspiration.id, {
      title: item.title,
      content: richDocument(item.paragraphs),
    })
  }
  const existing = await loadWritingProgress()
  const generated = createDemoWritingProgress(ids.novel)
  await saveWritingProgress({
    version: 1,
    books: { ...existing.books, ...generated.books },
  })
}

async function performSeed(workspaceKey: string): Promise<CanvasBoard | null> {
  const { db } = await import('@/lib/db')
  await removeLegacyDemoData(db, workspaceKey)
  const [characterCount, eventCount, entryCount, tagCount] = await Promise.all([
    db.characters.count(), db.events.count(), db.worldEntries.count(), db.tags.count(),
  ])
  if (characterCount + eventCount + entryCount + tagCount > 0) return null

  const art = await createDemoArtwork()
  const ids: DemoEntityIds = {
    characters: {} as Record<DemoCharacterKey, number>,
    events: {} as Record<DemoEventKey, number>,
    tags: await createTags(),
    entries: {} as Record<DemoEntryKey, number>,
    volumes: {} as Record<DemoVolumeKey, number>,
    chapters: {} as Record<DemoChapterKey, number>,
    country: 0,
    novel: 0,
  }
  const secondCountryId = await createCountryRecord(ids, art)
  await createWorldEntries(ids, art)
  await createCharacters(ids, art)
  await createEvents(ids, art)
  await createWorldMapDemo(ids, art, secondCountryId)
  await saveWorldlines(makeWorldlines(ids, getWorldlines()))
  await createNovel(ids, art)
  await createInspirationsAndProgress(ids)
  for (const period of DEMO_PERIODS) await createPeriod({ ...period })

  const boards = createDemoBoards(ids, art, workspaceKey)
  await saveCanvasBoard(boards.secondary)
  return boards.main
}

/**
 * 空库播种：同 workspaceKey 的并发调用共享同一个 Promise，结束后允许再次检查。
 * 主板由现有 CanvasIndexView 保存；副板在这里通过 saveCanvasBoard 真实落库。
 */
export async function seedDemoProject(
  workspaceKey: string = currentCanvasWorkspaceKey(),
): Promise<CanvasBoard | null> {
  const running = seeding.get(workspaceKey)
  if (running) return running
  const task = performSeed(workspaceKey)
  seeding.set(workspaceKey, task)
  try {
    return await task
  } finally {
    seeding.delete(workspaceKey)
  }
}

/** 手动“装入示例”入口；旧《示例小说·星声》先定向清理，再升级为《纸上港》。 */
export async function installDemoProject(): Promise<CanvasBoard> {
  const workspaceKey = currentCanvasWorkspaceKey()
  const board = await seedDemoProject(workspaceKey)
  if (!board) throw new Error('当前笔记库已有内容；示例只装进空库（旧示例库会自动升级）')
  await saveCanvasBoard(board)
  notifyDataUpdated()
  await drainVaultWrites()
  notifyCanvasBoardInstalled(board.id)
  return board
}
