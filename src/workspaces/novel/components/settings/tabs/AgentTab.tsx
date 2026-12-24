'use client'

/**
 * 设置 › Agent 接入。
 *
 * 本机 HTTP / MCP 默认允许外部写入（v0.27 起取消审批），
 * 写入直接用 agent:external 身份落盘并留 journal；用户可在设置里关闭成只读。
 */
import { useCallback, useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { Copy, RefreshCw } from 'lucide-react'
import { isTauri } from '@/lib/env'
import { buildAgentPrompt, buildMcpConfig } from '@/lib/agent-http/prompt'
import { externalWritesEnabled, setExternalWritesEnabled } from '@/lib/agent-http/approvals'
import { syncAgentHttpWrites } from '@/lib/agent-http/bridge'
import { SWITCH_CLASSES, SWITCH_DOT } from '../controls'
import {
  INPUT_BOX,
  ROUND_CONTROL,
  SETTINGS_FIELD,
  SETTINGS_FIELD_GROUP_FIRST,
  SETTINGS_HINT,
  SETTINGS_LABEL,
} from '@/lib/ui-tokens'

interface AgentInfo {
  running: boolean
  port: number
  discovery: string
  mcpScript: string
  vault: string | null
  requests: number
  lastSeen: number
}

const EMPTY: AgentInfo = {
  running: false,
  port: 0,
  discovery: '',
  mcpScript: '',
  vault: null,
  requests: 0,
  lastSeen: 0,
}

function agoText(ts: number): string {
  if (!ts) return '还没有 agent 请求'
  const seconds = Math.max(1, Math.round((Date.now() - ts) / 1000))
  if (seconds < 60) return `${seconds} 秒前有请求`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} 分钟前有请求`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} 小时前有请求`
  return `${Math.round(hours / 24)} 天前有请求`
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.append(area)
    area.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    area.remove()
    return ok
  }
}

