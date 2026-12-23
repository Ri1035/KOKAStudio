export type WorkflowStage = 'blueprint' | 'context' | 'draft' | 'review' | 'revise' | 'final'

export const WORKFLOW_STAGES: { value: WorkflowStage; label: string }[] = [
  { value: 'blueprint', label: '蓝图' },
  { value: 'context', label: '上下文' },
  { value: 'draft', label: '初稿' },
  { value: 'review', label: '审稿' },
  { value: 'revise', label: '修订' },
  { value: 'final', label: '定稿' },
]

export interface ChapterBlueprint {
  goal: string
  beats: string
  pov: string
  foreshadow: string
}

export interface ChapterWorkflow {
  stage: WorkflowStage
  blueprint: ChapterBlueprint
  notes: Partial<Record<WorkflowStage, string>>
}

export function defaultWorkflow(): ChapterWorkflow {
  return {
    stage: 'blueprint',
    blueprint: { goal: '', beats: '', pov: '', foreshadow: '' },
    notes: {},
  }
}

export function nextStage(stage: WorkflowStage): WorkflowStage | null {
  const i = WORKFLOW_STAGES.findIndex((s) => s.value === stage)
  return i >= 0 && i < WORKFLOW_STAGES.length - 1 ? WORKFLOW_STAGES[i + 1].value : null
}

export function prevStage(stage: WorkflowStage): WorkflowStage | null {
  const i = WORKFLOW_STAGES.findIndex((s) => s.value === stage)
  return i > 0 ? WORKFLOW_STAGES[i - 1].value : null
}