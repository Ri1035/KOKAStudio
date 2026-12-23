import { describe, expect, it } from 'vitest'
import { initialsForName } from '@/lib/avatar-fallback'
import { accentColorOf, accentToken, accentTintOf, entityTypeAccent } from '@/lib/entity-accent'
import { canvasFocusIds } from '@/features/canvas-index/canvas-focus'

describe('entity accent', () => {
  it('keeps the same seed stable and empty seeds neutral', () => {
    expect(accentColorOf('林默')).toBe(accentColorOf('林默'))
    expect(accentToken('林默')).toMatch(/^--oc-accent-\d+$/)
    expect(accentColorOf('')).toBe('var(--oc-line-hover)')
    expect(accentToken('')).toBe('--oc-line-hover')
  })

  it('derives a theme-aware tint from the accent', () => {
    const tint = accentTintOf('纸上港')
    expect(tint.accent).toBe(accentColorOf('纸上港'))
    expect(tint.background).toContain('color-mix')
    expect(tint.border).toContain('var(--oc-line)')
  })

  it('maps entity types explicitly, not by hash', () => {
    expect(entityTypeAccent('character')).toBe('var(--oc-accent-5)')
    expect(entityTypeAccent('event')).toBe('var(--oc-accent-2)')
    expect(entityTypeAccent('unknown')).toBe('var(--oc-line-hover)')
  })
})

describe('avatar initials', () => {
  it('takes readable initials for Chinese and Latin names', () => {
    expect(initialsForName('林默')).toBe('林默')
    expect(initialsForName('Ada Lovelace')).toBe('AL')
    expect(initialsForName('  ')).toBe('?')
    expect(initialsForName('艾达·拉芙蕾丝')).toBe('艾拉')
  })
})

describe('canvas focus', () => {
  const edges = [
    { source: 'a', target: 'b' },
    { source: 'b', target: 'c' },
  ]

  it('returns null without a selection', () => {
    expect(canvasFocusIds(new Set(), edges)).toBeNull()
  })

  it('keeps selected nodes and direct neighbors only', () => {
    expect([...canvasFocusIds(new Set(['b']), edges)!].sort()).toEqual(['a', 'b', 'c'])
    expect([...canvasFocusIds(new Set(['a']), edges)!].sort()).toEqual(['a', 'b'])
  })
})