export function AgentTab() {
  const desktop = isTauri()
  const [info, setInfo] = useState<AgentInfo>(EMPTY)
  const [loaded, setLoaded] = useState(false)
  const [writes, setWrites] = useState(() => externalWritesEnabled())
  const [note, setNote] = useState('')

  const say = useCallback((text: string) => {
    setNote(text)
    window.setTimeout(() => setNote(''), 2600)
  }, [])

  const load = useCallback(async () => {
    if (!desktop) {
      setLoaded(true)
      return
    }
    try {
      const next = await invoke<AgentInfo>('agent_http_info')
      setInfo(next)
    } catch {
      setInfo(EMPTY)
    } finally {
      setLoaded(true)
    }
  }, [desktop])

  useEffect(() => {
    void load()
    if (!desktop) return
    const timer = window.setInterval(() => void load(), 5000)
    return () => window.clearInterval(timer)
  }, [desktop, load])

  const copy = async (text: string, label: string) => {
    say((await copyText(text)) ? `${label}已复制` : '复制失败')
  }

  if (!desktop) {
    return (
      <p className={SETTINGS_HINT}>请在 KOKAStudio 桌面端中打开本地笔记库后启用本机 Agent 接口。</p>
    )
  }

  const prompt = buildAgentPrompt({
    discovery: info.discovery,
    port: info.port,
    vault: info.vault,
  })
  const mcp = buildMcpConfig({
    script: info.mcpScript || '<安装目录>\\resources\\woc-agent-mcp.mjs',
  })

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-panel border border-line bg-paper-card p-3">
        <p className="text-ui leading-5 text-ink">外部 Agent 接入不需要控制桌面，也不走网页。</p>
        <ol className="mt-2 list-decimal space-y-1 pl-4 text-caption leading-5 text-ink-muted">
          <li>先启动桌面版并打开笔记库；关闭应用后接口不可用。</li>
          <li>普通 HTTP 客户端：复制“提示词”，按里面的发现文件和地址读取。</li>
          <li>MCP 客户端：复制“MCP 配置”到 Claude / Cursor；需要系统安装 Node 20+。</li>
        </ol>
        <p className={`${SETTINGS_HINT} mt-2`}>
          服务只监听 127.0.0.1，本机进程免令牌直连（自动拒绝浏览器跨域请求）；外部写入默认开启，写入会以 agent:external 留痕。
        </p>
      </div>

      <div className={SETTINGS_FIELD_GROUP_FIRST}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${info.running ? 'bg-[var(--oc-accent-3)]' : 'bg-line'}`}
              aria-hidden
            />
            <span className={SETTINGS_LABEL}>{info.running ? `运行中 · 端口 ${info.port}` : '未运行'}</span>
          </div>
          <button
            type="button"
            className={`${ROUND_CONTROL} inline-flex h-7 items-center gap-1 border border-line px-2 text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]`}
            onClick={() => void load()}
          >
            <RefreshCw size={12} strokeWidth={2} />
            刷新
          </button>
        </div>
        <p className={SETTINGS_HINT}>
          {loaded ? `${agoText(info.lastSeen)} · 累计 ${info.requests} 次` : '正在读取…'}
        </p>
      </div>

      <div className={SETTINGS_FIELD}>
        <span className={SETTINGS_LABEL}>发现文件</span>
        <div className="flex items-center gap-1">
          <input readOnly value={info.discovery} className={`${INPUT_BOX} min-w-0 flex-1`} />
          <button
            type="button"
            className={`${ROUND_CONTROL} inline-flex h-7 shrink-0 items-center gap-1 border border-line px-2 text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]`}
            onClick={() => void copy(info.discovery, '发现文件路径')}
          >
            <Copy size={12} strokeWidth={2} />
            复制
          </button>
        </div>
        <p className={SETTINGS_HINT}>端口与当前笔记库都写在这里，外部 agent 先读它即可免令牌直连。</p>
      </div>

      <div className={SETTINGS_FIELD}>
        <span className={SETTINGS_LABEL}>复制提示词</span>
        <button
          type="button"
          className={`${ROUND_CONTROL} inline-flex h-7 w-fit items-center gap-1 border border-line px-2 text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]`}
          onClick={() => void copy(prompt, '提示词')}
        >
          <Copy size={12} strokeWidth={2} />
          复制给普通 agent
        </button>
        <p className={SETTINGS_HINT}>不需要 MCP 的客户端：粘贴后按 HTTP 接口读取。</p>
      </div>

      <div className={SETTINGS_FIELD}>
        <span className={SETTINGS_LABEL}>复制 MCP 配置</span>
        <button
          type="button"
          className={`${ROUND_CONTROL} inline-flex h-7 w-fit items-center gap-1 border border-line px-2 text-caption text-ink transition-colors hover:bg-[var(--oc-hover)]`}
          onClick={() => void copy(mcp, 'MCP 配置')}
        >
          <Copy size={12} strokeWidth={2} />
          复制到 Claude / Cursor
        </button>
        <p className={SETTINGS_HINT}>
          MCP 桥需要系统安装 Node 20+；脚本随应用发行，路径已写进配置。
        </p>
      </div>

      <div className={SETTINGS_FIELD}>
        <span className={SETTINGS_LABEL}>外部写入</span>
        <div className="flex items-center justify-between gap-3">
          <span className="text-caption text-ink">允许外部 Agent 请求写入</span>
          <button
            type="button"
            role="switch"
            aria-checked={writes}
            className={`${SWITCH_CLASSES.base} ${writes ? SWITCH_CLASSES.on : SWITCH_CLASSES.off}`}
            onClick={() => {
              const next = !writes
              setWrites(next)
              setExternalWritesEnabled(next)
              syncAgentHttpWrites(next)
              say(next ? '外部写入已开启：写入会直接落盘并留痕' : '外部写入已关闭：外部只能读')
            }}
          >
            <span className={`${SWITCH_DOT} ${writes ? 'translate-x-[18px] bg-paper' : 'translate-x-[2px]'}`} />
          </button>
        </div>
        <p className={SETTINGS_HINT}>默认开启；关闭后外部 agent 只能读。写入以 agent:external 留痕。</p>
      </div>

      <div className={SETTINGS_FIELD}>
        <span className={SETTINGS_LABEL}>边界</span>
        <p className={SETTINGS_HINT}>
          默认允许写入；关闭即只读。所有写入保留 journal 与 actor。
        </p>
      </div>

      {note ? <p className="text-caption text-ink-muted">{note}</p> : null}
    </div>
  )
}
