/**
 * 软件身份与玩法的唯一文案源。
 *
 * 关于页和测试共用这一份，避免“软件里讲一套、README 讲一套”。
 * 这不是营销页：只写用户第一次打开时需要知道的三件事——主角、怎么玩、AI 从哪里进。
 */

export interface ProductPlayStep {
  title: string
  body: string
}

export interface ProductAiEntry {
  title: string
  body: string
}

export const PRODUCT_IDENTITY = {
  tagline: '你写故事，WOC 记住世界。',
  protagonist: '你',
  protagonistLine:
    '主角不是某张角色卡，而是你。你写下的每个角色、每条世界线，都在同一个故事世界里行动。',
  intro:
    '本地优先的轻小说与世界观创作工作台。把世界、角色、事件、时间、关系和正文放在同一个可连线的空间，而不是散在几个软件里。',
  playSteps: [
    {
      title: '造世界',
      body: '先建角色、国家、设定卡；它们会成为后面所有连线的落点。',
    },
    {
      title: '连关系',
      body: '画布、引用中心、关系图把人物、事件、章节连成同一张网。',
    },
    {
      title: '排时间',
      body: '时间线六档视图，世界线与事件按作品自己的时间跨度展开。',
    },
    {
      title: '写故事',
      body: '章节、大纲、写作进度、版本历史都在正文旁边，不用切软件。',
    },
    {
      title: '导出',
      body: 'PDF、Word、Markdown、PNG 共用同一套版式与内容。',
    },
  ] satisfies readonly ProductPlayStep[],
  aiEntries: [
    {
      title: '工具 › 助手',
      body: '配置自己的模型端点后，和设定库对话、读条目、改条目；密钥只在本机。',
    },
    {
      title: '设置 › Agent',
      body: '外部 Agent 通过本机 HTTP / MCP 接入，适合整库分析、批量整理和长任务。',
    },
  ] satisfies readonly ProductAiEntry[],
} as const

export const PRODUCT_PLAY_STEPS = PRODUCT_IDENTITY.playSteps
export const PRODUCT_AI_ENTRIES = PRODUCT_IDENTITY.aiEntries