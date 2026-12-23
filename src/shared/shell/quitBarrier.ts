import { invoke, isTauri } from '@tauri-apps/api/core';
import type { WorkspaceId } from '../constants';

export type WorkspaceFlushHandler = () => Promise<void> | void;

const flushHandlers = new Map<WorkspaceId, WorkspaceFlushHandler>();
let quittingInFlight: Promise<void> | null = null;

/**
 * 注册各工作台的统一落盘处理器（供关窗退出、隐藏到系统托盘或统一保存屏障调用）。
 * 返回注销函数供 React effect 清理。
 */
export function registerWorkspaceFlushHandler(
  workspaceId: WorkspaceId,
  handler: WorkspaceFlushHandler
): () => void {
  flushHandlers.set(workspaceId, handler);
  return () => {
    if (flushHandlers.get(workspaceId) === handler) {
      flushHandlers.delete(workspaceId);
    }
  };
}

/**
 * 并行触发所有已注册工作台的落盘动作，并带超时熔断保护（避免单个工作台阻塞整个退出流程）。
 */
export async function flushAllWorkspaces(timeoutMs = 2800): Promise<{
  flushed: WorkspaceId[];
  failed: WorkspaceId[];
  timedOut: boolean;
}> {
  const entries = Array.from(flushHandlers.entries());
  if (entries.length === 0) {
    return { flushed: [], failed: [], timedOut: false };
  }

  const flushed: WorkspaceId[] = [];
  const failed: WorkspaceId[] = [];
  let timedOut = false;

  const allTask = Promise.allSettled(
    entries.map(async ([id, fn]) => {
      try {
        await fn();
        flushed.push(id);
      } catch {
        failed.push(id);
      }
    })
  );

  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutTask = new Promise<void>(resolve => {
    timer = setTimeout(() => {
      timedOut = true;
      resolve();
    }, Math.max(10, timeoutMs));
  });

  await Promise.race([allTask.then(() => undefined), timeoutTask]);
  if (timer !== null) {
    clearTimeout(timer);
  }
  return { flushed, failed, timedOut };
}

/**
 * 统一三工作台优雅退出：先等待全部工作台落盘，再唯一调用一次后端 `core_quit_app`。
 */
export async function flushAndQuitDesktop(timeoutMs = 2800): Promise<void> {
  if (quittingInFlight) {
    await quittingInFlight;
    return;
  }
  quittingInFlight = (async () => {
    try {
      await flushAllWorkspaces(timeoutMs);
    } finally {
      if (isTauri()) {
        await invoke('core_quit_app').catch(() => {});
      }
    }
  })();

  try {
    await quittingInFlight;
  } finally {
    quittingInFlight = null;
  }
}

/** 仅用于测试重置内部状态。 */
export function _resetQuitBarrierForTests(): void {
  flushHandlers.clear();
  quittingInFlight = null;
}
