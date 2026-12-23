import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  DEFAULT_STUDIO_AI_SETTINGS,
  STUDIO_AI_PRESETS,
  loadLocalStudioAiSettings,
  normalizeStudioAiSettings,
  useStudioAiStore,
  type StudioAiPreset,
  type StudioAiSettings
} from '@studio/shared/ai/studioAiStore';

export type AiSettings = StudioAiSettings;

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export type AiPreset = StudioAiPreset;

export const AI_PRESETS: AiPreset[] = STUDIO_AI_PRESETS;

export const DEFAULT_AI_SETTINGS: AiSettings = DEFAULT_STUDIO_AI_SETTINGS;

export async function loadAiSettings(): Promise<AiSettings> {
  if (isTauri()) {
    try {
      const s = await invoke<AiSettings>('core_load_ai_settings');
      const merged = normalizeStudioAiSettings({ ...DEFAULT_AI_SETTINGS, ...s });
      return useStudioAiStore.getState().syncSettingsFromExternal(merged);
    } catch {
      return useStudioAiStore.getState().settings;
    }
  }
  const local = loadLocalStudioAiSettings();
  return useStudioAiStore.getState().syncSettingsFromExternal(local);
}

export async function saveAiSettings(settings: AiSettings): Promise<void> {
  await useStudioAiStore.getState().updateAndSyncSettings(settings, async cleaned => {
    await invoke('core_save_ai_settings', { settings: cleaned });
  });
}

function normalizeUrl(baseUrl: string, suffix: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(clean)) {
    throw new Error('Base URL 必须以 http:// 或 https:// 开头');
  }
  return `${clean}/${suffix.replace(/^\/+/, '')}`;
}

export async function listAiModels(baseUrl: string, apiKey: string): Promise<string[]> {
  if (isTauri()) {
    return invoke<string[]>('core_ai_list_models', { baseUrl, apiKey });
  }
  const url = normalizeUrl(baseUrl, 'models');
  const headers: Record<string, string> = {};
  if (apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;
  const resp = await fetch(url, { headers });
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`模型服务返回错误 ${resp.status}: ${text.slice(0, 300)}`);
  }
  const json = JSON.parse(text) as { data?: { id?: string }[] };
  return (json.data ?? [])
    .map(item => item.id)
    .filter((id): id is string => Boolean(id))
    .sort();
}

export async function requestChatCompletion(
  settings: AiSettings,
  messages: ChatMessage[]
): Promise<string> {
  if (!settings.model.trim()) {
    throw new Error('请先在设置中填写模型名称');
  }
  if (isTauri()) {
    return invoke<string>('core_ai_chat_completion', {
      baseUrl: settings.baseUrl,
      apiKey: settings.apiKey,
      model: settings.model,
      messages,
      temperature: settings.temperature
    });
  }
  const url = normalizeUrl(settings.baseUrl, 'chat/completions');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (settings.apiKey.trim()) headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: settings.model.trim(),
      messages,
      temperature: settings.temperature
    })
  });
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`模型接口返回错误 ${resp.status}: ${text.slice(0, 300)}`);
  }
  const parsed = JSON.parse(text) as { choices?: { message?: { content?: string } }[] };
  const content = parsed.choices?.[0]?.message?.content;
  if (typeof content !== 'string') {
    throw new Error('响应缺少 choices[0].message.content 字段');
  }
  return content;
}

type StreamChunkEvent =
  | { event: 'delta'; data: string }
  | { event: 'done' };

function extractSseDelta(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith(':')) return null;
  if (!trimmed.startsWith('data:')) return null;
  const payload = trimmed.slice(5).trim();
  if (!payload || payload === '[DONE]') return null;
  try {
    const parsed = JSON.parse(payload) as { choices?: { delta?: { content?: string } }[] };
    const delta = parsed.choices?.[0]?.delta?.content;
    return typeof delta === 'string' && delta.length > 0 ? delta : null;
  } catch {
    return null;
  }
}

export async function cancelAiStream(requestId: string): Promise<void> {
  if (!isTauri() || !requestId) return;
  try {
    await invoke<boolean>('core_ai_cancel_stream', { requestId });
  } catch {
    // Stream may already have completed
  }
}

