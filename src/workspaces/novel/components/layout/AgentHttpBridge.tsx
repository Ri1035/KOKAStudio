'use client'

import { useEffect } from 'react'
import { startAgentHttpBridge } from '@/lib/agent-http/bridge'

/**
 * 本机 Agent 接入的前端桥。
 *
 * 挂在 `VaultGate` **外面**：还没打开笔记库时，外部 agent 也能拿到运行状态与空库列表，
 * 而不是等到进入主界面才连得上。
 */
export function AgentHttpBridge() {
  useEffect(() => {
    void startAgentHttpBridge()
  }, [])
  return null
}
