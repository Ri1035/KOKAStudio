import { describe, expect, it } from 'vitest'
import { DEMO_ART_SPECS } from '@/features/canvas-index/demo-art'
import {
  DEMO_CHAPTERS,
  DEMO_CHARACTERS,
  DEMO_ENTRIES,
  DEMO_EVENTS,
  DEMO_MAIN_BOARD_NAME,
  DEMO_NOVEL_TITLE,
  DEMO_PERIODS,
  DEMO_SECOND_BOARD_NAME,
  DEMO_TAGS,
  DEMO_VOLUMES,
  DEMO_WORLDLINE_IDS,
  LEGACY_DEMO_WORKSPACE_KEY,
  createDemoBoards,
  createDemoReferenceIds,
  createDemoWritingProgress,
} from '@/features/canvas-index/demo-content'
import { resolveCanvasEntity } from '@/features/canvas-index/entity-refs'
import type { CanvasEntityItem, CanvasEntityType } from '@/features/canvas-index/types'
import { dayWords } from '@/features/novel/progress'

const artwork = Object.fromEntries(DEMO_ART_SPECS.map((spec) => [spec.key, `data:image/png;base64,${Buffer.from(spec.key).toString('base64')}`]))
const edgeKinds = ['cause', 'foreshadow', 'parallel', 'contrast', 'reference', 'custom', 'timeline'] as const
const nodeKinds = ['entity', 'note', 'view', 'chapter', 'timeline'] as const
const stages = ['blueprint', 'context', 'draft', 'review', 'revise', 'final'] as const

function item(entityType: CanvasEntityType, entityId: number, label: string): CanvasEntityItem {
  return {
    ref: { entityType, entityId },
    snapshot: { label, imageKind: entityType === 'character' ? 'avatar' : 'cover', fields: {}, tags: [] },
  }
}

