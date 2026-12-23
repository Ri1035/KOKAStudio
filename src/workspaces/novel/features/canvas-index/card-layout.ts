import type { CardCell, CardCellKind, CardLayout, CardRow, CanvasEntityType } from './types'

let seq = 0
export function cardUid(prefix: string): string {
  seq += 1
  return `${prefix}-${Date.now().toString(36)}-${seq}`
}

export const FIELD_LABELS: Record<string, string> = {
  race: '种族',
  occupation: '职业',
  faction: '阵营',
  time: '时间',
  location: '地点',
  category: '分类',
}

export function createCell(kind: CardCellKind, field?: string): CardCell {
  return { id: cardUid('cell'), kind, field, text: '' }
}

export function createRow(mode: 'merged' | 'split', cells?: CardCell[]): CardRow {
  return {
    id: cardUid('row'),
    mode,
    cells: cells ?? [createCell('text')],
  }
}

/** 按实体类型给默认排版：头部图片+标题+摘要，下面若干行（可合并可分列）。 */
export function defaultLayoutFor(type: CanvasEntityType): CardLayout {
  if (type === 'character') {
    return {
      header: { image: true, title: true, summary: true },
      rows: [
        createRow('split', [createCell('field', 'race'), createCell('field', 'occupation')]),
        createRow('merged', [createCell('tags')]),
      ],
    }
  }
  if (type === 'event') {
    return {
      header: { image: true, title: true, summary: true },
      rows: [createRow('merged', [createCell('field', 'time')]), createRow('merged', [createCell('tags')])],
    }
  }
  if (type === 'country') {
    return {
      header: { image: true, title: true, summary: false },
      rows: [createRow('merged', [createCell('tags')])],
    }
  }
  return {
    header: { image: true, title: true, summary: true },
    rows: [createRow('merged', [createCell('field', 'category')]), createRow('merged', [createCell('text')])],
  }
}