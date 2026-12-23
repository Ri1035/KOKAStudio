import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import {
  extractNovelRefs,
  formatNovelRefToken,
  splitTextWithNovelRefs
} from '../../src/shared/workspace-link/novelRefParser';
import {
  DEMO_NOVEL_ENTITIES,
  IP_WORKSPACE_STORAGE_KEY,
  joinSubPath,
  useIpWorkspaceStore
} from '../../src/shared/workspace-link/ipWorkspaceStore';
import { useStudioStore } from '../../src/shared/shell/studioStore';
import {
  buildNovelRefOptions,
  buildRefOptions,
  detectActiveRefQuery,
  filterRefOptions
} from '../../src/workspaces/game/utils/refOptions';
import { createStarterProject } from '../../src/workspaces/game/templates/starterTemplates';
import { MarkdownPreview } from '../../src/workspaces/game/components/MarkdownPreview';
import { RefPickerPopover } from '../../src/workspaces/game/components/RefPickerPopover';

describe('novelRefParser (@novel:* 只读跨页引用解析)', () => {
  it('提取多处中文及复合名称的 @novel:* 引用并按首次出现顺序去重', () => {
    const md = '主角 @novel:林深 来到 @novel:纸上港，在 @novel:潮汐之夜 再次与 @novel:林深 汇合，并提及 @novel:司录官·沈砚。';
    expect(extractNovelRefs(md)).toEqual(['林深', '纸上港', '潮汐之夜', '司录官·沈砚']);
  });

  it('严格忽略邮箱形态字符串且不干扰 @FLOW-01 与 @DATA-03:row 游戏节点引用', () => {
    const md = [
      '联系邮箱 a@novel:x、user_1@novel:林深 与 dev.team@novel:纸上港 不应被识别；',
      '游戏节点 @FLOW-01 和表行 @DATA-03:hp 保持原样；',
      '只有合法跨页引用 @novel:星蓝墨水 被提取。'
    ].join('\n');
    expect(extractNovelRefs(md)).toEqual(['星蓝墨水']);
  });

  it('严格忽略行内反引号与围栏代码块（``` 与 ~~~）中的 @novel:* 文本', () => {
    const md = [
      '行内代码示例 `@novel:行内忽略` 与 ``@novel:双反引号忽略`` 都跳过。',
      '```md',
      '围栏内的 @novel:代码块角色 不应提取',
      '```',
      '~~~ts',
      'const ref = "@novel:波浪围栏忽略";',
      '~~~',
      '正文真正引用的是 @novel:潮汐之夜 与 @novel:雾起铸墨码头。'
    ].join('\n');
    expect(extractNovelRefs(md)).toEqual(['潮汐之夜', '雾起铸墨码头']);
  });

  it('在中文标点、括号边界精准截断实体名且允许紧贴中文前缀触发', () => {
    const md = '关于@novel:林深（来自@novel:纸上港），触发「@novel:潮汐之夜」！';
    expect(extractNovelRefs(md)).toEqual(['林深', '纸上港', '潮汐之夜']);
  });

  it('splitTextWithNovelRefs 安全切分普通文本与 novelRef 片段且无损还原原串', () => {
    const raw = '在 `@novel:跳过` 后关联 @novel:林深 与 @FLOW-01，忽略 a@novel:mail，再看 @novel:纸上港。';
    const segments = splitTextWithNovelRefs(raw);

    const refs = segments.filter(s => s.type === 'novelRef');
    expect(refs).toEqual([
      { type: 'novelRef', name: '林深', raw: '@novel:林深' },
      { type: 'novelRef', name: '纸上港', raw: '@novel:纸上港' }
    ]);

    const reconstructed = segments
      .map(s => (s.type === 'text' ? s.text : s.raw))
      .join('');
    expect(reconstructed).toBe(raw);
  });

  it('formatNovelRefToken 规范输出 @novel:<名称> 并处理空白与重复前缀', () => {
    expect(formatNovelRefToken('林深')).toBe('@novel:林深');
    expect(formatNovelRefToken('  纸上港  ')).toBe('@novel:纸上港');
    expect(formatNovelRefToken('@novel:潮汐之夜')).toBe('@novel:潮汐之夜');
    expect(formatNovelRefToken('   ')).toBe('');
  });
});

