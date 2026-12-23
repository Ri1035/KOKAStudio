import { beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.fn();
const isTauriMock = vi.fn(() => false);

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
  isTauri: () => isTauriMock()
}));

import {
  _resetQuitBarrierForTests,
  flushAllWorkspaces,
  flushAndQuitDesktop,
  registerWorkspaceFlushHandler
} from '../../src/shared/shell/quitBarrier';
import { useStudioStore } from '../../src/shared/shell/studioStore';

describe('quitBarrier 三工作台统一落盘屏障', () => {
  beforeEach(() => {
    _resetQuitBarrierForTests();
    invokeMock.mockReset();
    isTauriMock.mockReset();
    isTauriMock.mockReturnValue(false);
  });

  it('并行等待所有已注册工作台落盘，单个失败不阻塞其余工作台', async () => {
    const order: string[] = [];
    const unregGame = registerWorkspaceFlushHandler('game', async () => {
      await new Promise(r => setTimeout(r, 20));
      order.push('game');
    });
    const unregDoc = registerWorkspaceFlushHandler('doc', async () => {
      throw new Error('disk busy');
    });
    const unregNovel = registerWorkspaceFlushHandler('novel', async () => {
      await new Promise(r => setTimeout(r, 10));
      order.push('novel');
    });

    const res = await flushAllWorkspaces(1000);
    expect(res.timedOut).toBe(false);
    expect(res.flushed.sort()).toEqual(['game', 'novel']);
    expect(res.failed).toEqual(['doc']);
    expect(order).toEqual(['novel', 'game']);

    unregGame();
    unregDoc();
    unregNovel();
  });

  it('超时熔断保护可防止卡死退出流程', async () => {
    registerWorkspaceFlushHandler('doc', async () => {
      await new Promise(r => setTimeout(r, 500));
    });
    registerWorkspaceFlushHandler('game', async () => {});

    const res = await flushAllWorkspaces(40);
    expect(res.timedOut).toBe(true);
    expect(res.flushed).toEqual(['game']);
  });

  it('桌面端退出时先并行落盘完毕，再唯一调用一次 core_quit_app', async () => {
    isTauriMock.mockReturnValue(true);
    invokeMock.mockResolvedValue(undefined);
    const events: string[] = [];
    registerWorkspaceFlushHandler('game', async () => {
      await new Promise(r => setTimeout(r, 15));
      events.push('flush-game');
    });
    registerWorkspaceFlushHandler('novel', async () => {
      await new Promise(r => setTimeout(r, 25));
      events.push('flush-novel');
    });

    await Promise.all([flushAndQuitDesktop(1000), flushAndQuitDesktop(1000)]);
    expect(events).toEqual(['flush-game', 'flush-novel']);
    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock).toHaveBeenCalledWith('core_quit_app');
  });
});

describe('studioStore 启动异步回水防切页竞态', () => {
  beforeEach(() => {
    invokeMock.mockReset();
    isTauriMock.mockReset();
    useStudioStore.setState({
      hydrated: false,
      userSwitchedWorkspace: false,
      activeWorkspace: 'game',
      defaultWorkspace: 'game',
      visitedWorkspaces: { game: true, doc: false, novel: false }
    });
  });

  it('用户启动后抢先切到文档批注时，异步 hydrateFromBackend 不得把页面拉回默认页', async () => {
    isTauriMock.mockReturnValue(true);
    let resolveSettings!: (val: unknown) => void;
    invokeMock.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveSettings = resolve;
        })
    );

    const hydratePromise = useStudioStore.getState().hydrateFromBackend();
    // 用户迅速主动切换到文档批注工作台
    useStudioStore.getState().switchWorkspace('doc');
    expect(useStudioStore.getState().activeWorkspace).toBe('doc');

    // 后端延迟返回默认页为 game
    resolveSettings({
      defaultWorkspace: 'game',
      themeId: 'gamec-ocean',
      customThemesJson: '[]',
      closeToTray: true
    });
    await hydratePromise;

    const st = useStudioStore.getState();
    expect(st.hydrated).toBe(true);
    expect(st.activeWorkspace).toBe('doc');
    expect(st.defaultWorkspace).toBe('game');
    expect(st.themeId).toBe('gamec-ocean');
  });
});
