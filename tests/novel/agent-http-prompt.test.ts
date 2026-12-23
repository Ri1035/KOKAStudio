import { describe, expect, it } from 'vitest'
import { buildAgentPrompt, buildMcpConfig } from '@/lib/agent-http/prompt'

describe('agent http prompt', () => {
  it('提示词包含发现文件、端口、库与只读边界', () => {
    const text = buildAgentPrompt({
      discovery: 'C:\\Users\\koka\\AppData\\Roaming\\com.ocstudio.ocstudio\\agent.json',
      port: 32123,
      vault: 'C:\\Users\\koka\\Documents\\novel',
    })
    expect(text).toContain('agent.json')
    expect(text).toContain('32123')
    expect(text).toContain('C:\\Users\\koka\\Documents\\novel')
    expect(text).toContain('/api/woc/rpc')
    expect(text).toContain('无需令牌')
    expect(text).not.toContain('Authorization: Bearer')
    expect(text).toContain('写入默认开启')
    expect(text).toContain('status.writes')
    expect(text).toContain('list 始终返回数组')
    expect(text).toContain('YYYY-MM-DD')
  })

  it('未启动时用占位端口，未开库时给出提示', () => {
    const text = buildAgentPrompt({ discovery: '', port: 0, vault: null })
    expect(text).toContain('<端口>')
    expect(text).toContain('还没打开笔记库')
    expect(text).toContain('%APPDATA%')
  })

  it('MCP 配置是合法 JSON，命令与脚本路径齐全', () => {
    const raw = buildMcpConfig({ script: 'C:\\app\\resources\\woc-agent-mcp.mjs' })
    const parsed = JSON.parse(raw) as {
      mcpServers: Record<string, { command: string; args: string[] }>
    }
    const entry = parsed.mcpServers['woc-studio-ri']
    expect(entry.command).toBe('node')
    expect(entry.args).toEqual(['C:\\app\\resources\\woc-agent-mcp.mjs'])
  })
})
