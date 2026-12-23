import { describe, expect, it } from 'vitest'
import { buildDocumentXml, markdownToDocxParagraphs } from '@/features/novel/docx'
import type { NovelExportChapter } from '@/features/novel/export'

function chapter(text: string): NovelExportChapter[] {
  return [{ title: '第一章', depth: 1, text }]
}

function xml(text: string): string {
  return buildDocumentXml(chapter(text), { markdown: true })
}

describe('novel docx markdown adapter', () => {
  it('maps Markdown headings to Word heading styles without markers', () => {
    const result = xml('## 第一节\n\n正文')
    expect(result).toContain('<w:pStyle w:val="Heading2"/>')
    expect(result).toContain('第一节')
    expect(result).not.toContain('## 第一节')
  })

  it('keeps bold and italic as Word run properties', () => {
    const result = xml('这是 **粗体** 和 *斜体*。')
    expect(result).toContain('<w:b/>')
    expect(result).toContain('<w:i/>')
    expect(result).toContain('粗体')
    expect(result).toContain('斜体')
    expect(result).not.toContain('**粗体**')
  })

  it('maps bullet and ordered lists to list paragraphs', () => {
    const unordered = xml('- 一\n- 二')
    expect(unordered).toContain('<w:pStyle w:val="ListParagraph"/>')
    expect(unordered).toContain('• ')
    expect(unordered).toContain('一')
    expect(unordered).toContain('二')

    const ordered = xml('1. 第一\n2. 第二')
    expect(ordered).toContain('1. ')
    expect(ordered).toContain('第一')
    expect(ordered).toContain('2. ')
    expect(ordered).toContain('第二')
  })

  it('maps blockquote and fenced code to Word block styles', () => {
    const result = xml('> 引用\n\n```\nconst x = 1\n```')
    expect(result).toContain('<w:pStyle w:val="Quote"/>')
    expect(result).toContain('<w:pStyle w:val="CodeBlock"/>')
    expect(result).toContain('引用')
    expect(result).toContain('const x = 1')
    expect(result).not.toContain('```')
  })

  it('keeps empty paragraphs and excludes Markdown image syntax', () => {
    const result = xml('第一段\n\n![](image.png)\n\n第二段')
    expect(result).toContain('第一段')
    expect(result).toContain('第二段')
    expect(result).not.toContain('![]')
  })

  it('keeps legacy plain-text behavior when markdown is false', () => {
    const result = buildDocumentXml(chapter('## 标题\n\n正文'))
    expect(result).toContain('## 标题')
    expect(result).not.toContain('<w:pStyle w:val="Heading2"/>')
  })

  it('emits standalone paragraph XML for the unit adapter', () => {
    const paragraphs = markdownToDocxParagraphs('### 小节\n\n**强调**')
    expect(paragraphs).toHaveLength(2)
    expect(paragraphs[0]).toContain('Heading3')
    expect(paragraphs[1]).toContain('<w:b/>')
  })

  it('strips XML 1.0 invalid C0 controls before escaping text', () => {
    const invalid = Array.from({ length: 32 }, (_, code) => code)
      .filter((code) => code !== 9 && code !== 10 && code !== 13)
      .map((code) => String.fromCharCode(code))
      .join('')
    const result = buildDocumentXml([{ title: `第${invalid}一章`, depth: 1, text: `正文${invalid}&<>` }])

    expect(result).not.toMatch(/[\x00-\x08\x0B\x0C\x0E-\x1F]/)
    expect(result).toContain('第一章')
    expect(result).toContain('正文&amp;&lt;&gt;')
  })

  it('preserves allowed tab, line feed and carriage return semantics', () => {
    const result = buildDocumentXml(chapter('甲\t乙\n丙\r丁'))

    expect(result).toContain('甲\t乙')
    expect(result).toContain('<w:r><w:br/></w:r>')
    expect(result).toContain('丙\r丁')
  })
})