export async function requestChatCompletionStream(
  settings: AiSettings,
  messages: ChatMessage[],
  onDelta: (chunk: string) => void,
  signal?: AbortSignal,
  requestId?: string
): Promise<string> {
  if (!settings.model.trim()) {
    throw new Error('请先在设置中填写模型名称');
  }
  if (isTauri()) {
    const effectiveRequestId = requestId ?? `stream_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let receivedViaChannel = false;
    const channel = new Channel<StreamChunkEvent>();
    channel.onmessage = msg => {
      if (msg.event === 'delta' && !signal?.aborted) {
        receivedViaChannel = true;
        onDelta(msg.data);
      }
    };
    let unlistenEvent: (() => void) | null = null;
    const handleAbort = () => {
      void cancelAiStream(effectiveRequestId);
    };
    if (signal) {
      signal.addEventListener('abort', handleAbort, { once: true });
    }
    try {
      unlistenEvent = await listen<unknown>('ai-stream-chunk', ev => {
        if (receivedViaChannel || signal?.aborted) return;
        const payload = ev.payload;
        if (typeof payload === 'string') {
          if (payload.length > 0) onDelta(payload);
          return;
        }
        if (payload && typeof payload === 'object') {
          const rec = payload as Record<string, unknown>;
          const evReqId = rec.requestId ?? rec.request_id;
          if (typeof evReqId === 'string' && evReqId && evReqId !== effectiveRequestId) return;
          if (rec.done) return;
          const piece =
            typeof rec.delta === 'string'
              ? rec.delta
              : typeof rec.chunk === 'string'
                ? rec.chunk
                : rec.event === 'delta' && typeof rec.data === 'string'
                  ? rec.data
                  : undefined;
          if (piece && piece.length > 0) {
            onDelta(piece);
          }
        }
      });
    } catch {
      // 事件通道不可用时回退至 Tauri Channel
    }
    try {
      return await invoke<string>('core_ai_chat_stream', {
        baseUrl: settings.baseUrl,
        apiKey: settings.apiKey,
        model: settings.model,
        messages,
        temperature: settings.temperature,
        requestId: effectiveRequestId,
        onEvent: channel
      });
    } finally {
      if (signal) signal.removeEventListener('abort', handleAbort);
      if (unlistenEvent) unlistenEvent();
    }
  }

  const url = normalizeUrl(settings.baseUrl, 'chat/completions');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (settings.apiKey.trim()) headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      model: settings.model.trim(),
      messages,
      temperature: settings.temperature,
      stream: true
    })
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`模型接口返回错误 ${resp.status}: ${text.slice(0, 300)}`);
  }

  const contentType = (resp.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/json') || !resp.body) {
    const text = await resp.text();
    const parsed = JSON.parse(text) as { choices?: { message?: { content?: string } }[] };
    const content = parsed.choices?.[0]?.message?.content;
    if (typeof content !== 'string') {
      throw new Error('响应缺少 choices[0].message.content 字段');
    }
    onDelta(content);
    return content;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulated = '';
  let sawSse = false;
  let rawFallback = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const text = decoder.decode(value, { stream: true });
    if (!sawSse && rawFallback.length < 131072) {
      rawFallback += text;
    }
    buffer += text;
    let newlineIdx = buffer.indexOf('\n');
    while (newlineIdx !== -1) {
      const line = buffer.slice(0, newlineIdx);
      buffer = buffer.slice(newlineIdx + 1);
      if (line.trimStart().startsWith('data:')) sawSse = true;
      const delta = extractSseDelta(line);
      if (delta) {
        accumulated += delta;
        onDelta(delta);
      }
      newlineIdx = buffer.indexOf('\n');
    }
  }

  const tail = decoder.decode();
  if (tail) buffer += tail;
  if (buffer.trim()) {
    if (buffer.trimStart().startsWith('data:')) sawSse = true;
    const delta = extractSseDelta(buffer);
    if (delta) {
      accumulated += delta;
      onDelta(delta);
    }
  }

  if (!sawSse && !accumulated && rawFallback.trim()) {
    const parsed = JSON.parse(rawFallback) as { choices?: { message?: { content?: string } }[] };
    const content = parsed.choices?.[0]?.message?.content;
    if (typeof content === 'string') {
      accumulated = content;
      onDelta(content);
    }
  }

  return accumulated;
}
