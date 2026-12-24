import type { WorkspaceId } from '../constants';

export interface GuideSection {
  title: string;
  items: string[];
}

export interface GuideShortcut {
  keys: string;
  desc: string;
}

export interface WorkspaceGuideContent {
  workspaceId: WorkspaceId;
  title: string;
  subtitle: string;
  demoLabel: string;
  demoDescription: string;
  sections: GuideSection[];
  shortcuts: GuideShortcut[];
}

export const WORKSPACE_GUIDES: Record<WorkspaceId, WorkspaceGuideContent> = {
  game: {
    workspaceId: 'game',
    title: '游戏构建 · 使用指南',
    subtitle: '可视化自由块节点画布、宽屏数值总表与外部引擎数据同步。',
    demoLabel: '加载全功能示例（随包分发：examples/游戏构建-全功能示例）',
    demoDescription: '包含双画布战术系统、本地流程图资产、外部 CSV 数值表绑定、分组框、跨画布 @DATA 引用与策划导出稿，点击自动克隆到本地目录可放心改写与重置。',
    sections: [
      {
        title: '1. 节点画布与自由块编排',
        items: [
          '从左侧栏「画布目录」切换或新建独立画布；从「节点快捷模版」点击或直接拖拽至画布任意位置放点。',
          '每个节点内均可自由混排正文、数据表格、参考图与输入/输出端口，并可用「画布分组框」框选归类。',
          '左右两侧栏均支持拖拽边界自由调整宽度，双击分割线即可复位默认宽度；也可按 Ctrl+B / Ctrl+\\ 一键折叠。'
        ]
      },
      {
        title: '2. 数值总表、红线锁与外部同步',
        items: [
          '点击顶栏「总表」可切换宽屏数值总表视图，集中校对全项目所有表格块，并支持绑定本地 JSON / CSV 数据表双向同步。',
          '重要定稿节点可加「红线锁」，防止手滑误删或被外部工具覆写。',
          '未绑定目录时改动暂存本地恢复草稿；点击顶栏目录胶囊可绑定自定义本地存储目录（默认定位到你的游戏构建存储目录），开启 1.5 秒自动落盘与历史快照。'
        ]
      },
      {
        title: '3. 设置分工说明',
        items: [
          '左上角主图标旁「主设置」管理全局外观换肤、统一 AI 密钥、默认存储根目录与系统托盘；',
          '本页右上角「游戏画布设置」仅管当前画布的红线锁、自动保存、快照、信箱桥接与崩溃日志。'
        ]
      }
    ],
    shortcuts: [
      { keys: 'Ctrl + K', desc: '打开画布命令面板与全节点搜索' },
      { keys: 'Ctrl + B / Ctrl + \\', desc: '折叠或展开左侧栏 / 右侧属性检查器' },
      { keys: 'Ctrl + S', desc: '立即保存当前游戏项目' },
      { keys: 'Ctrl + Z / Ctrl + Y', desc: '单步撤销 / 重做画布修改' },
      { keys: 'T', desc: '追踪选中节点的上下游影响链 (Trace)' },
      { keys: 'Ctrl + V', desc: '画布空白处粘贴图片、Excel/TSV 表格或文本节点' }
    ]
  },
  doc: {
    workspaceId: 'doc',
    title: '文档批注 · 使用指南',
    subtitle: '本地优先 Markdown / Typst 协作审阅工作台，正文内嵌标准引用块批注。',
    demoLabel: '加载全功能示例（随包分发：examples/文档批注-全功能示例）',
    demoDescription: '包含 5 篇多层级实战样稿（全功能交互手册、策划案审稿实战、公式图表压测、Typst 论文、子目录修订档案）与 2 张本地矢量配图，涵盖五色批注、连线、替换原文与导出全部能力。',
    sections: [
      {
        title: '1. 批注阅读、划词与三态连线',
        items: [
          '在「批注阅读」视图中拖动选中正文任意句子，立即弹出划词浮条，可一键创建 ❓ 问题、⁉️ 分歧、💬 回复或 💡 提示批注。',
          '批注直接以标准 Markdown 引用块保存在原文文件中，纯文本可读、无私有数据库；右侧栏提供「连线：当前 / 全部 / 关闭」三态循环与按二级/一级/平铺分块视图。',
          '阅读态点击正文中的任务清单复选框可直接勾选落盘；收起右侧批注栏后右下角会保留「显示批注」悬浮恢复胶囊。'
        ]
      },
      {
        title: '2. 富文本原位编辑与无缝自动保存',
        items: [
          '按 Ctrl+E 可在「批注阅读 ↔ 富文本编辑」间丝滑互切并继承当前滚动位置。',
          '富文本编辑器支持直接粘贴截图或拖入本地图片归档至 assets/、粘贴 Excel/WPS 制表符自动转为表格、表内一键加减行列或转文本，以及右键快速插入/转为批注块。',
          '内置 2 秒防抖自动保存与崩溃恢复草稿：意外断电或关闭重启后再次打开该文档，会自动提示恢复未落盘草稿。'
        ]
      },
      {
        title: '3. 侧栏与设置分工',
        items: [
          '左侧文档列表、大纲栏与右侧批注协作栏均支持拖拽分割线自由调宽（双击复位）并记住布局。',
          '右上角「文档批注偏好」管理本工作台自动保存、默认视图/连线/分块、存储与崩溃草稿；全局皮肤、AI 密钥与默认存储根目录请在左上角「主设置」调整。'
        ]
      }
    ],
    shortcuts: [
      { keys: 'Ctrl + E', desc: '在「批注阅读」与「富文本编辑」间丝滑切换' },
      { keys: 'Ctrl + S', desc: '立即保存当前文档（带外部修改冲突保护）' },
      { keys: 'Ctrl + F', desc: '打开文档内查找与替换浮条' },
      { keys: 'Ctrl + B / Ctrl + \\', desc: '折叠或展开左侧文档列表 / 右侧批注协作栏' },
      { keys: 'Alt + W / Ctrl + ,', desc: '切换三大工作台 / 打开 KOKAStudio 主设置' }
    ]
  },
  novel: {
    workspaceId: 'novel',
    title: '小说创作 · 使用指南',
    subtitle: '多文件 Markdown 设定库、角色/势力/事件三维联动、时间线、关系图与长篇写作。',
    demoLabel: '加载全功能示例《纸上港编年史》（随包分发：examples/小说创作-全功能示例）',
    demoDescription: '完整原生磁盘 Vault：含 5 角色、2 国家、11 事件、6 设定词条、交互世界地图（高清底图+国界航线+10 实体锚点）、5 条世界线、10 章小说与关联事件、双自由画布与 25 张原创矢量配图。',
    sections: [
      {
        title: '1. 本地创作库（Vault）与安全存储',
        items: [
          '桌面版以本地文件夹作为创作库，每篇角色、国家、事件、词条与小说章节均为标准 Markdown 文件，随时可用外部工具查看与备份。',
          '通过顶部菜单「文件 → 打开 / 新建文件夹」可自由选择任意路径（默认定位至你配置的小说创作存储目录），所有写入均经过防冲突队列与「创作时间线」历史日志保护。'
        ]
      },
      {
        title: '2. 纸墨写作、画布与设定联动',
        items: [
          '左侧导航栏可拖拽右边缘自由调宽（双击复位），并可通过顶栏折叠按钮或 Ctrl+B 一键收起沉浸写作。',
          '正文编辑器支持 / 斜杠命令插块、@ 提及实体、[[ 双向链接、Ctrl+F 查替、Ctrl+Shift+O 大纲浮层以及直接粘贴/拖入图片。',
          '内置角色/势力/事件卡片、7 档世界线时间轴、关系图、互动地图与导出中心（海报 / 静态站 / 文档 / 小说 / 备份包）。'
        ]
      },
      {
        title: '3. 设置分工说明',
        items: [
          '左侧栏底部「创作设置」管理小说专属的世界观模板、分类、纸墨字体配色、插件与本地备份；',
          '左上角主图标旁「主设置」管理三合一全局皮肤、统一 AI 模型、默认存储根目录与系统托盘。'
        ]
      }
    ],
    shortcuts: [
      { keys: 'Ctrl + K', desc: '全局快速搜索角色、章节、事件与词条' },
      { keys: 'Ctrl + B', desc: '收起或展开左侧导航栏' },
      { keys: 'Ctrl + S', desc: '立即执行全部表单与正文落盘屏障' },
      { keys: 'Ctrl + F / Ctrl + Shift + O', desc: '正文编辑器内查找替换 / 打开大纲浮层' },
      { keys: 'Alt + W / Ctrl + ,', desc: '切换三大工作台 / 打开 KOKAStudio 主设置' }
    ]
  }
};
