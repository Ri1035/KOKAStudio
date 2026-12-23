/**
 * Markdown 源文本字数统计纯算法模块。
 *
 * 统计口径：
 * - lines：按 `\n` 计数，末尾无换行也计一行；空文档为 0。
 * - chineseChars：`[\u4e00-\u9fff]`，不含中文标点。
 * - englishWords：连续字母序列；先剥离链接与图片地址以及裸 URL 再统计，连字符与撇号算词内。
 * - characters：除换行外全部字符，按 Unicode 码点计数。
 * - totalWords：chineseChars + englishWords。
 */

export interface WordCountStats {
  lines: number;
  chineseChars: number;
  englishWords: number;
  characters: number;
  totalWords: number;
}

const CJK_RE = /[\u4e00-\u9fff]/g;
const LINK_TARGET_RE = /\]\([^)]*\)/g;
const BARE_URL_RE = /https?:\/\/\S+/g;
const LATIN_WORD_RE = /[A-Za-z]+(?:['\u2019-][A-Za-z]+)*/g;

export function countMarkdown(src: string): WordCountStats {
  const text = src.replace(/\r\n?/g, '\n');
  const chineseChars = text.match(CJK_RE)?.length ?? 0;
  const plain = text.replace(LINK_TARGET_RE, ']').replace(BARE_URL_RE, ' ');
  const englishWords = plain.match(LATIN_WORD_RE)?.length ?? 0;
  return {
    lines: text === '' ? 0 : text.split('\n').length,
    chineseChars,
    englishWords,
    characters: Array.from(text.replace(/\n/g, '')).length,
    totalWords: chineseChars + englishWords
  };
}
