/**
 * 小说 → 导出预览的 `PageDoc`。
 *
 * 预览组件是共用的（`components/shared/document/PagePreview`，导出中心的文档页签
 * 也在用同一份），这里只负责把「一本书 + 章节树」翻成「分区 → 条目」：
 * 整本书一个分区（分区名留空 = 不画分区标题），卷 / 章 / 节靠 `depth` 分两级。
 */
import { pageHtmlFromText, type PageDoc, type PageEntry } from '@/lib/export/page'
import type { NovelExportBook, NovelExportChapter } from './export'

export interface NovelPreviewOptions {
  includeCover?: boolean
  includeToc?: boolean
  includeOutline?: boolean
}

export function novelPageDoc(
  book: NovelExportBook,
  chapters: NovelExportChapter[],
  options: NovelPreviewOptions = {},
): PageDoc {
  const includeCover = options.includeCover !== false
  const includeToc = options.includeToc === true
  const includeOutline = options.includeOutline === true
  const entries: PageEntry[] = []
  const synopsis = includeCover ? (book.synopsis ?? '').trim() : ''
  if (synopsis !== '') {
    entries.push({ id: 'synopsis', html: pageHtmlFromText(synopsis), text: synopsis })
  }
  if (includeToc && chapters.length > 0) {
    const tocText = chapters
      .map((chapter) => `${'　'.repeat(Math.max(0, chapter.depth - 1))}${chapter.title}`)
      .join('\n')
    entries.push({
      id: 'toc',
      title: '目录',
      depth: 1,
      html: pageHtmlFromText(tocText),
      text: tocText,
    })
  }
  chapters.forEach((chapter, index) => {
    const outline = includeOutline && chapter.outline?.trim() ? `【章节大纲】${chapter.outline.trim()}` : ''
    const body = chapter.text.trim()
    const combined = [outline, body].filter(Boolean).join('\n\n')
    entries.push({
      id: `chapter:${index}`,
      title: chapter.title,
      depth: chapter.depth <= 1 ? 1 : 2,
      html: pageHtmlFromText(combined),
      text: combined,
    })
  })

  return {
    title: includeCover ? (book.title.trim() === '' ? '未命名作品' : book.title.trim()) : '',
    subtitle: includeCover && book.author?.trim() ? `作者：${book.author.trim()}` : undefined,
    sections: [{ id: 'chapters', entries }],
  }
}
