import type { TimelineEvent } from './types'

interface NamedEntity {
  id: number
  name: string
}

/**
 * 事件参与者显示名：角色 / 国家 id 各自独立自增，必须分表解析。
 * 早期版本把两类 id 塞进同一个 Map，角色 #1 会被国家 #1 覆盖，详情行显示错误姓名。
 */
export function buildParticipantLabelsByEvent(
  events: readonly Pick<TimelineEvent, 'id' | 'kind' | 'characters' | 'countries'>[],
  characters: readonly NamedEntity[],
  countries: readonly NamedEntity[],
): Map<number, string> {
  const characterNames = new Map<number, string>()
  for (const character of characters) {
    if (character.name.trim() !== '') characterNames.set(character.id, character.name)
  }
  const countryNames = new Map<number, string>()
  for (const country of countries) {
    if (country.name.trim() !== '') countryNames.set(country.id, country.name)
  }

  const out = new Map<number, string>()
  for (const event of events) {
    if (event.kind !== undefined) continue
    const names = [
      ...(event.characters ?? []).map((id) => characterNames.get(id)),
      ...(event.countries ?? []).map((id) => countryNames.get(id)),
    ].filter((name): name is string => Boolean(name))
    if (names.length === 0) continue
    out.set(event.id, names.slice(0, 3).join('、') + (names.length > 3 ? ' 等' : ''))
  }
  return out
}
