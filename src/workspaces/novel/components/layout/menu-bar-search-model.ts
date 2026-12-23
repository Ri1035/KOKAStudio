import type { GlobalSearchGroup, GlobalSearchHit } from '@/lib/search'

export type CreateEntityType = 'character' | 'event' | 'country'

export interface PaletteCommandLike {
  value: string
  group: string
}

export type PaletteEntry =
  | { key: string; kind: 'hit'; hit: GlobalSearchHit }
  | { key: string; kind: 'command'; value: string }
  | { key: string; kind: 'create'; value: CreateEntityType }

/**
 * 顶栏面板的唯一键盘顺序。渲染仍按实体 / 命令分组，但选中与 Enter 不再只认实体。
 * 空白态 = 快速新建 → 板块 / 工具 / 自定义分类；搜索态 = 实体 → 匹配命令。
 */
export function buildPaletteEntries({
  blank,
  groups,
  commands,
  createTypes,
}: {
  blank: boolean
  groups: GlobalSearchGroup[]
  commands: PaletteCommandLike[]
  createTypes: CreateEntityType[]
}): PaletteEntry[] {
  const commandEntries: PaletteEntry[] = commands.map((command) => ({
    key: `command:${command.group}:${command.value}`,
    kind: 'command',
    value: command.value,
  }))
  if (blank) {
    return [
      ...createTypes.map((type): PaletteEntry => ({ key: `create:${type}`, kind: 'create', value: type })),
      ...commandEntries,
    ]
  }
  return [
    ...groups.flatMap((group) => group.hits).map((hit): PaletteEntry => ({
      key: `hit:${hit.kind}:${hit.id}`,
      kind: 'hit',
      hit,
    })),
    ...commandEntries,
  ]
}

/** 空列表不产生 -1；到顶 / 到底停住，避免按键后突然跳到另一组。 */
export function movePaletteIndex(current: number, delta: number, count: number): number {
  if (count <= 0) return 0
  return Math.max(0, Math.min(count - 1, current + delta))
}
