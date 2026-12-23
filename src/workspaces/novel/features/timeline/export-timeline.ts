/**
 * 时间线 PNG 导出 —— **离线重绘**，和关系图导出同一套做法（不截屏、不引第三方）。
 *
 * 布局数字与页面同源：`constants.ts` 的泳道高度 / 左右边距、`utils.ts` 的 `parseYear` /
 * `assignLanes` / `buildYearTicks` / `isLightColor`，时期色板取 `types.ts` 的 `PERIOD_COLORS`；
 * 多线 / 地铁复用 `worldline-layout`，DAG 复用 `dag-model`，页面与导出不会给出不同布局。
 * 差别只有一个：页面上会按缩放把事件聚成「桶」，导出**永远逐年排布** —— 导出是给人看的
 * 一张图，不是可滚动的控件，聚成桶反而看不出时间点。
 */
import type { Period } from '@/types'
import { PERIOD_COLORS } from '@/types'
import { normalizeHexColor } from '@/lib/custom-color'
import { isNovelDarkActive } from '@/lib/theme/root'
import {
  LEFT_PADDING,
  RIGHT_PADDING,
  LANE_HEIGHT,
  MAX_LANES,
  MIN_PX_PER_YEAR,
  YEAR_TICK_HEIGHT,
} from './constants'
import { assignLanes, buildYearTicks, computeDensity, isLightColor, parseYear } from './utils'
import type { TimelineAxisMode, TimelineEvent } from './types'
import { TIMELINE_MODES } from './modes'
import { compareTimelineEvents } from './time-order'
import {
  buildSubwayGeometry,
  buildWorldlineMergeLinks,
  buildWorldlineRows,
  SUBWAY_ROW_HEIGHT,
  SUBWAY_TRACK_OFFSET,
  WORLDLINE_LABEL_WIDTH,
  type WorldlineRow,
} from './worldline-layout'
import { buildRadialLayout } from './radial-layout'
import { buildNarrativeLayout, NARRATIVE_BEATS } from './narrative-layout'
import { buildChronicleModel } from './chronicle-model'
import {
  buildTimelineDag,
  DAG_NODE_HEIGHT,
  DAG_NODE_WIDTH,
  type DagGraphEdge,
  type DagGraphNode,
} from './dag-model'
import {
  WORLDLINE_KIND_STYLE,
  worldlineKindMeta,
  type Worldline,
} from '@/features/worldlines/types'
import {
  token,
  resolveColor,
  withAlpha,
  roundedRectPath,
  truncateText,
} from '@/lib/canvas-tokens'

/** 导出浓度：每年占多少像素（越密事件越挤，靠泳道往上叠） */
export type TimelineExportDensity = 'compact' | 'normal' | 'loose'

/** 导出视图与时间线工具栏使用同一个注册表。 */
export type TimelineExportMode = TimelineAxisMode

export const TIMELINE_DENSITY_PX: Record<TimelineExportDensity, number> = {
  compact: 48,
  normal: 80,
  loose: 128,
}

export const TIMELINE_DENSITY_OPTIONS: ReadonlyArray<{ value: TimelineExportDensity; label: string }> = [
  { value: 'compact', label: '紧凑' },
  { value: 'normal', label: '标准' },
  { value: 'loose', label: '稀疏' },
] as const

export const TIMELINE_VIEW_OPTIONS: ReadonlyArray<{
  value: TimelineExportMode
  label: string
}> = TIMELINE_MODES.map((mode) => ({
  value: mode.id,
  label: mode.exportLabel,
}))

/** 画布上限（再大既慢又费内存） */
const MAX_WIDTH = 4096
const MAX_HEIGHT = 2160
/**
 * 高度硬上限。行式视图（多线 / 地铁 / 编织 / 事件带）的高度随行数与事件数增长，
 * 超过 MAX_HEIGHT 不能直接裁掉 —— 那会把下面的行整块丢掉、页脚盖在断口上，
 * 而副标题还写着「N 个事件」。宽度可以压像素密度保证「都在图上」，高度只能放宽到
 * 这个上限；仍然超出就在图上如实标注已截断。
 */
const HARD_MAX_HEIGHT = 8192
const TRUNCATED_NOTE = '内容过高，已截断；缩小密度或筛选世界线可导出完整时间线'

/**
 * 画布高度策略：自然高度（含「未标注时间」那一行）不超过硬上限就原样导出；
 * 超过才截断，并由调用方在图上如实标注。
 */
export function exportCanvasPolicy(
  naturalHeight: number,
  untimedCount: number,
): { height: number; truncated: boolean } {
  const natural = Math.round(naturalHeight + (untimedCount > 0 ? 18 : 0))
  return { height: Math.min(HARD_MAX_HEIGHT, natural), truncated: natural > HARD_MAX_HEIGHT }
}
/** 顶部标题区、底部署名区 */
const HEADER_HEIGHT = 92
const FOOTER_HEIGHT = 48
const AXIS_TOP = 16
const PERIOD_ROW_HEIGHT = 28
/** 节点在泳道内的垂直中心偏移（与页面 `WorldlineSwimlanes` 同一口径） */
const NODE_LANE_CENTER = 16

export interface TimelineExportInput {
  events: TimelineEvent[]
  periods: Period[]
  worldlines: Worldline[]
  title: string
  density: TimelineExportDensity
  mode: TimelineExportMode
}

interface Tokens {
  paper: string
  paperCard: string
  line: string
  lineHover: string
  ink: string
  inkMuted: string
  inkFaint: string
  sans: string
  serif: string
}

interface PeriodBand {
  period: Period
  row: number
  startX: number
  endX: number
}

function readTokens(): Tokens {
  return {
    paper: token('--oc-paper'),
    paperCard: token('--oc-paper-card'),
    line: token('--oc-line'),
    lineHover: token('--oc-line-hover'),
    ink: token('--oc-ink'),
    inkMuted: token('--oc-ink-muted'),
    inkFaint: token('--oc-ink-faint'),
    sans: 'system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif',
    serif: 'Georgia, "Songti SC", "Noto Serif CJK SC", serif',
  }
}

function isDarkTheme(): boolean {
  return isNovelDarkActive()
}

function periodHex(period: Period): string {
  const palette = PERIOD_COLORS.find((entry) => entry.value === period.color)
  if (palette) return isDarkTheme() ? palette.hexDark : palette.hex
  // 自定义 HEX 不再随亮暗翻转（色值就是用户选的）
  return normalizeHexColor(period.color) ?? PERIOD_COLORS[0].hex
}

