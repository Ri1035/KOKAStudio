import { beforeEach, describe, expect, it } from 'vitest';
import { STUDIO_VERSION } from '../../src/shared/constants';
import {
  DEFAULT_STUDIO_AI_SETTINGS,
  LEGACY_GAME_AI_SETTINGS_KEY,
  STUDIO_AI_PRESETS,
  STUDIO_AI_SETTINGS_STORAGE_KEY,
  loadLocalStudioAiSettings,
  normalizeStudioAiSettings,
  useStudioAiStore,
  type AgentGatewayInfo
} from '../../src/shared/ai/studioAiStore';
import {
  buildUnifiedAgentPrompt,
  normalizeAiEndpoint
} from '../../src/shared/ai/studioAiClient';
import {
  DOC_REVIEW_PRESETS,
  buildDocReviewMessages,
  parseAiReviewSuggestions
} from '../../src/shared/ai/docAiReview';
import { loadAiSettings, saveAiSettings } from '../../src/workspaces/game/services/aiClient';
import { insertNoteBlock } from '../../src/workspaces/doc/core/blockEdit';
import { parsePreviewNotes } from '../../src/workspaces/doc/core/notes';

describe('统一 AI 配置 Store 与双向同步', () => {
  beforeEach(() => {
    localStorage.clear();
    useStudioAiStore.setState({
      settings: { ...DEFAULT_STUDIO_AI_SETTINGS },
      hydrated: false,
      gatewayInfo: null
    });
  });

  it('内置 4 档服务商预设完整且默认不预填未安装模型', () => {
    expect(STUDIO_AI_PRESETS.map(p => p.id)).toEqual([
      'ollama',
      'lm_studio',
      'deepseek',
      'openai'
    ]);
    expect(DEFAULT_STUDIO_AI_SETTINGS.model).toBe('');
    expect(DEFAULT_STUDIO_AI_SETTINGS.baseUrl).toBe('http://localhost:11434/v1');
  });

  it('updateAndSyncSettings 规范化配置并双写主 key 与旧 game_canvas key', async () => {
    const saved = await useStudioAiStore.getState().updateAndSyncSettings({
      presetId: 'deepseek',
      baseUrl: '  https://api.deepseek.com/v1  ',
      apiKey: '  sk-test-123  ',
      model: '  deepseek-chat  ',
      temperature: 3.5
    });

    expect(saved).toEqual({
      presetId: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-test-123',
      model: 'deepseek-chat',
      temperature: 2
    });
    expect(useStudioAiStore.getState().settings).toEqual(saved);

    const primaryRaw = localStorage.getItem(STUDIO_AI_SETTINGS_STORAGE_KEY);
    const legacyRaw = localStorage.getItem(LEGACY_GAME_AI_SETTINGS_KEY);
    expect(primaryRaw).toBeTruthy();
    expect(legacyRaw).toBe(primaryRaw);
    expect(JSON.parse(primaryRaw!).model).toBe('deepseek-chat');
  });

  it('主 key 缺失时自动向后兼容读取旧 game_canvas_ai_settings_v1 配置', async () => {
    localStorage.setItem(
      LEGACY_GAME_AI_SETTINGS_KEY,
      JSON.stringify({
        presetId: 'openai',
        baseUrl: 'https://api.example.com/v1',
        apiKey: 'sk-legacy',
        model: 'gpt-4o-mini',
        temperature: 0.7
      })
    );

    const local = loadLocalStudioAiSettings();
    expect(local.model).toBe('gpt-4o-mini');
    expect(local.apiKey).toBe('sk-legacy');

    const hydrated = await useStudioAiStore.getState().hydrateAiAndGateway();
    expect(hydrated.model).toBe('gpt-4o-mini');
    expect(useStudioAiStore.getState().hydrated).toBe(true);
  });

  it('游戏构建 aiClient 与全局 useStudioAiStore 实时双向同步', async () => {
    await saveAiSettings({
      presetId: 'lm_studio',
      baseUrl: 'http://localhost:1234/v1',
      apiKey: '',
      model: 'qwen2.5-coder-14b',
      temperature: 0.2
    });
    expect(useStudioAiStore.getState().settings.model).toBe('qwen2.5-coder-14b');

    await useStudioAiStore.getState().updateAndSyncSettings({
      presetId: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-global',
      model: 'deepseek-reasoner',
      temperature: 0.5
    });

    const gameLoaded = await loadAiSettings();
    expect(gameLoaded.model).toBe('deepseek-reasoner');
    expect(gameLoaded.apiKey).toBe('sk-global');
  });

  it('normalizeStudioAiSettings 过滤畸形值并正确钳位温度区间', () => {
    const cleaned = normalizeStudioAiSettings({
      presetId: '   ',
      baseUrl: '',
      temperature: -1.5,
      model: '  llama3.2  '
    });
    expect(cleaned.presetId).toBe(DEFAULT_STUDIO_AI_SETTINGS.presetId);
    expect(cleaned.baseUrl).toBe(DEFAULT_STUDIO_AI_SETTINGS.baseUrl);
    expect(cleaned.temperature).toBe(0);
    expect(cleaned.model).toBe('llama3.2');
  });

  it('网关写入权限与激活工作台同步正确更新本地镜像状态', async () => {
    useStudioAiStore.setState({
      gatewayInfo: {
        running: true,
        port: 24567,
        baseUrl: 'http://127.0.0.1:24567',
        discoveryPath: 'C:/cfg/studio-agent.json',
        activeWorkspace: 'game',
        gameDir: 'C:/proj/game',
        docDir: 'C:/proj/doc',
        novelDir: null,
        novelAgentPort: null,
        writesEnabled: false
      }
    });

    const afterWrite = await useStudioAiStore.getState().setGatewayWritesEnabled(true);
    expect(afterWrite?.writesEnabled).toBe(true);

    const afterWs = await useStudioAiStore.getState().syncActiveWorkspaceToGateway('doc');
    expect(afterWs?.activeWorkspace).toBe('doc');
    expect(useStudioAiStore.getState().gatewayInfo?.activeWorkspace).toBe('doc');
  });
});

