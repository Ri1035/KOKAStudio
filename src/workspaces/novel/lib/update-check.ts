/**
 * 检查 Gitee 最新 release。
 *
 * 只做「取 + 比」：桌面版走 Rust 读 Gitee 的 latest release，把 tag 解析成可比较的版本。
 * Gitee API 没有开 CORS，浏览器预览不直接请求；版本比较不引第三方 semver ——
 * 这里只需要 major.minor.patch + 预发布段。
 */
import { isTauri } from './env'

export const RELEASE_PAGE_BASE = 'https://gitee.com/Ri1035/WOC-Studio-Ri/releases/tag/'

export interface LatestRelease {
  /** 去掉前缀 v 的版本号，例如 `3.1` */
  version: string
  /** Gitee release 页面 */
  url: string
  /** release 标题（可能为空） */
  name: string
}

export interface UpdateCheckResult {
  latest: LatestRelease
  /** 订阅版本比当前新 */
  updateAvailable: boolean
}

interface ParsedVersion {
  core: [number, number, number]
  prerelease: string[]
}

function parseVersion(input: string): ParsedVersion {
  const clean = input.trim().replace(/^v/i, '').split('+')[0]
  const [core, ...prereleaseParts] = clean.split('-')
  const numbers = core.split('.').map((part) => {
    const value = Number.parseInt(part, 10)
    return Number.isFinite(value) ? value : 0
  })
  return {
    core: [numbers[0] ?? 0, numbers[1] ?? 0, numbers[2] ?? 0],
    prerelease: prereleaseParts.join('-').split('.').filter(Boolean),
  }
}

/** semver 风格比较：a > b 返回正数，a < b 返回负数，相等返回 0 */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a)
  const right = parseVersion(b)

  for (let index = 0; index < 3; index += 1) {
    if (left.core[index] !== right.core[index]) return left.core[index] - right.core[index]
  }

  // 没有预发布段 = 正式版，正式版高于同号的预发布版
  if (left.prerelease.length === 0 && right.prerelease.length === 0) return 0
  if (left.prerelease.length === 0) return 1
  if (right.prerelease.length === 0) return -1

  const length = Math.max(left.prerelease.length, right.prerelease.length)
  for (let index = 0; index < length; index += 1) {
    const l = left.prerelease[index]
    const r = right.prerelease[index]
    if (l === undefined) return -1
    if (r === undefined) return 1
    const lNumber = /^\d+$/.test(l)
    const rNumber = /^\d+$/.test(r)
    if (lNumber && rNumber) {
      const diff = Number.parseInt(l, 10) - Number.parseInt(r, 10)
      if (diff !== 0) return diff
      continue
    }
    if (lNumber !== rNumber) return lNumber ? -1 : 1
    // semver 规定按 ASCII 码位比较；`localeCompare` 跟着系统区域设置走，
    // 同一对版本在不同机器上可能比出不同结果
    if (l === r) continue
    return l < r ? -1 : 1
  }
  return 0
}

export function isNewerVersion(latest: string, current: string): boolean {
  return compareVersions(latest, current) > 0
}

/**
 * 从 release JSON 里取需要的字段；形状不对就抛错。
 * Gitee API 不返回 `html_url`，所以缺页面地址时按 tag 拼发布页。
 */
export function parseLatestRelease(raw: unknown): LatestRelease {
  if (raw === null || typeof raw !== 'object') throw new Error('Gitee 返回的数据格式不对')
  const record = raw as Record<string, unknown>
  const tag = typeof record.tag_name === 'string' ? record.tag_name.trim() : ''
  const page = typeof record.html_url === 'string' ? record.html_url.trim() : ''
  if (tag === '') throw new Error('Gitee 没有返回有效的 release')
  return {
    version: tag.replace(/^v/i, ''),
    url: page || `${RELEASE_PAGE_BASE}${encodeURIComponent(tag)}`,
    name: typeof record.name === 'string' ? record.name : '',
  }
}

export async function fetchLatestRelease(): Promise<LatestRelease> {
  if (isTauri()) {
    const { invoke } = await import('@tauri-apps/api/core')
    const body = await invoke<string>('latest_release')
    return parseLatestRelease(JSON.parse(body))
  }

  // Gitee API 没有开 CORS，浏览器里也没有 Rust 代理。
  throw new Error('浏览器预览无法检查更新，请在桌面版重试')
}

export async function checkForUpdates(currentVersion: string): Promise<UpdateCheckResult> {
  const latest = await fetchLatestRelease()
  return { latest, updateAvailable: isNewerVersion(latest.version, currentVersion) }
}
