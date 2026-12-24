import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  STUDIO_VERSION,
  WORKSPACE_ENGINE_VERSIONS,
  WORKSPACE_SETTINGS_TITLES
} from '@studio/shared/constants';
import { WORKSPACE_GUIDES } from '@studio/shared/guides/workspaceGuides';
import { useStudioStore } from '@studio/shared/shell/studioStore';
import { StudioSettingsModal } from '@studio/shared/shell/StudioSettingsModal';
import { WorkspaceErrorBoundary } from '@studio/shared/shell/WorkspaceErrorBoundary';
import {
  buildDocDraftKey,
  clearAllDocCrashDrafts,
  clearDocCrashDraft,
  getDocCrashDraft,
  listDocCrashDrafts,
  saveDocCrashDraft
} from '../../src/workspaces/doc/core/docCrashRecovery';

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function mount(element: React.ReactElement): void {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(element);
  });
}

function unmount(): void {
  if (root) {
    act(() => {
      root?.unmount();
    });
    root = null;
  }
  if (container) {
    container.remove();
    container = null;
  }
}

describe('KOKAStudio v1.9 双层设置、存储路径、崩溃保护与侧栏回归', () => {
  beforeEach(() => {
    clearAllDocCrashDrafts();
    useStudioStore.setState({
      activeWorkspace: 'game',
      ipLinkFeatureEnabled: false,
      storageRootDir: undefined,
      gameStorageDir: undefined,
      docStorageDir: undefined,
      novelStorageDir: undefined
    });
  });

  afterEach(() => {
    unmount();
    clearAllDocCrashDrafts();
    vi.restoreAllMocks();
  });

  it('跨工作台联动默认暂缓，存储路径支持自定义与恢复默认', async () => {
    expect(useStudioStore.getState().ipLinkFeatureEnabled).toBe(false);

    const customRoot = await useStudioStore.getState().setStorageDirOverride('root', 'D:\\MyKokaData');
    expect(customRoot.isCustomRoot).toBe(true);
    expect(customRoot.storageRootDir).toBe('D:\\MyKokaData');
    expect(customRoot.gameDir).toBe('D:\\MyKokaData\\游戏构建');
    expect(customRoot.docDir).toBe('D:\\MyKokaData\\文档批注');
    expect(customRoot.novelDir).toBe('D:\\MyKokaData\\小说创作');

    const customDoc = await useStudioStore.getState().setStorageDirOverride('doc', 'E:\\ReviewDocs');
    expect(customDoc.isCustomDoc).toBe(true);
    expect(customDoc.docDir).toBe('E:\\ReviewDocs');

    const restored = await useStudioStore.getState().setStorageDirOverride('root', undefined);
    expect(restored.isCustomRoot).toBe(false);
    expect(restored.isCustomDoc).toBe(true);
  });

  it('文档批注崩溃恢复草稿可精准按目录与相对路径保存、检索与清理', () => {
    const keyA = buildDocDraftKey('C:\\Docs\\Note\\', 'sub\\demo.md');
    const keyB = buildDocDraftKey('c:/docs/note', 'sub/demo.md');
    expect(keyA).toBe(keyB);

    saveDocCrashDraft('C:\\Docs\\Note', 'sub/demo.md', '# 崩溃前草稿内容', 1700000000000);
    const loaded = getDocCrashDraft('C:/Docs/Note/', 'sub\\demo.md');
    expect(loaded).not.toBeNull();
    expect(loaded?.content).toBe('# 崩溃前草稿内容');
    expect(listDocCrashDrafts().length).toBe(1);

    clearDocCrashDraft('C:\\Docs\\Note', 'sub/demo.md');
    expect(getDocCrashDraft('C:\\Docs\\Note', 'sub/demo.md')).toBeNull();
    expect(listDocCrashDrafts().length).toBe(0);
  });

  it('WorkspaceErrorBoundary 隔离单工作台渲染崩溃并提供版本号与切换自救入口', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    function BrokenChild(): React.ReactElement {
      throw new Error('模拟画布节点异常');
    }

    mount(
      <WorkspaceErrorBoundary workspaceId="game">
        <BrokenChild />
      </WorkspaceErrorBoundary>
    );

    const text = container?.textContent ?? '';
    expect(text).toContain('触发崩溃保护');
    expect(text).toContain('模拟画布节点异常');
    expect(text).toContain(STUDIO_VERSION);
    expect(text).toContain('文档批注');
    expect(text).toContain('小说创作');
  });

  it('三大工作台均具备完整使用指南、双版本基线与专属设置命名', () => {
    expect(STUDIO_VERSION).toMatch(/^v\d+\.\d+$/);
    for (const id of ['game', 'doc', 'novel'] as const) {
      expect(WORKSPACE_ENGINE_VERSIONS[id]).toMatch(/^v\d+\.\d+$/);
      expect(WORKSPACE_SETTINGS_TITLES[id].length).toBeGreaterThan(2);
      expect(WORKSPACE_GUIDES[id].sections.length).toBeGreaterThanOrEqual(3);
      expect(WORKSPACE_GUIDES[id].shortcuts.length).toBeGreaterThanOrEqual(4);
      expect(WORKSPACE_GUIDES[id].demoLabel.length).toBeGreaterThan(4);
    }
  });

  it('双层设置分离、版本号标注与三工作台可拖拽侧栏符合防退化契约', () => {
    const rootDir = process.cwd();
    const cornerSrc = fs.readFileSync(
      path.join(rootDir, 'src/shared/shell/StudioCornerTrigger.tsx'),
      'utf8'
    );
    const gameSettingsSrc = fs.readFileSync(
      path.join(rootDir, 'src/workspaces/game/components/SettingsModal.tsx'),
      'utf8'
    );
    const docTopBarSrc = fs.readFileSync(
      path.join(rootDir, 'src/workspaces/doc/components/DocTopBar.tsx'),
      'utf8'
    );
    const gameSidebarSrc = fs.readFileSync(
      path.join(rootDir, 'src/workspaces/game/components/SidebarTree.tsx'),
      'utf8'
    );
    const docWorkspaceSrc = fs.readFileSync(
      path.join(rootDir, 'src/workspaces/doc/DocWorkspace.tsx'),
      'utf8'
    );
    const novelSidebarSrc = fs.readFileSync(
      path.join(rootDir, 'src/workspaces/novel/components/layout/Sidebar.tsx'),
      'utf8'
    );

    expect(cornerSrc).toContain('STUDIO_VERSION');
    expect(cornerSrc).toContain('studio-global-settings-btn');
    expect(gameSettingsSrc).toContain('仅当前工作台');
    expect(gameSettingsSrc).not.toContain('关闭窗口时最小化到系统托盘');
    expect(docTopBarSrc).toContain('doc-local-settings-btn');
    expect(docTopBarSrc).toContain('onOpenPreferences');
    expect(gameSidebarSrc).toContain('game-left-resizer');
    expect(docWorkspaceSrc).toContain('doc-sidebar-resizer');
    expect(docWorkspaceSrc).toContain('doc-outline-resizer');
    expect(docWorkspaceSrc).toContain('doc-notes-resizer');
    expect(novelSidebarSrc).toContain('novel-sidebar-resizer');
    expect(novelSidebarSrc).toContain('创作设置');
  });

  it('StudioSettingsModal 从关闭态切换至打开并浏览存储页签不触发 Hooks 数量异常', () => {
    useStudioStore.setState({ studioSettingsOpen: false, studioSettingsSection: 'workspaces' });
    mount(<StudioSettingsModal />);
    expect(container?.querySelector('[data-testid="studio-settings-modal"]')).toBeNull();

    act(() => {
      useStudioStore.getState().openStudioSettings('storage');
    });
    const modal = container?.querySelector('[data-testid="studio-settings-modal"]');
    expect(modal).not.toBeNull();
    expect(modal?.textContent).toContain('KOKAStudio 主设置');
    expect(modal?.textContent).toContain('全局 · 影响全部工作台');
    expect(modal?.querySelector('[data-testid="studio-storage-section"]')).not.toBeNull();

    act(() => {
      useStudioStore.getState().closeStudioSettings();
    });
    expect(container?.querySelector('[data-testid="studio-settings-modal"]')).toBeNull();
  });
});
