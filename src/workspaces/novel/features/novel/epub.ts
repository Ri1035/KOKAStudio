/**
 * 零依赖标准 EPUB 3.0 电子书导出器（含向后兼容 NCX 目录）。
 *
 * 复用仓库自有 `lib/zip.ts`（store-only 写入）：
 * - 首个条目严格为无压缩 `mimetype`（`application/epub+zip`），完全满足 OCF 规范；
 * - 支持封面页、扉页/简介、章节目录（nav.xhtml + toc.ncx + 正文目录页）、分卷/分章 XHTML、
 *   可选章节大纲卡片与章内插图打包（`OEBPS/images/*`）。
 */
import MarkdownIt from 'markdown-it'
import { createZip, type ZipEntryInput } from '@/lib/zip'
import { prepareDocxAssets, type DocxImageAsset } from './docx'
import type { NovelExportChapter } from './export'

const encoder = new TextEncoder()
const md = new MarkdownIt({ html: false, breaks: false, linkify: false })

export interface EpubOptions {
  title?: string
  author?: string
  synopsis?: string
  coverSrc?: string
  assets?: Record<string, DocxImageAsset>
  /** 是否包含封面与扉页（默认 true） */
  includeCover?: boolean
  /** 是否在正文前生成可视目录页（默认 true；EPUB nav.xhtml 与 toc.ncx 始终生成） */
  includeToc?: boolean
  /** 是否在每章标题下方附带章节大纲摘要卡片（默认 false） */
  includeOutline?: boolean
  /** 是否按 Markdown 渲染章内正文（默认 true） */
  markdown?: boolean
  /** 固定时间戳与标识（测试确定性用） */
  bookId?: string
  modifiedIso?: string
}

function escapeXml(text: string): string {
  return text
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function mimeOf(ext: DocxImageAsset['ext']): string {
  switch (ext) {
    case 'png':
      return 'image/png'
    case 'jpeg':
      return 'image/jpeg'
    case 'gif':
      return 'image/gif'
    case 'webp':
      return 'image/webp'
  }
}

/** 将 markdown-it 生成的 HTML 收敛为严格 XHTML 自闭合标签，避免严格阅读器报 XML 解析错误。 */
function htmlToXhtml(html: string): string {
  return html
    .replace(/<br\s*>/gi, '<br />')
    .replace(/<hr\s*>/gi, '<hr />')
    .replace(/<img([^>]*?)(?<!\/)>/gi, '<img$1 />')
}

function renderChapterBodyXhtml(
  chapter: NovelExportChapter,
  markdown: boolean,
  imageNameBySrc: Map<string, string>,
): string {
  const parts: string[] = []
  const text = chapter.text.trim()
  if (text) {
    if (markdown) {
      // 将正文中的 Markdown 图片语法替换为 OEBPS 相对路径，未命中资源则移除损坏标签
      const rewritten = text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_all, alt: string, rawSrc: string) => {
        const mapped = imageNameBySrc.get(rawSrc.trim())
        return mapped ? `![${alt}](images/${mapped})` : ''
      })
      parts.push(htmlToXhtml(md.render(rewritten)))
    } else {
      for (const para of text.split(/\n{2,}/)) {
        const clean = para.trim()
        if (!clean) continue
        const lines = clean.split('\n').map((line) => escapeXml(line.trim())).filter(Boolean)
        if (lines.length > 0) {
          parts.push(`<p>${lines.join('<br />')}</p>`)
        }
      }
    }
  }

  // 若正文不含图片语法但章节携带 images 列表，补充在章末展示
  const inlineSet = new Set<string>()
  for (const match of text.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
    inlineSet.add((match[1] ?? '').trim())
  }
  for (const src of chapter.images ?? []) {
    if (inlineSet.has(src)) continue
    const mapped = imageNameBySrc.get(src)
    if (!mapped) continue
    parts.push(`<figure class="chapter-figure"><img src="images/${escapeXml(mapped)}" alt="插图" /></figure>`)
  }

  return parts.join('\n')
}

