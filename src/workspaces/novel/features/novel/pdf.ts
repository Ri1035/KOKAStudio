/**
 * 小说 PDF 导出（N3）：把 `renderNovelPages` 的成品页装进 PDF。
 *
 * 这里只负责“图片页 → PDF 容器”，不重新排版：
 * 版式、分页、背景、页码全部来自 `pagination.ts` / `layout.ts` / `render-pages.ts`，
 * 所以预览、PNG、PDF 看到的是同一页。PDF 里的文字是栅格图，不提供可选文本层。
 *
 * Canvas 物理像素按 96dpi 绘制；PDF 用 72pt/英寸，故页面尺寸 = px × 72 / 96。
 * 这样 A4 的 794×1123px 会得到 595.5×842.25pt，打印到 A4 不会被缩放。
 */
import { PDFDocument } from '@pdfme/pdf-lib'

export type NovelPdfImageMime = 'image/jpeg' | 'image/png'

export interface NovelPdfPage {
  bytes: Uint8Array
  mime: NovelPdfImageMime
  /** 画布 CSS 像素尺寸；不是 PDF pt */
  width: number
  height: number
}

export interface NovelPdfMeta {
  title?: string
  author?: string
}

/** 页面逻辑尺寸（CSS px）；画布 scale 2× / 3× 时仍按这个尺寸出 PDF。 */
export interface NovelPdfPageSize {
  width: number
  height: number
}

const CSS_PX_PER_INCH = 96
const PDF_PT_PER_INCH = 72
const DEFAULT_JPEG_QUALITY = 0.92

function assertPage(page: NovelPdfPage, index: number): void {
  const ok =
    page.bytes.length > 0 &&
    Number.isFinite(page.width) &&
    Number.isFinite(page.height) &&
    page.width > 0 &&
    page.height > 0
  if (!ok) throw new Error(`第 ${index + 1} 页数据为空或尺寸无效`)
}

/** 画布 → JPEG 字节。PDF 用有损图控制体积；清晰度已由页面 scale 保证。 */
export async function canvasToJpegBytes(
  canvas: HTMLCanvasElement,
  quality = DEFAULT_JPEG_QUALITY,
): Promise<Uint8Array> {
  const q = Math.min(1, Math.max(0.1, quality))
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', q))
  if (blob) return new Uint8Array(await blob.arrayBuffer())

  const dataUrl = canvas.toDataURL('image/jpeg', q)
  const comma = dataUrl.indexOf(',')
  if (comma < 0) throw new Error('画布无法转换为 JPEG')
  const binary = atob(dataUrl.slice(comma + 1))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/**
 * 图片页 → PDF。
 *
 * 失败时抛出可读错误；调用方负责下载与进度文案。
 * 单页尺寸换算成 pt，图片铺满页面。
 */
export async function buildNovelPdf(
  pages: NovelPdfPage[],
  meta: NovelPdfMeta = {},
): Promise<Uint8Array> {
  if (pages.length === 0) throw new Error('没有可导出的页面')
  pages.forEach(assertPage)

  const pdf = await PDFDocument.create()
  pdf.setTitle(meta.title?.trim() || '未命名小说')
  pdf.setAuthor(meta.author?.trim() || '')
  pdf.setCreator('WOC Studio Ri')
  pdf.setProducer('WOC Studio Ri')

  for (const [index, page] of pages.entries()) {
    let image
    try {
      image = page.mime === 'image/png' ? await pdf.embedPng(page.bytes) : await pdf.embedJpg(page.bytes)
    } catch {
      throw new Error(`第 ${index + 1} 页不是有效的 ${page.mime === 'image/png' ? 'PNG' : 'JPEG'} 图片`)
    }
    const width = (page.width * PDF_PT_PER_INCH) / CSS_PX_PER_INCH
    const height = (page.height * PDF_PT_PER_INCH) / CSS_PX_PER_INCH
    const pdfPage = pdf.addPage([width, height])
    pdfPage.drawImage(image, { x: 0, y: 0, width, height })
  }

  return new Uint8Array(await pdf.save())
}

/**
 * 成品画布 → JPEG 页 → PDF。
 *
 * `pageSize` 是逻辑纸张尺寸；画布可能被 scale 2× / 3× 放大，
 * 若直接取 canvas.width 会把 PDF 页面也放大，打印时纸张就错了。
 */
export async function buildNovelPdfFromCanvases(
  canvases: HTMLCanvasElement[],
  meta: NovelPdfMeta = {},
  options: { quality?: number; pageSize?: NovelPdfPageSize } = {},
): Promise<Uint8Array> {
  if (canvases.length === 0) throw new Error('没有可导出的页面')
  const pages: NovelPdfPage[] = []
  for (const canvas of canvases) {
    pages.push({
      bytes: await canvasToJpegBytes(canvas, options.quality ?? DEFAULT_JPEG_QUALITY),
      mime: 'image/jpeg',
      width: options.pageSize?.width ?? canvas.width,
      height: options.pageSize?.height ?? canvas.height,
    })
  }
  return buildNovelPdf(pages, meta)
}