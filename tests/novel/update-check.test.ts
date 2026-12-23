import { describe, expect, it } from 'vitest'
import { compareVersions, isNewerVersion, parseLatestRelease } from '@/lib/update-check'

describe('版本比较', () => {
  it('核心段按数值比较，缺省段按 0', () => {
    expect(compareVersions('5.0.0', '4.1.0')).toBeGreaterThan(0)
    expect(compareVersions('5.0', '5.0.0')).toBe(0)
    expect(compareVersions('4.10.0', '4.9.0')).toBeGreaterThan(0)
    expect(compareVersions('v5.0.0+build.1', '5.0.0')).toBe(0)
  })

  it('正式版高于同号预发布；预发布按 semver 规则比较', () => {
    expect(compareVersions('5.1.0', '5.1.0-beta.1')).toBeGreaterThan(0)
    expect(compareVersions('5.1.0-beta.1', '5.1.0-beta.2')).toBeLessThan(0)
    expect(compareVersions('5.1.0-beta.2', '5.1.0-beta.11')).toBeLessThan(0)
    expect(compareVersions('5.1.0-alpha.1', '5.1.0-beta')).toBeLessThan(0)
    expect(compareVersions('5.1.0-1', '5.1.0-alpha')).toBeLessThan(0)
    // 长度不同：多出来的一段更高
    expect(compareVersions('5.1.0-beta', '5.1.0-beta.1')).toBeLessThan(0)
  })

  it('字母序按 ASCII 码位，不受系统区域设置影响', () => {
    // ASCII：大写字母（B=66）排在小写字母（a=97）之前；区域敏感的 localeCompare 可能给出相反结果
    expect(compareVersions('5.1.0-Beta', '5.1.0-alpha')).toBeLessThan(0)
    expect(compareVersions('5.1.0-alpha.10', '5.1.0-alpha.9')).toBeGreaterThan(0)
  })

  it('isNewerVersion 与 compareVersions 同向', () => {
    expect(isNewerVersion('5.1.0', '5.0.0')).toBe(true)
    expect(isNewerVersion('4.1.0', '5.0.0')).toBe(false)
    expect(isNewerVersion('5.0.0', '5.0.0')).toBe(false)
  })
})

describe('解析最新 release', () => {
  it('Gitee 不返回 html_url 时按 tag 拼发布页', () => {
    const parsed = parseLatestRelease({ tag_name: 'v4.1', name: 'v4.1' })
    expect(parsed).toEqual({
      version: '4.1',
      url: 'https://gitee.com/Ri1035/WOC-Studio-Ri/releases/tag/v4.1',
      name: 'v4.1',
    })
  })

  it('形状不对直接抛错，tag 为空也算不对', () => {
    expect(() => parseLatestRelease(null)).toThrow()
    expect(() => parseLatestRelease({ tag_name: '  ' })).toThrow()
  })
})