const EPUB_CSS = `body {
  margin: 0;
  padding: 0 0.4em;
  font-family: "Songti SC", "Noto Serif CJK SC", "Source Han Serif CN", "SimSun", Georgia, serif;
  line-height: 1.85;
  color: #1f2429;
}
h1, h2, h3 {
  font-family: "PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif;
  line-height: 1.38;
  page-break-after: avoid;
}
h1.volume-title {
  margin: 2.8em 0 1.4em;
  text-align: center;
  font-size: 1.45em;
  letter-spacing: 0.08em;
}
h2.chapter-title {
  margin: 1.6em 0 1em;
  font-size: 1.25em;
  border-bottom: 1px solid #d6d0c4;
  padding-bottom: 0.35em;
}
p {
  margin: 0.65em 0;
  text-indent: 2em;
  text-align: justify;
}
.title-page {
  text-align: center;
  margin-top: 18%;
}
.title-page h1 {
  font-size: 1.9em;
  margin-bottom: 0.4em;
}
.title-page .author {
  text-indent: 0;
  text-align: center;
  color: #5c6370;
  margin-bottom: 1.8em;
}
.title-page .synopsis {
  text-indent: 0;
  text-align: left;
  margin: 1em auto;
  max-width: 30em;
  padding: 0.9em 1.1em;
  background: #f6f3ec;
  border-left: 3px solid #8a7f6d;
  font-size: 0.92em;
}
.cover-wrap {
  text-align: center;
  margin: 0;
  padding: 0;
}
.cover-wrap img {
  max-width: 100%;
  max-height: 95vh;
}
.chapter-outline {
  margin: 0.6em 0 1.2em;
  padding: 0.65em 0.95em;
  background: #f5f2eb;
  border-left: 3px solid #6366f1;
  font-size: 0.88em;
  color: #4b5563;
}
.chapter-outline p {
  text-indent: 0;
  margin: 0;
}
.toc-list {
  list-style: none;
  padding-left: 0;
  margin: 1em 0;
}
.toc-list li {
  margin: 0.45em 0;
}
.toc-list li.depth-2 {
  padding-left: 1.5em;
  font-size: 0.94em;
}
.toc-list li.depth-3 {
  padding-left: 3em;
  font-size: 0.9em;
}
.toc-list a {
  color: #1f2429;
  text-decoration: none;
  border-bottom: 1px dotted #b5afa2;
}
blockquote {
  margin: 0.9em 1.2em;
  padding: 0.4em 0.9em;
  border-left: 3px solid #c9c1b4;
  color: #5c564c;
}
blockquote p {
  text-indent: 0;
}
pre {
  background: #f4f1ea;
  padding: 0.7em 0.9em;
  overflow-x: auto;
  font-size: 0.85em;
}
figure.chapter-figure {
  text-align: center;
  margin: 1.2em 0;
}
figure.chapter-figure img {
  max-width: 100%;
  border-radius: 4px;
}
`