function dateStamp(): string {
  const date = new Date()
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 有序的事件（按年，读不出年份的丢掉 —— 画布上没处放） */
function timedEvents(events: TimelineEvent[]): { event: TimelineEvent; year: number; endYear: number }[] {
  const rows: { event: TimelineEvent; year: number; endYear: number }[] = []
  for (const event of events) {
    const year = parseYear(event.time)
    if (year === null) continue
    const endYear = parseYear(event.endTime ?? '') ?? year
    rows.push({ event, year, endYear: Math.max(endYear, year) })
  }
  return rows.sort((a, b) => compareTimelineEvents(a.event, b.event))
}

/**
 * 读不出年份、**不会上轴**的事件标题。
 *
 * 画布上没处放它们，但直接丢掉等于「导出的图比页面少了几条」—— 页面底部另有一栏
 * 「未标注时间的事件」。导出时把它们排在页脚，至少不静默消失。
 */
export function untimedEventTitles(events: TimelineEvent[]): string[] {
  return events
    .filter((event) => parseYear(event.time) === null)
    .map((event) => event.title.trim() || '未命名事件')
}

/** 有哪些事件真的能上轴（读得出年份）—— 面板与导出共用这一条判据 */
export function hasTimedEvent(events: TimelineEvent[]): boolean {
  return events.some((event) => parseYear(event.time) !== null)
}

function paintBackdrop(
  ctx: CanvasRenderingContext2D,
  tokens: Tokens,
  width: number,
  height: number,
): void {
  ctx.fillStyle = tokens.paper
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = withAlpha(tokens.inkFaint, 0.16)
  for (let x = 24; x < width; x += 24) {
    for (let y = 24; y < height; y += 24) {
      ctx.fillRect(x, y, 1, 1)
    }
  }
}

function paintHeader(
  ctx: CanvasRenderingContext2D,
  tokens: Tokens,
  width: number,
  title: string,
  subtitle: string,
): void {
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.fillStyle = tokens.ink
  ctx.font = `600 30px ${tokens.serif}`
  ctx.fillText(
    truncateText(ctx, title.trim() === '' ? '时间线' : title.trim(), width - LEFT_PADDING - RIGHT_PADDING),
    LEFT_PADDING,
    HEADER_HEIGHT - 44,
  )
  ctx.fillStyle = tokens.inkFaint
  ctx.font = `400 13px ${tokens.sans}`
  ctx.fillText(truncateText(ctx, subtitle, width - LEFT_PADDING - RIGHT_PADDING), LEFT_PADDING, HEADER_HEIGHT - 22)
}

function paintPeriodBands(
  ctx: CanvasRenderingContext2D,
  tokens: Tokens,
  bands: readonly PeriodBand[],
): void {
  for (const item of bands) {
    const y = HEADER_HEIGHT - 4 + item.row * PERIOD_ROW_HEIGHT
    const w = Math.max(item.endX - item.startX, 24)
    const fill = periodHex(item.period)
    ctx.fillStyle = withAlpha(fill, 0.85)
    roundedRectPath(ctx, item.startX, y, w, PERIOD_ROW_HEIGHT - 10, 4)
    ctx.fill()
    ctx.fillStyle = isLightColor(fill) ? token('--oc-ink-fixed') : token('--oc-paper-fixed')
    ctx.font = `500 11px ${tokens.sans}`
    ctx.fillText(
      truncateText(ctx, item.period.name, w - 12),
      item.startX + 6,
      y + (PERIOD_ROW_HEIGHT - 10) / 2 + 4,
    )
  }
}

function paintAxis(
  ctx: CanvasRenderingContext2D,
  tokens: Tokens,
  width: number,
  axisY: number,
  pxPerYear: number,
  rangeStart: number,
  totalYears: number,
  originX: number,
): void {
  const ticks = buildYearTicks(
    computeDensity(pxPerYear),
    rangeStart,
    totalYears,
    pxPerYear,
    originX,
  )
  ctx.strokeStyle = withAlpha(tokens.line, 0.9)
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(24, axisY)
  ctx.lineTo(width - 24, axisY)
  ctx.stroke()

  ctx.font = `400 11px ${tokens.sans}`
  ctx.textAlign = 'center'
  for (const tick of ticks) {
    if (tick.x < originX - 1 || tick.x > width - RIGHT_PADDING + 1) continue
    ctx.strokeStyle = withAlpha(tokens.line, 0.9)
    ctx.beginPath()
    ctx.moveTo(tick.x, axisY)
    ctx.lineTo(tick.x, axisY + YEAR_TICK_HEIGHT)
    ctx.stroke()
    ctx.fillStyle = tokens.inkFaint
    ctx.fillText(String(tick.year), tick.x, axisY - 6)
  }
  ctx.textAlign = 'left'
}

function paintFooter(
  ctx: CanvasRenderingContext2D,
  tokens: Tokens,
  width: number,
  height: number,
  untimed: readonly string[],
  note: string | null = null,
): void {
  ctx.fillStyle = tokens.inkFaint
  ctx.font = `400 11px ${tokens.sans}`
  let noteY = height - 38
  if (untimed.length > 0) {
    const line = truncateText(
      ctx,
      `未标注时间：${untimed.join('、')}`,
      width - LEFT_PADDING - RIGHT_PADDING,
    )
    ctx.fillText(line, LEFT_PADDING, noteY)
    noteY -= 14
  }
  if (note !== null) {
    ctx.fillStyle = tokens.inkMuted
    ctx.fillText(truncateText(ctx, note, width - LEFT_PADDING - RIGHT_PADDING), LEFT_PADDING, noteY)
  }
  ctx.fillStyle = tokens.inkFaint
  ctx.font = `400 11px ${tokens.sans}`
  ctx.fillText(`WOC Studio Ri · ${dateStamp()}`, LEFT_PADDING, height - 20)
  ctx.textAlign = 'right'
  ctx.fillText('时间线', width - RIGHT_PADDING, height - 20)
  ctx.textAlign = 'left'
}

/** 单一泳道里的节点：短条 + 点 + 标题 / 年份（单轴与多线共用） */
function paintEventNode(
  ctx: CanvasRenderingContext2D,
  tokens: Tokens,
  event: TimelineEvent,
  x: number,
  centerY: number,
  spanWidth: number,
  labelWidth: number,
): void {
  const major = event.isMajor || event.kind === 'birth'
  const color = event.kind === 'birth' ? tokens.inkFaint : major ? tokens.ink : tokens.inkMuted

  if (spanWidth > 10) {
    ctx.fillStyle = withAlpha(color, 0.12)
    roundedRectPath(ctx, x, centerY - 7, spanWidth, 14, 7)
    ctx.fill()
  }

  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, centerY, major ? 4.5 : 3, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = major ? tokens.ink : tokens.inkMuted
  ctx.font = `${major ? 600 : 400} 12px ${tokens.sans}`
  const labelX = x + 8
  ctx.fillText(truncateText(ctx, event.title, labelWidth), labelX, centerY - 3)
  ctx.fillStyle = tokens.inkFaint
  ctx.font = `400 10px ${tokens.sans}`
  const startYear = parseYear(event.time)
  const endYear = parseYear(event.endTime ?? '')
  const yearLabel =
    startYear === null
      ? ''
      : endYear !== null && endYear > startYear
        ? `${startYear} – ${endYear}`
        : String(startYear)
  ctx.fillText(yearLabel, labelX, centerY + 10)
}

function paintRowLabel(
  ctx: CanvasRenderingContext2D,
  tokens: Tokens,
  line: Worldline,
  top: number,
  height: number,
  centerY: number,
): void {
  ctx.fillStyle = tokens.paper
  ctx.fillRect(LEFT_PADDING, top, WORLDLINE_LABEL_WIDTH, height)
  ctx.strokeStyle = tokens.line
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(LEFT_PADDING + WORLDLINE_LABEL_WIDTH, top)
  ctx.lineTo(LEFT_PADDING + WORLDLINE_LABEL_WIDTH, top + height)
  ctx.stroke()

  const color = resolveColor(line.color)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(LEFT_PADDING + 14, centerY - 6, 3, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = tokens.ink
  ctx.font = `500 12px ${tokens.sans}`
  ctx.fillText(truncateText(ctx, line.name, WORLDLINE_LABEL_WIDTH - 30), LEFT_PADDING + 24, centerY - 2)
  ctx.fillStyle = tokens.inkFaint
  ctx.font = `400 10px ${tokens.sans}`
  const suffix = line.direction === 'reverse' ? ' ←' : ''
  ctx.fillText(worldlineKindMeta(line.kind).label + suffix, LEFT_PADDING + 24, centerY + 13)
}

function paintLineArrow(
  ctx: CanvasRenderingContext2D,
  kind: Worldline['kind'],
  color: string,
  x: number,
  y: number,
): void {
  const left = WORLDLINE_KIND_STYLE[kind].arrow === 'left'
  ctx.fillStyle = color
  ctx.beginPath()
  if (left) {
    ctx.moveTo(x + 2, y)
    ctx.lineTo(x + 11, y - 4)
    ctx.lineTo(x + 11, y + 4)
  } else {
    ctx.moveTo(x - 2, y)
    ctx.lineTo(x - 11, y - 4)
    ctx.lineTo(x - 11, y + 4)
  }
  ctx.closePath()
  ctx.fill()
}

/**
 * 径向时间轮导出：固定 1000×900，内容区 760×760。
 * 几何与页面共用 `buildRadialLayout`，不在导出里重算一套角度 / 环半径。
 */
function renderRadialCanvas(input: TimelineExportInput): HTMLCanvasElement {
  const rows = timedEvents(input.events)
  if (rows.length === 0) {
    const untimedCount = untimedEventTitles(input.events).length
    throw new Error(
      untimedCount > 0
        ? `这条时间线上 ${untimedCount} 个事件都没标年份，先给它们补上时间再导出`
        : '时间线上还没有事件，先建几个再导出',
    )
  }

  const tokens = readTokens()
  const width = 1000
  const contentSize = 760
  const height = HEADER_HEIGHT + contentSize + FOOTER_HEIGHT
  const offsetX = (width - contentSize) / 2
  const offsetY = HEADER_HEIGHT
  const layout = buildRadialLayout({
    events: input.events,
    worldlines: input.worldlines,
    width: contentSize,
    height: contentSize,
  })
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('画布初始化失败')

  paintBackdrop(ctx, tokens, width, height)
  const lineCount = Math.max(1, input.worldlines.length)
  paintHeader(
    ctx,
    tokens,
    width,
    input.title,
    `径向 · ${rows.length} 个事件 · ${lineCount} 条世界线`,
  )

  ctx.save()
  ctx.translate(offsetX, offsetY)

  ctx.beginPath()
  ctx.arc(layout.centerX, layout.centerY, layout.outerRadius + 44, 0, Math.PI * 2)
  ctx.fillStyle = tokens.paper
  ctx.fill()
  ctx.strokeStyle = tokens.line
  ctx.lineWidth = 1
  ctx.stroke()

  for (const ring of layout.rings) {
    ctx.beginPath()
    ctx.arc(layout.centerX, layout.centerY, ring.radius, 0, Math.PI * 2)
    ctx.strokeStyle = resolveColor(ring.worldline.color)
    ctx.lineWidth = 1
    ctx.globalAlpha = ring.index === 0 ? 0.9 : 0.55
    ctx.setLineDash(ring.index === 0 ? [] : [3, 5])
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  ctx.setLineDash([])

  for (const tick of layout.ticks) {
    ctx.beginPath()
    ctx.moveTo(tick.x, tick.y)
    ctx.lineTo(
      layout.centerX + Math.cos(tick.angle) * (layout.outerRadius + 16),
      layout.centerY + Math.sin(tick.angle) * (layout.outerRadius + 16),
    )
    ctx.strokeStyle = tokens.line
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.fillStyle = tokens.inkFaint
    ctx.font = `11px ${tokens.sans}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(tick.year), tick.labelX, tick.labelY)
  }

  const labelAngle = Math.PI * 0.75
  for (const ring of layout.rings) {
    const labelX = layout.centerX + Math.cos(labelAngle) * ring.radius
    const labelY = layout.centerY + Math.sin(labelAngle) * ring.radius
    ctx.beginPath()
    ctx.arc(labelX, labelY, 2.5, 0, Math.PI * 2)
    ctx.fillStyle = resolveColor(ring.worldline.color)
    ctx.fill()
    ctx.fillStyle = tokens.inkMuted
    ctx.font = `11px ${tokens.sans}`
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillText(ring.worldline.name, labelX - 7, labelY)
  }

  const centerRadius = Math.max(46, layout.innerRadius * 0.62)
  ctx.beginPath()
  ctx.arc(layout.centerX, layout.centerY, centerRadius, 0, Math.PI * 2)
  ctx.fillStyle = tokens.paper
  ctx.fill()
  ctx.strokeStyle = tokens.line
  ctx.lineWidth = 1
  ctx.stroke()

  ctx.fillStyle = tokens.ink
  ctx.font = `600 18px ${tokens.sans}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(`${layout.yearStart}–${layout.yearEnd}`, layout.centerX, layout.centerY - 6)
  ctx.fillStyle = tokens.inkFaint
  ctx.font = `11px ${tokens.sans}`
  ctx.fillText(
    `径向时间轮 · ${layout.items.length} 个事件`,
    layout.centerX,
    layout.centerY + 16,
  )

  for (const item of layout.items) {
    const radius = item.isMajor ? 6 : 4
    ctx.beginPath()
    ctx.arc(item.x, item.y, radius, 0, Math.PI * 2)
    ctx.fillStyle = resolveColor(item.color)
    ctx.fill()
    ctx.strokeStyle = tokens.paper
    ctx.lineWidth = 1.5
    ctx.stroke()
  }

  ctx.restore()
  paintFooter(ctx, tokens, width, height, untimedEventTitles(input.events))
  return canvas
}

/**
 * 叙事视图导出：固定 1200×760，内容区 1000×600。
 * 几何与页面共用 `buildNarrativeLayout`；张力 / 情绪只画作者填过的点。
 */
function renderNarrativeCanvas(input: TimelineExportInput): HTMLCanvasElement {
  const realEvents = input.events.filter((event) => event.kind === undefined)
  if (realEvents.length === 0) throw new Error('时间线上还没有事件，先建几个再导出')

  const tokens = readTokens()
  const width = 1200
  const contentWidth = 1000
  const contentHeight = 600
  const height = HEADER_HEIGHT + contentHeight + FOOTER_HEIGHT
  const offsetX = (width - contentWidth) / 2
  const offsetY = HEADER_HEIGHT
  const layout = buildNarrativeLayout({
    events: realEvents,
    width: contentWidth,
    height: contentHeight,
  })
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('画布初始化失败')

  paintBackdrop(ctx, tokens, width, height)
  paintHeader(
    ctx,
    tokens,
    width,
    input.title,
    `叙事 · ${layout.points.length} 个事件 · ${layout.acts.length} 幕`,
  )

  ctx.save()
  ctx.translate(offsetX, offsetY)

  for (const [index, band] of layout.acts.entries()) {
    ctx.fillStyle = index % 2 === 0 ? withAlpha(tokens.paperCard, 0.7) : tokens.paper
    ctx.fillRect(band.startX, layout.plotTop, band.endX - band.startX, layout.plotBottom - layout.plotTop)
    ctx.strokeStyle = tokens.line
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(band.startX, layout.plotTop)
    ctx.lineTo(band.startX, layout.plotBottom)
    ctx.stroke()
    ctx.fillStyle = tokens.inkMuted
    ctx.font = `600 12px ${tokens.sans}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(band.label, band.startX + 10, layout.plotTop - 10)
  }
  ctx.beginPath()
  ctx.moveTo(layout.acts[2].endX, layout.plotTop)
  ctx.lineTo(layout.acts[2].endX, layout.plotBottom)
  ctx.strokeStyle = tokens.line
  ctx.stroke()

  for (const value of [0, 50, 100]) {
    const y = layout.plotTop + 12 + (1 - value / 100) * (layout.zeroY - layout.plotTop - 24)
    ctx.beginPath()
    ctx.setLineDash(value === 50 ? [4, 6] : [])
    ctx.moveTo(layout.acts[0].startX, y)
    ctx.lineTo(layout.acts[2].endX, y)
    ctx.strokeStyle = withAlpha(tokens.inkFaint, value === 50 ? 0.45 : 0.25)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = tokens.inkFaint
    ctx.font = `10px ${tokens.sans}`
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillText(`张力 ${value}`, layout.acts[0].startX - 8, y)
  }

  ctx.beginPath()
  ctx.setLineDash([2, 5])
  ctx.moveTo(layout.acts[0].startX, layout.zeroY)
  ctx.lineTo(layout.acts[2].endX, layout.zeroY)
  ctx.strokeStyle = withAlpha(tokens.inkFaint, 0.45)
  ctx.stroke()
  ctx.setLineDash([])

  const pathFor = (pick: (point: (typeof layout.points)[number]) => number | null): void => {
    ctx.beginPath()
    let started = false
    for (const point of layout.points) {
      const y = pick(point)
      if (y === null) {
        started = false
        continue
      }
      if (started) ctx.lineTo(point.x, y)
      else ctx.moveTo(point.x, y)
      started = true
    }
    ctx.stroke()
  }

  ctx.strokeStyle = resolveColor('var(--oc-accent-1)')
  ctx.globalAlpha = 0.55
  ctx.lineWidth = 1.6
  pathFor((point) => point.tensionY)
  ctx.strokeStyle = resolveColor('var(--oc-accent-2)')
  pathFor((point) => point.emotionY)
  ctx.globalAlpha = 1

  for (const point of layout.points) {
    if (point.tensionY !== null) {
      ctx.beginPath()
      ctx.arc(point.x, point.tensionY, point.event.isMajor ? 5 : 4, 0, Math.PI * 2)
      ctx.fillStyle = resolveColor(point.color)
      ctx.fill()
      ctx.strokeStyle = tokens.paper
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
    if (point.emotionY !== null) {
      ctx.beginPath()
      ctx.arc(point.x, point.emotionY, point.event.isMajor ? 4 : 3, 0, Math.PI * 2)
      ctx.fillStyle = tokens.paper
      ctx.fill()
      ctx.strokeStyle = resolveColor(point.color)
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
    ctx.fillStyle = tokens.inkMuted
    ctx.font = `10px ${tokens.sans}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillText(point.event.narrative?.beat ?? point.event.title, point.x, layout.plotBottom + 8)
  }

  ctx.fillStyle = tokens.inkFaint
  ctx.font = `10px ${tokens.sans}`
  ctx.textAlign = 'left'
  ctx.fillText(
    `节拍名参考 Save the Cat：${NARRATIVE_BEATS.slice(0, 5).join(' / ')} …`,
    layout.acts[0].startX,
    layout.plotBottom + 34,
  )

  ctx.restore()
  paintFooter(ctx, tokens, width, height, untimedEventTitles(input.events))
  return canvas
}

/** 历史大事年表离线 PNG 导出（与页面 ChronicleView 共用同一份 buildChronicleModel）。 */
function renderChronicleCanvas(input: TimelineExportInput): HTMLCanvasElement {
  const model = buildChronicleModel({
    events: input.events,
    worldlines: input.worldlines,
  })
  if (model.totalTimed === 0) {
    const untimedCount = model.untimed.length
    throw new Error(
      untimedCount > 0
        ? `这条时间线上 ${untimedCount} 个事件都没标日期，先补上日期再导出`
        : '时间线上还没有事件，先建几个再导出',
    )
  }

  const tokens = readTokens()
  const width = 1120
  const dateColWidth = 148
  const spineX = LEFT_PADDING + dateColWidth + 24
  const cardLeft = spineX + 24
  const cardWidth = width - cardLeft - RIGHT_PADDING
  const compact = input.density === 'compact'
  const cardHeight = compact ? 42 : 56
  const cardGap = compact ? 6 : 8

  // 先预计算自然高度
  let y = HEADER_HEIGHT + 12
  for (const yearGroup of model.years) {
    y += 32
    for (const monthGroup of yearGroup.months) {
      y += 24
      for (const day of monthGroup.days) {
        if (day.gapBeforeLabel) y += 22
        y += day.events.length * (cardHeight + cardGap) + 8
      }
    }
    y += 10
  }
  const untimed = untimedEventTitles(input.events)
  const { height, truncated } = exportCanvasPolicy(y + FOOTER_HEIGHT + 16, untimed.length)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('画布初始化失败')

  paintBackdrop(ctx, tokens, width, height)
  paintHeader(
    ctx,
    tokens,
    width,
    input.title,
    `${model.spanLabel} · ${model.totalTimed} 个事件 · 大事年表${truncated ? ' · 内容过高，已截断' : ''}`,
  )

  const maxY = height - FOOTER_HEIGHT - (untimed.length > 0 ? 22 : 8)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, HEADER_HEIGHT, width, Math.max(0, maxY - HEADER_HEIGHT))
  ctx.clip()

  let cursor = HEADER_HEIGHT + 12
  for (const yearGroup of model.years) {
    if (cursor > maxY) break
    ctx.fillStyle = tokens.ink
    ctx.font = `700 16px ${tokens.serif}`
    ctx.fillText(yearGroup.label, LEFT_PADDING, cursor + 18)
    ctx.fillStyle = tokens.inkFaint
    ctx.font = `400 11px ${tokens.sans}`
    ctx.fillText(`${yearGroup.eventCount} 件事`, LEFT_PADDING + 84, cursor + 17)
    ctx.strokeStyle = tokens.line
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(LEFT_PADDING, cursor + 26)
    ctx.lineTo(width - RIGHT_PADDING, cursor + 26)
    ctx.stroke()
    cursor += 32

    for (const monthGroup of yearGroup.months) {
      if (cursor > maxY) break
      ctx.fillStyle = tokens.inkMuted
      ctx.font = `600 12px ${tokens.sans}`
      ctx.fillText(`${monthGroup.label}（${monthGroup.eventCount}）`, LEFT_PADDING, cursor + 14)
      cursor += 24

      for (const day of monthGroup.days) {
        if (cursor > maxY) break
        if (day.gapBeforeLabel) {
          ctx.strokeStyle = tokens.line
          ctx.setLineDash([4, 4])
          ctx.beginPath()
          ctx.moveTo(cardLeft, cursor + 10)
          ctx.lineTo(width - RIGHT_PADDING, cursor + 10)
          ctx.stroke()
          ctx.setLineDash([])

          ctx.font = `400 10px ${tokens.sans}`
          const tw = ctx.measureText(day.gapBeforeLabel).width
          const midX = cardLeft + cardWidth / 2
          ctx.fillStyle = tokens.paper
          ctx.fillRect(midX - tw / 2 - 8, cursor + 2, tw + 16, 16)
          ctx.fillStyle = tokens.inkFaint
          ctx.textAlign = 'center'
          ctx.fillText(day.gapBeforeLabel, midX, cursor + 13)
          ctx.textAlign = 'left'
          cursor += 22
        }

        const blockHeight = day.events.length * (cardHeight + cardGap) - cardGap
        // 左侧日期
        ctx.textAlign = 'right'
        ctx.fillStyle = tokens.ink
        ctx.font = `600 12px ${tokens.sans}`
        ctx.fillText(day.dateLabel, LEFT_PADDING + dateColWidth, cursor + 16)
        ctx.fillStyle = tokens.inkFaint
        ctx.font = `400 10px ${tokens.sans}`
        ctx.fillText(day.isoDate, LEFT_PADDING + dateColWidth, cursor + 30)
        ctx.textAlign = 'left'

        // 中轴线与圆点
        ctx.strokeStyle = tokens.line
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(spineX, cursor)
        ctx.lineTo(spineX, cursor + blockHeight + 8)
        ctx.stroke()

        const hasMajor = day.events.some((e) => e.isMajor)
        ctx.beginPath()
        ctx.arc(spineX, cursor + 14, 4, 0, Math.PI * 2)
        ctx.fillStyle = hasMajor ? tokens.ink : tokens.paper
        ctx.fill()
        ctx.strokeStyle = hasMajor ? tokens.ink : tokens.lineHover
        ctx.stroke()

        // 右侧事件卡
        for (const event of day.events) {
          const accent = event.color ? resolveColor(event.color) : (event.isMajor ? tokens.ink : tokens.lineHover)
          ctx.fillStyle = tokens.paperCard
          roundedRectPath(ctx, cardLeft, cursor, cardWidth, cardHeight, 6)
          ctx.fill()
          ctx.strokeStyle = tokens.line
          ctx.lineWidth = 1
          ctx.stroke()

          ctx.fillStyle = accent
          ctx.fillRect(cardLeft, cursor + 1, 3, cardHeight - 2)

          ctx.fillStyle = tokens.ink
          ctx.font = `600 13px ${tokens.serif}`
          const duration = day.durationDaysByEvent[event.id]
          const loc = event.location?.trim()
          const suffix = `${duration ? ` · 共 ${duration} 天` : ''}${loc ? ` · ${loc}` : ''}`
          ctx.fillText(truncateText(ctx, `${event.isMajor ? '★ ' : ''}${event.title}${suffix}`, cardWidth - 28), cardLeft + 14, cursor + 20)

          if (!compact && event.summary.trim() !== '') {
            ctx.fillStyle = tokens.inkMuted
            ctx.font = `400 11px ${tokens.sans}`
            ctx.fillText(truncateText(ctx, event.summary.trim(), cardWidth - 28), cardLeft + 14, cursor + 40)
          }
          cursor += cardHeight + cardGap
        }
        cursor += 8
      }
    }
    cursor += 10
  }

  ctx.restore()
  paintFooter(ctx, tokens, width, height, untimed)
  if (truncated) {
    ctx.fillStyle = tokens.inkFaint
    ctx.font = `400 10px ${tokens.sans}`
    ctx.fillText(TRUNCATED_NOTE, LEFT_PADDING, height - 34)
  }
  return canvas
}

/** 时间线画布：年表 / 单轴 / 多线 / 地铁 / DAG / 径向 / 叙事。 */
export async function renderTimelineCanvas(input: TimelineExportInput): Promise<HTMLCanvasElement> {
  if (input.mode === 'chronicle') return renderChronicleCanvas(input)
  if (input.mode === 'dag') return renderDagCanvas(input)
  if (input.mode === 'radial') return renderRadialCanvas(input)
  if (input.mode === 'narrative') return renderNarrativeCanvas(input)

  const { events, periods, title, density, mode } = input
  const rows = timedEvents(events)
  if (rows.length === 0) {
    // 一条带年份的都没有：画不出轴。区分「空」和「全没标时间」——
    // 后者只是没填时间，用户补上就能导，别让他对着「没有事件」发呆。
    const untimedCount = untimedEventTitles(events).length
    throw new Error(
      untimedCount > 0
        ? `这条时间线上 ${untimedCount} 个事件都没标年份，先给它们补上时间再导出`
        : '时间线上还没有事件，先建几个再导出',
    )
  }

  const activePeriods = periods.filter((period) => parseYear(period.startTime) !== null)
  const tokens = readTokens()

  const minYear = Math.min(...rows.map((row) => row.year), ...activePeriods.map((p) => parseYear(p.startTime) ?? 0))
  const maxYear = Math.max(
    ...rows.map((row) => row.endYear),
    ...activePeriods.map((p) => parseYear(p.endTime) ?? parseYear(p.startTime) ?? 0),
  )
  const rangeStart = minYear - 1
  const totalYears = Math.max(1, maxYear - minYear + 2)
  const rowMode = mode !== 'single'
  const leftPadding = rowMode ? LEFT_PADDING + WORLDLINE_LABEL_WIDTH : LEFT_PADDING

  let pxPerYear = TIMELINE_DENSITY_PX[density]
  const naturalWidth = leftPadding + RIGHT_PADDING + totalYears * pxPerYear
  if (naturalWidth > MAX_WIDTH) {
    // 太长的轴：压像素密度而不是截断，保证「所有事件都在图上」
    pxPerYear = Math.max(MIN_PX_PER_YEAR / 2, (MAX_WIDTH - leftPadding - RIGHT_PADDING) / totalYears)
  }
  const width = Math.round(leftPadding + RIGHT_PADDING + totalYears * pxPerYear)
  const contentRight = width - RIGHT_PADDING

  // 时期分两行交替（与页面相同的贪心避让，但导出只留两行）
  const periodRows: PeriodBand[] = []
  const laneEnds: number[] = []
  for (const period of [...activePeriods].sort((a, b) => (parseYear(a.startTime) ?? 0) - (parseYear(b.startTime) ?? 0))) {
    const startYear = parseYear(period.startTime) ?? 0
    const endYear = parseYear(period.endTime) ?? startYear
    let row = 0
    for (; row < 2; row += 1) {
      if (laneEnds[row] === undefined || laneEnds[row] <= startYear) {
        laneEnds[row] = endYear
        periodRows.push({
          period,
          row,
          startX: leftPadding + (startYear - rangeStart) * pxPerYear,
          endX: leftPadding + (endYear - rangeStart) * pxPerYear,
        })
        break
      }
    }
  }
  const periodRowCount = periodRows.reduce((max, item) => Math.max(max, item.row + 1), 0)
  const periodsHeight = periodRowCount * PERIOD_ROW_HEIGHT + 8
  const axisY = HEADER_HEIGHT + periodsHeight + AXIS_TOP

  const labelWidth = Math.max(pxPerYear * 6, 96)
  const visibleLines = input.worldlines.length > 0 ? input.worldlines : []
  const lineCount = Math.max(1, visibleLines.length)

  let height: number
  let placed: ReturnType<typeof assignLanes> = []
  let lanesTop = axisY
  let rowLayout: { rows: WorldlineRow[]; totalHeight: number } | null = null
  let subwayGeometry: ReturnType<typeof buildSubwayGeometry> | null = null

  if (mode === 'single') {
    // 泳道：复用页面同一套分配（同一像素坐标下，导出与页面不会给出不同结论）
    placed = assignLanes(
      rows.map((row) => ({
        event: row.event,
        x: LEFT_PADDING + (row.year - rangeStart) * pxPerYear,
        width: Math.max((row.endYear - row.year) * pxPerYear, 8),
        lane: 0,
      })),
    )
    const maxLane = placed.reduce((max, item) => Math.max(max, item.lane), 0)
    lanesTop = axisY + YEAR_TICK_HEIGHT + LANE_HEIGHT * 0.6
    const lanesHeight = (Math.min(maxLane, MAX_LANES) + 1) * LANE_HEIGHT
    height = lanesTop + lanesHeight + FOOTER_HEIGHT
  } else {
    rowLayout = buildWorldlineRows({
      worldlines: visibleLines,
      events,
      yearRange: { rangeStart, totalYears },
      pxPerYear,
      leftPadding,
      top: axisY + 12,
    })
    if (mode === 'subway') {
      subwayGeometry = buildSubwayGeometry(rowLayout.rows, contentRight, leftPadding)
      height = axisY + 12 + Math.max(SUBWAY_ROW_HEIGHT, rowLayout.rows.length * SUBWAY_ROW_HEIGHT + 8) + FOOTER_HEIGHT
    } else {
      height = axisY + 12 + rowLayout.totalHeight + FOOTER_HEIGHT
    }
  }

  const untimed = untimedEventTitles(events)
  const { height: canvasHeight, truncated } = exportCanvasPolicy(height, untimed.length)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = canvasHeight
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('画布初始化失败')

  paintBackdrop(ctx, tokens, width, canvasHeight)
  const subtitle =
    (mode === 'single'
      ? `${minYear} – ${maxYear} · ${rows.length} 个事件${periodRows.length > 0 ? ` · ${periodRows.length} 个时期` : ''}`
      : `${minYear} – ${maxYear} · ${rows.length} 个事件 · ${lineCount} 条世界线${periodRows.length > 0 ? ` · ${periodRows.length} 个时期` : ''}`) +
    (truncated ? ' · 内容过高，已截断' : '')
  paintHeader(ctx, tokens, width, title, subtitle)
  paintPeriodBands(ctx, tokens, periodRows)
  paintAxis(ctx, tokens, width, axisY, pxPerYear, rangeStart, totalYears, leftPadding)

  if (mode === 'single') {
    paintSingleAxis(ctx, tokens, placed, lanesTop, labelWidth)
  } else if (rowLayout !== null && subwayGeometry !== null) {
    paintSubway(
      ctx,
      tokens,
      rowLayout.rows,
      subwayGeometry,
      leftPadding,
      contentRight,
      labelWidth,
      axisY + 12,
    )
  } else if (rowLayout !== null) {
    paintMultiWorldlines(ctx, tokens, rowLayout.rows, leftPadding, contentRight, labelWidth)
  }

  paintFooter(ctx, tokens, width, canvasHeight, untimed, truncated ? TRUNCATED_NOTE : null)

  return canvas
}

function paintSingleAxis(
  ctx: CanvasRenderingContext2D,
  tokens: Tokens,
  placed: ReturnType<typeof assignLanes>,
  lanesTop: number,
  labelWidth: number,
): void {
  for (const item of placed) {
    const lane = Math.min(item.lane, MAX_LANES)
    const y = lanesTop + lane * LANE_HEIGHT + LANE_HEIGHT / 2
    paintEventNode(ctx, tokens, item.event, item.x, y, item.width, labelWidth)
  }
}



function paintRowConnections(
  ctx: CanvasRenderingContext2D,
  tokens: Tokens,
  rows: readonly WorldlineRow[],
): void {
  // 跨行关系线：目标只在别的行时画一条虚线穿行（与页面同一几何）
  type Position = { rowId: string; x: number; width: number; y: number }
  const positions = new Map<number, Position[]>()
  for (const row of rows) {
    for (const item of row.items) {
      const list = positions.get(item.event.id)
      const position: Position = {
        rowId: row.worldline.id,
        x: item.x,
        width: item.width,
        y: row.nodeTop + item.lane * LANE_HEIGHT + NODE_LANE_CENTER,
      }
      if (list) list.push(position)
      else positions.set(item.event.id, [position])
    }
  }

  const seen = new Set<string>()
  for (const row of rows) {
    for (const item of row.items) {
      if (item.event.kind !== undefined) continue
      const sy = row.nodeTop + item.lane * LANE_HEIGHT + NODE_LANE_CENTER
      for (const relation of item.event.relations ?? []) {
        const targets = positions.get(relation.targetId)
        if (!targets || targets.length === 0) continue
        if (targets.some((target) => target.rowId === row.worldline.id)) continue
        const target = targets[0]
        const pair =
          item.event.id < relation.targetId
            ? `${item.event.id}-${relation.targetId}`
            : `${relation.targetId}-${item.event.id}`
        if (seen.has(pair)) continue
        seen.add(pair)
        const forward = target.x >= item.x
        const sx = forward ? item.x + Math.max(item.width, 24) : item.x
        const tx = forward ? target.x : target.x + Math.max(target.width, 24)
        const midX = (sx + tx) / 2
        ctx.strokeStyle = withAlpha(tokens.lineHover, 0.8)
        ctx.lineWidth = 1
        ctx.setLineDash([3, 3])
        ctx.beginPath()
        ctx.moveTo(sx, sy)
        ctx.lineTo(midX, sy)
        ctx.lineTo(midX, target.y)
        ctx.lineTo(tx, target.y)
        ctx.stroke()
        ctx.setLineDash([])
      }
    }
  }
}

function paintRowBranches(
  ctx: CanvasRenderingContext2D,
  rows: readonly WorldlineRow[],
  leftPadding: number,
  contentRight: number,
): void {
  const byId = new Map(rows.map((row) => [row.worldline.id, row]))
  for (const row of rows) {
    const line = row.worldline
    if (line.parentId === null) continue
    const parent = byId.get(line.parentId)
    if (!parent) continue
    let x = leftPadding
    if (line.forkEventId !== undefined) {
      for (const candidate of rows) {
        const hit = candidate.items.find((item) => item.event.id === line.forkEventId)
        if (hit) {
          x = hit.x
          break
        }
      }
    }
    if (x === leftPadding && row.items.length > 0) x = row.items[0].x
    x = Math.max(leftPadding, Math.min(x, contentRight - 8))
    const color = resolveColor(line.color)
    ctx.strokeStyle = withAlpha(color, 0.8)
    ctx.lineWidth = 1.5
    ctx.setLineDash([4, 3])
    ctx.beginPath()
    ctx.moveTo(x, parent.lineY)
    ctx.lineTo(x, row.lineY)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, parent.lineY, 2.5, 0, Math.PI * 2)
    ctx.fill()
  }
}



function paintRowMerges(
  ctx: CanvasRenderingContext2D,
  rows: readonly WorldlineRow[],
  leftPadding: number,
  contentRight: number,
): void {
  for (const link of buildWorldlineMergeLinks(rows, leftPadding)) {
    const x = Math.max(leftPadding, Math.min(link.x, contentRight - 8))
    const fromY = link.source.lineY
    const toY = link.target.lineY
    const down = toY > fromY
    const color = resolveColor(link.color)
    ctx.strokeStyle = withAlpha(color, 0.9)
    ctx.lineWidth = 1.5
    ctx.setLineDash([5, 3])
    ctx.beginPath()
    ctx.moveTo(x, fromY)
    ctx.lineTo(x, toY)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, fromY, 2.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    if (down) {
      ctx.moveTo(x, toY)
      ctx.lineTo(x - 4, toY - 8)
      ctx.lineTo(x + 4, toY - 8)
    } else {
      ctx.moveTo(x, toY)
      ctx.lineTo(x - 4, toY + 8)
      ctx.lineTo(x + 4, toY + 8)
    }
    ctx.closePath()
    ctx.fill()
  }
}

function paintMultiWorldlines(
  ctx: CanvasRenderingContext2D,
  tokens: Tokens,
  rows: readonly WorldlineRow[],
  leftPadding: number,
  contentRight: number,
  labelWidth: number,
): void {
  // 行底色 + 轴线
  for (const row of rows) {
    const line = row.worldline
    const color = resolveColor(line.color)
    const style = WORLDLINE_KIND_STYLE[line.kind]
    if (style.tinted) {
      ctx.save()
      ctx.globalAlpha = 0.08
      ctx.fillStyle = color
      ctx.fillRect(leftPadding, row.top, contentRight - leftPadding, row.height)
      ctx.restore()
    }
    ctx.strokeStyle = color
    ctx.lineWidth = style.lineWidth
    if (style.dash !== undefined) ctx.setLineDash(style.dash.split(' ').map(Number))
    ctx.beginPath()
    ctx.moveTo(leftPadding, row.lineY)
    ctx.lineTo(contentRight, row.lineY)
    ctx.stroke()
    ctx.setLineDash([])
    paintLineArrow(ctx, line.kind, color, contentRight, row.lineY)
  }

  paintRowBranches(ctx, rows, leftPadding, contentRight)
  paintRowMerges(ctx, rows, leftPadding, contentRight)

  // 行内关系线（两端都在这一行才画）
  for (const row of rows) {
    const byId = new Map(row.items.map((item) => [item.event.id, item]))
    const seen = new Set<string>()
    const y = row.nodeTop + NODE_LANE_CENTER
    for (const item of row.items) {
      if (item.event.kind !== undefined) continue
      for (const relation of item.event.relations ?? []) {
        const target = byId.get(relation.targetId)
        if (!target || target.event.kind !== undefined || target.event.id === item.event.id) continue
        const pair =
          item.event.id < target.event.id
            ? `${item.event.id}-${target.event.id}`
            : `${target.event.id}-${item.event.id}`
        if (seen.has(pair)) continue
        seen.add(pair)
        const forward = target.x >= item.x
        const sx = forward ? item.x + Math.max(item.width, 24) : item.x
        const tx = forward ? target.x : target.x + Math.max(target.width, 24)
        ctx.strokeStyle = withAlpha(tokens.lineHover, 0.9)
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(sx, y)
        ctx.lineTo(tx, y)
        ctx.stroke()
      }
    }
  }

  paintRowConnections(ctx, tokens, rows)

  // 节点
  for (const row of rows) {
    for (const item of row.items) {
      const y = row.nodeTop + item.lane * LANE_HEIGHT + NODE_LANE_CENTER
      paintEventNode(ctx, tokens, item.event, item.x, y, item.width, labelWidth)
    }
  }

  // 行标签最后画，避免被跨行线穿过
  for (const row of rows) {
    paintRowLabel(ctx, tokens, row.worldline, row.top, row.height, row.top + row.height / 2)
  }
}

function paintSubway(
  ctx: CanvasRenderingContext2D,
  tokens: Tokens,
  rows: readonly WorldlineRow[],
  geometry: ReturnType<typeof buildSubwayGeometry>,
  leftPadding: number,
  contentRight: number,
  labelWidth: number,
  top: number,
): void {
  const trackY = (index: number): number => top + index * SUBWAY_ROW_HEIGHT + SUBWAY_TRACK_OFFSET

  // 分支连线（子线从父线岔出）
  const byId = new Map(rows.map((row, index) => [row.worldline.id, { row, index }]))
  for (const [rowIndex, row] of rows.entries()) {
    const line = row.worldline
    if (line.parentId === null) continue
    const parent = byId.get(line.parentId)
    if (!parent) continue
    let x = leftPadding
    if (line.forkEventId !== undefined) {
      const forkX = geometry.stationX.get(line.forkEventId)
      if (forkX !== undefined) x = forkX
      else {
        for (const candidate of rows) {
          const hit = candidate.items.find((item) => item.event.id === line.forkEventId)
          if (hit) {
            x = hit.x
            break
          }
        }
      }
    }
    x = Math.max(leftPadding, Math.min(x, contentRight - 8))
    const color = resolveColor(line.color)
    ctx.strokeStyle = withAlpha(color, 0.8)
    ctx.lineWidth = 2
    ctx.setLineDash([5, 4])
    ctx.beginPath()
    ctx.moveTo(x, trackY(parent.index))
    ctx.lineTo(x, trackY(rowIndex))
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, trackY(parent.index), 3, 0, Math.PI * 2)
    ctx.fill()
  }

  // 汇合：源轨道在汇合事件处指向目标轨道
  for (const link of buildWorldlineMergeLinks(rows, leftPadding)) {
    const source = byId.get(link.source.worldline.id)
    const target = byId.get(link.target.worldline.id)
    if (!source || !target) continue
    const x = Math.max(leftPadding, Math.min(link.x, contentRight - 8))
    const fromY = trackY(source.index)
    const toY = trackY(target.index)
    const down = toY > fromY
    const color = resolveColor(link.color)
    ctx.strokeStyle = withAlpha(color, 0.9)
    ctx.lineWidth = 2
    ctx.setLineDash([5, 3])
    ctx.beginPath()
    ctx.moveTo(x, fromY)
    ctx.lineTo(x, toY)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, fromY, 3, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    if (down) {
      ctx.moveTo(x, toY)
      ctx.lineTo(x - 4, toY - 8)
      ctx.lineTo(x + 4, toY - 8)
    } else {
      ctx.moveTo(x, toY)
      ctx.lineTo(x - 4, toY + 8)
      ctx.lineTo(x + 4, toY + 8)
    }
    ctx.closePath()
    ctx.fill()
  }

  // 换乘竖线在轨道后面
  for (const group of geometry.transfers) {
    const x = group[0].x
    const ys = group.map((station) => trackY(station.rowIndex))
    ctx.strokeStyle = withAlpha(tokens.inkMuted, 0.35)
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(x, Math.min(...ys))
    ctx.lineTo(x, Math.max(...ys))
    ctx.stroke()
  }

  // 轨道
  for (const [index, row] of rows.entries()) {
    const line = row.worldline
    const color = resolveColor(line.color)
    const style = WORLDLINE_KIND_STYLE[line.kind]
    const y = trackY(index)
    ctx.strokeStyle = color
    ctx.lineWidth = 4
    if (style.dash !== undefined) ctx.setLineDash(style.dash.split(' ').map(Number))
    ctx.beginPath()
    ctx.moveTo(leftPadding, y)
    ctx.lineTo(contentRight, y)
    ctx.stroke()
    ctx.setLineDash([])
    paintLineArrow(ctx, line.kind, color, contentRight, y)
  }

  // 站点 + 站名（奇偶行上下错开）
  for (const station of geometry.stations) {
    const row = rows[station.rowIndex]
    const color = resolveColor(row.worldline.color)
    const y = trackY(station.rowIndex)
    ctx.fillStyle = tokens.paper
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(station.x, y, 5, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    if (station.showLabel) {
      ctx.fillStyle = tokens.ink
      ctx.font = `400 11px ${tokens.sans}`
      ctx.textAlign = 'center'
      ctx.fillText(
        truncateText(ctx, station.title, Math.max(labelWidth, 120)),
        station.x,
        y + (station.rowIndex % 2 === 0 ? -14 : 24),
      )
      ctx.textAlign = 'left'
    }
  }

  // 行标签
  for (const [index, row] of rows.entries()) {
    paintRowLabel(ctx, tokens, row.worldline, top + index * SUBWAY_ROW_HEIGHT, SUBWAY_ROW_HEIGHT, trackY(index))
  }
}

function paintDagNode(
  ctx: CanvasRenderingContext2D,
  tokens: Tokens,
  node: DagGraphNode,
): void {
  ctx.fillStyle = tokens.paperCard
  roundedRectPath(ctx, node.x, node.y, DAG_NODE_WIDTH, DAG_NODE_HEIGHT, 8)
  ctx.fill()
  ctx.strokeStyle = tokens.line
  ctx.lineWidth = 1
  ctx.stroke()

  const color = resolveColor(node.color)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(node.x + 14, node.y + 20, 3.5, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = tokens.ink
  ctx.font = `600 12px ${tokens.sans}`
  ctx.fillText(
    truncateText(ctx, node.title, DAG_NODE_WIDTH - 30),
    node.x + 24,
    node.y + 24,
  )

  ctx.fillStyle = tokens.inkFaint
  ctx.font = `400 10px ${tokens.sans}`
  ctx.fillText(
    truncateText(ctx, node.lineName, DAG_NODE_WIDTH - 90),
    node.x + 12,
    node.y + 48,
  )
  ctx.textAlign = 'right'
  ctx.fillText(node.time, node.x + DAG_NODE_WIDTH - 12, node.y + 48)
  ctx.textAlign = 'left'
}

function paintDagEdge(
  ctx: CanvasRenderingContext2D,
  tokens: Tokens,
  edge: DagGraphEdge,
  from: DagGraphNode,
  to: DagGraphNode,
): void {
  const sx = from.x + DAG_NODE_WIDTH / 2
  const sy = from.y + DAG_NODE_HEIGHT
  const tx = to.x + DAG_NODE_WIDTH / 2
  const ty = to.y
  const color =
    edge.kind === 'branch' || edge.kind === 'merge'
      ? resolveColor(edge.color ?? tokens.lineHover)
      : edge.kind === 'sequence'
        ? withAlpha(tokens.line, 0.5)
        : tokens.lineHover
  const width = edge.kind === 'branch' || edge.kind === 'merge' ? 1.5 : 1.2

  ctx.strokeStyle = color
  ctx.lineWidth = width
  if (edge.kind === 'branch') ctx.setLineDash([4, 3])
  else if (edge.kind === 'merge') ctx.setLineDash([2, 2])
  else if (edge.kind === 'sequence') ctx.setLineDash([2, 3])
  const c1y = sy + (ty - sy) * 0.4
  const c2y = ty - (ty - sy) * 0.4
  ctx.beginPath()
  ctx.moveTo(sx, sy)
  ctx.bezierCurveTo(sx, c1y, tx, c2y, tx, ty)
  ctx.stroke()
  ctx.setLineDash([])

  // 箭头：末端切线是垂直向下的
  ctx.save()
  ctx.translate(tx, ty)
  ctx.rotate(Math.PI / 2)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(-7, -4)
  ctx.lineTo(-7, 4)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  if (edge.label !== '' && edge.kind !== 'sequence') {
    const midX = (sx + tx) / 2
    const midY = (sy + ty) / 2
    ctx.font = `400 10px ${tokens.sans}`
    const textWidth = ctx.measureText(edge.label).width
    ctx.fillStyle = withAlpha(tokens.paper, 0.92)
    roundedRectPath(ctx, midX - textWidth / 2 - 4, midY - 8, textWidth + 8, 16, 4)
    ctx.fill()
    ctx.fillStyle = tokens.inkMuted
    ctx.textAlign = 'center'
    ctx.fillText(edge.label, midX, midY + 4)
    ctx.textAlign = 'left'
  }
}

function renderDagCanvas({ events, worldlines, title }: TimelineExportInput): HTMLCanvasElement {
  const graph = buildTimelineDag(events, worldlines)
  if (graph.nodes.length === 0) {
    throw new Error('这条时间线上还没有事件，先建几个再导出')
  }
  const tokens = readTokens()

  const minX = Math.min(...graph.nodes.map((node) => node.x))
  const minY = Math.min(...graph.nodes.map((node) => node.y))
  const maxX = Math.max(...graph.nodes.map((node) => node.x + DAG_NODE_WIDTH))
  const maxY = Math.max(...graph.nodes.map((node) => node.y + DAG_NODE_HEIGHT))
  const graphWidth = Math.max(1, maxX - minX)
  const graphHeight = Math.max(1, maxY - minY)
  const availableWidth = MAX_WIDTH - LEFT_PADDING - RIGHT_PADDING
  const availableHeight = MAX_HEIGHT - HEADER_HEIGHT - FOOTER_HEIGHT - 32
  const scale = Math.min(1, availableWidth / graphWidth, availableHeight / graphHeight)

  const width = Math.round(Math.max(720, graphWidth * scale + LEFT_PADDING + RIGHT_PADDING))
  const height = Math.round(
    Math.max(400, Math.min(MAX_HEIGHT, graphHeight * scale + HEADER_HEIGHT + FOOTER_HEIGHT + 32)),
  )

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('画布初始化失败')

  paintBackdrop(ctx, tokens, width, height)
  paintHeader(
    ctx,
    tokens,
    width,
    title,
    `${graph.nodes.length} 个事件 · ${Math.max(1, worldlines.length)} 条世界线 · 分支图`,
  )

  const offsetX = Math.max(LEFT_PADDING, (width - graphWidth * scale) / 2) - minX * scale
  const offsetY = HEADER_HEIGHT + 16 - minY * scale
  const byId = new Map(graph.nodes.map((node) => [node.eventId, node]))
  ctx.save()
  ctx.translate(offsetX, offsetY)
  ctx.scale(scale, scale)

  for (const edge of graph.edges) {
    const from = byId.get(edge.fromId)
    const to = byId.get(edge.toId)
    if (!from || !to) continue
    paintDagEdge(ctx, tokens, edge, from, to)
  }
  for (const node of graph.nodes) {
    paintDagNode(ctx, tokens, node)
  }
  ctx.restore()

  // DAG 不按年份排布：底部说明取代未标注时间列表
  ctx.fillStyle = tokens.inkFaint
  ctx.font = `400 11px ${tokens.sans}`
  ctx.fillText('分支图按关系布局，不按年份', LEFT_PADDING, height - 38)
  ctx.fillText(`WOC Studio Ri · ${dateStamp()}`, LEFT_PADDING, height - 20)
  ctx.textAlign = 'right'
  ctx.fillText('时间线 · 分支图', width - RIGHT_PADDING, height - 20)
  ctx.textAlign = 'left'

  return canvas
}


