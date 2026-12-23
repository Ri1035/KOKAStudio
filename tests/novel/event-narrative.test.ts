import { describe, expect, it } from 'vitest'

import { cleanNarrative, mergeNarrative } from '@/features/events/narrative'

describe('narrative patch', () => {
  it('clears chapter and beat when the patch sends empty strings', () => {
    expect(
      mergeNarrative(
        { act: 1, chapter: '第一章', beat: '开场画面', tension: 55 },
        { chapter: '   ', beat: '' },
      ),
    ).toEqual({ act: 1, tension: 55 })
  })

  it('keeps zero values and clears non-finite numbers', () => {
    expect(mergeNarrative({ tension: 40, emotion: 10 }, { tension: 0, emotion: Number.NaN })).toEqual({
      tension: 0,
    })
  })

  it('normalizes strings, clamps ranges, and removes invalid act', () => {
    expect(
      cleanNarrative({
        act: 4 as 1,
        chapter: '  第二章  ',
        beat: ' 中点 ',
        order: 2,
        tension: 140,
        emotion: -140,
      }),
    ).toEqual({ chapter: '第二章', beat: '中点', order: 2, tension: 100, emotion: -100 })
  })

  it('returns undefined once every field is cleared', () => {
    expect(mergeNarrative({ act: 2 }, { act: undefined })).toBeUndefined()
  })
})