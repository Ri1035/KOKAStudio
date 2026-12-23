"use client"

import { createContext, useContext, useState, useCallback, useEffect, useRef, type ReactNode } from "react"
import { invoke } from "@tauri-apps/api/core"
import { toast } from "sonner"
import { useStudioStore } from "@studio/shared/shell/studioStore"
import { isTauri } from "./env"
import { readBlurPreference } from "./blur-preference"
import { DEFAULT_SIDEBAR_WIDTH, clampSidebarWidth } from "./sidebar-width"
import type { EditorLayout } from "./editor-layout"
import type { CoverTintMode } from "./cover/tuning"
import { normalizeTintMode } from "./cover/tuning"
import {
  normalizeEdgeStyle,
  normalizeRelationLineStyle,
  normalizeRelationLineWidth,
  type EdgeStyle,
  type RelationLineStyle,
  type RelationLineWidth,
} from "./edge-style"
import { normalizeRelationLayout, type RelationLayoutMode } from "./relation-layout"
import { isTimelineMode } from "@/features/timeline/modes"
import { normalizeThemePreset, type ThemePresetId } from "./theme/presets"
import { applyThemePreset } from "./theme/apply"
import { applyAppBackground, normalizeBackgroundMode, normalizeBackgroundScrim, type BackgroundMode } from "./theme/background"
import { getNovelThemeRoot } from "./theme/root"

const STORAGE_KEY = "oc-studio-settings"

export interface Settings {
  theme: "light" | "dark" | "auto"
  /** 官方主题（只换纸色 / 墨色 / 线色，见 `lib/theme/presets.ts` 与 `docs/主题.md`） */
  themePreset: ThemePresetId
  /** 应用级背景图（压缩后的 data URL；空 = 无背景） */
  backgroundImage: string
  backgroundMode: BackgroundMode
  /** 背景遮罩强度：0.15–0.75，越高越能读字 */
  backgroundScrim: number
  cloudSyncEnabled: boolean
  syncServerUrl: string
  autoStart: boolean
  sidebarVisible: boolean
  sidebarWidth: number
  /** 编辑界面样式；默认「自动」（≥1280 多栏，否则全屏） */
  editorLayout: EditorLayout
  /**
   * 关系图鼠标模式（docs/关系图.md §6.1，来自 PR #5 的框选能力）
   * - `left-pan`：左键拖动画布平移，Shift + 拖动框选（默认，和大多数画布一致）
   * - `right-pan`：右键拖动画布平移，左键直接框选
   */
  mouseMode: 'left-pan' | 'right-pan'
  /** 关系图边型：直线（默认）/ 正交 / 曲线，见 `EdgeStyle` */
  edgeStyle: EdgeStyle
  /** 关系图布局：力导向（默认）/ 环形 / 径向 / 树形 */
  relationLayout: RelationLayoutMode
  /** 关系图线型与线宽（与画布边同一套样式语言） */
  relationLineStyle: RelationLineStyle
  relationLineWidth: RelationLineWidth
  /** 时间线密度：简 = 只有标题；详 = 标题 + 时间 + 参与者数量 */
  timelineDetail: "simple" | "detailed"
  /** 时间线是否显示参与者轨道（窄屏 / 只看事件时可以关掉） */
  timelineShowTracks: boolean
  /**
   * 时间线轴模式：
   * - `auto`  有多条世界线时铺多行，只有主线时进历史大事年表
   * - `chronicle` 历史大事年表（按年 / 月 / 日纵向排布，折叠空白期，支持多栏对照）
   * - `single` 强制单轴（世界线只做筛选与色点）
   * - `multi`  强制多行（支持按世界线 / 角色 / 标签分轨）
   * - `subway` 地铁图视图（每条线一条轨道，共享事件为换乘站）
   * - `dag`    分支 DAG（事件为节点，关系 / 岔出为边；只读布局）
   * - `radial` 径向（时间映到圆周，世界线层级映到同心环）
   * - `narrative` 叙事（按幕 / 章节与叙事顺序排布，画张力与情绪曲线）
   */
  timelineWorldlineMode:
    | "auto"
    | "chronicle"
    | "single"
    | "multi"
    | "subway"
    | "dag"
    | "radial"
    | "narrative"
  /**
   * 是否允许百年 / 千年跨度下继续放大到周 / 日。
   * 默认关闭：普通作品先看整部跨度，避免一拉就变成一条线。
   */
  timelineLongSpan: boolean
  /**
   * 封面卡（角色 / 国家 / 事件网格）的混色来源：
   * - `auto` 从封面图里取色（有彩度跟着图走，无彩度转中性）
   * - `ink`  固定用设计令牌的墨色，即黑白封面
   */
  coverTintMode: CoverTintMode
  /** 默认海报预设 id（`.ocstudio/exports.json` 的 image 段） */
  defaultImagePresetId: string
  /** 默认网站预设 id（`.ocstudio/exports.json` 的 site 段） */
  defaultSitePresetId: string
  /**
   * 回收站自动清理周期（天）：`7` / `30` / `0`（从不）。
   *
   * 删掉的笔记会被移到 `.ocstudio/trash/<批次>/`，**清理只由这个设置驱动**：
   * 打开笔记库 / 改这个值时会删掉过期批次，其余时候不动手。
   */
  trashRetentionDays: number
  /** 性能 / 压缩模式：默认关闭 = 原图全画质；开启后缩略 / 降采样 / 懒加载（M16 完善管线） */
  performanceMode: boolean
}

