import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { STUDIO_NAME, STUDIO_VERSION } from '../constants';
import type { AgentGatewayInfo, StudioAiSettings } from './studioAiStore';

export interface StudioChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiStreamChunkEvent {
  requestId?: string;
  request_id?: string;
  delta?: string;
  chunk?: string;
  done?: boolean;
  error?: string;
  event?: string;
  data?: string;
}

export function normalizeAiEndpoint(baseUrl: string, suffix: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(clean)) {
    throw new Error('Base URL 必须以 http:// 或 https:// 开头');
  }
  return `${clean}/${suffix.replace(/^\/+/, '')}`;
}

export function isAbortError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof Error && err.name === 'AbortError') return true;
  if (typeof err === 'object' && 'name' in err && (err as { name?: unknown }).name === 'AbortError') {
    return true;
  }
  const msg = String(err);
  return /已取消流式输出|AbortError|The operation was aborted/i.test(msg);
}

function createAbortError(message = '已停止生成'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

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

export async function listStudioAiModels(baseUrl: string, apiKey: string): Promise<string[]> {
  const cleanUrl = baseUrl.trim();
  const cleanKey = apiKey.trim();

  if (isTauri()) {
    return invoke<string[]>('core_ai_list_models', {
      baseUrl: cleanUrl,
      apiKey: cleanKey
    });
  }

  const url = normalizeAiEndpoint(cleanUrl, 'models');
  const headers: Record<string, string> = {};
  if (cleanKey) headers.Authorization = `Bearer ${cleanKey}`;

  const resp = await fetch(url, { headers });
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`模型服务返回错误 ${resp.status}: ${text.slice(0, 300)}`);
  }

  const json = JSON.parse(text) as { data?: { id?: string }[] };
  const ids = (json.data ?? [])
    .map(item => item.id?.trim())
    .filter((id): id is string => Boolean(id));
  return Array.from(new Set(ids)).sort();
}

export async function cancelStudioAiStream(requestId: string): Promise<boolean> {
  if (!isTauri() || !requestId.trim()) return false;
  try {
    return await invoke<boolean>('core_ai_cancel_stream', { requestId: requestId.trim() });
  } catch {
    return false;
  }
}

