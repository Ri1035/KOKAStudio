import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const h = vi.hoisted(() => ({
  installed: false,
  loadVault: vi.fn(),
  installDemoProject: vi.fn(),
  notifyDataUpdated: vi.fn(),
  probe: vi.fn(),
}))

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async () => ({ path: '/demo-vault', fresh: true })),
  isTauri: () => false,
}))
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }))
vi.mock('@/features/canvas-index/demo-project', () => ({
  installDemoProject: h.installDemoProject,
}))
vi.mock('@/lib/vault/vault-load', () => ({ loadVault: h.loadVault }))
vi.mock('@/lib/vault/vault-fs', () => ({
  isVaultSupported: () => true,
  vaultFs: { probe: h.probe },
}))
vi.mock('@/lib/vault/vault-persist', () => ({
  discardConflict: vi.fn(),
  drainVaultWrites: vi.fn(async () => ({ written: 0, movedToTrash: 0, restored: 0, removed: 0, conflicts: [], errors: [] })),
  currentStatus: () => ({ pending: 0, flushing: false, lastError: null, lastFlushedAt: null }),
  installVaultPersist: vi.fn(),
  subscribeVaultWriteStatus: () => () => {},
}))
vi.mock('@/lib/vault/vault-registry', () => ({
  lastVaultPath: () => null,
  listRecentVaults: () => [],
  rememberVault: vi.fn(),
  vaultNameFromPath: (path: string) => path,
}))
vi.mock('@/lib/vault/export-dir', () => ({ exportLegacyToFolder: vi.fn() }))
vi.mock('@/lib/vault/legacy-backup', () => ({ backupLegacyData: vi.fn(async () => null) }))
vi.mock('@/lib/image-service', () => ({ setVaultImageContext: vi.fn() }))
vi.mock('@/lib/data-events', () => ({ notifyDataUpdated: h.notifyDataUpdated }))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/db', () => ({
  db: Object.fromEntries(['characters', 'events', 'countries', 'worldEntries', 'tags', 'periods'].map((table) => [
    table, { count: vi.fn(async () => 0) },
  ])),
}))
vi.mock('@/features/vault/hooks/useLegacyImport', () => ({
  useLegacyImport: () => ({ start: vi.fn(), dialog: null, migrating: false }),
}))
vi.mock('@/components/shared/ImportExportUI', () => ({
  useImportExport: () => ({ handleExport: vi.fn(), handleImportClick: vi.fn(), dialog: null }),
}))

import { createVaultSession } from '@/lib/vault/vault-session'
import { VaultProvider, useVault } from '@/lib/vault/vault-provider'
import { VaultGate } from '@/features/vault/components/VaultGate'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

type VaultApi = ReturnType<typeof useVault>

let root: Root | null = null
let container: HTMLDivElement | null = null

beforeEach(() => {
  window.localStorage.setItem('woc-demo-auto-opened', '1')
  h.installed = false
  h.loadVault.mockReset()
  h.installDemoProject.mockReset()
  h.installDemoProject.mockImplementation(async () => { h.installed = true })
  h.notifyDataUpdated.mockReset()
  h.probe.mockReset()
  h.probe.mockResolvedValue({ exists: true, isDir: true, hasMarker: true })
  h.loadVault.mockImplementation(async (path: string) => ({
    scan: {},
    session: createVaultSession(path),
    counts: h.installed
      ? { characters: 5, countries: 1, events: 11, worldEntries: 20, tags: 6 }
      : { characters: 0, countries: 0, events: 0, worldEntries: 0, tags: 0 },
    warnings: [],
    otherFiles: [],
    dirs: [],
    truncated: false,
  }))
})

afterEach(async () => {
  if (root !== null) await act(async () => { root?.unmount() })
  root = null
  container?.remove()
  container = null
  window.localStorage.clear()
})

test('首次安装示例后用显式路径重载，当前会话直接看到完整实体', async () => {
  let api: VaultApi | null = null
  function Probe() {
    api = useVault()
    return null
  }
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => {
    root?.render(React.createElement(
      QueryClientProvider,
      { client: queryClient },
      React.createElement(
        VaultProvider,
        null,
        React.createElement(Probe),
        React.createElement(VaultGate, null, React.createElement('main', null, 'workbench')),
      ),
    ))
  })
  const getApi = (): VaultApi => {
    if (api === null) throw new Error('VaultProvider 未挂载')
    return api
  }
  expect(getApi().root).toBeNull()

  const cornerTrigger = container.querySelector('[data-testid="studio-corner-trigger"]')
  expect(cornerTrigger).not.toBeNull()

  const button = Array.from(container.querySelectorAll('button'))
    .find((item) => item.textContent?.includes('体验示例库'))
  expect(button).toBeDefined()
  await act(async () => {
    button?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })

  expect(h.installDemoProject).toHaveBeenCalledTimes(1)
  expect(h.loadVault).toHaveBeenCalledTimes(2)
  expect(h.loadVault).toHaveBeenNthCalledWith(1, '/demo-vault')
  expect(h.loadVault).toHaveBeenNthCalledWith(2, '/demo-vault')
  expect(getApi().root).toBe('/demo-vault')
  expect(getApi().status).toBe('ready')
  expect(getApi().report?.counts).toMatchObject({ characters: 5, events: 11, worldEntries: 20 })
  expect(getApi().reportOpen).toBe(false)
  expect(h.notifyDataUpdated).toHaveBeenCalledTimes(2)
})