const DEFAULT_SETTINGS: Settings = {
  theme: "auto",
  themePreset: "paper",
  backgroundImage: "",
  backgroundMode: "cover",
  backgroundScrim: 0.35,
  cloudSyncEnabled: false,
  syncServerUrl: "",
  autoStart: false,
  sidebarVisible: true,
  sidebarWidth: DEFAULT_SIDEBAR_WIDTH,
  editorLayout: "auto",
  mouseMode: "left-pan",
  edgeStyle: "straight",
  relationLayout: "force",
  relationLineStyle: "solid",
  relationLineWidth: 2,
  timelineDetail: "simple",
  timelineShowTracks: true,
  timelineWorldlineMode: "auto",
  timelineLongSpan: false,
  coverTintMode: "auto",
  defaultImagePresetId: "",
  defaultSitePresetId: "",
  // 默认 30 天：跟以前界面上写的「可在 30 天内恢复」对上，只是现在真的会清
  trashRetentionDays: 30,
  performanceMode: false,
}

const EDGE_STYLE_MIGRATION_KEY = "woc-edge-style-straight-v1"

/** 旧默认是正交；升级后第一次启动切到直线，之后用户再选正交会正常保留。 */
function migrateEdgeStyle(value: unknown): EdgeStyle {
  const normalized = normalizeEdgeStyle(value)
  if (typeof window === "undefined") return normalized
  try {
    if (window.localStorage.getItem(EDGE_STYLE_MIGRATION_KEY) === "1") return normalized
    window.localStorage.setItem(EDGE_STYLE_MIGRATION_KEY, "1")
  } catch {
    return normalized
  }
  return normalized === "orthogonal" ? "straight" : normalized
}

function loadSettings(): Settings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Settings>
      const merged = { ...DEFAULT_SETTINGS, ...parsed }
      return {
        ...merged,
        sidebarWidth: clampSidebarWidth(merged.sidebarWidth),
        // 手改过 localStorage 的旧值不让它把「边型」带到非法状态
        edgeStyle: migrateEdgeStyle(merged.edgeStyle),
        relationLayout: normalizeRelationLayout(merged.relationLayout),
        relationLineStyle: normalizeRelationLineStyle(merged.relationLineStyle),
        relationLineWidth: normalizeRelationLineWidth(merged.relationLineWidth),
        // 时间线密度只认两档，旧值 / 坏值回「简」
        timelineDetail: merged.timelineDetail === "detailed" ? "detailed" : "simple",
        timelineShowTracks: merged.timelineShowTracks !== false,
        timelineWorldlineMode:
          merged.timelineWorldlineMode === "auto" ||
          isTimelineMode(merged.timelineWorldlineMode)
            ? merged.timelineWorldlineMode
            : "auto",
        timelineLongSpan: merged.timelineLongSpan === true,
        // 老版本存的是 ink（固定墨色），现在黑白跟主题走
        coverTintMode: normalizeTintMode(merged.coverTintMode),
        // 手删过主题 / 导入坏值时不要留一个没有令牌的界面
        themePreset: normalizeThemePreset(merged.themePreset),
        backgroundImage: typeof merged.backgroundImage === "string" ? merged.backgroundImage : "",
        backgroundMode: normalizeBackgroundMode(merged.backgroundMode),
        backgroundScrim: normalizeBackgroundScrim(merged.backgroundScrim),
        defaultImagePresetId: typeof merged.defaultImagePresetId === 'string' ? merged.defaultImagePresetId : '',
        defaultSitePresetId: typeof merged.defaultSitePresetId === 'string' ? merged.defaultSitePresetId : '',
        // 只认 7 / 30 / 0（从不）；坏值回落 30
        trashRetentionDays: [7, 30, 0].includes(merged.trashRetentionDays) ? merged.trashRetentionDays : 30,
        performanceMode: merged.performanceMode === true,
      }
    }
  } catch {
    // corrupted data, fall through
  }
  return DEFAULT_SETTINGS
}

