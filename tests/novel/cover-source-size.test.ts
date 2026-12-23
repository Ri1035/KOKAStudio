import { describe, expect, it } from 'vitest'
import { coverSourceSize } from '@/lib/cover/image-cache'

describe('coverSourceSize', () => {
  it('全画质上限 1024：4000×3000 → 1024×768', () => {
    expect(coverSourceSize(4000, 3000, 1024)).toEqual({ width: 1024, height: 768 })
  })

  it('性能模式 640：4000×3000 → 640×480', () => {
    expect(coverSourceSize(4000, 3000, 640)).toEqual({ width: 640, height: 480 })
  })

  it('竖图按长边算：1200×2400 @1024 → 512×1024', () => {
    expect(coverSourceSize(1200, 2400, 1024)).toEqual({ width: 512, height: 1024 })
  })

  it('本来就够小不缩', () => {
    expect(coverSourceSize(800, 600, 1024)).toBeNull()
  })

  it('非法尺寸不缩、不抛', () => {
    expect(coverSourceSize(0, 600, 1024)).toBeNull()
    expect(coverSourceSize(Number.NaN, 600, 1024)).toBeNull()
  })

  it('maxSide 夹在 256–1024，防止调用方传 0 或超大', () => {
    expect(coverSourceSize(4000, 3000, 1)?.width).toBe(256)
    expect(coverSourceSize(8000, 6000, 9999)?.width).toBe(1024)
  })
})
