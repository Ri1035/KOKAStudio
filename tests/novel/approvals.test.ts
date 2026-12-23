import { beforeEach, describe, expect, it, vi } from 'vitest'

const resolveMock = vi.fn()

vi.mock('@/plugins/agent/host/library-tools', () => ({
  resolveLibraryTool: (...args: unknown[]) => resolveMock(...args),
}))

beforeEach(() => {
  vi.resetModules()
  window.localStorage.clear()
  resolveMock.mockReset()
})

async function load() {
  return import('@/lib/agent-http/approvals')
}

describe('外部 Agent 写入开关', () => {
  it('默认开启：没有存过设置也允许写', async () => {
    const approvals = await load()
    expect(approvals.externalWritesEnabled()).toBe(true)
  })

  it('关闭后只读，写入直接拒绝', async () => {
    const approvals = await load()
    approvals.setExternalWritesEnabled(false)
    expect(approvals.externalWritesEnabled()).toBe(false)
    await expect(
      approvals.runExternalWrite('library_set_fields', { kind: 'character', id: 1 }),
    ).rejects.toThrow(/已关闭/)
    expect(resolveMock).not.toHaveBeenCalled()
  })

  it('开启时直接用 agent:external 执行，不再排队', async () => {
    const approvals = await load()
    approvals.setExternalWritesEnabled(true)
    resolveMock.mockResolvedValue({ data: { updated: 1 }, content: 'ok', isError: false })
    const result = await approvals.runExternalWrite('library_set_fields', {
      kind: 'character',
      id: 1,
      fields: { name: '林知遥' },
    })
    expect(result).toEqual({ data: { updated: 1 }, content: 'ok', isError: false })
    expect(resolveMock).toHaveBeenCalledWith(
      'library_set_fields',
      { kind: 'character', id: 1, fields: { name: '林知遥' } },
      { actor: 'agent:external', requireAssistant: false },
    )
  })

  it('写工具白名单包含别名入口', async () => {
    const approvals = await load()
    expect(approvals.isExternalWriteTool('library_create')).toBe(true)
    expect(approvals.isExternalWriteTool('library_set_custom')).toBe(true)
    expect(approvals.isExternalWriteTool('library_import_image')).toBe(true)
    expect(approvals.isExternalWriteTool('library_search')).toBe(false)
  })
})
