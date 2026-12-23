'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ChevronDown, FolderInput, FolderOpen, FolderPlus, Loader2, RefreshCw, Sparkles, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'

import { StudioCornerTrigger } from '@studio/shared/shell/StudioCornerTrigger'
import { useVault } from '@/lib/vault/vault-provider'
import { db } from '@/lib/db'
import { installDemoProject, seedDemoProject } from '@/features/canvas-index/demo-project'
import { useImportExport } from '@/components/shared/ImportExportUI'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { BTN_PRIMARY, BTN_QUIET, LOADING_TEXT, ROUND_CONTROL } from '@/lib/ui-tokens'
import { useLegacyImport } from '../hooks/useLegacyImport'

/**
 * 选库/欢迎闸门顶部入口条：
 * 固定放置三合一左上角主图标入口与小说工作台图标，确保在任何状态（欢迎/加载/报错）下
 * 用户都能一键切回「游戏构建」或「文档批注」。
 */
function VaultGateHeader() {
  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-line-soft bg-paper-alt px-3">
      <div className="flex items-center gap-2">
        <StudioCornerTrigger />
        <div
          className="h-4 w-px shrink-0"
          style={{ backgroundColor: 'var(--koka-border-strong)' }}
        />
        <img
          src="./icons/woc-novel.svg"
          alt="小说创作"
          className="h-6 w-6 shrink-0 rounded-md border border-slate-300 bg-white object-contain p-0.5 shadow-sm dark:border-slate-600"
        />
        <span className="font-serif text-ui font-semibold text-ink">小说创作</span>
      </div>
    </header>
  )
}

/**
 * 启动闸门。
 *
 * - 桌面端绑定本地文件夹作为笔记库；未绑定时展示欢迎引导与「体验示例库（《纸上港》）」入口
 * - 若桌面端暂未绑定文件夹或演示命令不可用，支持无缝进入本地演示模式（《纸上港》）
 * - 浏览器预览环境自动透传，并在首次空库时自动播种《纸上港》示例库
 */
