import { describe, expect, it } from 'vitest'
import { toDisplayVersion } from '@/lib/version'

describe('用户可见版本', () => {
  it('三段 semver 归一二段', () => {
    expect(toDisplayVersion('3.0.0')).toBe('3.0')
    expect(toDisplayVersion('3.1.0')).toBe('3.1')
    expect(toDisplayVersion('4.0.0')).toBe('4.0')
  })

  it('非 .0 补丁 / 历史 suffix 不被误改', () => {
    expect(toDisplayVersion('3.0.1')).toBe('3.0.1')
    expect(toDisplayVersion('0.28.1-ri.1')).toBe('0.28.1')
  })

  it('预发布段原样保留，不伪装成正式版（与 Rust display_version 一致）', () => {
    expect(toDisplayVersion('5.1.0-beta.1')).toBe('5.1.0-beta.1')
    expect(toDisplayVersion('5.1.0-rc.1+build.7')).toBe('5.1.0-rc.1+build.7')
    expect(toDisplayVersion('5.0.10')).toBe('5.0.10')
  })
})
