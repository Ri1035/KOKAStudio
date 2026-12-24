'use client'

import { useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { BookOpen, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { toast } from 'sonner'
import { StudioCornerTrigger } from '@studio/shared/shell/StudioCornerTrigger'
import { WorkspaceGuideModal } from '@studio/shared/guides/WorkspaceGuideModal'
import { useSettingsTrigger } from '@/components/layout/SettingsTriggerContext'
import { useProjectMeta } from '@/features/project'
import { InspirationQuickNote } from '@/features/inspirations'
import { useSettings } from '@/lib/settings'
import { useVault } from '@/lib/vault/vault-provider'
import { installDemoProject } from '@/features/canvas-index/demo-project'
import { clearWorkspaceCanvasBoards } from '@/features/canvas-index/storage'
import { hashWorkspaceRoot } from '@/features/canvas-index/board-model'
import { loadWorldlines } from '@/features/worldlines/store'
import { MenuBarSearch } from './MenuBarSearch'
import { MenuBarMenus } from './MenuBarMenus'

/**
 * 顶栏外壳：三合一左上角主图标入口 + 侧栏折叠按钮 + 小说工作台图标 + 作品名 + 菜单 + 搜索 + 使用指南 + 灵感便签。
 */
export function MenuBar() {
  const { openSettings } = useSettingsTrigger()
  const { meta } = useProjectMeta()
  const { settings, updateSetting } = useSettings()
  const vault = useVault()
  const [guideOpen, setGuideOpen] = useState(false)
  const [loadingDemo, setLoadingDemo] = useState(false)

  const handleLoadNovelDemo = (forceReset = false) => {
    if (loadingDemo) return
    setLoadingDemo(true)
    void (async () => {
      try {
        const bundled = await invoke<{
          workspaceId?: string
          path?: string
          sourcePath?: string
          copied?: boolean
        }>('core_install_bundled_example', { workspaceId: 'novel', forceReset })
        if (
          bundled?.workspaceId === 'novel' &&
          typeof bundled.path === 'string' &&
          typeof bundled.sourcePath === 'string' &&
          bundled.sourcePath.length > 0
        ) {
          if (forceReset) {
            await clearWorkspaceCanvasBoards(hashWorkspaceRoot(bundled.path))
          }
          await vault.openFolder(bundled.path, { announce: false, report: false })
          await loadWorldlines(true)
          setGuideOpen(false)
          toast.success(
            forceReset
              ? '已重置并载入随包全功能示例《纸上港编年史》'
              : '已打开随包全功能示例《纸上港编年史》',
            { description: bundled.path },
          )
          return
        }
      } catch {
        // 若当前环境未找到随包示例目录，回退至桌面端本地示例目录生成
      }

      const demo = await invoke<{ path: string; fresh: boolean }>('create_demo_vault')
      await vault.openFolder(demo.path, { announce: false, report: false })
      if (demo.fresh) {
        const installed = await installDemoProject()
        if (installed) {
          const reloaded = await vault.rescan(demo.path)
          if (reloaded.status !== 'reloaded') {
            throw new Error(
              reloaded.status === 'failed'
                ? reloaded.error
                : '示例已写入，但当前界面刷新被未保存的改动拦截',
            )
          }
        }
      }
      setGuideOpen(false)
      toast.success('示例小说《纸上港》已载入')
    })()
      .catch((error: unknown) =>
        toast.error('示例没有载入', {
          description: error instanceof Error ? error.message : String(error),
        }),
      )
      .finally(() => setLoadingDemo(false))
  }

  return (
    <>
      <nav
        data-menubar
        className="max-md:hidden relative flex h-12 shrink-0 items-center justify-between gap-2 border-b border-line-soft bg-transparent px-3"
      >
        <div className="flex min-w-0 shrink items-center gap-2">
          <StudioCornerTrigger />
          <div
            className="h-4 w-px shrink-0"
            style={{ backgroundColor: 'var(--koka-border-strong)' }}
          />
          <button
            type="button"
            data-testid="novel-toggle-sidebar-btn"
            onClick={() => updateSetting('sidebarVisible', !settings.sidebarVisible)}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-[var(--oc-hover)] hover:text-ink cursor-pointer"
            title={settings.sidebarVisible ? '收起左侧导航栏 (Ctrl+B)' : '展开左侧导航栏 (Ctrl+B)'}
            aria-label={settings.sidebarVisible ? '收起左侧导航栏' : '展开左侧导航栏'}
          >
            {settings.sidebarVisible ? (
              <PanelLeftClose size={15} strokeWidth={2} />
            ) : (
              <PanelLeftOpen size={15} strokeWidth={2} />
            )}
          </button>
          <img
            src="./icons/woc-novel.svg"
            alt="小说创作"
            className="h-6 w-6 shrink-0 rounded-md border border-slate-300 bg-white object-contain p-0.5 shadow-sm dark:border-slate-600"
          />
          <button
            type="button"
            onClick={() => openSettings('world')}
            className="truncate bg-transparent px-1 font-serif text-ui font-semibold text-ink transparent-text transition-colors hover:bg-transparent hover:text-ink-muted"
            title="世界观与作品信息设置（小说创作设置）"
          >
            {meta.worldName.trim() || '小说创作'}
          </button>
          <MenuBarMenus />
        </div>

        <MenuBarSearch />

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            data-testid="novel-guide-btn"
            onClick={() => setGuideOpen(true)}
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-caption text-ink-muted transition-colors hover:bg-[var(--oc-hover)] hover:text-ink cursor-pointer"
            title="小说创作使用指南与内置示例《纸上港》"
            aria-label="小说创作使用指南"
          >
            <BookOpen size={14} strokeWidth={2} />
            <span className="hidden xl:inline">指南</span>
          </button>
          <InspirationQuickNote />
        </div>
      </nav>

      <WorkspaceGuideModal
        workspaceId="novel"
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        onLoadDemo={() => handleLoadNovelDemo(false)}
        onResetDemo={() => handleLoadNovelDemo(true)}
        loadingDemo={loadingDemo}
      />
    </>
  )
}