describe('useIpWorkspaceStore (同 IP 项目包与跨页联动状态管理)', () => {
  beforeEach(() => {
    localStorage.clear();
    useStudioStore.setState({
      activeWorkspace: 'game',
      defaultWorkspace: 'game',
      visitedWorkspaces: { game: true, doc: false, novel: false },
      switcherOpen: false,
      studioSettingsOpen: false
    });
    useIpWorkspaceStore.setState({
      bundle: null,
      novelEntities: [],
      loadingEntities: false,
      pendingDocMount: null,
      lastJumpNotice: null
    });
  });

  it('开启《纸上港》同 IP 示范联动包会加载 6 条示范实体并持久化到 localStorage', () => {
    const bundle = useIpWorkspaceStore.getState().enableDemoIpBundle();
    expect(bundle.projectName).toContain('纸上港');
    expect(bundle.novelDir).toContain('world-novel');
    expect(bundle.gameDir).toContain('game-design');
    expect(bundle.docDir).toContain('docs-review');
    expect(bundle.crossRefEnabled).toBe(true);

    const state = useIpWorkspaceStore.getState();
    expect(state.novelEntities).toHaveLength(6);
    expect(state.novelEntities.map(e => e.name)).toContain('林深');
    expect(state.novelEntities.map(e => e.name)).toContain('纸上港');
    expect(state.novelEntities.map(e => e.name)).toContain('潮汐之夜');

    const persisted = JSON.parse(localStorage.getItem(IP_WORKSPACE_STORAGE_KEY) || 'null');
    expect(persisted?.projectName).toBe(bundle.projectName);
  });

  it('hydrateIpWorkspace 可从 localStorage 完整恢复同 IP 联动包与实体摘要', async () => {
    useIpWorkspaceStore.getState().enableDemoIpBundle();

    // 模拟冷启动内存态重置
    useIpWorkspaceStore.setState({
      bundle: null,
      novelEntities: [],
      loadingEntities: false
    });

    const restored = await useIpWorkspaceStore.getState().hydrateIpWorkspace();
    expect(restored).not.toBeNull();
    expect(restored?.projectName).toContain('纸上港');
    expect(useIpWorkspaceStore.getState().novelEntities).toHaveLength(DEMO_NOVEL_ENTITIES.length);
  });

  it('unbindIpWorkspace 仅解绑回独立目录模式并清理本地持久化状态', async () => {
    useIpWorkspaceStore.getState().enableDemoIpBundle();
    expect(useIpWorkspaceStore.getState().bundle).not.toBeNull();

    await useIpWorkspaceStore.getState().unbindIpWorkspace();
    const state = useIpWorkspaceStore.getState();
    expect(state.bundle).toBeNull();
    expect(state.novelEntities).toEqual([]);
    expect(localStorage.getItem(IP_WORKSPACE_STORAGE_KEY)).toBeNull();
  });

  it('searchNovelEntities 在浏览器态提供中文关键词高召回检索并按相关度排序', async () => {
    useIpWorkspaceStore.getState().enableDemoIpBundle();

    const byName = await useIpWorkspaceStore.getState().searchNovelEntities('林深');
    expect(byName.length).toBeGreaterThan(0);
    expect(byName[0]?.name).toBe('林深');

    const bySummary = await useIpWorkspaceStore.getState().searchNovelEntities('星蓝墨水');
    expect(bySummary.some(h => h.name === '星蓝墨水')).toBe(true);
    expect(bySummary[0]?.name).toBe('星蓝墨水');

    const byKindLabel = await useIpWorkspaceStore.getState().searchNovelEntities('角色');
    expect(byKindLabel.map(h => h.name)).toEqual(expect.arrayContaining(['林深', '沈砚']));

    const byFuzzy = await useIpWorkspaceStore.getState().searchNovelEntities('林深罗盘');
    expect(byFuzzy.some(h => h.name === '林深')).toBe(true);

    const allHits = await useIpWorkspaceStore.getState().searchNovelEntities('');
    expect(allHits).toHaveLength(6);
  });

  it('jumpToNovelWorkspace 自动切换至 novel 工作台并写入跳转提示', () => {
    useIpWorkspaceStore.getState().enableDemoIpBundle();
    expect(useStudioStore.getState().activeWorkspace).toBe('game');

    useIpWorkspaceStore.getState().jumpToNovelWorkspace('林深');
    expect(useStudioStore.getState().activeWorkspace).toBe('novel');
    expect(useStudioStore.getState().visitedWorkspaces.novel).toBe(true);
    expect(useIpWorkspaceStore.getState().lastJumpNotice).toContain('@novel:林深');
  });

  it('mountInDocWorkspace 设置待挂载请求并切换至 doc 工作台，消费后安全清空', () => {
    expect(useStudioStore.getState().activeWorkspace).toBe('game');

    useIpWorkspaceStore
      .getState()
      .mountInDocWorkspace(null, '《纸上港》小说设定初稿示范', '02-世界观设定初稿.md');

    expect(useStudioStore.getState().activeWorkspace).toBe('doc');
    expect(useStudioStore.getState().visitedWorkspaces.doc).toBe(true);
    const pending = useIpWorkspaceStore.getState().pendingDocMount;
    expect(pending?.demoFile).toBe('02-世界观设定初稿.md');
    expect(pending?.label).toBe('《纸上港》小说设定初稿示范');
    expect(typeof pending?.nonce).toBe('number');

    useIpWorkspaceStore.getState().consumePendingDocMount();
    expect(useIpWorkspaceStore.getState().pendingDocMount).toBeNull();
    expect(joinSubPath('C:\\Projects\\IP\\game-design', 'exports')).toBe(
      'C:\\Projects\\IP\\game-design\\exports'
    );
  });
});

