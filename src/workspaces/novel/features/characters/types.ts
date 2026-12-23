import type { RelatedCharacter, GalleryImage, AvatarImage, WorldRelation } from '@/types'

export interface CharacterFormData {
  name: string
  aliases: string[]
  race: string
  element: string
  occupation: string
  faction: string
  nationalityLegacy: string
  /** `null` = 明确清空国籍；`undefined` = 这次不修改这个字段 */
  countryId?: number | null
  height: string
  birthday: string
  avatarUrl: string
  animationUrl?: string
  headerUrl?: string
  bio: string
  lifeStory: string
  document?: unknown
  relatedCharacters: RelatedCharacter[]
  relatedNotes?: WorldRelation[]
  gallery: GalleryImage[]
  avatars: AvatarImage[]
  tags: number[]
  isMajor?: boolean
  /** 自定义字段的值（键 = 字段表里的 key）；内置字段走各自的列 */
  custom?: Record<string, string>
}
