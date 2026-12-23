'use client'

/**
 * 小说工作台局部浮层挂载容器（挂在 `.ws-novel` 内部）。
 * z-index 设为 90，确保高于工作台内部所有面板（z-10..z-60），同时低于 KOKAStudio 外壳弹窗（z-[120]）。
 */
export function OverlayRoot() {
  return (
    <div
      id="overlay-root"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        pointerEvents: 'none',
        zIndex: 90,
        width: 0,
        height: 0,
        overflow: 'hidden',
      }}
    />
  )
}
