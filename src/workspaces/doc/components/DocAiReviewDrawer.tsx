import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Eraser,
  Loader2,
  MessageSquarePlus,
  Play,
  Settings2,
  Sparkles,
  Square
} from 'lucide-react';
import {
  DOC_REVIEW_PRESETS,
  buildDocReviewMessages,
  parseAiReviewSuggestions,
  type DocReviewPreset,
  type DocReviewSuggestion
} from '@studio/shared/ai/docAiReview';
import {
  cancelStudioAiStream,
  isAbortError,
  streamStudioAiChat
} from '@studio/shared/ai/studioAiClient';
import { useStudioAiStore } from '@studio/shared/ai/studioAiStore';
import { useStudioStore } from '@studio/shared/shell/studioStore';
import { NOTE_KIND_META } from '../core/notes';

interface DocAiReviewDrawerProps {
  docTitle: string;
  markdown: string;
  onApplySuggestion: (suggestion: DocReviewSuggestion) => boolean;
  onApplyAllSuggestions: (suggestions: DocReviewSuggestion[]) => number;
  onSwitchToNotesList: () => void;
}

export const DocAiReviewDrawer: React.FC<DocAiReviewDrawerProps> = ({
  docTitle,
  markdown,
  onApplySuggestion,
  onApplyAllSuggestions,
  onSwitchToNotesList
}) => {
  const aiSettings = useStudioAiStore(s => s.settings);
  const openStudioSettings = useStudioStore(s => s.openStudioSettings);

  const [presetId, setPresetId] = useState<DocReviewPreset['id']>('comprehensive');
  const [customInstruction, setCustomInstruction] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [stoppedEarly, setStoppedEarly] = useState(false);
  const [streamOutput, setStreamOutput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rawExpanded, setRawExpanded] = useState(true);
  const [appliedIds, setAppliedIds] = useState<Record<string, boolean>>({});

  const abortRef = useRef<AbortController | null>(null);
  const activeRequestIdRef = useRef<string | null>(null);
  const cancelledRef = useRef(false);
  const streamBoxRef = useRef<HTMLDivElement | null>(null);

  const currentPreset = useMemo(
    () => DOC_REVIEW_PRESETS.find(p => p.id === presetId) ?? DOC_REVIEW_PRESETS[0]!,
    [presetId]
  );

  const hasModel = Boolean(aiSettings.model.trim());
  const hasDocContent = Boolean(markdown.trim());

  const suggestions = useMemo(() => {
    if (streaming || !streamOutput.trim()) return [];
    return parseAiReviewSuggestions(streamOutput);
  }, [streaming, streamOutput]);

  const unappliedSuggestions = useMemo(
    () => suggestions.filter(s => !appliedIds[s.id]),
    [suggestions, appliedIds]
  );

  // 流式输出平滑跟随底部
  useEffect(() => {
    if (!streaming) return;
    const el = streamBoxRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [streamOutput, streaming]);

  // 解析出结构化建议后自动收起长原始回复，突出结构化审稿卡片
  useEffect(() => {
    if (!streaming && suggestions.length > 0) {
      setRawExpanded(false);
    }
  }, [streaming, suggestions.length]);

  // 组件卸载时立刻中止正在进行的流式生成
  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      const reqId = activeRequestIdRef.current;
      activeRequestIdRef.current = null;
      if (reqId) {
        void cancelStudioAiStream(reqId);
      }
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const resolveEffectiveFocusPrompt = (): string => {
    const extra = customInstruction.trim();
    if (presetId === 'custom') {
      return extra || '请通读本文档并指出最值得改进的关键问题与建议。';
    }
    if (extra) {
      return `${currentPreset.prompt}\n补充审稿要求：${extra}`;
    }
    return currentPreset.prompt;
  };

  const handleStopReview = () => {
    cancelledRef.current = true;
    const reqId = activeRequestIdRef.current;
    activeRequestIdRef.current = null;
    if (reqId) {
      void cancelStudioAiStream(reqId);
    }
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setStoppedEarly(true);
  };

  const handleStartReview = async () => {
    if (streaming) return;
    if (!hasModel) {
      openStudioSettings('ai');
      return;
    }
    if (!hasDocContent) {
      setErrorMsg('当前文档正文为空，请先撰写或选择有内容的 Markdown 文档。');
      return;
    }

    cancelledRef.current = false;
    setErrorMsg(null);
    setStoppedEarly(false);
    setStreamOutput('');
    setAppliedIds({});
    setRawExpanded(true);
    setStreaming(true);

    const controller = new AbortController();
    const requestId = `doc_review_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    abortRef.current = controller;
    activeRequestIdRef.current = requestId;

    try {
      const messages = buildDocReviewMessages(
        docTitle,
        markdown,
        resolveEffectiveFocusPrompt()
      );
      const finalText = await streamStudioAiChat(
        aiSettings,
        messages,
        delta => {
          if (!cancelledRef.current) {
            setStreamOutput(prev => prev + delta);
          }
        },
        controller.signal,
        requestId
      );
      if (!cancelledRef.current && finalText) {
        setStreamOutput(prev => (prev.length >= finalText.length ? prev : finalText));
      }
    } catch (err) {
      if (cancelledRef.current || isAbortError(err)) {
        setStoppedEarly(true);
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      if (activeRequestIdRef.current === requestId) {
        abortRef.current = null;
        activeRequestIdRef.current = null;
        if (!cancelledRef.current) {
          setStreaming(false);
        }
      }
    }
  };

  const handleClearOutput = () => {
    if (streaming) return;
    setStreamOutput('');
    setErrorMsg(null);
    setStoppedEarly(false);
    setAppliedIds({});
    setRawExpanded(true);
  };

  const handleApplyOne = (suggestion: DocReviewSuggestion) => {
    if (appliedIds[suggestion.id]) return;
    const ok = onApplySuggestion(suggestion);
    if (ok) {
      setAppliedIds(prev => ({ ...prev, [suggestion.id]: true }));
    }
  };

  const handleApplyAll = () => {
    if (unappliedSuggestions.length === 0) return;
    const count = onApplyAllSuggestions(unappliedSuggestions);
    if (count > 0) {
      setAppliedIds(prev => {
        const next = { ...prev };
        for (const item of unappliedSuggestions) {
          next[item.id] = true;
        }
        return next;
      });
    }
  };

  const handleApplyRawAsTip = () => {
    const trimmed = streamOutput.trim();
    if (!trimmed) return;
    const ok = onApplySuggestion({
      id: 'raw-fallback',
      kind: 'tip',
      text: trimmed
    });
    if (ok) {
      setAppliedIds(prev => ({ ...prev, 'raw-fallback': true }));
    }
  };

  return (
    <div
      data-testid="doc-ai-review-drawer"
      className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs"
      style={{
        backgroundColor: 'var(--koka-bg-surface)',
        color: 'var(--koka-text-main)'
      }}
    >
      {/* 顶部控制区：统一模型状态胶囊 + 审稿焦点 + 指令与开始/停止按钮 */}
      <div
        className="p-2.5 border-b space-y-2.5 shrink-0"
        style={{ borderColor: 'var(--koka-border)' }}
      >
        {/* 当前统一 AI 模型胶囊 */}
        <div
          className="px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2"
          style={{
            backgroundColor: 'var(--koka-bg-canvas)',
            borderColor: hasModel ? 'var(--koka-border-strong)' : 'rgba(245, 158, 11, 0.45)'
          }}
        >
          {hasModel ? (
            <>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                <span
                  className="font-mono text-[11px] font-semibold truncate"
                  title={`${aiSettings.model} (${aiSettings.baseUrl})`}
                >
                  {aiSettings.model}
                </span>
              </div>
              <button
                type="button"
                onClick={() => openStudioSettings('ai')}
                className="p-1 rounded hover:opacity-85 shrink-0 cursor-pointer"
                style={{ color: 'var(--koka-text-muted)' }}
                title="打开全局 AI 模型配置"
              >
                <Settings2 className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-1.5 min-w-0 text-amber-400">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span className="text-[11px] truncate">尚未配置统一 AI 模型</span>
              </div>
              <button
                type="button"
                data-testid="doc-ai-go-settings-btn"
                onClick={() => openStudioSettings('ai')}
                className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold text-white shrink-0 cursor-pointer hover:opacity-90"
                style={{ backgroundColor: 'var(--koka-accent)' }}
              >
                前往配置模型
              </button>
            </>
          )}
        </div>

        {/* 4 档审稿焦点快捷胶囊 */}
        <div className="grid grid-cols-2 gap-1.5">
          {DOC_REVIEW_PRESETS.map(preset => {
            const active = preset.id === presetId;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={streaming}
                onClick={() => setPresetId(preset.id)}
                title={preset.description}
                className="px-2 py-1.5 rounded-lg border text-[11px] text-left truncate transition-colors cursor-pointer disabled:opacity-55"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--koka-accent-soft)',
                        borderColor: 'var(--koka-accent)',
                        color: 'var(--koka-accent-text)',
                        fontWeight: 600
                      }
                    : {
                        backgroundColor: 'var(--koka-bg-elevated)',
                        borderColor: 'var(--koka-border)',
                        color: 'var(--koka-text-muted)'
                      }
                }
              >
                {preset.shortLabel}
              </button>
            );
          })}
        </div>

        {/* 自定义审稿指令输入框 */}
        <textarea
          rows={2}
          disabled={streaming}
          value={customInstruction}
          onChange={e => setCustomInstruction(e.target.value)}
          onKeyDown={e => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !streaming) {
              e.preventDefault();
              void handleStartReview();
            }
          }}
          placeholder={
            presetId === 'custom'
              ? '输入自定义审稿指令或特定问题… (Ctrl+Enter 开始)'
              : `${currentPreset.label}：可补充额外关注点… (Ctrl+Enter 开始)`
          }
          className="w-full px-2.5 py-1.5 rounded-lg border text-[11.5px] leading-relaxed focus:outline-none resize-none disabled:opacity-60"
          style={{
            backgroundColor: 'var(--koka-bg-muted)',
            borderColor: 'var(--koka-border-strong)',
            color: 'var(--koka-text-main)'
          }}
        />

        {/* 开始审稿 / 停止生成（毫秒中止）按钮行 */}
        <div className="flex items-center justify-between gap-1.5">
          {streaming ? (
            <button
              type="button"
              data-testid="doc-ai-stop-btn"
              onClick={handleStopReview}
              className="flex-1 px-3 py-1.5 rounded-lg border border-rose-500/50 bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>停止生成</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="doc-ai-start-btn"
              disabled={!hasDocContent}
              onClick={() => void handleStartReview()}
              className="flex-1 px-3 py-1.5 rounded-lg text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-45"
              style={{ backgroundColor: 'var(--koka-accent)' }}
            >
              <Play className="w-3 h-3 fill-current" />
              <span>{hasModel ? '开始审稿' : '配置模型后审稿'}</span>
            </button>
          )}

          {!streaming && (streamOutput || errorMsg) && (
            <button
              type="button"
              onClick={handleClearOutput}
              title="清空本次审稿输出"
              className="p-1.5 rounded-lg border hover:opacity-85 cursor-pointer shrink-0"
              style={{
                backgroundColor: 'var(--koka-bg-elevated)',
                borderColor: 'var(--koka-border-strong)',
                color: 'var(--koka-text-muted)'
              }}
            >
              <Eraser className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 主体滚动区：报错条 + 流式输出 + 结构化审稿建议卡片 */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-3 min-h-0">
        {errorMsg && (
          <div className="p-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-400 space-y-1.5">
            <div className="font-semibold flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>审稿请求失败</span>
            </div>
            <div className="text-[11px] leading-relaxed break-words">{errorMsg}</div>
            <button
              type="button"
              onClick={() => openStudioSettings('ai')}
              className="text-[11px] underline hover:opacity-85 cursor-pointer"
            >
              检查全局 AI 模型设置
            </button>
          </div>
        )}

        {/* 空状态引导 */}
        {!streaming && !streamOutput && !errorMsg && (
          <div
            className="py-10 px-3 text-center space-y-2 rounded-xl border border-dashed"
            style={{
              borderColor: 'var(--koka-border-strong)',
              color: 'var(--koka-text-muted)'
            }}
          >
            <Sparkles className="w-6 h-6 mx-auto opacity-75" style={{ color: 'var(--koka-accent)' }} />
            <div className="font-semibold" style={{ color: 'var(--koka-text-main)' }}>
              流式 AI 文档审稿助手
            </div>
            <p className="text-[11px] leading-relaxed">
              选择审稿焦点并点击「开始审稿」，审稿建议支持一键写入为标准批注块，并在正文自动高亮与建立 SVG 原文连线。
            </p>
          </div>
        )}

        {/* 实时流式输出区 / 可折叠原始回复 */}
        {(streaming || streamOutput) && (
          <div
            className="rounded-xl border overflow-hidden"
            style={{
              backgroundColor: 'var(--koka-bg-canvas)',
              borderColor: 'var(--koka-border)'
            }}
          >
            <button
              type="button"
              onClick={() => setRawExpanded(prev => !prev)}
              className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold border-b cursor-pointer"
              style={{
                borderColor: rawExpanded ? 'var(--koka-border)' : 'transparent',
                color: 'var(--koka-text-muted)'
              }}
            >
              <span className="inline-flex items-center gap-1.5">
                {streaming ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" style={{ color: 'var(--koka-accent)' }} />
                    <span style={{ color: 'var(--koka-accent-text)' }}>
                      正在流式审阅《{docTitle}》…
                    </span>
                  </>
                ) : (
                  <span>
                    {stoppedEarly ? '已停止生成（已保留部分回复）' : '原始审稿回复'} · {streamOutput.length} 字
                  </span>
                )}
              </span>
              {rawExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {rawExpanded && (
              <div
                ref={streamBoxRef}
                data-testid="doc-ai-stream-output"
                className="p-2.5 text-[11.5px] leading-relaxed whitespace-pre-wrap break-words max-h-56 overflow-y-auto font-mono"
                style={{ color: 'var(--koka-text-main)' }}
              >
                {streamOutput || (streaming ? '正在等待模型首字响应…' : '')}
                {streaming && (
                  <span
                    className="inline-block w-1.5 h-3.5 ml-0.5 align-middle animate-pulse"
                    style={{ backgroundColor: 'var(--koka-accent)' }}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* 结构化审稿建议卡片区 */}
        {!streaming && suggestions.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-1.5">
              <div className="text-[11px] font-bold" style={{ color: 'var(--koka-text-muted)' }}>
                结构化审稿建议 ({suggestions.length})
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="doc-ai-apply-all-btn"
                  disabled={unappliedSuggestions.length === 0}
                  onClick={handleApplyAll}
                  className="px-2 py-1 rounded-md text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer hover:opacity-90 disabled:opacity-45"
                  style={{ backgroundColor: 'var(--koka-accent)' }}
                >
                  <CheckCheck className="w-3 h-3" />
                  <span>
                    {unappliedSuggestions.length === 0
                      ? '已全部写入'
                      : `一键全部写入批注 (${unappliedSuggestions.length})`}
                  </span>
                </button>
              </div>
            </div>

            {suggestions.map((item, index) => {
              const meta = NOTE_KIND_META[item.kind];
              const applied = Boolean(appliedIds[item.id]);
              return (
                <article
                  key={item.id}
                  data-testid={`doc-ai-suggestion-${index}`}
                  data-kind={item.kind}
                  className="koka-note-card p-2.5 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-bold shrink-0" style={{ color: meta.color }}>
                        {meta.glyph} {meta.shortLabel} #{index + 1}
                      </span>
                      <span
                        className="px-1.5 py-0.2 rounded-full text-[10px] font-semibold"
                        style={{
                          backgroundColor: 'var(--koka-accent-soft)',
                          color: 'var(--koka-accent-text)'
                        }}
                      >
                        Agent
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={applied}
                      onClick={() => handleApplyOne(item)}
                      className="px-2 py-0.5 rounded-md border text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:cursor-default"
                      style={
                        applied
                          ? {
                              backgroundColor: 'rgba(16, 185, 129, 0.14)',
                              borderColor: 'rgba(16, 185, 129, 0.45)',
                              color: '#34d399'
                            }
                          : {
                              backgroundColor: 'var(--koka-bg-surface)',
                              borderColor: 'var(--koka-accent)',
                              color: 'var(--koka-accent-text)'
                            }
                      }
                    >
                      {applied ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>已写入</span>
                        </>
                      ) : (
                        <>
                          <MessageSquarePlus className="w-3 h-3" />
                          <span>写入为批注</span>
                        </>
                      )}
                    </button>
                  </div>

                  {item.quote && (
                    <div
                      className="px-2 py-1 rounded-md border-l-2 text-[11px] line-clamp-3 break-words"
                      style={{
                        backgroundColor: 'var(--koka-bg-muted)',
                        borderLeftColor: meta.color,
                        color: 'var(--koka-text-muted)'
                      }}
                    >
                      原文：{item.quote}
                    </div>
                  )}

                  <div className="whitespace-pre-wrap break-words leading-relaxed">{item.text}</div>
                </article>
              );
            })}

            {Object.keys(appliedIds).length > 0 && (
              <button
                type="button"
                onClick={onSwitchToNotesList}
                className="w-full py-1.5 rounded-lg border text-[11px] font-medium hover:opacity-90 cursor-pointer"
                style={{
                  backgroundColor: 'var(--koka-bg-elevated)',
                  borderColor: 'var(--koka-border-strong)',
                  color: 'var(--koka-accent-text)'
                }}
              >
                切换至「批注列表」查看正文高亮与 SVG 原文连线 →
              </button>
            )}
          </div>
        )}

        {/* 非结构化纯文本回复兜底：允许整段写入为提示批注 */}
        {!streaming && streamOutput.trim().length > 0 && suggestions.length === 0 && (
          <div
            className="p-2.5 rounded-xl border space-y-2 text-[11px]"
            style={{
              backgroundColor: 'var(--koka-bg-elevated)',
              borderColor: 'var(--koka-border)'
            }}
          >
            <div style={{ color: 'var(--koka-text-muted)' }}>
              本次回复未包含标准 JSON 或引用块建议，可直接将整段回复写入为文档末尾的「✦ 提示」批注：
            </div>
            <button
              type="button"
              disabled={Boolean(appliedIds['raw-fallback'])}
              onClick={handleApplyRawAsTip}
              className="w-full py-1.5 rounded-lg text-[11px] font-semibold text-white cursor-pointer hover:opacity-90 disabled:opacity-45"
              style={{ backgroundColor: 'var(--koka-accent)' }}
            >
              {appliedIds['raw-fallback'] ? '✓ 已写入为提示批注' : '将整段审稿意见写入为批注'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
