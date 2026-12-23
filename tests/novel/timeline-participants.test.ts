import { describe, expect, it } from 'vitest'
import { buildParticipantLabelsByEvent } from '@/features/timeline/participants'

const characters = [
  { id: 1, name: '阿岩' },
  { id: 2, name: '小满' },
]
const countries = [{ id: 1, name: '雾国' }]

describe('时间线参与者姓名', () => {
  it('角色 #1 与国家 #1 各自解析，不互相覆盖', () => {
    const labels = buildParticipantLabelsByEvent(
      [{ id: 10, kind: undefined, characters: [1], countries: [1] }],
      characters,
      countries,
    )
    expect(labels.get(10)).toBe('阿岩、雾国')
  })

  it('超过三个名字显示「等」', () => {
    const labels = buildParticipantLabelsByEvent(
      [{ id: 11, kind: undefined, characters: [1, 2, 3], countries: [1] }],
      [...characters, { id: 3, name: '阿尘' }],
      countries,
    )
    expect(labels.get(11)).toBe('阿岩、小满、阿尘 等')
  })

  it('没有参与者或只有系统节点时不生成标签', () => {
    const labels = buildParticipantLabelsByEvent(
      [
        { id: 12, kind: undefined, characters: [], countries: [] },
        { id: 13, kind: 'birth', characters: [1], countries: [] },
      ],
      characters,
      countries,
    )
    expect(labels.has(12)).toBe(false)
    expect(labels.has(13)).toBe(false)
  })
})