export async function streamStudioAiChat(
  settings: StudioAiSettings,
  messages: StudioChatMessage[],
  onDelta: (delta: string) => void,
  abortSignal?: AbortSignal,
  requestId?: string
): Promise<string> {
  if (!settings.model.trim()) {
    throw new Error('请先在全局设置中填写模型名称');
  }
  if (abortSignal?.aborted) {
    throw createAbortError();
  }

  if (isTauri()) {
    const effectiveRequestId =
      requestId?.trim() || `studio_stream_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    let accumulated = '';
    let aborted = false;
    let streamError: string | null = null;
    let unlisten: (() => void) | null = null;

    const handleAbort = () => {
      if (aborted) return;
      aborted = true;
      void cancelStudioAiStream(effectiveRequestId);
    };

    if (abortSignal) {
      abortSignal.addEventListener('abort', handleAbort, { once: true });
    }

    try {
      unlisten = await listen<AiStreamChunkEvent | string>('ai-stream-chunk', ev => {
        if (aborted || abortSignal?.aborted) return;
        const payload = ev.payload;
        if (typeof payload === 'string') {
          if (payload.length > 0) {
            accumulated += payload;
            onDelta(payload);
          }
          return;
        }
        if (!payload || typeof payload !== 'object') return;
        const evReqId = payload.requestId ?? payload.request_id;
        if (typeof evReqId === 'string' && evReqId && evReqId !== effectiveRequestId) {
          return;
        }
        if (typeof payload.error === 'string' && payload.error.trim()) {
          streamError = payload.error.trim();
        }
        if (payload.done) return;
        const piece =
          typeof payload.delta === 'string'
            ? payload.delta
            : typeof payload.chunk === 'string'
              ? payload.chunk
              : payload.event === 'delta' && typeof payload.data === 'string'
                ? payload.data
                : '';
        if (piece.length > 0) {
          accumulated += piece;
          onDelta(piece);
        }
      });

      if (abortSignal?.aborted) {
        handleAbort();
        throw createAbortError();
      }

      const result = await invoke<string>('core_ai_chat_stream', {
        requestId: effectiveRequestId,
        baseUrl: settings.baseUrl.trim(),
        apiKey: settings.apiKey.trim(),
        model: settings.model.trim(),
        messages,
        temperature: settings.temperature
      });

      if (aborted || abortSignal?.aborted) {
        throw createAbortError();
      }

      if (typeof result === 'string' && result.length > 0 && accumulated.length === 0) {
        accumulated = result;
        onDelta(result);
      }

      return typeof result === 'string' && result.length > 0 ? result : accumulated;
    } catch (err) {
      if (aborted || abortSignal?.aborted || isAbortError(err)) {
        throw createAbortError();
      }
      if (streamError) {
        throw new Error(streamError);
      }
      throw err;
    } finally {
      if (abortSignal) {
        abortSignal.removeEventListener('abort', handleAbort);
      }
      if (unlisten) {
        unlisten();
      }
    }
  }

  // 浏览器预览模式：直连 OpenAI 兼容 /chat/completions 流式 SSE
  const url = normalizeAiEndpoint(settings.baseUrl, 'chat/completions');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (settings.apiKey.trim()) {
    headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
  }

  const resp = await fetch(url, {
    method: 'POST',
    headers,
    signal: abortSignal,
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
    if (content.length > 0) onDelta(content);
    return content;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulated = '';
  let sawSse = false;
  let rawFallback = '';

  const onAbort = () => {
    void reader.cancel().catch(() => {});
  };
  if (abortSignal) {
    abortSignal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    while (true) {
      if (abortSignal?.aborted) {
        throw createAbortError();
      }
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
  } catch (err) {
    if (abortSignal?.aborted || isAbortError(err)) {
      throw createAbortError();
    }
    throw err;
  } finally {
    if (abortSignal) {
      abortSignal.removeEventListener('abort', onAbort);
    }
    try {
      reader.releaseLock();
    } catch {
      // ignore release errors
    }
  }
}

const WORKSPACE_LABEL: Record<string, string> = {
  game: '游戏构建 (game)',
  doc: '文档批注 (doc)',
  novel: '小说创作 (novel)'
};

export function buildUnifiedAgentPrompt(info: AgentGatewayInfo | null): string {
  const baseUrl =
    info?.running && info.baseUrl
      ? info.baseUrl.replace(/\/+$/, '')
      : info?.port
        ? `http://127.0.0.1:${info.port}`
        : 'http://127.0.0.1:<port>';
  const portText = info?.running && info.port ? String(info.port) : '待启动桌面端后自动分配';
  const discoveryPath = info?.discoveryPath || '<app_config_dir>/studio-agent.json';
  const activeWs = info?.activeWorkspace
    ? (WORKSPACE_LABEL[info.activeWorkspace] ?? info.activeWorkspace)
    : '游戏构建 (game)';
  const writeMode = info?.writesEnabled
    ? '已开启写入权限（可调用 POST 接口写入文档批注与游戏画布补丁）'
    : '当前为只读模式（如需写入，请提醒用户在 KOKAStudio「全局设置 → AI 与外部 Agent」中开启允许写入开关）';

  return [
    `# ${STUDIO_NAME} ${STUDIO_VERSION} 外部 Agent 统一 HTTP 网关接入说明`,
    '',
    '你正在通过本机回环 HTTP 网关与本地运行的 KOKAStudio（三合一工作台：游戏构建 / 文档批注 / 小说创作）协作。',
    '',
    '## 1. 连接与自动发现信息',
    `- 网关地址：\`${baseUrl}\``,
    `- 本机端口：\`${portText}\`（仅监听 127.0.0.1 回环地址）`,
    `- 发现文件：\`${discoveryPath}\`（若端口变动，请重新读取该 JSON 文件获取最新 \`baseUrl\` 与绑定目录）`,
    `- 当前激活工作台：${activeWs}`,
    `- 写入权限：${writeMode}`,
    `- 游戏构建目录 (gameDir)：\`${info?.gameDir || '未绑定'}\``,
    `- 文档批注目录 (docDir)：\`${info?.docDir || '未绑定'}\``,
    `- 小说创作目录 (novelDir)：\`${info?.novelDir || '未绑定'}\`${info?.novelAgentPort ? `（小说内嵌 Agent 端口：\`${info.novelAgentPort}\`）` : ''}`,
    '',
    '## 2. 统一状态探活',
    `- \`GET ${baseUrl}/api/v1/status\``,
    '  返回网关运行状态、当前激活工作台、三工作台绑定目录、`novelAgentPort` 与 `writesEnabled` 标志。',
    '',
    '## 3. 文档批注工作台协议（doc）',
    `- \`GET ${baseUrl}/api/v1/doc/tree\``,
    '  列出当前文档根目录下的 Markdown / Typst 文档树。',
    `- \`GET ${baseUrl}/api/v1/doc/file?path=<relPath>\``,
    '  读取指定相对路径文档的正文内容与修改时间戳。',
    `- \`POST ${baseUrl}/api/v1/doc/append-note\``,
    '  在文档中追加一条批注引用块：',
    '  ```json',
    '  {',
    '    "path": "docs/spec.md",',
    '    "kind": "question",',
    '    "text": "Agent: 建议补充边界条件与异常回退策略",',
    '    "quote": "可选：原文精确连续片段"',
    '  }',
    '  ```',
    `- \`POST ${baseUrl}/api/v1/doc/annotate\``,
    '  按原文精确位置就近写入标准批注块（`kind` 支持 `question` / `disagreement` / `tip` / `annotation`）：',
    '  ```json',
    '  {',
    '    "path": "docs/spec.md",',
    '    "kind": "disagreement",',
    '    "quote": "需要审校的原文连续片段",',
    '    "text": "Agent: 此处描述与前置章节存在冲突，建议统一口径"',
    '  }',
    '  ```',
    '',
    '## 4. 游戏构建工作台协议（game）',
    `- \`GET ${baseUrl}/api/v1/game/state\``,
    '  读取当前绑定游戏项目的画布结构、节点列表与连线状态。',
    `- \`POST ${baseUrl}/api/v1/game/patch\``,
    '  向当前游戏项目提交增量画布补丁（自动保留并跳过 `locked: true` 红线节点）：',
    '  ```json',
    '  {',
    '    "patch": {',
    '      "createNodes": [],',
    '      "updateNodes": [],',
    '      "createEdges": []',
    '    }',
    '  }',
    '  ```',
    '',
    '## 5. 小说创作工作台协议（novel）',
    `- \`GET ${baseUrl}/api/v1/novel/status\``,
    '  获取小说设定库绑定路径及小说内嵌 Agent 服务端口，便于按需衔接小说创作工具链。',
    '',
    '## 6. 协作守则',
    '- 先调用 `GET /api/v1/status` 核对目标工作台目录与写入权限后再执行变更。',
    '- 写入文档批注时尽量摘录正文原句到 `quote` 字段，以便客户端自动完成正文高亮与 SVG 原文连线。',
    '- 严禁越权访问工作台绑定目录之外的路径，所有修改保持小步、可审查、可回退。'
  ].join('\n');
}
