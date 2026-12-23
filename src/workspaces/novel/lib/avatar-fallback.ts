/**
 * 无图头像 / 国徽的文本回退。
 *
 * 不生成、也不加载默认插画：用名字首字 + 确定性强调色，
 * 暗色主题、不同字号下都不会出现“另一个人”的默认头像。
 */

const PUNCTUATION = /[()[\]{}"'“”‘’《》〈〉·,，.。:：;；!！?？/\\|_—-]+/g

export function initialsForName(name: string | undefined): string {
  const clean = (name ?? '').replace(PUNCTUATION, ' ').replace(/\s+/g, ' ').trim()
  if (!clean) return '?'

  const words = clean.split(' ')
  if (words.length > 1) {
    const first = Array.from(words[0])[0] ?? ''
    const last = Array.from(words[words.length - 1])[0] ?? ''
    return `${first}${last}`.toLocaleUpperCase()
  }

  const chars = Array.from(clean)
  if (chars.length === 1) return chars[0].toLocaleUpperCase()
  return chars.slice(0, 2).join('').toLocaleUpperCase()
}