import React, { useEffect } from 'react';
import { AlertTriangle, FileCode2, Play, RefreshCw, Terminal } from 'lucide-react';
import type { DocTypstCompileResult } from '../adapters/docAdapter';

interface DocTypstViewProps {
  relPath: string;
  content: string;
  compiling: boolean;
  result: DocTypstCompileResult | null;
  onChange: (next: string) => void;
  onCompile: () => void;
}

export const DocTypstView: React.FC<DocTypstViewProps> = ({
  relPath,
  content,
  compiling,
  result,
  onChange,
  onCompile
}) => {
  // 清理生成的 Blob PDF URL 防止内存泄漏
  useEffect(() => {
    const url = result?.pdfUrl;
    return () => {
      if (url && url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    };
  }, [result?.pdfUrl]);

  return (
    <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x overflow-hidden" style={{ borderColor: 'var(--koka-border)' }}>
      {/* 左栏：Typst 源码编辑器 */}
      <div className="flex flex-col min-h-0" style={{ borderColor: 'var(--koka-border)' }}>
        <div
          className="px-3.5 py-2 border-b flex items-center justify-between gap-2 shrink-0 text-xs"
          style={{
            backgroundColor: 'var(--koka-bg-surface)',
            borderColor: 'var(--koka-border)'
          }}
        >
          <div className="flex items-center gap-1.5 font-mono truncate">
            <FileCode2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="truncate">{relPath}</span>
          </div>
          <button
            type="button"
            disabled={compiling}
            onClick={onCompile}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50 shrink-0"
            style={{ backgroundColor: 'var(--koka-accent)' }}
          >
            {compiling ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
            <span>{compiling ? '编译中…' : '编译 PDF 预览'}</span>
          </button>
        </div>
        <textarea
          value={content}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
          className="flex-1 w-full px-5 py-4 font-mono text-[13px] leading-[22px] bg-transparent focus:outline-none resize-none"
          style={{ color: 'var(--koka-text-main)' }}
        />
      </div>

      {/* 右栏：PDF 预览或 Typst 安装引导 */}
      <div
        className="flex flex-col min-h-0"
        style={{
          backgroundColor: 'var(--koka-bg-muted)',
          borderColor: 'var(--koka-border)'
        }}
      >
        <div
          className="px-3.5 py-2 border-b flex items-center justify-between text-xs shrink-0"
          style={{
            backgroundColor: 'var(--koka-bg-surface)',
            borderColor: 'var(--koka-border)',
            color: 'var(--koka-text-muted)'
          }}
        >
          <span>Typst 编译预览</span>
          {result?.ok && <span className="text-emerald-400 font-medium">PDF 已生成</span>}
        </div>

        <div className="flex-1 min-h-0 flex items-center justify-center p-4 overflow-auto">
          {result?.ok && result.pdfUrl ? (
            <iframe
              src={result.pdfUrl}
              title={`Typst PDF 预览 - ${relPath}`}
              className="w-full h-full rounded-xl border bg-white"
              style={{ borderColor: 'var(--koka-border-strong)' }}
            />
          ) : (
            <div
              className="max-w-md w-full rounded-2xl border p-5 space-y-3 text-xs shadow-lg"
              style={{
                backgroundColor: 'var(--koka-bg-surface)',
                borderColor: 'var(--koka-border-strong)'
              }}
            >
              <div className="flex items-center gap-2 font-bold text-sm">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{result ? 'Typst 预览未就绪' : '点击「编译 PDF 预览」生成排版结果'}</span>
              </div>
              {result?.error && (
                <pre
                  className="p-3 rounded-lg text-[11px] font-mono whitespace-pre-wrap break-words max-h-40 overflow-auto"
                  style={{
                    backgroundColor: 'var(--koka-bg-muted)',
                    color: 'var(--koka-text-muted)'
                  }}
                >
                  {result.error}
                </pre>
              )}
              <div className="space-y-1.5 leading-relaxed opacity-85">
                <div className="font-semibold flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                  <span>本机安装 Typst CLI 指引</span>
                </div>
                <p style={{ color: 'var(--koka-text-muted)' }}>
                  安装完成后，桌面端保存或点击编译按钮即可实时将 `.typ` 文件渲染为高清 PDF 预览：
                </p>
                <div
                  className="px-3 py-2 rounded-lg font-mono text-[11px] space-y-1"
                  style={{ backgroundColor: 'var(--koka-bg-muted)' }}
                >
                  <div>winget install Typst.Typst</div>
                  <div>cargo install --locked typst-cli</div>
                </div>
              </div>
              <div className="pt-1">
                <button
                  type="button"
                  disabled={compiling}
                  onClick={onCompile}
                  className="px-3 py-1.5 rounded-lg font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--koka-accent)' }}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${compiling ? 'animate-spin' : ''}`} />
                  <span>重新尝试编译</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
