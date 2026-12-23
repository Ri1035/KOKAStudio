import { describe, expect, it } from 'vitest'
import { buildSystemPrompt } from '@/plugins/agent/core/agent/prompt'
import {
  DEFAULT_WRITING_SKILLS,
  WRITING_SKILLS,
  writingSkillsPrompt,
} from '@/plugins/agent/core/agent/writing'

const base = {
  language: 'zh' as const,
  date: '2026-12-03',
  workspaceName: '测试库',
  workspacePath: 'C:\\测试库',
  platform: 'win32' as const,
  toolNames: ['novel_write_chapter', 'library_read'],
  writingSkills: DEFAULT_WRITING_SKILLS,
  userSkills: [],
}

describe('agent writing mode', () => {
  it('AGENT 注入全部写作手法，包括一致性检查', () => {
    const prompt = writingSkillsPrompt('AGENT', DEFAULT_WRITING_SKILLS, 'zh')
    for (const skill of WRITING_SKILLS) {
      expect(prompt).toContain(skill.label.zh)
    }
  })

  it('按写作阶段收窄内置手法', () => {
    const draft = writingSkillsPrompt('AGENT', DEFAULT_WRITING_SKILLS, 'zh', 'draft')
    expect(draft).toContain('场景推进')
    expect(draft).toContain('对白')
    expect(draft).not.toContain('节奏与视角')
    expect(draft).not.toContain('一致性检查')

    const review = writingSkillsPrompt('AGENT', DEFAULT_WRITING_SKILLS, 'zh', 'review')
    expect(review).toContain('节奏与视角')
    expect(review).toContain('一致性检查')
    expect(review).not.toContain('对白')
  })

  it('AGENT 人格是写作助手而不是 coding agent', () => {
    const prompt = buildSystemPrompt('AGENT', base)
    expect(prompt).toContain('WOC Studio Ri assistant')
    expect(prompt).toContain('novel_write_chapter')
    expect(prompt).not.toContain('Simple Agent, a careful coding agent')
  })

  it('AGENT 系统提示词跟随写作阶段', () => {
    const prompt = buildSystemPrompt('AGENT', { ...base, writingStage: 'review' })
    expect(prompt).toContain('节奏与视角')
    expect(prompt).not.toContain('对白')
  })

  it('AGENT 也带用户 Skill', () => {
    const prompt = buildSystemPrompt('AGENT', {
      ...base,
      userSkills: [
        {
          id: 'skill-1',
          name: '短句',
          description: '',
          language: 'zh',
          stages: ['draft'],
          prompt: '句子不超过二十字。',
          enabled: true,
          createdAt: 0,
          updatedAt: 0,
        },
      ],
    })
    expect(prompt).toContain('短句')
    expect(prompt).toContain('句子不超过二十字。')
  })
})