export function VaultGate({ children }: { children: ReactNode }) {
  const { supported, status, name, error, openFolder, createFolder, migrateLegacy, rescan } = useVault()
  const [orphanCount, setOrphanCount] = useState(0)
  const [orphanReady, setOrphanReady] = useState(false)
  const [demoBusy, setDemoBusy] = useState(false)
  const [demoBypass, setDemoBypass] = useState(false)
  const autoDemoRef = useRef(false)
  const browserSeedRef = useRef(false)

  /** 浏览器预览模式首次空库自动播种《纸上港》，保证开箱即用无空白 */
  useEffect(() => {
    if (supported || browserSeedRef.current) return
    browserSeedRef.current = true
    if (typeof window !== 'undefined' && window.localStorage.getItem('woc-browser-demo-seeded') === '1') {
      return
    }
    void seedDemoProject()
      .then((board) => {
        if (board !== null) {
          return installDemoProject().catch(() => undefined)
        }
        return undefined
      })
      .then(() => {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem('woc-browser-demo-seeded', '1')
        }
      })
      .catch(() => {
        // 已有内容或浏览器 IndexedDB 不可用时静默继续
      })
  }, [supported])

  /** 新建独立示例笔记库并载入《纸上港》；若桌面端暂未注册示例库命令则自动降级进入内置演示模式。 */
  const openDemoVault = useCallback(async (): Promise<boolean> => {
    if (demoBusy) return false
    setDemoBusy(true)
    try {
      let demo: { path: string; fresh: boolean } | null = null
      try {
        demo = await invoke<{ path: string; fresh: boolean }>('create_demo_vault')
      } catch {
        demo = null
      }

      if (demo === null) {
        try {
          await installDemoProject()
        } catch {
          // 已有本地示例数据时直接进入
        }
        setDemoBypass(true)
        toast.success('已进入《纸上港》示例库演示模式', {
          description: '文件 › 打开本地文件夹 可随时绑定本机目录',
        })
        return true
      }

      await openFolder(demo.path, { announce: false, report: false })
      if (demo.fresh) {
        await installDemoProject()
        const reload = await rescan(demo.path)
        if (reload.status !== 'reloaded') {
          throw new Error(reload.status === 'failed' ? reload.error : '示例已写入，但重载被未保存的改动拦截')
        }
        toast.success('示例小说《纸上港》已载入', {
          description: '文件 › 打开本地文件夹 可以切换到自己的笔记库',
        })
      } else {
        toast.success('已打开《纸上港》示例笔记库', {
          description: '文件 › 打开本地文件夹 可以切换到自己的笔记库',
        })
      }
      return true
    } catch (reason) {
      toast.error('示例没有载入', {
        description: reason instanceof Error ? reason.message : String(reason),
      })
      return false
    } finally {
      setDemoBusy(false)
    }
  }, [demoBusy, openFolder, rescan])

  const { start: startLegacy, dialog: legacyDialog, migrating } = useLegacyImport()

  const {
    handleExport,
    handleImportClick,
    dialog: importDialog,
  } = useImportExport({
    onImported: (_result, strategy) => void migrateLegacy({ strategy }),
  })

  useEffect(() => {
    if (!supported || status !== 'idle') return
    let cancelled = false
    void Promise.all([
      db.characters.count(),
      db.events.count(),
      db.countries.count(),
      db.worldEntries.count(),
      db.tags.count(),
      db.periods.count(),
    ]).then((counts) => {
      if (cancelled) return
      setOrphanCount(counts.reduce((sum, n) => sum + n, 0))
      setOrphanReady(true)
    })
    return () => { cancelled = true }
  }, [supported, status])

  /** 首次启动自动进入《纸上港》示例库，开箱即可体验完整创作台。 */
  useEffect(() => {
    if (!supported || status !== 'idle' || !orphanReady || orphanCount > 0 || demoBypass) return
    if (autoDemoRef.current) return
    if (window.localStorage.getItem('woc-demo-auto-opened') === '1') return
    autoDemoRef.current = true
    window.setTimeout(() => {
      void openDemoVault().then((ok) => {
        if (ok) window.localStorage.setItem('woc-demo-auto-opened', '1')
      })
    }, 0)
  }, [supported, status, orphanReady, orphanCount, demoBypass, openDemoVault])

  if (!supported || demoBypass) return <>{children}</>
  if (status === 'ready') return <>{children}</>

  const loading = status === 'booting' || status === 'loading'

  if (loading) {
    return (
      <div className="flex h-full w-full flex-col bg-paper">
        <VaultGateHeader />
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6">
          <Loader2 size={18} strokeWidth={2} className="animate-spin text-ink-muted" />
          <div className="flex flex-col items-center gap-1">
            <p className={LOADING_TEXT}>
              {migrating
                ? '正在写入文件夹…'
                : `正在载入${name === null ? '文件夹…' : `：${name}`}`}
            </p>
            {migrating ? null : (
              <p className="text-micro text-ink-faint">读取文件夹并解析 Markdown 与 frontmatter</p>
            )}
          </div>
        </div>
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="flex h-full w-full flex-col bg-paper">
        <VaultGateHeader />
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6">
          <p className="font-serif text-reading font-bold text-ink">无法载入文件夹</p>
          <p className="max-w-md text-center text-ui text-ink-muted">{error ?? '未知错误'}</p>
          <div className="mt-2 flex flex-col items-center gap-2">
            <button
              type="button"
              className={BTN_PRIMARY}
              disabled={demoBusy}
              onClick={() => void openDemoVault()}
            >
              <Sparkles size={14} strokeWidth={2} />
              体验示例库（《纸上港》）
            </button>
            <button type="button" className={BTN_QUIET} onClick={() => void openFolder()}>
              <FolderOpen size={14} strokeWidth={2} />
              选择其它文件夹
            </button>
            <button type="button" className={BTN_QUIET} onClick={() => void createFolder()}>
              <FolderPlus size={14} strokeWidth={2} />
              新建文件夹
            </button>
          </div>
        </div>
      </div>
    )
  }

  // idle：还没有绑定文件夹
  return (
    <div className="flex h-full w-full flex-col bg-paper">
      <VaultGateHeader />
      <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6">
        <p className="font-serif text-lg font-bold text-ink">选择一个文件夹作为小说笔记库</p>

        <div className="flex w-72 flex-col gap-3">
          {orphanCount > 0 ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-center gap-3">
                <p className="truncate text-caption text-ink-muted">
                  检测到 {orphanCount} 条旧版本数据
                </p>
                <button
                  type="button"
                  className="shrink-0 text-caption text-ink-muted underline-offset-4 transition-colors hover:text-ink hover:underline"
                  onClick={() => void handleExport()}
                >
                  导出备份
                </button>
              </div>
              <div
                className={`flex h-8 w-full items-stretch overflow-hidden bg-paper-card text-ui text-ink ${ROUND_CONTROL}`}
              >
                <button
                  type="button"
                  className="touch-feedback flex min-w-0 flex-1 items-center justify-center gap-1.5 px-3 transition-colors hover:bg-line"
                  onClick={() => void startLegacy()}
                >
                  <FolderInput size={14} strokeWidth={2} />
                  <span className="truncate">备份旧版本数据并导入到…</span>
                </button>
                <span className="my-1.5 w-px shrink-0 bg-line" />
                <DropdownMenu>
                  <DropdownMenuTrigger className="flex w-8 shrink-0 items-center justify-center transition-colors hover:bg-line">
                    <ChevronDown size={13} strokeWidth={2} />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    <DropdownMenuItem onClick={handleImportClick}>导入旧版本备份</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <button
              type="button"
              className={`${BTN_PRIMARY} w-full justify-center`}
              disabled={demoBusy}
              onClick={() => void openDemoVault()}
            >
              {demoBusy ? <Loader2 size={14} strokeWidth={2} className="animate-spin" /> : <Sparkles size={14} strokeWidth={2} />}
              {demoBusy ? '正在载入示例…' : '体验示例库（《纸上港》）'}
            </button>
            <button
              type="button"
              className={`${BTN_QUIET} w-full justify-center`}
              onClick={() => void openFolder()}
            >
              <FolderOpen size={14} strokeWidth={2} />
              打开已有小说笔记库
            </button>
            <button
              type="button"
              className={`${BTN_QUIET} w-full justify-center`}
              onClick={() => void createFolder()}
            >
              <FolderPlus size={14} strokeWidth={2} />
              新建文件夹…
            </button>
          </div>

          {orphanCount > 0 ? (
            <p className="flex items-center justify-center gap-1.5 text-caption text-warning">
              <TriangleAlert size={12} strokeWidth={2} />
              打开或新建文件夹会替换掉旧版数据
            </p>
          ) : null}
        </div>

        {importDialog}
        {legacyDialog}
      </div>
    </div>
  )
}

/** 写盘发生冲突 / 失败时的顶部提示条（不做成模态，别打断创作） */
export function VaultWriteBanner() {
  const { supported, status, writeStatus, flush, adoptDiskVersion } = useVault()
  if (!supported || status !== 'ready') return null
  if (writeStatus.lastError === null) return null

  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-line bg-paper-alt px-4 py-1.5">
      <span className="min-w-0 flex-1 truncate text-caption text-ink-muted">{writeStatus.lastError}</span>
      <button type="button" className={BTN_QUIET} onClick={() => void flush()}>
        <RefreshCw size={13} strokeWidth={2} />
        重试保存
      </button>
      <button type="button" className={BTN_QUIET} onClick={() => void adoptDiskVersion()}>
        采用磁盘版本…
      </button>
    </div>
  )
}
