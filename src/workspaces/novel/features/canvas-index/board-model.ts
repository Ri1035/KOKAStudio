import type {
  CanvasBoard,
  CanvasBoardEdge,
  CanvasBoardNode,
  CanvasEntityRef,
  CanvasFlowEdge,
  CanvasIndexNode,
  CanvasTimelineDisplayMode,
  CanvasViewport,
  CanvasViewKind,
  CardLayout,
} from './types'
import { canvasEntityKey } from './types'
import { defaultWorldlines, type TimelinePlacement, type Worldline } from './timeline-model'
import type { ChapterWorkflow } from './writing-workflow'

export const CANVAS_BOARD_SCHEMA_VERSION = 1
export const DEFAULT_CANVAS_VIEWPORT: CanvasViewport = { x: 0, y: 0, zoom: 1 }

const EDGE_KIND_VALUES = ['cause', 'foreshadow', 'parallel', 'contrast', 'reference', 'custom', 'timeline']

/** 工作区隔离键：只存哈希，不把绝对路径写进导出文件。 */
export function hashWorkspaceRoot(root: string): string {
  let hash = 5381
  for (let i = 0; i < root.length; i += 1) {
    hash = ((hash << 5) + hash + root.charCodeAt(i)) | 0
  }
  return `vault-${(hash >>> 0).toString(36)}`
}

export function createEmptyBoard(name: string, workspaceKey: string): CanvasBoard {
  const now = Date.now()
  return {
    schemaVersion: CANVAS_BOARD_SCHEMA_VERSION,
    id: globalThis.crypto?.randomUUID?.() ?? `board-${now}-${Math.random().toString(36).slice(2)}`,
    workspaceKey,
    name,
    createdAt: now,
    updatedAt: now,
    viewport: { ...DEFAULT_CANVAS_VIEWPORT },
    nodes: [],
    edges: [],
    worldlines: defaultWorldlines(),
    placements: [],
  }
}

/** 持久化前剥离回调，只存可序列化板内数据。 */
export function serializeCanvasNodes(nodes: readonly CanvasIndexNode[]): CanvasBoardNode[] {
  const result: CanvasBoardNode[] = []
  for (const node of nodes) {
    if (node.type === 'canvasEntity') {
      result.push({
        kind: 'entity',
        id: node.id,
        position: { x: node.position.x, y: node.position.y },
        ref: node.data.ref,
        snapshot: node.data.snapshot,
        layout: node.data.layout,
        scale: node.data.scale,
        collapsed: node.data.collapsed,
        size: node.data.size,
        timeBadge: node.data.timeBadge,
      })
    } else if (node.type === 'canvasNote') {
      result.push({
        kind: 'note',
        id: node.id,
        position: { x: node.position.x, y: node.position.y },
        text: node.data.text,
      })
    } else if (node.type === 'canvasView') {
      result.push({
        kind: 'view',
        id: node.id,
        position: { x: node.position.x, y: node.position.y },
        view: node.data.view,
      })
    } else if (node.type === 'canvasChapter') {
      result.push({
        kind: 'chapter',
        id: node.id,
        position: { x: node.position.x, y: node.position.y },
        entryId: node.data.entryId,
        title: node.data.title,
        workflow: node.data.workflow,
      })
    } else if (node.type === 'canvasTimeline') {
      result.push({
        kind: 'timeline',
        id: node.id,
        position: { x: node.position.x, y: node.position.y },
        startYear: node.data.startYear,
        endYear: node.data.endYear,
        startDate: node.data.startDate,
        endDate: node.data.endDate,
        scale: node.data.scale,
        snapDays: node.data.snapDays,
        labelEvery: node.data.labelEvery,
        accent: node.data.accent,
        displayMode: node.data.displayMode,
        allowMultiple: node.data.allowMultiple,
        eventColors: node.data.eventColors,
        size: node.data.size,
      })
    }
  }
  return result
}

export interface CanvasNodeHandlers {
  openEntity: (ref: CanvasEntityRef) => void
  updateNote: (id: string, text: string) => void
  removeNode: (id: string) => void
  onResize?: (id: string, w: number, h: number) => void
  onTimelineResize?: (id: string, w: number, h: number) => void
  openView?: (view: CanvasViewKind) => void
  openChapter?: (entryId: number) => void
  onTimelineBeginDrag?: () => void
  onTimelineMoveBinding?: (edgeId: string, date: string) => void
  onTimelineSelectBinding?: (edgeId: string) => void
  onTimelineOpenStudio?: (id: string) => void
  onTimelineDisplayMode?: (id: string, mode: CanvasTimelineDisplayMode) => void
  onTimelineOpenEvent?: (eventId: number) => void
  onTimelineFocusNode?: (nodeId: string) => void
}

