'use client'

import { INPUT_BOX, PANEL_SOLID, ROUND_CONTROL } from '@/lib/ui-tokens'
import { cn } from '@/lib/utils'
import {
  WORKFLOW_STAGES,
  defaultWorkflow,
  type ChapterWorkflow,
  type WorkflowStage,
} from '../writing-workflow'

interface Props {
  title: string
  workflow?: ChapterWorkflow
  contextLabels: string[]
  onWorkflow: (wf: ChapterWorkflow) => void
  onOpenChapter: () => void
  onClose: () => void
}

/** 章节写作工作流：蓝图→上下文→初稿→审稿→修订→定稿。 */
export function CanvasWorkflowPanel({ title, workflow, contextLabels, onWorkflow, onOpenChapter, onClose }: Props) {
  const wf = workflow ?? defaultWorkflow()
  const setStage = (stage: WorkflowStage) => onWorkflow({ ...wf, stage })
  const setBlueprint = (key: keyof ChapterWorkflow['blueprint'], value: string) =>
    onWorkflow({ ...wf, blueprint: { ...wf.blueprint, [key]: value } })
  const setNote = (value: string) => onWorkflow({ ...wf, notes: { ...wf.notes, [wf.stage]: value } })

  return (
    <div className={`absolute right-3 top-14 z-20 flex max-h-[75%] w-80 flex-col gap-2 overflow-y-auto p-2 ${PANEL_SOLID}`}>
      <div className="flex items-center justify-between border-b border-line pb-1.5">
        <span className="truncate text-ui font-medium text-ink">{title} · 工作流</span>
        <button type="button" className={`${ROUND_CONTROL} h-7 border border-line px-2 text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]`} onClick={onClose}>
          完成
        </button>
      </div>

      <div className="flex flex-wrap gap-1">
        {WORKFLOW_STAGES.map((s) => (
          <button
            key={s.value}
            type="button"
            className={`${ROUND_CONTROL} h-7 border px-2 text-micro transition-colors ${
              wf.stage === s.value ? 'border-ink bg-paper-card text-ink' : 'border-line text-ink-muted'
            }`}
            onClick={() => setStage(s.value)}
          >
            {s.label}
          </button>
        ))}
      </div>

      {wf.stage === 'blueprint' ? (
        <div className="flex flex-col gap-1">
          <input className={INPUT_BOX} placeholder="章节目标" value={wf.blueprint.goal} onChange={(e) => setBlueprint('goal', e.target.value)} />
          <textarea className={cn(INPUT_BOX, 'h-20 resize-none py-1.5')} placeholder="节拍（每行一个）" value={wf.blueprint.beats} onChange={(e) => setBlueprint('beats', e.target.value)} />
          <input className={INPUT_BOX} placeholder="视角" value={wf.blueprint.pov} onChange={(e) => setBlueprint('pov', e.target.value)} />
          <input className={INPUT_BOX} placeholder="伏笔" value={wf.blueprint.foreshadow} onChange={(e) => setBlueprint('foreshadow', e.target.value)} />
        </div>
      ) : null}

      {wf.stage === 'context' ? (
        <div className="flex flex-col gap-1">
          <span className="text-micro text-ink-faint">画布上的上下文（实体卡）</span>
          {contextLabels.length === 0 ? (
            <span className="text-caption text-ink-faint">先在画布添加相关实体卡</span>
          ) : (
            contextLabels.map((label, index) => (
              <span key={`${label}-${index}`} className="rounded-item bg-paper-card px-1 text-caption text-ink">{label}</span>
            ))
          )}
        </div>
      ) : null}

      <textarea
        className={cn(INPUT_BOX, 'h-24 resize-none py-1.5')}
        placeholder={`${WORKFLOW_STAGES.find((s) => s.value === wf.stage)?.label ?? ''}笔记`}
        value={wf.notes[wf.stage] ?? ''}
        onChange={(e) => setNote(e.target.value)}
      />

      <button type="button" className={`${ROUND_CONTROL} h-8 w-full border border-line px-2 text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]`} onClick={onOpenChapter}>
        打开章节写回
      </button>
    </div>
  )
}