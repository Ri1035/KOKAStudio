import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, Crosshair, FileCode2, Play, RefreshCw, Terminal } from 'lucide-react';
import type { DocTypstCompileResult } from '../adapters/docAdapter';
import {
  lineColumnToOffset,
  parseTypstDiagnostics,
  type TypstDiagnostic
} from '../core/typstDiagnostics';

interface DocTypstViewProps {
  relPath: string;
  content: string;
  compiling: boolean;
  result: DocTypstCompileResult | null;
  onChange: (next: string) => void;
  onCompile: () => void;
}

const LINE_HEIGHT_PX = 22;

export const DocTypstView: React.FC<DocTypstViewProps> = ({
  relPath,
  content,
  compiling,
  result,
  onChange,
  onCompile
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const [focusedLine, setFocusedLine] = useState<number | null>(null);

  // 清理生成的 Blob PDF URL 防止内存泄漏
  useEffect(() => {
    const url = result?.pdfUrl;
    return () => {
      if (url && url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    };
  }, [result?.pdfUrl]);

  const diagnostics = useMemo(
    () => (result && !result.ok ? parseTypstDiagnostics(result.error) : []),
    [result]
  );

  const diagByLine = useMemo(() => {
    const map = new Map<number, TypstDiagnostic>();
    for (const d of diagnostics) {
      if (!map.has(d.line) || d.severity === 'error') {
        map.set(d.line, d);
      }
    }
    return map;
  }, [diagnostics]);

  const totalLines = useMemo(() => Math.max(1, content.split('\n').length), [content]);

  const jumpToDiagnostic = (diag: TypstDiagnostic) => {
    const el = textareaRef.current;
    setFocusedLine(diag.line);
    if (!el) return;
    const { start, end } = lineColumnToOffset(content, diag.line, diag.column);
    el.focus();
    el.setSelectionRange(start, end);
    const targetTop = Math.max(0, (diag.line - 4) * LINE_HEIGHT_PX);
    el.scrollTop = targetTop;
    if (gutterRef.current) gutterRef.current.scrollTop = targetTop;
  };

  return (
    <div
      className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x overflow-hidden"
      style={{ borderColor: 'var(--koka-border)' }}
    >
      {/* 左栏：带行号槽与错误行高亮的 Typst 源码编辑器 */}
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
            {diagnostics.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/15 text-rose-400 shrink-0">
                {diagnostics.length} 处诊断
              </span>
            )}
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

        {focusedLine !== null && diagByLine.get(focusedLine) && (
          <div
            data-testid="typst-focused-diagnostic"
            className="px-3.5 py-1.5 border-b text-[11px] flex items-center gap-2 bg-rose-500/10 text-rose-300 shrink-0"
            style={{ borderColor: 'var(--koka-border)' }}
          >
            <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span className="font-mono font-semibold shrink-0">
              L{diagByLine.get(focusedLine)!.line}:{diagByLine.get(focusedLine)!.column}
            </span>
            <span className="truncate">{diagByLine.get(focusedLine)!.message}</span>
          </div>
        )}

        <div className="flex-1 min-h-0 flex overflow-hidden">
          <div
            ref={gutterRef}
            aria-hidden="true"
            className="w-12 shrink-0 select-none overflow-hidden py-4 text-right font-mono text-[11px] border-r"
            style={{
              backgroundColor: 'var(--koka-bg-muted)',
              borderColor: 'var(--koka-border)',
              color: 'var(--koka-text-faint)'
            }}
          >
            {Array.from({ length: totalLines }, (_, idx) => {
              const lineNo = idx + 1;
              const diag = diagByLine.get(lineNo);
              const isFocused = focusedLine === lineNo;
              return (
                <div
                  key={lineNo}
                  style={{ height: `${LINE_HEIGHT_PX}px`, lineHeight: `${LINE_HEIGHT_PX}px` }}
                  className={`px-2 ${
                    diag
                      ? diag.severity === 'error'
                        ? 'bg-rose-500/20 text-rose-400 font-bold'
                        : 'bg-amber-500/20 text-amber-400 font-bold'
                      : isFocused
                        ? 'bg-indigo-500/15 text-indigo-300'
                        : ''
                  }`}
                >
                  {lineNo}
                </div>
              );
            })}
          </div>
          <textarea
            ref={textareaRef}
            value={content}
            onChange={(e) => onChange(e.target.value)}
            onScroll={(e) => {
              if (gutterRef.current) {
                gutterRef.current.scrollTop = e.currentTarget.scrollTop;
              }
            }}
            spellCheck={false}
            className="flex-1 w-full px-4 py-4 font-mono text-[13px] leading-[22px] bg-transparent focus:outline-none resize-none"
            style={{ color: 'var(--koka-text-main)' }}
          />
        </div>
      </div>

      {/* 右栏：PDF 预览、结构化错误直达定位或 Typst 安装引导 */}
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
              className="max-w-lg w-full rounded-2xl border p-5 space-y-3 text-xs shadow-lg"
              style={{
                backgroundColor: 'var(--koka-bg-surface)',
                borderColor: 'var(--koka-border-strong)'
              }}
            >
              <div className="flex items-center gap-2 font-bold text-sm">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{result ? 'Typst 编译未通过或未就绪' : '点击「编译 PDF 预览」生成排版结果'}</span>
              </div>

              {diagnostics.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold" style={{ color: 'var(--koka-text-muted)' }}>
                    编译错误定位（点击直达源码行）
                  </div>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {diagnostics.map((diag, idx) => (
                      <button
                        key={`${diag.line}_${diag.column}_${idx}`}
                        type="button"
                        data-testid={`typst-diag-item-${idx}`}
                        onClick={() => jumpToDiagnostic(diag)}
                        className="w-full text-left p-2.5 rounded-lg border transition-colors hover:bg-rose-500/10 cursor-pointer flex items-start gap-2"
                        style={{
                          backgroundColor: 'var(--koka-bg-muted)',
                          borderColor:
                            diag.severity === 'error'
                              ? 'rgba(244, 63, 94, 0.35)'
                              : 'rgba(245, 158, 11, 0.35)'
                        }}
                      >
                        <Crosshair
                          className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                            diag.severity === 'error' ? 'text-rose-400' : 'text-amber-400'
                          }`}
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-mono font-bold text-[11px] ${
                                diag.severity === 'error' ? 'text-rose-400' : 'text-amber-400'
                              }`}
                            >
                              第 {diag.line} 行 · 第 {diag.column} 列
                            </span>
                            {diag.file && (
                              <span className="font-mono text-[10px] opacity-65 truncate">
                                {diag.file}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] leading-relaxed break-words">{diag.message}</div>
                          {diag.hint && (
                            <div className="text-[10px] text-cyan-400">提示：{diag.hint}</div>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {result?.error && (
                <details open={diagnostics.length === 0}>
                  <summary className="cursor-pointer text-[11px] font-medium opacity-75">
                    查看原始编译输出
                  </summary>
                  <pre
                    className="mt-1.5 p-3 rounded-lg text-[11px] font-mono whitespace-pre-wrap break-words max-h-40 overflow-auto"
                    style={{
                      backgroundColor: 'var(--koka-bg-muted)',
                      color: 'var(--koka-text-muted)'
                    }}
                  >
                    {result.error}
                  </pre>
                </details>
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