describe('纸上港纯内容清单', () => {
  it('提供完整实体、十章正文、六态工作流与三卷树', () => {
    expect(DEMO_NOVEL_TITLE).toBe('纸上港')
    expect(DEMO_CHARACTERS).toHaveLength(5)
    expect(DEMO_EVENTS).toHaveLength(11)
    expect(DEMO_ENTRIES).toHaveLength(6)
    expect(DEMO_TAGS).toHaveLength(6)
    expect(DEMO_PERIODS).toHaveLength(3)
    expect(DEMO_VOLUMES).toHaveLength(3)
    expect(DEMO_CHAPTERS).toHaveLength(10)
    expect(DEMO_CHAPTERS.map((chapter) => chapter.title)).toEqual([
      '序章·寄往明天的信', '第一章·没有名字的船', '第二章·七分钟黑夜', '第三章·记忆的价钱',
      '第四章·还没轮到我', '第五章·潮下书库', '第六章·另一个没有熄灯的港', '第七章·满城都是名字',
      '第八章·把灯交给谁', '终章·纸上黎明',
    ])
    expect(new Set(DEMO_CHAPTERS.map((chapter) => chapter.stage))).toEqual(new Set(stages))
    for (const chapter of DEMO_CHAPTERS) {
      expect(chapter.paragraphs.length).toBeGreaterThanOrEqual(6)
      expect(chapter.paragraphs.join('').length).toBeGreaterThan(450)
      expect(chapter.outline.length).toBeGreaterThan(10)
      expect(DEMO_VOLUMES.some((volume) => volume.key === chapter.volume)).toBe(true)
    }
    for (const character of DEMO_CHARACTERS) {
      expect(character.gallery.length).toBeGreaterThanOrEqual(2)
      expect(character.relations.length).toBeGreaterThanOrEqual(3)
      expect(Object.keys(character.custom).length).toBeGreaterThanOrEqual(3)
    }
    for (const [index, event] of DEMO_EVENTS.entries()) {
      expect(event.narrative.order).toBe(index + 1)
      expect(event.narrative.tension).toBeGreaterThanOrEqual(0)
      expect(event.narrative.tension).toBeLessThanOrEqual(100)
      expect(event.worldlines.length).toBeGreaterThan(0)
    }
    expect(Object.keys(DEMO_WORLDLINE_IDS)).toHaveLength(5)
  })

  it('主板覆盖全部节点/边类型，多时间轴复绑且副板非空', () => {
    const ids = createDemoReferenceIds()
    const { main, secondary } = createDemoBoards(ids, artwork, LEGACY_DEMO_WORKSPACE_KEY, 123)
    expect(main.name).toBe(DEMO_MAIN_BOARD_NAME)
    expect(secondary.name).toBe(DEMO_SECOND_BOARD_NAME)
    expect(main.workspaceKey).toBe(LEGACY_DEMO_WORKSPACE_KEY)
    expect(secondary.workspaceKey).toBe(LEGACY_DEMO_WORKSPACE_KEY)
    expect(main.nodes.length).toBeGreaterThanOrEqual(30)
    expect(new Set(main.nodes.map((node) => node.kind))).toEqual(new Set(nodeKinds))
    expect(new Set(main.edges.map((edge) => edge.data.kind))).toEqual(new Set(edgeKinds))
    expect(main.nodes.filter((node) => node.kind === 'timeline')).toHaveLength(4)
    expect(main.nodes.filter((node) => node.kind === 'chapter')).toHaveLength(10)
    expect(main.nodes.filter((node) => node.kind === 'chapter').map((node) => node.workflow?.stage)).toEqual(DEMO_CHAPTERS.map((chapter) => chapter.stage))
    const mainTimeEdges = main.edges.filter((edge) => edge.data.kind === 'timeline')
    expect(mainTimeEdges).toHaveLength(21)
    expect(mainTimeEdges.every((edge) => edge.targetHandle === 't10' && edge.data.date)).toBe(true)
    expect(mainTimeEdges.filter((edge) => edge.source === 'paper-event-letter')).toHaveLength(2)
    expect(mainTimeEdges.filter((edge) => edge.source === 'paper-chapter-prologue')).toHaveLength(2)
    expect(mainTimeEdges.some((edge) => edge.data.endDate !== undefined)).toBe(true)
    expect(secondary.nodes.length).toBeGreaterThanOrEqual(6)
    expect(secondary.edges.length).toBeGreaterThanOrEqual(3)
    const nodeIds = new Set(main.nodes.map((node) => node.id))
    expect(main.edges.every((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target))).toBe(true)
  })

  it('跨类型同数字 id 仍按 entityType 解析，图片均为 PNG data URL', () => {
    const ids = createDemoReferenceIds()
    expect(ids.characters.shen).toBe(1)
    expect(ids.events.letter).toBe(1)
    expect(ids.entries.harbor).toBe(1)
    expect(ids.country).toBe(1)
    const entities = [item('character', 1, '沈砚'), item('event', 1, '雾中收信'), item('world', 1, '港务公所'), item('country', 1, '澜屿联邦')]
    for (const entityType of ['character', 'event', 'world', 'country'] as const) {
      expect(resolveCanvasEntity({ entityType, entityId: 1 }, entities)?.snapshot.label).toBe(entities.find((entry) => entry.ref.entityType === entityType)?.snapshot.label)
    }
    const { main } = createDemoBoards(ids, artwork, 'mock')
    for (const node of main.nodes) {
      if (node.kind === 'entity') expect(node.snapshot.imageUrl).toMatch(/^data:image\/png;base64,/)
    }
  })

  it('写作目标与连续三天进度均为有效数据', () => {
    const progress = createDemoWritingProgress(42, new Date('2026-05-18T12:00:00'))
    const book = progress.books['novel:42']
    expect(book.title).toBe(DEMO_NOVEL_TITLE)
    expect(book.goal).toEqual({ dailyTarget: 800, totalTarget: 36_000, deadline: '2026-06-17' })
    expect(Object.keys(book.days)).toEqual(['2026-05-16', '2026-05-17', '2026-05-18'])
    for (const day of Object.values(book.days)) {
      expect(day.peak).toBeGreaterThan(day.start)
      expect(dayWords(day)).toBeGreaterThan(0)
    }
  })
})