function wrapXhtml(title: string, bodyHtml: string, extraBodyClass = ''): string {
  const cls = extraBodyClass ? ` class="${escapeXml(extraBodyClass)}"` : ''
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-CN" lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>${escapeXml(title)}</title>
  <link rel="stylesheet" type="text/css" href="style.css" />
</head>
<body${cls}>
${bodyHtml}
</body>
</html>`
}

/** 章节序列 → EPUB 3.0 全部归档条目（纯函数，便于 Node 侧结构校验）。 */
export function buildEpubEntries(
  chapters: readonly NovelExportChapter[],
  options: EpubOptions = {},
): ZipEntryInput[] {
  const title = (options.title ?? '未命名小说').trim() || '未命名小说'
  const author = (options.author ?? '').trim()
  const synopsis = (options.synopsis ?? '').trim()
  const includeCover = options.includeCover !== false
  const includeToc = options.includeToc !== false
  const includeOutline = options.includeOutline === true
  const useMarkdown = options.markdown !== false
  const bookId = options.bookId ?? `urn:uuid:koka-novel-${Date.now().toString(36)}`
  const modifiedIso = (options.modifiedIso ?? new Date().toISOString()).replace(/\.\d+Z$/, 'Z')

  const entries: ZipEntryInput[] = [
    // EPUB OCF 规范要求：mimetype 必须是压缩包内第一个无压缩文件
    { name: 'mimetype', data: 'application/epub+zip' },
    {
      name: 'META-INF/container.xml',
      data: `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
    },
    { name: 'OEBPS/style.css', data: EPUB_CSS },
  ]

  const manifestItems: string[] = [
    `<item id="css" href="style.css" media-type="text/css"/>`,
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
  ]
  const spineItems: string[] = []
  const navEntries: Array<{ id: string; href: string; title: string; depth: number }> = []

  // 注册图片资源
  const imageNameBySrc = new Map<string, string>()
  const usedAssets: DocxImageAsset[] = []
  let imgSeq = 0
  const registerAsset = (src: string | undefined, isCover = false): { id: string; fileName: string } | null => {
    if (!src) return null
    const asset = options.assets?.[src]
    if (!asset) return null
    const existing = imageNameBySrc.get(src)
    if (existing) {
      return { id: isCover ? 'cover-image' : `img-${existing.replace(/\W+/g, '-')}`, fileName: existing }
    }
    imgSeq += 1
    const fileName = isCover ? `cover.${asset.ext}` : `img-${String(imgSeq).padStart(3, '0')}.${asset.ext}`
    imageNameBySrc.set(src, fileName)
    usedAssets.push({ ...asset, fileName })
    const id = isCover ? 'cover-image' : `img-${imgSeq}`
    const props = isCover ? ' properties="cover-image"' : ''
    manifestItems.push(`<item id="${id}" href="images/${escapeXml(fileName)}" media-type="${mimeOf(asset.ext)}"${props}/>`)
    return { id, fileName }
  }

  let hasCoverImage = false
  if (includeCover) {
    const coverRegistered = registerAsset(options.coverSrc, true)
    if (coverRegistered) {
      hasCoverImage = true
      entries.push({
        name: 'OEBPS/cover.xhtml',
        data: wrapXhtml(
          `${title} · 封面`,
          `<div class="cover-wrap"><img src="images/${escapeXml(coverRegistered.fileName)}" alt="${escapeXml(title)}" /></div>`,
        ),
      })
      manifestItems.push(`<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>`)
      spineItems.push(`<itemref idref="cover"/>`)
    }

    const synopsisHtml = synopsis
      ? `<div class="synopsis">${synopsis
          .split(/\n+/)
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => `<p>${escapeXml(line)}</p>`)
          .join('')}</div>`
      : ''
    entries.push({
      name: 'OEBPS/titlepage.xhtml',
      data: wrapXhtml(
        title,
        `<section class="title-page">
  <h1>${escapeXml(title)}</h1>
  ${author ? `<p class="author">作者：${escapeXml(author)}</p>` : ''}
  ${synopsisHtml}
</section>`,
      ),
    })
    manifestItems.push(`<item id="titlepage" href="titlepage.xhtml" media-type="application/xhtml+xml"/>`)
    spineItems.push(`<itemref idref="titlepage"/>`)
  }

  if (includeToc) {
    manifestItems.push(`<item id="toc-page" href="toc.xhtml" media-type="application/xhtml+xml"/>`)
    spineItems.push(`<itemref idref="toc-page"/>`)
  }

  // 注册章节插图（同时扫描 chapter.images 与正文内联 Markdown 图片）并生成分章 XHTML
  for (const chapter of chapters) {
    for (const src of chapter.images ?? []) registerAsset(src, false)
    for (const match of chapter.text.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
      const inlineSrc = (match[1] ?? '').trim()
      if (inlineSrc) registerAsset(inlineSrc, false)
    }
  }

  chapters.forEach((chapter, index) => {
    const num = String(index + 1).padStart(4, '0')
    const id = `ch-${num}`
    const href = `chapter-${num}.xhtml`
    const headingTag = chapter.depth <= 1
      ? `<h1 class="volume-title">${escapeXml(chapter.title)}</h1>`
      : `<h2 class="chapter-title">${escapeXml(chapter.title)}</h2>`
    const outlineHtml =
      includeOutline && chapter.outline?.trim()
        ? `<aside class="chapter-outline"><p><strong>章节大纲：</strong>${escapeXml(chapter.outline.trim())}</p></aside>`
        : ''
    const bodyXhtml = renderChapterBodyXhtml(chapter, useMarkdown, imageNameBySrc)

    entries.push({
      name: `OEBPS/${href}`,
      data: wrapXhtml(chapter.title, `<section>\n${headingTag}\n${outlineHtml}\n${bodyXhtml}\n</section>`),
    })
    manifestItems.push(`<item id="${id}" href="${href}" media-type="application/xhtml+xml"/>`)
    spineItems.push(`<itemref idref="${id}"/>`)
    navEntries.push({ id, href, title: chapter.title, depth: chapter.depth })
  })

  // 生成正文内嵌目录页（可选）
  if (includeToc) {
    const tocItems = navEntries
      .map(
        (item) =>
          `<li class="depth-${Math.min(3, Math.max(1, item.depth))}"><a href="${item.href}">${escapeXml(item.title)}</a></li>`,
      )
      .join('\n')
    entries.push({
      name: 'OEBPS/toc.xhtml',
      data: wrapXhtml('目录', `<section><h2>目录</h2><ul class="toc-list">\n${tocItems}\n</ul></section>`),
    })
  }

  // 生成 EPUB 3.0 标准导航文档 OEBPS/nav.xhtml
  const navLis = navEntries
    .map((item) => `      <li><a href="${item.href}">${escapeXml(item.title)}</a></li>`)
    .join('\n')
  entries.push({
    name: 'OEBPS/nav.xhtml',
    data: wrapXhtml(
      '目录',
      `<nav epub:type="toc" id="toc">
  <h1>目录</h1>
  <ol>
${navLis}
  </ol>
</nav>`,
    ),
  })

  // 生成 EPUB 2 兼容 NCX 目录（兼容 Kindle / 传统阅读器）
  const navPoints = navEntries
    .map(
      (item, idx) => `    <navPoint id="navPoint-${idx + 1}" playOrder="${idx + 1}">
      <navLabel><text>${escapeXml(item.title)}</text></navLabel>
      <content src="${item.href}"/>
    </navPoint>`,
    )
    .join('\n')
  entries.push({
    name: 'OEBPS/toc.ncx',
    data: `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${escapeXml(bookId)}"/>
    <meta name="dtb:depth" content="2"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle><text>${escapeXml(title)}</text></docTitle>
  <navMap>
${navPoints}
  </navMap>
</ncx>`,
  })

  // 写入 OEBPS/content.opf 包清单
  const metadataLines = [
    `    <dc:identifier id="bookid">${escapeXml(bookId)}</dc:identifier>`,
    `    <dc:title>${escapeXml(title)}</dc:title>`,
    `    <dc:language>zh-CN</dc:language>`,
    ...(author ? [`    <dc:creator>${escapeXml(author)}</dc:creator>`] : []),
    ...(synopsis ? [`    <dc:description>${escapeXml(synopsis)}</dc:description>`] : []),
    `    <meta property="dcterms:modified">${escapeXml(modifiedIso)}</meta>`,
    ...(hasCoverImage ? [`    <meta name="cover" content="cover-image"/>`] : []),
  ].join('\n')

  entries.push({
    name: 'OEBPS/content.opf',
    data: `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="zh-CN">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
${metadataLines}
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine toc="ncx">
    ${spineItems.join('\n    ')}
  </spine>
</package>`,
  })

  for (const asset of usedAssets) {
    entries.push({ name: `OEBPS/images/${asset.fileName}`, data: asset.bytes })
  }

  return entries
}

export function buildEpub(
  chapters: readonly NovelExportChapter[],
  options: EpubOptions = {},
): Blob {
  const zipBlob = createZip(buildEpubEntries(chapters, options))
  return new Blob([zipBlob], { type: 'application/epub+zip' })
}

/** 完整导出：读取封面与章内插图字节并打包为标准 EPUB 3.0 电子书 */
export async function buildNovelEpub(
  chapters: NovelExportChapter[],
  options: EpubOptions = {},
): Promise<Blob> {
  const assets = await prepareDocxAssets(chapters, {
    coverSrc: options.includeCover === false ? undefined : options.coverSrc,
  })
  return buildEpub(chapters, { ...options, assets })
}