describe('游戏构建 @novel:* 候选项、预览胶囊与补全弹窗集成', () => {
  beforeEach(() => {
    localStorage.clear();
    useStudioStore.setState({
      activeWorkspace: 'game',
      visitedWorkspaces: { game: true, doc: false, novel: false }
    });
    useIpWorkspaceStore.getState().enableDemoIpBundle();
  });

  it('buildNovelRefOptions 输出规范结构并与游戏节点选项和平共存检索', () => {
    const novelOpts = buildNovelRefOptions(DEMO_NOVEL_ENTITIES);
    expect(novelOpts).toHaveLength(6);
    expect(novelOpts[0]).toMatchObject({
      token: '@novel:林深',
      label: '林深',
      kind: 'novel_entity',
      detail: DEMO_NOVEL_ENTITIES[0].summary,
      novelEntity: {
        kind: 'character',
        summary: DEMO_NOVEL_ENTITIES[0].summary,
        relPath: 'characters/林深.md'
      }
    });

    const project = createStarterProject('showcase');
    const combined = [...buildRefOptions(project), ...novelOpts];
    expect(filterRefOptions(combined, 'FLOW-01').some(o => o.token === '@FLOW-01')).toBe(true);
    expect(filterRefOptions(combined, '林深').some(o => o.token === '@novel:林深')).toBe(true);
    expect(filterRefOptions(combined, 'novel:潮汐').some(o => o.token === '@novel:潮汐之夜')).toBe(true);
    expect(detectActiveRefQuery('关联 @novel:林深', 12)).toEqual({
      start: 3,
      end: 12,
      query: 'novel:林深'
    });
  });

  it('MarkdownPreview 保留青蓝节点引用同时将 @novel:* 渲染为可点击琥珀只读胶囊', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const onJumpToShortId = vi.fn();
    const root = createRoot(container);

    const md = [
      '联动测试：参见 @FLOW-01 与 @novel:林深，跳过 `@novel:忽略代码` 与 a@novel:mail。',
      '```md',
      '@novel:围栏忽略',
      '```'
    ].join('\n');

    act(() => {
      root.render(
        React.createElement(MarkdownPreview, {
          content: md,
          onJumpToShortId
        })
      );
    });

    const novelChips = container.querySelectorAll<HTMLButtonElement>('[data-novel-ref]');
    expect(novelChips).toHaveLength(1);
    const chip = novelChips[0]!;
    expect(chip.getAttribute('data-novel-ref')).toBe('林深');
    expect(chip.textContent).toContain('@novel:林深');
    expect(chip.getAttribute('title')).toContain('角色');
    expect(chip.getAttribute('title')).toContain('潮汐罗盘');

    // 点击琥珀胶囊跳转至小说创作工作台
    act(() => {
      chip.click();
    });
    expect(useStudioStore.getState().activeWorkspace).toBe('novel');

    // 原有游戏节点青蓝引用按钮点击仍触发 onJumpToShortId
    const gameBtn = Array.from(container.querySelectorAll('button')).find(
      b => b.textContent === '@FLOW-01'
    );
    expect(gameBtn).toBeDefined();
    act(() => {
      gameBtn!.click();
    });
    expect(onJumpToShortId).toHaveBeenCalledWith('FLOW-01');

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('RefPickerPopover 自动合并小说只读实体并带「小说只读」标签，点击输出 @novel:<名称>', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const onSelect = vi.fn();
    const root = createRoot(container);

    act(() => {
      root.render(
        React.createElement(RefPickerPopover, {
          options: [
            {
              token: '@FLOW-01',
              label: 'FLOW-01 · 开场流程',
              meta: '主画布',
              color: '#6366f1',
              kind: 'node'
            }
          ],
          query: '',
          activeIndex: 0,
          onChangeActiveIndex: () => {},
          onSelect,
          onClose: () => {}
        })
      );
    });

    expect(container.textContent).toContain('小说只读');
    expect(container.textContent).toContain('@novel:纸上港');

    const novelOptionBtn = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[data-ref-option-kind="novel_entity"]')
    ).find(btn => btn.textContent?.includes('@novel:纸上港'));
    expect(novelOptionBtn).toBeDefined();

    act(() => {
      novelOptionBtn!.click();
    });
    expect(onSelect).toHaveBeenCalledWith('@novel:纸上港');

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
