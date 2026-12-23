import { describe, expect, it } from 'vitest'
import { normalizeLinkedEventIds } from '@/features/novel/services'

describe('chapter linked events', () => {
  it('keeps unique positive integer event ids', () => {
    expect(normalizeLinkedEventIds([3, 3, 0, -1, 2.5, 8])).toEqual([3, 8])
  })
})