export function deserializeCanvasNodes(
  nodes: readonly CanvasBoardNode[],
  handlers: CanvasNodeHandlers,
): CanvasIndexNode[] {
  return nodes.map((node) => {
    if (node.kind === 'entity') {
      return {
        id: node.id,
        type: 'canvasEntity',
        position: { ...node.position },
        data: {
          ref: node.ref,
          snapshot: node.snapshot,
          layout: node.layout,
          scale: node.scale,
          collapsed: node.collapsed,
          size: node.size,
          timeBadge: node.timeBadge,
          onOpen: () => handlers.openEntity(node.ref),
          onResize: (w: number, h: number) => handlers.onResize?.(node.id, w, h),
        },
      }
    }
    if (node.kind === 'view') {
      return {
        id: node.id,
        type: 'canvasView',
        position: { ...node.position },
        data: {
          view: node.view,
          onOpen: () => handlers.openView?.(node.view),
        },
      }
    }
    if (node.kind === 'chapter') {
      return {
        id: node.id,
        type: 'canvasChapter',
        position: { ...node.position },
        data: {
          entryId: node.entryId,
          title: node.title,
          workflow: node.workflow,
          onOpen: () => handlers.openChapter?.(node.entryId),
        },
      }
    }
    if (node.kind === 'timeline') {
      return {
        id: node.id,
        type: 'canvasTimeline',
        position: { ...node.position },
        data: {
          startYear: node.startYear,
          endYear: node.endYear,
          startDate: node.startDate,
          endDate: node.endDate,
          scale: node.scale,
          snapDays: node.snapDays,
          labelEvery: node.labelEvery,
          accent: node.accent,
          displayMode: node.displayMode,
          allowMultiple: node.allowMultiple,
          eventColors: node.eventColors,
          size: node.size,
          onResize: (w: number, h: number) => handlers.onTimelineResize?.(node.id, w, h),
          onChangeDisplayMode: (mode: CanvasTimelineDisplayMode) =>
            handlers.onTimelineDisplayMode?.(node.id, mode),
          onOpenEvent: handlers.onTimelineOpenEvent,
          onFocusNode: handlers.onTimelineFocusNode,
          onBeginBindingDrag: handlers.onTimelineBeginDrag,
          onMoveBinding: handlers.onTimelineMoveBinding,
          onSelectBinding: handlers.onTimelineSelectBinding,
          onOpenStudio: () => handlers.onTimelineOpenStudio?.(node.id),
        },
      }
    }
    return {
      id: node.id,
      type: 'canvasNote',
      position: { ...node.position },
      data: {
        text: node.text,
        onChange: (text: string) => handlers.updateNote(node.id, text),
        onRemove: () => handlers.removeNode(node.id),
      },
    }
  })
}

export function serializeCanvasEdges(edges: readonly CanvasFlowEdge[]): CanvasBoardEdge[] {
  return edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.sourceHandle ?? null,
    targetHandle: edge.targetHandle ?? null,
    data: {
      kind: edge.data?.kind ?? 'reference',
      label: edge.data?.label,
      date: edge.data?.date,
      endDate: edge.data?.endDate,
      color: edge.data?.color,
      year: typeof edge.data?.year === 'number' ? edge.data.year : undefined,
      t: typeof edge.data?.t === 'number' ? edge.data.t : undefined,
    },
  }))
}

export function deserializeCanvasEdges(edges: readonly CanvasBoardEdge[]): CanvasFlowEdge[] {
  return edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.sourceHandle ?? undefined,
    targetHandle: edge.targetHandle ?? undefined,
    type: 'canvasEdge',
    data: {
      kind: edge.data.kind,
      label: edge.data.label,
      lineStyle: edge.data.lineStyle,
      width: edge.data.width,
      arrow: edge.data.arrow,
      routing: edge.data.routing,
      date: edge.data.date,
      endDate: edge.data.endDate,
      color: edge.data.color,
      year: edge.data.year,
      t: edge.data.t,
    },
  }))
}

