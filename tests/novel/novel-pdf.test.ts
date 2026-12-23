import { describe, expect, it } from 'vitest'
import { PDFDocument } from '@pdfme/pdf-lib'
import { buildNovelPdf, buildNovelPdfFromCanvases, type NovelPdfPage } from '@/features/novel/pdf'

/** 1×1 透明 PNG；只用于让 pdf-lib 有可嵌入的真实图片。 */
const PNG = new Uint8Array(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2ZQAAAABJRU5ErkJggg==',
    'base64',
  ),
)

/** 1×1 白色 JPEG；用于验证 scale 2× 画布不会被当成 2× 纸张。 */
const JPEG = new Uint8Array(
  Buffer.from(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAH/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAEFAqf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/AX//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/AX//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAY/AX//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/AX//2gAMAwEAAgADAAAAEP/EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQMBAT8QH//EABQRAQAAAAAAAAAAAAAAAAAAABD/2gAIAQIBAT8QH//EABQQAQAAAAAAAAAAAAAAAAAAABD/2gAIAQEAAT8QH//Z',
    'base64',
  ),
)

function page(width = 720, height = 1280): NovelPdfPage {
  return { bytes: PNG, mime: 'image/png', width, height }
}

describe('novel pdf', () => {
  it('把一页画布尺寸按 72/96 换算成 PDF 页面', async () => {
    const bytes = await buildNovelPdf([page()], { title: '测试小说', author: 'KOKA' })
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')

    const pdf = await PDFDocument.load(bytes)
    expect(pdf.getPageCount()).toBe(1)
    const size = pdf.getPage(0).getSize()
    expect(size.width).toBeCloseTo(720 * 72 / 96, 4)
    expect(size.height).toBeCloseTo(1280 * 72 / 96, 4)
    expect(pdf.getTitle()).toBe('测试小说')
    expect(pdf.getAuthor()).toBe('KOKA')
  })

  it('多页按顺序写入，页数与输入一致', async () => {
    const bytes = await buildNovelPdf([page(794, 1123), page(1280, 720), page(720, 1280)])
    const pdf = await PDFDocument.load(bytes)
    expect(pdf.getPageCount()).toBe(3)
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(794 * 72 / 96, 4)
    expect(pdf.getPage(0).getHeight()).toBeCloseTo(1123 * 72 / 96, 4)
    expect(pdf.getPage(1).getWidth()).toBeCloseTo(1280 * 72 / 96, 4)
  })

  it('空页数组直接报错，不产出空 PDF', async () => {
    await expect(buildNovelPdf([])).rejects.toThrow('没有可导出的页面')
  })

  it('非法图片字节报出页码，不产出损坏 PDF', async () => {
    await expect(buildNovelPdf([{ ...page(), bytes: new Uint8Array([1, 2, 3]) }])).rejects.toThrow(
      '第 1 页不是有效的 PNG 图片',
    )
  })

  it('尺寸无效的页直接拒绝', async () => {
    await expect(buildNovelPdf([{ ...page(), width: 0 }])).rejects.toThrow('第 1 页数据为空或尺寸无效')
  })

  it('2× 画布仍按逻辑纸张尺寸出 PDF', async () => {
    const fakeCanvas = {
      width: 1440,
      height: 2560,
      toBlob(callback: (blob: Blob | null) => void) {
        callback(new Blob([JPEG], { type: 'image/jpeg' }))
      },
    } as unknown as HTMLCanvasElement

    const bytes = await buildNovelPdfFromCanvases([fakeCanvas], { title: '高清' }, {
      pageSize: { width: 720, height: 1280 },
    })
    const pdf = await PDFDocument.load(bytes)
    const size = pdf.getPage(0).getSize()
    expect(size.width).toBeCloseTo(720 * 72 / 96, 4)
    expect(size.height).toBeCloseTo(1280 * 72 / 96, 4)
  })
})