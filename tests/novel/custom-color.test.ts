import { describe, expect, it } from 'vitest'
import {
  hexToHsl,
  hexToRgb,
  hslToHex,
  isLightHexColor,
  normalizeHexColor,
} from '@/lib/custom-color'
import { normalizeTagColor, pickTagColor, TAG_PRESET_COLORS } from '@/lib/tag-colors'
import { lineDashArray, normalizeRelationLineStyle, normalizeRelationLineWidth } from '@/lib/edge-style'

describe('自定义颜色底座', () => {
  it('HEX 归一化：#RGB / 无 # / 大小写', () => {
    expect(normalizeHexColor('#abc')).toBe('#AABBCC')
    expect(normalizeHexColor('e73649')).toBe('#E73649')
    expect(normalizeHexColor(' #F8BD00 ')).toBe('#F8BD00')
    expect(normalizeHexColor('nope')).toBeNull()
    expect(normalizeHexColor('')).toBeNull()
    expect(normalizeHexColor(null)).toBeNull()
  })

  it('HEX → RGB 与 HSL 往返', () => {
    expect(hexToRgb('#E73649')).toEqual({ r: 231, g: 54, b: 73 })
    const hsl = hexToHsl('#96C535')
    expect(hsl).not.toBeNull()
    if (!hsl) return
    // HSL 取整后允许 ±1 的通道误差
    const back = hexToRgb(hslToHex(hsl.h, hsl.s, hsl.l))
    expect(back).not.toBeNull()
    if (!back) return
    expect(Math.abs(back.r - 150)).toBeLessThanOrEqual(1)
    expect(Math.abs(back.g - 197)).toBeLessThanOrEqual(1)
    expect(Math.abs(back.b - 53)).toBeLessThanOrEqual(1)
  })

  it('HSL 关键点', () => {
    expect(hslToHex(0, 0, 0)).toBe('#000000')
    expect(hslToHex(0, 0, 100)).toBe('#FFFFFF')
    expect(hslToHex(0, 100, 50)).toBe('#FF0000')
    expect(hslToHex(120, 100, 50)).toBe('#00FF00')
    expect(hslToHex(240, 100, 50)).toBe('#0000FF')
  })

  it('浅色判断', () => {
    expect(isLightHexColor('#F8BD00')).toBe(true)
    expect(isLightHexColor('#1E3A5F')).toBe(false)
    expect(isLightHexColor('#FFFFFF')).toBe(true)
    expect(isLightHexColor('#000000')).toBe(false)
  })

  it('标签色接受任意合法 HEX，非法值回预设', () => {
    expect(normalizeTagColor('#2f6feb', '主角')).toBe('#2F6FEB')
    expect(normalizeTagColor('nope', '主角')).toBe(pickTagColor('主角'))
    expect((TAG_PRESET_COLORS as readonly string[]).includes(normalizeTagColor('nope', '主角'))).toBe(true)
  })

  it('关系图线型 / 线宽收敛与虚线节奏', () => {
    expect(normalizeRelationLineStyle('dashed')).toBe('dashed')
    expect(normalizeRelationLineStyle('x')).toBe('solid')
    expect(normalizeRelationLineWidth(3)).toBe(3)
    expect(normalizeRelationLineWidth(9)).toBe(2)
    expect(lineDashArray('solid')).toBeUndefined()
    expect(lineDashArray('dashed')).toBe('7 4')
    expect(lineDashArray('dotted')).toBe('1 3')
  })
})