function isPosition(value: unknown): value is { x: number; y: number } {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return isFiniteNumber(record.x) && isFiniteNumber(record.y)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/** 时间轴日期：只收 `YYYY` / `YYYY-MM` / `YYYY-MM-DD`，其余丢弃 */
function cleanDate(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const clean = value.trim()
  return /^-?\d{1,6}(-\d{1,2})?(-\d{1,2})?$/.test(clean) ? clean : undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sanitizeLayout(value: unknown): CardLayout | undefined {
  if (!isRecord(value) || !Array.isArray(value.rows)) return undefined
  const headerRaw = isRecord(value.header) ? value.header : {}
  const rows: CardLayout['rows'] = []
  for (const rowRaw of value.rows) {
    if (!isRecord(rowRaw) || typeof rowRaw.id !== 'string' || !Array.isArray(rowRaw.cells)) continue
    const mode = rowRaw.mode === 'split' ? 'split' : 'merged'
    const cells: CardLayout['rows'][number]['cells'] = []
    for (const cellRaw of rowRaw.cells) {
      if (!isRecord(cellRaw) || typeof cellRaw.id !== 'string') continue
      const kind =
        cellRaw.kind === 'image' || cellRaw.kind === 'text' || cellRaw.kind === 'field' || cellRaw.kind === 'tags'
          ? cellRaw.kind
          : 'text'
      cells.push({
        id: cellRaw.id,
        kind,
        field: typeof cellRaw.field === 'string' ? cellRaw.field : undefined,
        text: typeof cellRaw.text === 'string' ? cellRaw.text : undefined,
      })
    }
    if (cells.length === 0) continue
    rows.push({ id: rowRaw.id, mode, cells })
  }
  return {
    header: {
      image: headerRaw.image === true,
      title: headerRaw.title === true,
      summary: headerRaw.summary === true,
    },
    rows,
  }
}

function sanitizeTimeBadge(value: unknown): { t: number; color: string; worldlineId?: string } | undefined {
  if (!isRecord(value) || !isFiniteNumber(value.t) || typeof value.color !== 'string') return undefined
  return {
    t: value.t,
    color: value.color,
    worldlineId: typeof value.worldlineId === 'string' ? value.worldlineId : undefined,
  }
}

function sanitizeEventColors(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined
  const out: Record<string, string> = {}
  for (const [key, color] of Object.entries(value)) {
    if (key !== '' && typeof color === 'string' && color.trim() !== '') out[key] = color
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function sanitizeWorkflow(value: unknown): ChapterWorkflow | undefined {
  if (!isRecord(value)) return undefined
  const stageValues = ['blueprint', 'context', 'draft', 'review', 'revise', 'final'] as const
  const stage = stageValues.includes(value.stage as (typeof stageValues)[number])
    ? (value.stage as ChapterWorkflow['stage'])
    : 'blueprint'
  const blueprintRaw = isRecord(value.blueprint) ? value.blueprint : {}
  const notesRaw = isRecord(value.notes) ? value.notes : {}
  const notes: ChapterWorkflow['notes'] = {}
  for (const [key, note] of Object.entries(notesRaw)) {
    if (stageValues.includes(key as (typeof stageValues)[number]) && typeof note === 'string') {
      notes[key as ChapterWorkflow['stage']] = note
    }
  }
  const text = (input: unknown): string => (typeof input === 'string' ? input : '')
  return {
    stage,
    blueprint: {
      goal: text(blueprintRaw.goal),
      beats: text(blueprintRaw.beats),
      pov: text(blueprintRaw.pov),
      foreshadow: text(blueprintRaw.foreshadow),
    },
    notes,
  }
}

function isEntityRef(value: unknown): value is CanvasEntityRef {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    (record.entityType === 'character' ||
      record.entityType === 'event' ||
      record.entityType === 'country' ||
      record.entityType === 'world') &&
    typeof record.entityId === 'number'
  )
}

/** 导入校验：不执行任意代码，不信任外部 JSON。 */
export function parseBoardJSON(raw: string, workspaceKey: string): CanvasBoard | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const record = parsed as Record<string, unknown>
  if (record.schemaVersion !== CANVAS_BOARD_SCHEMA_VERSION) return null
  if (typeof record.name !== 'string' || !Array.isArray(record.nodes)) return null

  const nodes: CanvasBoardNode[] = []
  const seenIds = new Set<string>()
  for (const item of record.nodes) {
    if (typeof item !== 'object' || item === null) return null
    const node = item as Record<string, unknown>
    if (typeof node.id !== 'string' || !isPosition(node.position)) return null
    if (seenIds.has(node.id)) return null
    seenIds.add(node.id)
    if (node.kind === 'entity') {
      if (!isEntityRef(node.ref)) return null
      const snapshot = node.snapshot as Record<string, unknown> | undefined
      if (typeof snapshot !== 'object' || snapshot === null || typeof snapshot.label !== 'string') {
        return null
      }
      const fieldsRaw = isRecord(snapshot.fields) ? snapshot.fields : undefined
      const fields = fieldsRaw
        ? Object.fromEntries(
            Object.entries(fieldsRaw).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
          )
        : undefined
      const tags = Array.isArray(snapshot.tags)
        ? snapshot.tags.filter((tag): tag is string => typeof tag === 'string')
        : undefined
      const sizeRaw = isRecord(node.size) ? node.size : undefined
      nodes.push({
        kind: 'entity',
        id: node.id,
        position: node.position,
        ref: node.ref,
        snapshot: {
          label: snapshot.label,
          subtitle: typeof snapshot.subtitle === 'string' ? snapshot.subtitle : undefined,
          imageUrl: typeof snapshot.imageUrl === 'string' ? snapshot.imageUrl : undefined,
          imageKind:
            snapshot.imageKind === 'avatar' ||
            snapshot.imageKind === 'flag' ||
            snapshot.imageKind === 'header' ||
            snapshot.imageKind === 'cover'
              ? snapshot.imageKind
              : 'cover',
          fields,
          tags,
        },
        layout: sanitizeLayout(node.layout),
        scale:
          isFiniteNumber(node.scale) && node.scale >= 0.2 && node.scale <= 4 ? node.scale : undefined,
        collapsed: node.collapsed === true,
        size:
          sizeRaw && isFiniteNumber(sizeRaw.w) && isFiniteNumber(sizeRaw.h) && sizeRaw.w > 0 && sizeRaw.h > 0
            ? { w: sizeRaw.w, h: sizeRaw.h }
            : undefined,
        timeBadge: sanitizeTimeBadge(node.timeBadge),
      })
    } else if (node.kind === 'note') {
      if (typeof node.text !== 'string') return null
      nodes.push({ kind: 'note', id: node.id, position: node.position, text: node.text })
    } else if (node.kind === 'view') {
      const view = node.view
      if (view !== 'table' && view !== 'album' && view !== 'timeline' && view !== 'relations') return null
      nodes.push({ kind: 'view', id: node.id, position: node.position, view })
    } else if (node.kind === 'chapter') {
      if (!isFiniteNumber(node.entryId) || typeof node.title !== 'string') return null
      nodes.push({
        kind: 'chapter',
        id: node.id,
        position: node.position,
        entryId: node.entryId,
        title: node.title,
        workflow: sanitizeWorkflow(node.workflow),
      })
    } else if (node.kind === 'timeline') {
      if (!isFiniteNumber(node.startYear) || !isFiniteNumber(node.endYear)) return null
      const sizeRaw = isRecord(node.size) ? node.size : undefined
      const scale =
        node.scale === 'auto' || node.scale === 'year' || node.scale === 'month' || node.scale === 'day'
          ? node.scale
          : undefined
      nodes.push({
        kind: 'timeline',
        id: node.id,
        position: node.position,
        startYear: node.startYear,
        endYear: node.endYear,
        startDate: cleanDate(node.startDate),
        endDate: cleanDate(node.endDate),
        scale,
        snapDays: isFiniteNumber(node.snapDays) && node.snapDays > 0 ? node.snapDays : undefined,
        labelEvery: isFiniteNumber(node.labelEvery) && node.labelEvery > 0 ? node.labelEvery : undefined,
        accent: typeof node.accent === 'string' && node.accent.trim() !== '' ? node.accent.trim() : undefined,
        displayMode:
          node.displayMode === 'axis' || node.displayMode === 'chronicle' || node.displayMode === 'lanes'
            ? node.displayMode
            : undefined,
        allowMultiple: node.allowMultiple !== false,
        eventColors: sanitizeEventColors(node.eventColors),
        size:
          sizeRaw && isFiniteNumber(sizeRaw.w) && isFiniteNumber(sizeRaw.h) && sizeRaw.w > 0 && sizeRaw.h > 0
            ? { w: sizeRaw.w, h: sizeRaw.h }
            : undefined,
      })
    } else {
      return null
    }
  }

  const viewport = record.viewport as Record<string, unknown> | undefined
  const safeViewport: CanvasViewport =
    isRecord(viewport) &&
    isFiniteNumber(viewport.x) &&
    isFiniteNumber(viewport.y) &&
    isFiniteNumber(viewport.zoom) &&
    viewport.zoom > 0
      ? { x: viewport.x, y: viewport.y, zoom: viewport.zoom }
      : { ...DEFAULT_CANVAS_VIEWPORT }

  const board = createEmptyBoard(record.name.trim() || '导入画布', workspaceKey)
  board.viewport = safeViewport
  board.nodes = nodes
  if (Array.isArray(record.edges)) {
    const edges: CanvasBoardEdge[] = []
    for (const item of record.edges) {
      if (typeof item !== 'object' || item === null) continue
      const edge = item as Record<string, unknown>
      if (typeof edge.id !== 'string' || typeof edge.source !== 'string' || typeof edge.target !== 'string') continue
      const data = (edge.data ?? {}) as Record<string, unknown>
      const kind = EDGE_KIND_VALUES.includes(data.kind as string) ? (data.kind as CanvasBoardEdge['data']['kind']) : 'reference'
      edges.push({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: typeof edge.sourceHandle === 'string' ? edge.sourceHandle : null,
        targetHandle: typeof edge.targetHandle === 'string' ? edge.targetHandle : null,
        data: {
          kind,
          label: typeof data.label === 'string' ? data.label : undefined,
          lineStyle:
            data.lineStyle === 'solid' || data.lineStyle === 'dashed' || data.lineStyle === 'dotted'
              ? data.lineStyle
              : undefined,
          width: isFiniteNumber(data.width) ? Math.min(3, Math.max(1, data.width)) : undefined,
          arrow:
            data.arrow === 'none' || data.arrow === 'forward' || data.arrow === 'reverse' || data.arrow === 'both'
              ? data.arrow
              : undefined,
          routing:
            data.routing === 'curve' || data.routing === 'straight' || data.routing === 'orthogonal'
              ? data.routing
              : undefined,
          date: cleanDate(data.date),
          endDate: cleanDate(data.endDate),
          color: typeof data.color === 'string' && data.color.trim() !== '' ? data.color.trim() : undefined,
          year: isFiniteNumber(data.year) ? data.year : undefined,
          t: isFiniteNumber(data.t) ? Math.min(1, Math.max(0, data.t)) : undefined,
        },
      })
    }
    board.edges = edges
  }
  if (Array.isArray(record.worldlines)) {
    const lines: Worldline[] = []
    for (const item of record.worldlines) {
      if (typeof item !== 'object' || item === null) continue
      const wl = item as Record<string, unknown>
      if (typeof wl.id !== 'string' || typeof wl.name !== 'string') continue
      lines.push({
        id: wl.id,
        name: wl.name,
        parentId: typeof wl.parentId === 'string' ? wl.parentId : null,
        kind: ['main', 'parallel', 'good', 'bad'].includes(wl.kind as string) ? (wl.kind as Worldline['kind']) : 'parallel',
        color: typeof wl.color === 'string' ? wl.color : 'var(--oc-accent-1)',
        tStart: isFiniteNumber(wl.tStart) ? wl.tStart : 0,
      })
    }
    if (lines.length > 0) board.worldlines = lines
  }
  if (Array.isArray(record.placements)) {
    const placements: TimelinePlacement[] = []
    for (const item of record.placements) {
      if (typeof item !== 'object' || item === null) continue
      const p = item as Record<string, unknown>
      if (typeof p.id !== 'string' || typeof p.worldlineId !== 'string' || !isFiniteNumber(p.t)) continue
      placements.push({
        id: p.id,
        worldlineId: p.worldlineId,
        t: p.t,
        nodeId: typeof p.nodeId === 'string' ? p.nodeId : undefined,
        eventId: isFiniteNumber(p.eventId) ? p.eventId : undefined,
        label: typeof p.label === 'string' ? p.label : undefined,
      })
    }
    board.placements = placements
  }
  return board
}

export function boardEntityKeySet(board: CanvasBoard): Set<string> {
  const set = new Set<string>()
  for (const node of board.nodes) {
    if (node.kind === 'entity') set.add(canvasEntityKey(node.ref))
  }
  return set
}