/** 只提醒一次：存储坏掉时每次改设置都弹一条会很吵 */
let saveFailedWarned = false

function saveSettings(settings: Settings): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch (error) {
    // 存不进去必须说一声：界面已经变了，重启却会回退 —— 用户会以为「设置自己变回去了」
    console.error("[settings] 保存设置失败", error)
    if (!saveFailedWarned) {
      saveFailedWarned = true
      toast.error("设置没能保存到本机", {
        description: "浏览器存储不可用或已满，本次改动在重启后会回到旧值。",
      })
    }
  }
}

interface SettingsContextValue {
  settings: Settings
  updateSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void
}

const SettingsContext = createContext<SettingsContextValue>({
  settings: DEFAULT_SETTINGS,
  updateSetting: () => {},
})

export function useSettings(): SettingsContextValue {
  return useContext(SettingsContext)
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => loadSettings())
  const studioColorMode = useStudioStore((s) => s.colorMode)
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace)
  const prevStudioModeRef = useRef(studioColorMode)

  useEffect(() => {
    saveSettings(settings)
  }, [settings])

  // 当 KOKAStudio 全局主题明暗模式切换时，自动同步小说工作台明暗态
  useEffect(() => {
    if (prevStudioModeRef.current !== studioColorMode) {
      prevStudioModeRef.current = studioColorMode
      setSettings((prev) => (prev.theme === "auto" ? prev : { ...prev, theme: "auto" }))
    }
  }, [studioColorMode])

  useEffect(() => {
    const applyTheme = () => {
      const target = getNovelThemeRoot()
      if (!target) return
      // 当设置跟随系统/宿主（auto）时，与 KOKAStudio 的 colorMode 严格保持一致；
      // 且全部暗色类与变量仅施加在 `.ws-novel` 容器上，绝不覆盖全局 `<html>` 防止串色。
      const isDark =
        settings.theme === "auto"
          ? studioColorMode === "dark"
          : settings.theme === "dark"

      target.classList.toggle("dark", isDark)
      target.setAttribute("data-theme", isDark ? "dark" : "light")
      applyThemePreset(settings.themePreset, isDark)
      applyAppBackground(
        settings.backgroundImage,
        settings.backgroundMode,
        settings.backgroundScrim,
        isDark,
      )

      if (isTauri() && activeWorkspace === "novel") {
        try {
          const enabled = readBlurPreference()
          invoke<boolean>("update_blur_effect", { enabled, isDark })
            .then((applied) => {
              target.classList.toggle("tauri-mica", applied)
            })
            .catch(() => {})
          invoke("remember_theme", { isDark }).catch(() => {})
        } catch {}
      }
    }
    applyTheme()
  }, [
    settings.theme,
    settings.themePreset,
    settings.backgroundImage,
    settings.backgroundMode,
    settings.backgroundScrim,
    studioColorMode,
    activeWorkspace,
  ])

  const updateSetting = useCallback(
    <K extends keyof Settings>(key: K, value: Settings[K]) => {
      setSettings((prev) => ({ ...prev, [key]: value }))
    },
    [],
  )

  return (
    <SettingsContext.Provider value={{ settings, updateSetting }}>
      {children}
    </SettingsContext.Provider>
  )
}
