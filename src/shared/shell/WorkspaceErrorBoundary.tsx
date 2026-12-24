import React from 'react';
import { AlertTriangle, Copy, Layers, RotateCcw, Settings } from 'lucide-react';
import {
  STUDIO_NAME,
  STUDIO_VERSION,
  WORKSPACE_LIST,
  WORKSPACE_MAP,
  type WorkspaceId
} from '../constants';
import { useStudioStore } from './studioStore';

interface WorkspaceErrorBoundaryProps {
  workspaceId: WorkspaceId;
  children: React.ReactNode;
}

interface WorkspaceErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorStack: string;
  reloadKey: number;
  copied: boolean;
}

/**
 * 独立工作台级崩溃保护边界：
 * 单个工作台发生意外渲染错误时，仅隔离该工作台，绝不拖垮另外两个工作台与主外壳，
 * 同时提供保留草稿重载、切至其他工作台、打开主设置存储与崩溃保护以及复制错误报告能力。
 */
export class WorkspaceErrorBoundary extends React.Component<
  WorkspaceErrorBoundaryProps,
  WorkspaceErrorBoundaryState
> {
  state: WorkspaceErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    errorStack: '',
    reloadKey: 0,
    copied: false
  };

  static getDerivedStateFromError(error: Error): Partial<WorkspaceErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || String(error),
      errorStack: error?.stack || ''
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    try {
      const key = 'kokastudio.crash.reports.v1';
      const existing = JSON.parse(localStorage.getItem(key) || '[]') as Array<{
        time: string;
        workspace: WorkspaceId;
        message: string;
      }>;
      const next = [
        {
          time: new Date().toLocaleString('zh-CN', { hour12: false }),
          workspace: this.props.workspaceId,
          message: error?.message || String(error)
        },
        ...existing
      ].slice(0, 20);
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // 忽略存储写入错误
    }
    console.error(`[${STUDIO_NAME} ${STUDIO_VERSION}][${this.props.workspaceId}] 工作台渲染异常`, error, info);
  }

  private handleReloadWorkspace = () => {
    this.setState(prev => ({
      hasError: false,
      errorMessage: '',
      errorStack: '',
      copied: false,
      reloadKey: prev.reloadKey + 1
    }));
  };

  private handleCopyReport = () => {
    const meta = WORKSPACE_MAP[this.props.workspaceId];
    const report = [
      `产品版本：${STUDIO_NAME} ${STUDIO_VERSION}`,
      `异常工作台：${meta.title} (${this.props.workspaceId})`,
      `发生时间：${new Date().toISOString()}`,
      `错误信息：${this.state.errorMessage}`,
      this.state.errorStack ? `\n调用堆栈：\n${this.state.errorStack}` : ''
    ].join('\n');
    void navigator.clipboard?.writeText(report).then(() => {
      this.setState({ copied: true });
      window.setTimeout(() => this.setState({ copied: false }), 1800);
    });
  };

  render() {
    if (!this.state.hasError) {
      return <React.Fragment key={this.state.reloadKey}>{this.props.children}</React.Fragment>;
    }

    const meta = WORKSPACE_MAP[this.props.workspaceId];
    const otherWorkspaces = WORKSPACE_LIST.filter(w => w.id !== this.props.workspaceId);

    return (
      <div
        data-testid={`workspace-error-boundary-${this.props.workspaceId}`}
        className="h-full w-full flex items-center justify-center p-6 select-text"
        style={{ backgroundColor: 'var(--koka-bg-canvas)', color: 'var(--koka-text-main)' }}
      >
        <div
          className="w-full max-w-xl rounded-2xl border shadow-2xl p-6 space-y-4"
          style={{
            backgroundColor: 'var(--koka-bg-surface)',
            borderColor: 'var(--koka-border-strong)'
          }}
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-rose-400" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold">「{meta.title}」工作台触发崩溃保护</h2>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400">
                  {STUDIO_NAME} {STUDIO_VERSION}
                </span>
              </div>
              <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--koka-text-muted)' }}>
                错误已被隔离在当前工作台内，不会影响磁盘上的本地文件或另外两个工作台的未保存内容。你可以先尝试重载当前工作台，系统会自动检测并恢复本地草稿。
              </p>
            </div>
          </div>

          <pre
            className="p-3 rounded-xl border text-[11px] font-mono whitespace-pre-wrap break-all max-h-36 overflow-y-auto"
            style={{
              backgroundColor: 'var(--koka-bg-canvas)',
              borderColor: 'var(--koka-border)',
              color: '#fb7185'
            }}
          >
            {this.state.errorMessage || '未知渲染错误'}
          </pre>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={this.handleReloadWorkspace}
              className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>保留草稿重载「{meta.title}」</span>
            </button>
            <button
              type="button"
              onClick={() => useStudioStore.getState().openStudioSettings('storage')}
              className="px-3 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:brightness-110"
              style={{
                backgroundColor: 'var(--koka-bg-elevated)',
                borderColor: 'var(--koka-border-strong)'
              }}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>查看存储与崩溃保护</span>
            </button>
            <button
              type="button"
              onClick={this.handleCopyReport}
              className="px-3 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:brightness-110"
              style={{
                backgroundColor: 'var(--koka-bg-elevated)',
                borderColor: 'var(--koka-border)'
              }}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{this.state.copied ? '已复制诊断信息' : '复制错误报告'}</span>
            </button>
          </div>

          <div
            className="pt-3 border-t flex items-center justify-between gap-2 flex-wrap text-xs"
            style={{ borderColor: 'var(--koka-border)' }}
          >
            <span style={{ color: 'var(--koka-text-muted)' }}>或先切换到其他正常工作台：</span>
            <div className="flex items-center gap-1.5">
              {otherWorkspaces.map(ws => (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => useStudioStore.getState().switchWorkspace(ws.id)}
                  className="px-2.5 py-1 rounded-lg border text-[11px] inline-flex items-center gap-1.5 cursor-pointer hover:brightness-110"
                  style={{
                    backgroundColor: 'var(--koka-bg-elevated)',
                    borderColor: 'var(--koka-border)'
                  }}
                >
                  <Layers className="w-3 h-3" style={{ color: ws.accentColor }} />
                  <span>{ws.title}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }
}
