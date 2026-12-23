import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEMO_ART_SPECS, createDemoSvg, rasterizeDemoSvg } from '@/features/canvas-index/demo-art'
import { saveBlobToDisk } from '@/lib/image-service'

vi.mock('@/lib/image-service', () => ({
  saveBlobToDisk: vi.fn(async () => '附件/demo-paper-portrait-shen.png'),
}))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('纸上港 SVG → PNG 美术管线', () => {
  it('纯 SVG 含数值尺寸、命名空间、独立场景与转义文本', () => {
    expect(DEMO_ART_SPECS.length).toBeGreaterThanOrEqual(25)
    for (const spec of DEMO_ART_SPECS) {
      const svg = createDemoSvg(spec)
      expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
      expect(svg).toContain(`width="${spec.width}" height="${spec.height}"`)
      expect(svg).toContain(spec.title)
      expect(svg.length).toBeGreaterThan(1_500)
    }
    expect(createDemoSvg(DEMO_ART_SPECS[0])).not.toBe(createDemoSvg(DEMO_ART_SPECS[1]))
  })

  it('DOM 不可用时给出明确错误，纯 SVG 仍可使用', async () => {
    const spec = DEMO_ART_SPECS[0]
    vi.stubGlobal('document', undefined)
    vi.stubGlobal('Image', undefined)
    await expect(rasterizeDemoSvg(spec)).rejects.toThrow('需要支持 Canvas 的 DOM')
    expect(createDemoSvg(spec)).toContain('<svg')
  })

  it('Mock 环境从 Canvas 直接得到 PNG data URL', async () => {
    const drawImage = vi.fn()
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_value: string) { queueMicrotask(() => this.onload?.()) }
    })
    vi.stubGlobal('document', {
      createElement: (tag: string) => {
        expect(tag).toBe('canvas')
        return {
          width: 0,
          height: 0,
          getContext: (kind: string) => kind === '2d' ? { drawImage } : null,
          toDataURL: (type: string) => type === 'image/png' ? 'data:image/png;base64,cG5n' : '',
        }
      },
    })
    await expect(rasterizeDemoSvg(DEMO_ART_SPECS[0])).resolves.toBe('data:image/png;base64,cG5n')
    expect(drawImage).toHaveBeenCalledTimes(1)
    expect(saveBlobToDisk).not.toHaveBeenCalled()
  })

  it('Tauri 环境经 image-service 返回 vault 相对 PNG 路径', async () => {
    vi.stubGlobal('window', { __TAURI__: {} })
    vi.stubGlobal('Image', class {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_value: string) { queueMicrotask(() => this.onload?.()) }
    })
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: vi.fn() }),
        toBlob: (callback: (blob: Blob | null) => void, type: string) => {
          expect(type).toBe('image/png')
          callback(new Blob(['png'], { type }))
        },
      }),
    })
    await expect(rasterizeDemoSvg(DEMO_ART_SPECS[0])).resolves.toBe('附件/demo-paper-portrait-shen.png')
    expect(vi.mocked(saveBlobToDisk)).toHaveBeenCalledWith(expect.any(Blob), 'demo-paper-portrait-shen')
  })
})
