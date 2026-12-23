'use client'

import { StudioCornerTrigger } from '@studio/shared/shell/StudioCornerTrigger'
import { useSettingsTrigger } from '@/components/layout/SettingsTriggerContext'
import { useProjectMeta } from '@/features/project'
import { InspirationQuickNote } from '@/features/inspirations'
import { MenuBarSearch } from './MenuBarSearch'
import { MenuBarMenus } from './MenuBarMenus'

/**
 * 顶栏外壳：三合一左上角主图标入口 + 小说工作台图标 + 作品名 + 菜单 + 搜索 + 灵感便签。
 * 已接入 KOKAStudio 原生标题栏体系，移除原无边框自绘窗口控制按钮避免重复关闭键。
 */
export function MenuBar() {
  const { openSettings } = useSettingsTrigger()
  const { meta } = useProjectMeta()

  return (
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
        <img
          src="./icons/woc-novel.svg"
          alt="小说创作"
          className="h-6 w-6 shrink-0 rounded-md border border-slate-300 bg-white object-contain p-0.5 shadow-sm dark:border-slate-600"
        />
        <button
          type="button"
          onClick={() => openSettings('world')}
          className="truncate bg-transparent px-1 font-serif text-ui font-semibold text-ink transparent-text transition-colors hover:bg-transparent hover:text-ink-muted"
          title="世界观与作品信息设置"
        >
          {meta.worldName.trim() || '小说创作'}
        </button>
        <MenuBarMenus />
      </div>

      <MenuBarSearch />

      <div className="flex shrink-0 items-center gap-1">
        <InspirationQuickNote />
      </div>
    </nav>
  )
}
