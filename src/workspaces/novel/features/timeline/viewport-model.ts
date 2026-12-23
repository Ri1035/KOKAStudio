export interface TimelineNavTargetLike {
  x: number
  event: { kind?: string }
}

/** 首次定位只认作者创建的真事件，出生 / 国家等派生节点不抢首屏。 */
export function initialNarrativeX(targets: TimelineNavTargetLike[]): number | null {
  return targets.find((target) => target.event.kind === undefined)?.x ?? targets[0]?.x ?? null
}

export function centeredScrollLeft(targetX: number, viewportWidth: number, contentWidth: number): number {
  return Math.max(0, Math.min(Math.max(0, contentWidth - viewportWidth), targetX - viewportWidth / 2))
}

/** 显式“适配内容”才缩到全览；初次打开仍保留可读比例。 */
export function fitZoomRatio(currentRatio: number, contentWidth: number, viewportWidth: number): number {
  if (contentWidth <= 0 || viewportWidth <= 0 || contentWidth <= viewportWidth) return 1
  return Math.max(0.1, Math.min(1, currentRatio * (viewportWidth / contentWidth)))
}
