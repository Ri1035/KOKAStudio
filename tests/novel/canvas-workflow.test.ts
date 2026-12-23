import { describe, expect, it } from 'vitest'
import { defaultWorkflow, nextStage, prevStage, WORKFLOW_STAGES } from '@/features/canvas-index/writing-workflow'
import { createEmptyBoard, deserializeCanvasNodes, serializeCanvasNodes } from '@/features/canvas-index/board-model'
import type { CanvasIndexNode } from '@/features/canvas-index/types'

describe('workflow stages', () => {
  it('六阶段顺序推进与回退', () => {
    expect(WORKFLOW_STAGES.map((s) => s.value)).toEqual([
      'blueprint', 'context', 'draft', 'review', 'revise', 'final',
    ])
    expect(nextStage('blueprint')).toBe('context')
    expect(nextStage('final')).toBeNull()
    expect(prevStage('blueprint')).toBeNull()
    expect(prevStage('review')).toBe('draft')
  })

  it('默认工作流从蓝图开始', () => {
    const wf = defaultWorkflow()
    expect(wf.stage).toBe('blueprint')
    expect(wf.blueprint.goal).toBe('')
  })
})

describe('chapter workflow persistence', () => {
  it('workflow 随章节卡往返', () => {
    const wf = defaultWorkflow()
    wf.stage = 'review'
    wf.blueprint.goal = '主角觉醒'
    wf.notes.review = '节奏偏慢'
    const nodes: CanvasIndexNode[] = [
      { id: 'c1', type: 'canvasChapter', position: { x: 0, y: 0 }, data: { entryId: 1, title: '第一章', workflow: wf } },
    ]
    const board = createEmptyBoard('t', 'mock')
    board.nodes = serializeCanvasNodes(nodes)
    const restored = deserializeCanvasNodes(board.nodes, {
      openEntity: () => {}, updateNote: () => {}, removeNode: () => {},
    })
    const first = restored[0]
    expect(first.type).toBe('canvasChapter')
    if (first.type === 'canvasChapter') {
      expect(first.data.workflow?.stage).toBe('review')
      expect(first.data.workflow?.blueprint.goal).toBe('主角觉醒')
      expect(first.data.workflow?.notes.review).toBe('节奏偏慢')
    }
  })
})