import { describe, expect, it } from 'vitest'
import {
  parseSkillMarkdown,
  userSkillsPrompt,
  USER_SKILL_PROMPT_LIMIT,
  USER_SKILLS_TOTAL_LIMIT,
} from '@/plugins/agent/core/agent/writing'
import type { UserSkill } from '@/plugins/agent/core/types'

function skill(overrides: Partial<UserSkill> = {}): UserSkill {
  return {
    id: 'skill-1',
    name: '测试 Skill',
    description: '',
    language: 'zh',
    stages: ['draft'],
    prompt: '少用总结腔。',
    enabled: true,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  }
}

describe('parseSkillMarkdown', () => {
  it('解析 frontmatter 和正文', () => {
    const raw = '---\nname: 去 AI 味\ndescription: 减少总结腔\nlanguage: zh\nstages: [draft, revise]\n---\n少用总结腔。'
    const result = parseSkillMarkdown(raw, 'fallback')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.name).toBe('去 AI 味')
    expect(result.value.description).toBe('减少总结腔')
    expect(result.value.stages).toEqual(['draft', 'revise'])
    expect(result.value.prompt).toBe('少用总结腔。')
  })

  it('没有 frontmatter 时用文件名兜底', () => {
    const result = parseSkillMarkdown('只写正文。', '文件名')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.name).toBe('文件名')
    expect(result.value.stages).toEqual([])
  })

  it('空正文拒绝导入', () => {
    const result = parseSkillMarkdown('---\nname: 空\n---\n', '空')
    expect(result.ok).toBe(false)
  })

  it('超长正文拒绝导入', () => {
    const result = parseSkillMarkdown('a'.repeat(USER_SKILL_PROMPT_LIMIT + 1), '长')
    expect(result.ok).toBe(false)
  })
})

describe('userSkillsPrompt', () => {
  it('AGENT 模式也注入用户 Skill', () => {
    const prompt = userSkillsPrompt('AGENT', [skill()], 'zh')
    expect(prompt).toContain('测试 Skill')
    expect(prompt).toContain('少用总结腔。')
  })

  it('创作模式注入启用 Skill', () => {
    const prompt = userSkillsPrompt('CREATIVE', [skill()], 'zh')
    expect(prompt).toContain('测试 Skill')
    expect(prompt).toContain('少用总结腔。')
  })

  it('停用 Skill 不注入', () => {
    expect(userSkillsPrompt('CREATIVE', [skill({ enabled: false })], 'zh')).toBe('')
  })

  it('按阶段过滤用户 Skill；全部阶段保留旧行为', () => {
    expect(userSkillsPrompt('CREATIVE', [skill()], 'zh', 'review')).toBe('')
    expect(userSkillsPrompt('CREATIVE', [skill()], 'zh', 'draft')).toContain('测试 Skill')
    expect(userSkillsPrompt('CREATIVE', [skill()], 'zh', 'all')).toContain('测试 Skill')
    expect(
      userSkillsPrompt('CREATIVE', [skill({ stages: ['review'] })], 'zh', 'review'),
    ).toContain('测试 Skill')
  })

  it('没有阶段信息的旧 Skill 不被阶段过滤误伤', () => {
    expect(userSkillsPrompt('CREATIVE', [skill({ stages: [] })], 'zh', 'review')).toContain(
      '测试 Skill',
    )
  })

  it('总长度超过预算时停止追加', () => {
    const long = 'a'.repeat(USER_SKILLS_TOTAL_LIMIT)
    const prompt = userSkillsPrompt('CREATIVE', [skill({ prompt: long }), skill({ id: '2', name: '第二个' })], 'zh')
    expect(prompt).toContain('测试 Skill')
    expect(prompt).not.toContain('第二个')
  })
})