describe('外部 Agent 统一协议提示词与端点规范化', () => {
  it('normalizeAiEndpoint 去除多余斜杠并拦截非法协议', () => {
    expect(normalizeAiEndpoint('http://localhost:11434/v1///', '/models')).toBe(
      'http://localhost:11434/v1/models'
    );
    expect(() => normalizeAiEndpoint('ftp://invalid/v1', 'models')).toThrow();
  });

  it('buildUnifiedAgentPrompt 包含完整发现路径、绑定目录与三合一全部端点', () => {
    const info: AgentGatewayInfo = {
      running: true,
      port: 39188,
      baseUrl: 'http://127.0.0.1:39188',
      discoveryPath: 'C:/Users/demo/AppData/Roaming/KOKAStudio/studio-agent.json',
      activeWorkspace: 'doc',
      gameDir: 'D:/Work/MyGame',
      docDir: 'D:/Work/Specs',
      novelDir: 'D:/Work/NovelVault',
      novelAgentPort: 45123,
      writesEnabled: true
    };

    const prompt = buildUnifiedAgentPrompt(info);
    expect(prompt).toContain(STUDIO_VERSION);
    expect(prompt).toContain('http://127.0.0.1:39188');
    expect(prompt).toContain('39188');
    expect(prompt).toContain('studio-agent.json');
    expect(prompt).toContain('D:/Work/MyGame');
    expect(prompt).toContain('D:/Work/Specs');
    expect(prompt).toContain('D:/Work/NovelVault');
    expect(prompt).toContain('45123');
    expect(prompt).toContain('GET http://127.0.0.1:39188/api/v1/status');
    expect(prompt).toContain('GET http://127.0.0.1:39188/api/v1/doc/tree');
    expect(prompt).toContain('GET http://127.0.0.1:39188/api/v1/doc/file?path=<relPath>');
    expect(prompt).toContain('POST http://127.0.0.1:39188/api/v1/doc/append-note');
    expect(prompt).toContain('POST http://127.0.0.1:39188/api/v1/doc/annotate');
    expect(prompt).toContain('GET http://127.0.0.1:39188/api/v1/game/state');
    expect(prompt).toContain('POST http://127.0.0.1:39188/api/v1/game/patch');
    expect(prompt).toContain('GET http://127.0.0.1:39188/api/v1/novel/status');
  });

  it('buildUnifiedAgentPrompt 在网关未运行时输出占位提示与只读说明', () => {
    const prompt = buildUnifiedAgentPrompt(null);
    expect(prompt).toContain('http://127.0.0.1:<port>');
    expect(prompt).toContain('studio-agent.json');
    expect(prompt).toContain('只读模式');
    expect(prompt).toContain('/api/v1/status');
  });
});

