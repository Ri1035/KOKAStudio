import versionManifest from '../../version.json';

export type WorkspaceId = 'game' | 'doc' | 'novel';

/** 对外展示统一使用两段式版本号（逢 10 进 1），严禁出现三段版本号 */
export const STUDIO_VERSION: string = versionManifest.version;
export const STUDIO_NAME = 'KOKAStudio';

/** 三大工作台内置引擎基线版本（与宿主两段式主版本号区分呈现） */
export const WORKSPACE_ENGINE_VERSIONS: Record<WorkspaceId, string> = {
  game: versionManifest.baselines.gameCanvas,
  doc: versionManifest.baselines.kokaMkEditor,
  novel: versionManifest.baselines.wocStudioRi
};

/** 三个工作台专属局部设置的名称规范（与「KOKAStudio 主设置」严格区分） */
export const WORKSPACE_SETTINGS_TITLES: Record<WorkspaceId, string> = {
  game: '游戏画布设置',
  doc: '文档批注偏好',
  novel: '小说创作设置'
};

export interface WorkspaceMeta {
  id: WorkspaceId;
  title: string;
  shortTitle: string;
  subtitle: string;
  description: string;
  icon: string;
  shortcutLabel: string;
  shortcutDigit: '1' | '2' | '3';
  accentColor: string;
  originTag: string;
}

export const STUDIO_MAIN_ICON = './icons/koka-studio.svg';

export const WORKSPACE_LIST: WorkspaceMeta[] = [
  {
    id: 'game',
    title: '游戏构建',
    shortTitle: '游戏构建',
    subtitle: '节点地图 · 系统与数值画布',
    description: '可视化自由块节点画布、宽屏数值总表、外部引擎 JSON/CSV 数据表双向同步与编码施工包导出。',
    icon: './icons/game-canvas.svg',
    shortcutLabel: 'Alt+1',
    shortcutDigit: '1',
    accentColor: '#6366f1',
    originTag: '节点地图-KOKA'
  },
  {
    id: 'doc',
    title: '文档批注',
    shortTitle: '文档批注',
    subtitle: 'MKEditor · 实时协作与侧边批注',
    description: '本地优先 Markdown / Typst 协作审阅工作台，支持正文内嵌批注块、右侧批注连线导航与外部写盘实时刷新。',
    icon: './icons/mkeditor-doc.svg',
    shortcutLabel: 'Alt+2',
    shortcutDigit: '2',
    accentColor: '#10b981',
    originTag: 'KOKA-MKEditor'
  },
  {
    id: 'novel',
    title: '小说创作',
    shortTitle: '小说创作',
    subtitle: 'WOC Studio · 世界观与长篇写作',
    description: '多文件 Markdown 设定库、角色/势力/事件三维联动、7 档时间线与按日大事年表连续性体检及多格式导出。',
    icon: './icons/woc-novel.svg',
    shortcutLabel: 'Alt+3',
    shortcutDigit: '3',
    accentColor: '#f59e0b',
    originTag: 'WOC-Studio-Ri'
  }
];

export const WORKSPACE_MAP: Record<WorkspaceId, WorkspaceMeta> = {
  game: WORKSPACE_LIST[0],
  doc: WORKSPACE_LIST[1],
  novel: WORKSPACE_LIST[2]
};

export function isValidWorkspaceId(val: unknown): val is WorkspaceId {
  return val === 'game' || val === 'doc' || val === 'novel';
}
