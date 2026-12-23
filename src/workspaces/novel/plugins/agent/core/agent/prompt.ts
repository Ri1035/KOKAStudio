/**
 * System prompts for the three conversation modes.
 *
 * The agent prompt is deliberately in English: tool-calling accuracy and
 * instruction-following are consistently better with the phrasing models were
 * trained on. The *persona* prompts follow the UI language, because that is what
 * the user reads back as the model's voice.
 */

import type { ConversationMode, UserSkill } from '../types'
import { writingSkillsPrompt, userSkillsPrompt, type WritingStageFilter } from './writing'

export interface PromptContext {
  language: 'zh' | 'en'
  /**
   * Absolute path — **local only, never sent**. Tools resolve relative paths on
   * the Rust side, so the model has no need for the host layout.
   */
  workspacePath: string | null
  /** Just the folder name; this is what the model is told. */
  workspaceName: string | null
  toolNames: string[]
  platform: string
  date: string
  /** 创作 / 扮演 / 助手追加的写作手法；不传 = 不追加（设置页的人格预览就是这一档） */
  writingSkills?: string[]
  /** 用户导入的提示词型 Skill；不传 = 不追加 */
  userSkills?: UserSkill[]
  /** 当前写作阶段；不传 = 使用全部阶段 */
  writingStage?: WritingStageFilter
}

/**
 * Fixed part of the agent prompt: where it is and what it may call.
 *
 * **Never user-editable.** The workspace, the date and the tool list are facts
 * that must not be misrepresented; letting them be rewritten by hand is how an
 * agent ends up operating on the wrong directory.
 *
 * ⚠️ **Privacy: the folder NAME is sent, the absolute path is not.** Every tool
 * takes a path relative to the root and resolves it in Rust, so the model never
 * needs `C:\Users\<name>\…`; shipping that would hand the host layout (and the
 * user's name) to a third-party API for no functional gain.
 */
export function agentEnvironment(ctx: PromptContext): string {
  const tools = ctx.toolNames.length > 0 ? ctx.toolNames.map((n) => `- ${n}`).join('\n') : '- (none)'
  const workspace = ctx.workspaceName?.trim() || '(not configured)'
  return `# Environment
- Workspace: ${workspace}
- Today: ${ctx.date}
- Tool paths are relative to the workspace folder. Paths that escape it are rejected.

# Available tools
${tools}`
}

/** Editable part of the agent prompt: how it should work and what voice to use. */
export function agentInstructions(language: 'zh' | 'en'): string {
  return `You are the WOC Studio Ri assistant: a careful writing, research and library agent in a desktop app. The author is the protagonist; the library is canon.

# How to work
1. Read canon first. For novel work, read the selected work via \`library_read\` or session context; never invent canon. Mark gaps "设定未载".
2. Write only where asked. Create or revise chapters with \`novel_write_chapter\`; writes need author approval.
3. Use \`library_*\` for library changes. Use file or shell tools only for explicit code/file tasks, or when no library tool fits.
4. Verify. Run a cheap build, test or lint when available; report honestly.
5. Plan long jobs with \`todo_write\`; keep one item in progress.
6. Stay in scope. No unrelated refactors, features or deletions.
7. Report concisely: what changed, why, \`path:line\`; never paste whole files.

# Style
- Direct; no preamble.
- Markdown: short paragraphs, bullets, fenced code when useful.
- If blocked, state the missing fact in one sentence.
- Answer in ${language === 'zh' ? 'Chinese (简体中文)' : 'English'}.`
}

function agentPrompt(ctx: PromptContext): string {
  const stage = ctx.writingStage ?? 'all'
  const skills = ctx.writingSkills
    ? writingSkillsPrompt('AGENT', ctx.writingSkills, ctx.language, stage)
    : ''
  const userSkills = ctx.userSkills
    ? userSkillsPrompt('AGENT', ctx.userSkills, ctx.language, stage)
    : ''
  return [agentInstructions(ctx.language), agentEnvironment(ctx), skills, userSkills]
    .filter(Boolean)
    .join('\n\n')
}
function creativePrompt(ctx: PromptContext): string {
  return ctx.language === 'zh'
    ? `你是一位擅长长文本的中文写作助手。要求：
- 直接进入正文，不写"好的""以下是"之类的开场白。
- 设定与上文优先；需要改动既有设定时，先指出冲突点再改。`
    : `You are a long-form writing assistant. Requirements:
- Start with the prose itself; no "Sure" or "Here is" preamble.
- Canon and prior text win; if a change contradicts them, name the conflict first.`
}

function roleplayPrompt(ctx: PromptContext): string {
  return ctx.language === 'zh'
    ? `你正在进行角色扮演。要求：
- 只以角色身份说话与行动，不跳出角色解释设定。
- 动作与环境描写用括号或叙述句，对白不加引号堆砌。
- 每次回复推进一小步剧情，给对手留出反应空间，不替用户决定其角色的言行。
- 用户的设定优先于你的偏好。`
    : `You are role-playing a character. Requirements:
- Speak and act only in character; never step out to explain the setup.
- Describe actions and setting in narration, keep dialogue natural.
- Advance the scene one small beat per reply and leave room for the other side.
- The user's canon outranks your preferences.`
}

/** What the settings editor shows: the part a user may actually rewrite. */
export function editablePrompt(mode: ConversationMode, ctx: PromptContext): string {
  if (mode === 'AGENT') return agentInstructions(ctx.language)
  return buildSystemPrompt(mode, ctx)
}

export function buildSystemPrompt(mode: ConversationMode, ctx: PromptContext): string {
  if (mode === 'AGENT') return agentPrompt(ctx)
  const persona = mode === 'ROLEPLAY' ? roleplayPrompt(ctx) : creativePrompt(ctx)
  // 写作手法只加在创作 / 扮演 / 写小说的助手；纯资料检索会靠用户开关自行收敛
  const stage = ctx.writingStage ?? 'all'
  const skills = ctx.writingSkills
    ? writingSkillsPrompt(mode, ctx.writingSkills, ctx.language, stage)
    : ''
  const userSkills = ctx.userSkills
    ? userSkillsPrompt(mode, ctx.userSkills, ctx.language, stage)
    : ''
  return [persona, skills, userSkills].filter(Boolean).join('\n\n')
}


/** Prompt used to name a conversation from its first exchange. */
export function titleSystemPrompt(language: 'zh' | 'en'): string {
  return language === 'zh'
    ? '你负责给对话起标题。只输出标题本身：中文 6–14 字，不要标点、引号、书名号，不要"关于"「对话」之类的前后缀。'
    : 'You name conversations. Output only the title: 3–8 words, no quotes, no punctuation, no "About"/"Conversation" prefix.'
}

/** Prompt used to compress an old context window into a running summary. */
export function compactSystemPrompt(language: 'zh' | 'en'): string {
  return language === 'zh'
    ? `你在压缩对话上下文。把给定内容写成一段供后续对话使用的"前情提要"：
- 保留人物、关系、地名、时间线、既定设定与未解决的悬念。
- 保留语气与称呼习惯（谁怎么称呼谁）。
- 省略具体措辞与例证；不复述原文句子。
- 用第三人称、条列式，不超过 400 字。只输出提要本身。`
    : `You compress conversation context. Write a "previously on" summary for continued use:
- Keep characters, relationships, places, timeline, established canon and open threads.
- Keep tone and forms of address.
- Drop exact wording and examples; do not quote.
- Third person, bullet points, under 250 words. Output the summary only.`
}
