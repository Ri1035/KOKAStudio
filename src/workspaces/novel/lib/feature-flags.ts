/**
 * 轻小说模式功能裁剪开关（MASTER-PLAN M5）。
 * 只隐藏入口，不删数据 / 不删代码；关闭开关可恢复完整工作台。
 */
export const LIGHT_NOVEL_MODE = true

const HIDDEN_SECTIONS: readonly string[] = ['国家', '地图', '世界观']
const HIDDEN_PLUGINS: readonly string[] = ['official.map-generator']

export function isSectionHidden(label: string): boolean {
  return LIGHT_NOVEL_MODE && HIDDEN_SECTIONS.includes(label)
}

export function isPluginHidden(id: string): boolean {
  return LIGHT_NOVEL_MODE && HIDDEN_PLUGINS.includes(id)
}

/**
 * 轻小说模式下隐藏「设定词条」入口。
 * 注意：小说章节 / 地图也存 worldEntries，不能按表隐藏，只能按 `isCodexEntry()` 过滤。
 */
export function isCodexHidden(): boolean {
  return LIGHT_NOVEL_MODE
}

/** 相册 / 搜索等按来源类型收敛：国家、设定词条、世界封面跟随轻小说模式隐藏。 */
export function isSourceTypeHidden(sourceType: string): boolean {
  if (sourceType === 'country') return isSectionHidden('国家')
  if (sourceType === 'worldEntry') return isCodexHidden()
  if (sourceType === 'world') return isSectionHidden('世界观')
  return false
}