describe('文档审稿提示词构造与高容错建议解析器', () => {
  it('buildDocReviewMessages 包含文档标题、审稿焦点指令与正文，并对超长文本截断', () => {
    expect(DOC_REVIEW_PRESETS).toHaveLength(4);
    const msgs = buildDocReviewMessages('战斗数值设计稿', '# 伤害公式\n基础伤害 = 攻击力 - 防御力', '重点检查边界溢出');
    expect(msgs).toHaveLength(2);
    expect(msgs[0].role).toBe('system');
    expect(msgs[0].content).toContain('"question"');
    expect(msgs[1].role).toBe('user');
    expect(msgs[1].content).toContain('战斗数值设计稿');
    expect(msgs[1].content).toContain('重点检查边界溢出');
    expect(msgs[1].content).toContain('基础伤害 = 攻击力 - 防御力');

    const hugeDoc = '甲'.repeat(30000);
    const truncatedMsgs = buildDocReviewMessages('超长文档', hugeDoc, '全面审校');
    expect(truncatedMsgs[1].content).toContain('已截断尾部内容');
  });

  it('parseAiReviewSuggestions 解析 ```json 代码围栏中的审稿建议数组', () => {
    const raw = [
      '整体结构清晰，但有两处需要核对：',
      '',
      '```json',
      '[',
      '  {',
      '    "kind": "question",',
      '    "quote": "基础伤害 = 攻击力 - 防御力",',
      '    "text": "防御力高于攻击力时是否会出现负数伤害或治疗效果？建议明确最低保底值。"',
      '  },',
      '  {',
      '    "kind": "tip",',
      '    "text": "建议在文末增加一组典型等级段伤害对照表。"',
      '  }',
      ']',
      '```',
      '',
      '以上供参考。'
    ].join('\n');

    const list = parseAiReviewSuggestions(raw);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      kind: 'question',
      quote: '基础伤害 = 攻击力 - 防御力',
      text: '防御力高于攻击力时是否会出现负数伤害或治疗效果？建议明确最低保底值。'
    });
    expect(list[1]).toMatchObject({
      kind: 'tip',
      text: '建议在文末增加一组典型等级段伤害对照表。'
    });
    expect(list[1].quote).toBeUndefined();
  });

  it('parseAiReviewSuggestions 解析裸 JSON 数组并过滤非法类型、空条目与重复项', () => {
    const raw = `
审稿建议如下：
[
  { "kind": "disagreement", "quote": "所有角色共享同一冷却池", "text": "Agent: 这与第 2 章独立技能 CD 设定冲突" },
  { "kind": "disagreement", "quote": "所有角色共享同一冷却池", "text": "这与第 2 章独立技能 CD 设定冲突" },
  { "kind": "invalid_type", "text": "应被过滤的非法类型" },
  { "kind": "answer", "text": "非审稿建议类型也应过滤" },
  { "kind": "question", "text": "   " },
  { "kind": "ANNOTATION", "quote": "暴击倍率固定 2.0", "text": "建议补充暴击上限说明" }
]
`;

    const list = parseAiReviewSuggestions(raw);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      kind: 'disagreement',
      quote: '所有角色共享同一冷却池',
      text: '这与第 2 章独立技能 CD 设定冲突'
    });
    expect(list[1]).toMatchObject({
      kind: 'annotation',
      quote: '暴击倍率固定 2.0',
      text: '建议补充暴击上限说明'
    });
  });

  it('parseAiReviewSuggestions 回退解析标准 Markdown 引用批注块', () => {
    const raw = [
      '以下是直接批注：',
      '',
      '> ❓ Agent: 这里的超时期限是 5 秒还是 15 秒？',
      '> 原文：网络请求超时后立即重试',
      '',
      '> ⁉️ 与前文提到的单线程约束存在分歧',
      '> 原文：支持任意并发写入磁盘',
      '',
      '> [!TIP]',
      '> 建议将术语表前置到第一章。',
      '',
      '> 💬 局部用词建议改为「幂等写入」'
    ].join('\n');

    const list = parseAiReviewSuggestions(raw);
    expect(list).toHaveLength(4);
    expect(list.map(x => x.kind)).toEqual(['question', 'disagreement', 'tip', 'annotation']);
    expect(list[0].quote).toBe('网络请求超时后立即重试');
    expect(list[0].text).toBe('这里的超时期限是 5 秒还是 15 秒？');
    expect(list[1].quote).toBe('支持任意并发写入磁盘');
    expect(list[2].text).toBe('建议将术语表前置到第一章。');
    expect(list[3].text).toBe('局部用词建议改为「幂等写入」');
  });

  it('parseAiReviewSuggestions 面对空文本与畸形截断 JSON 容错返回空数组', () => {
    expect(parseAiReviewSuggestions('')).toEqual([]);
    expect(parseAiReviewSuggestions('   \n\t  ')).toEqual([]);
    expect(parseAiReviewSuggestions('```json\n[{"kind":"question","text": "未闭合')).toEqual([]);
    expect(parseAiReviewSuggestions('这是一段没有任何结构化标记的普通纯文本回复。')).toEqual([]);
  });

  it('审稿建议经 insertNoteBlock 写入正文后可被 parsePreviewNotes 完整识别与定位', () => {
    const baseDoc = '# 协议规范\n\n网络请求超时后立即重试。\n';
    const parsed = parseAiReviewSuggestions(
      '[{"kind":"question","quote":"网络请求超时后立即重试","text":"请补充最大重试次数与退避策略。"}]'
    );
    expect(parsed).toHaveLength(1);

    const editRes = insertNoteBlock(baseDoc, {
      kind: parsed[0].kind,
      text: parsed[0].text,
      quote: parsed[0].quote,
      author: 'Agent'
    });
    expect('markdown' in editRes && typeof editRes.markdown === 'string').toBe(true);

    const notes = parsePreviewNotes(editRes.markdown!);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({
      kind: 'question',
      author: 'Agent',
      quote: '网络请求超时后立即重试',
      text: '请补充最大重试次数与退避策略。'
    });
  });
});
