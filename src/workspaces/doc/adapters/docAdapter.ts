/**
 * 文档批注工作台 IPC 适配器与内置示范库。
 *
 * 桌面模式（Tauri）：强类型封装 18 个 `doc_*` 命令、`core_open_in_explorer` 与 `"doc-fs-changed"` 实时监听。
 * 浏览器预览 / 未绑定目录模式：内置 3 篇中文示范文档，所有编辑/批注/增删改均持久化至内存与 localStorage。
 */

import { convertFileSrc, invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

export interface DocRecentRoot {
  path: string;
  name: string;
  openedAtMs: number;
}

export interface DocTreeNode {
  name: string;
  /** 相对根目录的正斜杠路径，例如 `notes/01.md` */
  relPath: string;
  isDir: boolean;
  ext: string;
  sizeBytes?: number;
  mtimeMs?: number;
  children?: DocTreeNode[];
}

export interface DocReadResult {
  relPath: string;
  content: string;
  mtimeMs: number;
  sizeBytes: number;
}

export interface DocSaveResult {
  relPath: string;
  mtimeMs: number;
  conflict: boolean;
  currentMtimeMs?: number;
  currentContent?: string;
  message?: string;
}

export interface DocSaveAssetResult {
  assetPath: string;
  fullPath: string;
  previewUrl: string;
}

export interface DocFsChangedEvent {
  dirPath: string;
  paths: string[];
  kind: string;
}

export interface DocGitFileStatus {
  path: string;
  status: string;
}

export interface DocGitStatus {
  isRepo: boolean;
  branch: string;
  clean: boolean;
  changedCount: number;
  changedFiles: DocGitFileStatus[];
}

export interface DocGitCommit {
  hash: string;
  shortHash: string;
  message: string;
  author: string;
  date: string;
}

export interface DocTypstCompileResult {
  ok: boolean;
  installed: boolean;
  pdfBase64?: string;
  pdfUrl?: string;
  error?: string;
  hint?: string;
}

const DEMO_VAULT_STORAGE_KEY = 'koka_doc_demo_vault_v1';
const DEMO_GIT_STORAGE_KEY = 'koka_doc_demo_git_v1';
const FAVORITES_STORAGE_KEY = 'koka_doc_favorites_v1';

interface DemoFileEntry {
  content: string;
  mtimeMs: number;
}

interface DemoGitCommitRecord {
  hash: string;
  shortHash: string;
  message: string;
  author: string;
  date: string;
  files: Record<string, string>;
}

const DEFAULT_DEMO_DOCS: Record<string, string> = {
  '00-使用指南.md': `---
title: 文档批注全功能使用指南（讲解 + 活体实例）
author: KOKAStudio
version: v2.3
---

# 文档批注工作台 · 全功能使用指南与活体示例

欢迎使用 **KOKAStudio 文档批注工作台**！本指南既是操作说明，也是**每一个功能都带真实可点实例**的演练场——现在就可以直接点击右侧任意批注卡片（或按 \`Alt + ↑ / ↓\`）体验双向跳转、脉冲高亮与 SVG 贝塞尔连线（桌面端点击顶栏「指南 → 载入全功能示例」可一键克隆随安装包分发的完整本地示例目录 \`examples/文档批注-全功能示例/\`）。

![文档批注四栏协同全流程](assets/doc-workflow.svg)

> 注：这是一条**普通无标记引用块**。阅读态与编辑态都会留在正文中展示，不会被抽离成右侧批注。

## 一、五种批注类型活体演示（问题 / 分歧 / 回答 / 提示 / 批注）

在「批注阅读」态拖选任意文字弹出划词浮条；按 \`Ctrl + E\` 进入「富文本编辑」态，支持工具条弹窗插批注、右键插批注、原位五色批注块渲染及编辑态实时 SVG 连线。下面五条演示全部五种批注，请直接点右侧卡片跳转体验：

1. **❓ 问题（红色）**：向作者提问或标记待核实信息——例如，请确认离线模式下的本地文件读写是否存在外部依赖。
2. **⁉️ 分歧（蓝色）**：标记有争议、待评审拍板的要点——例如，外部工具同时修改同一文件时究竟自动覆写还是横幅提示。
3. **💬 回答 / 结论（灰色）**：记录已定稿结论或追加讨论回复——例如，所有文稿均采用纯文本 Markdown / Typst 落盘。
4. **✦ 提示（金黄色 \`[!TIP]\`）**：记录写作提示、导出技巧与协作约定——例如，顶栏导出支持浅色、暗黑与印刷纸张三种离线 HTML 皮肤。
5. **🖍️ 兼容批注（紫色）**：向下兼容旧版 \`🖍️\` 标记，同样支持定位跳转、连线与编辑。

> ❓ 问题实例：请确认当前文档批注工作台在完全断网离线环境下能否完整使用编辑、批注与导出功能？
>
> 原文：请确认离线模式下的本地文件读写是否存在外部依赖
>
> 💬 研发说明：可以 100% 离线使用，核心编辑、批注、公式、HTML 导出均零外部运行依赖。
>
> 💬 ✅ 已确认并采纳，断网零依赖运行无任何限制。

> ⁉️ 分歧实例：关于外部修改冲突处理存在两种方案——静默覆写风险过高，建议保留顶部非阻塞横幅让用户二选一！
>
> 原文：外部工具同时修改同一文件时究竟自动覆写还是横幅提示

> 💬 结论实例：已拍板采用开放纯文本作为唯一真源，批注以标准引用块随正文纳入 Git，绝不锁文件。
>
> 原文：所有文稿均采用纯文本 Markdown / Typst 落盘

> [!TIP]
> 提示实例：右侧批注栏顶部可循环切换 **连线：当前 → 全部 → 关闭**、切换 **按二级分块 / 按一级分块 / 全部平铺**、一键 **复制清单**，也可以点击 **「无原文」** 单独查看总评型批注。
>
> 原文：顶栏导出支持浅色、暗黑与印刷纸张三种离线 HTML 皮肤

> 🖍️ 兼容批注实例：这是一条带原文锚点的 🖍️ 批注示例，点击右侧卡片或正文紫色高亮可双向平滑跳转。
>
> 原文：向下兼容旧版

## 二、同词多处锚定、一键替换原文与无原文批注

下面两段都包含「本地优先协作引擎」，两条批注分别精准锚定第 1 处与第 2 处，点击右侧卡片可验证绝不串位：

第 1 处提到「本地优先协作引擎」用于说明原生磁盘原子落盘与毫秒监听。

第 2 处提到「本地优先协作引擎」用于说明编辑态与阅读态共享同一缓冲区。

> ❓ 同词第 1 处实例：精准指向第 1 处「本地优先协作引擎」。
>
> 原文：本地优先协作引擎

> ⁉️ 同词第 2 处实例：精准指向第 2 处「本地优先协作引擎」，绝不会串到第 1 处！
>
> 原文：本地优先协作引擎

下面这句话用来体验 **一键「回复并替换原文（⇄）」**（点击右侧卡片下方回复里的「替换原文」即可把「待润色表述」一步定稿）：

借助一键替换原文，审稿人可以把「待润色表述」直接替换为定稿条款并自动标为已采纳。

> ❓ 一键替换演练：建议将「待润色表述」替换为「可追溯的正式定稿条款」，点下方「替换原文」立即体验！
>
> 原文：待润色表述
>
> 💬 可追溯的正式定稿条款

> ❓ 无原文独立批注实例：这条批注不带「原文：」行，会自动锚定到前一段落底部；点击右侧栏「无原文」按钮即可快速筛出它。

## 三、任务清单、公式、代码隔离与常用快捷键

- [x] 点击右侧任意批注卡片（或按 \`Alt + ↑ / ↓\`）验证正文自动跳转与脉冲高亮
- [x] 拖动左侧文档列表、大纲栏与右侧批注栏分割线调宽（双击复位）
- [ ] 按 \`Ctrl + E\` 切到富文本编辑态，试用撤销/重做、自定义行列插表、右键插批注与编辑态 SVG 连线
- [ ] 点击左侧 \`03-Typst论文样章.typ\` 查看 Typst 排版示例（本机安装 Typst CLI 后支持一键编译 PDF 与报错行点击直达）

行内公式 $E = mc^2$ 与块级公式：

$$
B(t) = (1-t)^3 P_0 + 3(1-t)^2 t P_1 + 3(1-t)t^2 P_2 + t^3 P_3
$$

代码块内的批注标记会被严格隔离，绝不会被误识别为右侧真实批注：

\`\`\`markdown
> ❓ 代码围栏中的示例不会被抽离成右侧批注
\`\`\`

| 快捷键 | 功能说明 |
| --- | --- |
| \`Ctrl + E\` | 在「批注阅读」与「富文本编辑」间互切（继承滚动位置） |
| \`Alt + ↑ / ↓\` | 在上一条 / 下一条批注之间快速跳转巡航 |
| \`Ctrl + S\` / \`Ctrl + F\` | 立即保存 / 打开查找与替换浮条 |
| \`Ctrl + B\` / \`Ctrl + \\\\\` | 收起或展开左侧文档列表 / 右侧批注协作栏 |
| \`Alt + W\` / \`Ctrl + ,\` | 切换三大工作台 / 打开 KOKAStudio 主设置 |

![本地优先架构与崩溃保护](assets/studio-arch.svg)
`,

  '01-批注审稿示范.md': `---
title: 文档批注审稿示范
author: KOKA 研发组
status: 审稿中
---

# KOKA 文档批注审稿示范

欢迎使用 **KOKAStudio 文档批注工作台**。本示范文档展示正文阅读、划词批注、右侧卡片协作与实时 SVG 原文连线的完整闭环体验。

## 一、核心审稿流程设计

在本地优先的审稿场景中，正文内嵌引用块批注能够让文档本身保持 100% 纯文本可读、可直接纳入 Git 版本控制，同时在阅读态由工作台自动剥离到右侧批注栏，正文只保留清爽的高亮锚点与连线。

> 注：普通无标记引用块（例如这条说明）在阅读态会原样留在正文中展示，不会被误抽离为侧边批注。

> ❓ 这里的批注格式是否与 KOKA-MKEditor 旧文档完全兼容？
>
> 原文：正文内嵌引用块批注
>
> 💬 Agent: 完全兼容。包括 ❓ 问题、⁉️ 分歧、💬 回答、[!TIP] 提示、🖍️ 旧批注、原文定位与 ✅ 采纳标记，原有 Markdown 文档无需迁移即可直接打开。
>
> 💬 ✅ 已确认，与旧库批注格式 100% 对齐，保持现状即可。

配合后端的毫秒级外部写盘监听与乐观并发校验，当外部脚本或协同工具修改本地文件时，界面会自动感知并提示平滑合并，绝不静默覆盖你的草稿。

> ⁉️ 冲突提示建议改为顶部非阻塞横幅，避免打断正在输入的批注回复。
>
> 原文：毫秒级外部写盘监听
>
> 💬 已采用顶部非阻塞横幅设计，提供「载入外部最新」与「保留草稿覆盖」两个明确动作。

## 二、三态视图与排版能力

文档区支持**批注阅读 / 富文本编辑 / Markdown 源码**三态无缝切换，满足审阅、所见即所得写作与精细排版的全部需求：

| 视图模式 | 核心定位 | 典型操作 |
| --- | --- | --- |
| **批注阅读** | 沉浸审稿与批注协作 | 划词浮条批注、SVG 原文连线、点击卡片定位 |
| **富文本编辑** | Tiptap v3 原位写作 | 格式工具条、任务清单、剪贴板粘贴图片 |
| **Markdown 源码** | 精准源码控制 | 查找替换 \`Ctrl+F\`、快速校验 Frontmatter 与语法 |

> 💬 Agent: 三态共用同一份 Markdown 缓冲区，切换模式不会丢失未保存修改。
>
> 原文：三态无缝切换

阅读态原生支持 KaTeX 数学公式（例如行内公式 $E = mc^2$）以及块级公式：

$$
\\text{Smoothness} = \\frac{1}{1 + e^{-k(x - x_0)}}
$$

同时严格跳过代码围栏中的内容，例如下面这段示例不会被解析成真实批注：

\`\`\`md
> ❓ 代码块里的批注示例不会被误解析
>
> 原文：仅作为语法展示
\`\`\`

## 三、导出与协作检查清单

- [x] 支持图片占位 Markdown 导出与往返还原
- [x] 支持单文件自包含 HTML 导出（内置样式与批注汇总）
- [ ] 在右侧任意卡片中尝试追加回复、切换 \`✅ 已采纳\` 或点击「替换原文」
- [ ] 在正文中拖动选中任意文字，使用划词浮条新建一条批注

> [!TIP]
> 导出为单文件自包含 HTML 后，可直接通过即时通讯或邮件发给非技术审稿人，对方双击浏览器即可查看完整排版与所有批注线程。
>
> 原文：单文件自包含 HTML

> 🖍️ 这是一条不带「原文：」锚点的独立批注，演示无原文时自动锚定至前一段落底部并绘制连线。
`,

  '02-世界观设定初稿.md': `# 纸上港与星陨纪年 · 世界观初稿

> 设定摘要：本文档用于演示多文档切换、收藏星标、H1–H3 大纲定位与跨章节审阅。

## 一、地理格局：纸上港

纸上港坐落于内海裂谷东岸，由七座通过悬索蒸汽轨道相连的阶梯式岩台构成。由于潮汐能与地热蒸汽管道贯穿全城，港区分为上层的**书院穹顶**与下层的**铸墨码头**。

### 1.1 书院穹顶

书院穹顶保存着大陨落之前遗留的星图刻板与航海日志，由「编年史司」负责日常校勘与封存。

> ❓ 「编年史司」是否掌握蒸汽轨道的调度权，还是由工匠行会独立运营？
>
> 原文：由「编年史司」负责日常校勘与封存
>
> 💬 Agent: 建议采用分权结构——编年史司掌握历法与文献解释权，工匠行会掌握轨道维护与能源阀门，两者在议会中形成天然张力。

### 1.2 铸墨码头

码头昼夜运转，将海底采集的磷矿提炼为耐潮的星蓝墨水，供全大陆绘制海图与契约卷轴。

## 二、核心势力一览

| 势力名称 | 核心资源 | 立场倾向 | 代表人物 |
| --- | --- | --- | --- |
| 编年史司 | 古星图、档案库 | 秩序 / 保守 | 司录官·沈砚 |
| 蒸汽工匠会 | 轨道网络、锅炉心 | 实用 / 革新 | 总技师·陆衡 |
| 潮汐商盟 | 远洋商船、星蓝墨 | 逐利 / 中立 | 船东·白苓 |

> [!TIP]
> 后续可在「游戏构建」工作台将势力表导出为 Markdown，再挂载到本工作台进行剧情与数值联合评审。
>
> 原文：核心势力一览

## 三、待补全章节

1. 补充第一次星陨事件的精确年份与气候影响。
2. 细化星蓝墨水在夜间发光的物理设定边界。
3. 校对主要角色年龄与年表时间跨度。
`,

  '03-Typst论文样章.typ': `// KOKAStudio Typst 论文排版样章
// 若本机已安装 typst CLI，在本地目录打开后点击「编译 PDF 预览」即可实时生成高清 PDF。

#set page(
  paper: "a4",
  margin: (x: 2.5cm, y: 2.4cm),
  numbering: "1 / 1",
)
#set text(
  font: ("Microsoft YaHei", "SimSun", "Segoe UI"),
  size: 11pt,
  lang: "zh",
)
#set heading(numbering: "1.1 ")

#align(center)[
  #text(size: 18pt, weight: "bold")[本地优先文档协作与批注锚定方法研究]
  #v(0.6em)
  #text(size: 10.5pt, fill: luma(90))[KOKAStudio Typst 论文示例 · v2.3]
]

#v(1em)

= 摘要

本文提出一种基于纯文本内嵌引用块与原文出现次序映射的轻量级文档审阅方案。该方法在不引入私有数据库的前提下，实现了文本高亮锚定、回复线程采纳以及外部工具协同写盘时的非阻塞冲突合并。

= 核心定位模型

设正文第 $i$ 条批注所引用的原文片段为 $q_i$，其在批注序列中的同文本出现序为 $k_i in NN$。系统通过归一空白后的跨节点 DOM 扫描函数：

$
  "Anchor"(q_i, k_i) = "Range"("flatten"(D), q_i, k_i)
$

在阅读态实时计算锚点边界框，并通过三次贝塞尔曲线连接正文与右侧协作卡片。

= 实验对比

#table(
  columns: (auto, 1fr, 1fr),
  inset: 8pt,
  align: horizon,
  [*维度*], [*传统私有批注库*], [*内嵌引用块批注*],
  [Git 友好度], [需独立映射文件，易漂移], [纯文本同文件随行演进],
  [外部脚本协同], [需专用 SDK / 协议], [直接读写标准 Markdown],
  [迁移成本], [高度绑定特定软件], [零锁定，通用编辑器可读],
)
`
};

// 内存态示范库缓存（跨组件共享，与 localStorage 实时同步）
let memoryDemoVault: Record<string, DemoFileEntry> | null = null;
let memoryDemoGit: DemoGitCommitRecord[] | null = null;

function createInitialDemoVault(): Record<string, DemoFileEntry> {
  const now = Date.now();
  const vault: Record<string, DemoFileEntry> = {};
  let offset = 0;
  for (const [relPath, content] of Object.entries(DEFAULT_DEMO_DOCS)) {
    vault[relPath] = { content, mtimeMs: now - offset * 1000 };
    offset += 1;
  }
  return vault;
}

function getDemoVault(): Record<string, DemoFileEntry> {
  if (memoryDemoVault) return memoryDemoVault;
  try {
    const raw = localStorage.getItem(DEMO_VAULT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, DemoFileEntry>;
      if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
        memoryDemoVault = parsed;
        // 从旧版本升级到 v2.3 时一次性补齐/升级内置《00-使用指南.md》与《03-Typst论文样章.typ》
        const guideKey = '00-使用指南.md';
        const typstKey = '03-Typst论文样章.typ';
        const seedFlagKey = 'kokastudio.doc.demo_guide_seeded.v23';
        let upgraded = false;
        const existingGuide = memoryDemoVault[guideKey]?.content ?? '';
        const isLegacySimpleGuide =
          !existingGuide ||
          (existingGuide.includes('# 文档批注工作台 · 快速使用指南') && !existingGuide.includes('⁉️ 分歧实例'));
        if (
          DEFAULT_DEMO_DOCS[guideKey] &&
          isLegacySimpleGuide &&
          !localStorage.getItem(seedFlagKey)
        ) {
          memoryDemoVault[guideKey] = {
            content: DEFAULT_DEMO_DOCS[guideKey],
            mtimeMs: Date.now()
          };
          localStorage.setItem(seedFlagKey, '1');
          upgraded = true;
        }
        const existingTypst = memoryDemoVault[typstKey]?.content ?? '';
        if (
          DEFAULT_DEMO_DOCS[typstKey] &&
          (existingTypst.includes('\\mathbb{N}') || existingTypst.includes('\\text{Anchor}'))
        ) {
          memoryDemoVault[typstKey] = {
            content: DEFAULT_DEMO_DOCS[typstKey],
            mtimeMs: Date.now()
          };
          upgraded = true;
        }
        if (upgraded) {
          persistDemoVault();
        }
        return memoryDemoVault;
      }
    }
  } catch {
    // 忽略存储读取异常
  }
  memoryDemoVault = createInitialDemoVault();
  persistDemoVault();
  return memoryDemoVault;
}

function persistDemoVault(): void {
  if (!memoryDemoVault) return;
  try {
    localStorage.setItem(DEMO_VAULT_STORAGE_KEY, JSON.stringify(memoryDemoVault));
  } catch {
    // 忽略配额异常
  }
}

function getDemoGitLog(): DemoGitCommitRecord[] {
  if (memoryDemoGit) return memoryDemoGit;
  try {
    const raw = localStorage.getItem(DEMO_GIT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoGitCommitRecord[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        memoryDemoGit = parsed;
        return memoryDemoGit;
      }
    }
  } catch {
    // 忽略读取异常
  }
  const initialFiles: Record<string, string> = {};
  for (const [k, v] of Object.entries(DEFAULT_DEMO_DOCS)) {
    initialFiles[k] = v;
  }
  memoryDemoGit = [
    {
      hash: 'a91f4c2e7b3081d4f6e91c2a5b80d7e34f1298ab',
      shortHash: 'a91f4c2',
      message: '初始化示范审稿文档库',
      author: 'KOKA 本地审稿',
      date: new Date().toLocaleString('zh-CN', { hour12: false }),
      files: initialFiles
    }
  ];
  persistDemoGit();
  return memoryDemoGit;
}

function persistDemoGit(): void {
  if (!memoryDemoGit) return;
  try {
    localStorage.setItem(DEMO_GIT_STORAGE_KEY, JSON.stringify(memoryDemoGit));
  } catch {
    // 忽略配额异常
  }
}

function getExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
}

function normalizeRelPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+/g, '/');
}

/** 将平铺的示范库路径构建为层级文件树。 */
function buildTreeFromMap(vault: Record<string, DemoFileEntry>): DocTreeNode[] {
  const root: DocTreeNode[] = [];
  const dirMap = new Map<string, DocTreeNode>();

  const ensureDir = (dirRel: string): DocTreeNode => {
    const existing = dirMap.get(dirRel);
    if (existing) return existing;
    const parts = dirRel.split('/');
    const name = parts[parts.length - 1]!;
    const node: DocTreeNode = {
      name,
      relPath: dirRel,
      isDir: true,
      ext: '',
      children: []
    };
    dirMap.set(dirRel, node);
    if (parts.length === 1) {
      root.push(node);
    } else {
      const parent = ensureDir(parts.slice(0, -1).join('/'));
      parent.children!.push(node);
    }
    return node;
  };

  for (const [rawPath, entry] of Object.entries(vault)) {
    const relPath = normalizeRelPath(rawPath);
    const parts = relPath.split('/');
    const name = parts[parts.length - 1]!;
    const fileNode: DocTreeNode = {
      name,
      relPath,
      isDir: false,
      ext: getExt(name),
      sizeBytes: new TextEncoder().encode(entry.content).length,
      mtimeMs: entry.mtimeMs
    };
    if (parts.length === 1) {
      root.push(fileNode);
    } else {
      const parent = ensureDir(parts.slice(0, -1).join('/'));
      parent.children!.push(fileNode);
    }
  }

  const sortNodes = (nodes: DocTreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
    for (const n of nodes) {
      if (n.children) sortNodes(n.children);
    }
  };
  sortNodes(root);
  return root;
}

/** 归一化后端可能返回的不同字段命名（path/relPath, isDir/kind/isDirectory 等）。 */
function normalizeBackendTree(raw: unknown): DocTreeNode[] {
  if (!Array.isArray(raw)) return [];
  const out: DocTreeNode[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const relPath = normalizeRelPath(
      String(obj.relPath ?? obj.rel_path ?? obj.path ?? obj.name ?? '')
    );
    const name = String(obj.name ?? relPath.split('/').pop() ?? '');
    if (!name || !relPath) continue;
    const isDir = Boolean(
      obj.isDir ?? obj.is_dir ?? obj.isDirectory ?? (obj.kind === 'dir' || obj.nodeType === 'dir')
    );
    const children = isDir ? normalizeBackendTree(obj.children) : undefined;
    out.push({
      name,
      relPath,
      isDir,
      ext: isDir ? '' : String(obj.ext ?? getExt(name)).toLowerCase(),
      sizeBytes: typeof obj.sizeBytes === 'number' ? obj.sizeBytes : typeof obj.size === 'number' ? obj.size : undefined,
      mtimeMs: typeof obj.mtimeMs === 'number' ? obj.mtimeMs : typeof obj.mtime_ms === 'number' ? obj.mtime_ms : undefined,
      children
    });
  }
  return out;
}

function normalizeRecentRoots(raw: unknown): DocRecentRoot[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((obj) => {
      const pathStr = String(obj.path ?? obj.dirPath ?? '');
      const fallbackName = pathStr.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || pathStr;
      return {
        path: pathStr,
        name: String(obj.name ?? fallbackName),
        openedAtMs: Number(obj.openedAtMs ?? obj.opened_at_ms ?? Date.now())
      };
    })
    .filter((item) => item.path.length > 0);
}

export function loadFavoritePaths(scopeKey: string): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) as Record<string, string[]>;
    const list = map[scopeKey];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveFavoritePaths(scopeKey: string, paths: string[]): void {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
    map[scopeKey] = paths;
    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // 忽略存储异常
  }
}

export const docAdapter = {
  isDesktop(): boolean {
    return isTauri();
  },

  resetDemoVault(): void {
    memoryDemoVault = createInitialDemoVault();
    persistDemoVault();
    memoryDemoGit = null;
    try {
      localStorage.removeItem(DEMO_GIT_STORAGE_KEY);
    } catch {
      // 忽略异常
    }
  },

  async selectRootDir(): Promise<string | null> {
    if (!isTauri()) return null;
    try {
      return await invoke<string | null>('doc_select_root_dir');
    } catch {
      return null;
    }
  },

  async getLastRootDir(): Promise<string | null> {
    if (!isTauri()) return null;
    try {
      return await invoke<string | null>('doc_get_last_root_dir');
    } catch {
      return null;
    }
  },

  async getRecentRoots(): Promise<DocRecentRoot[]> {
    if (!isTauri()) return [];
    try {
      const raw = await invoke<unknown>('doc_get_recent_roots');
      return normalizeRecentRoots(raw);
    } catch {
      return [];
    }
  },

  async removeRecentRoot(dirPath: string): Promise<DocRecentRoot[]> {
    if (!isTauri()) return [];
    try {
      const raw = await invoke<unknown>('doc_remove_recent_root', { dirPath });
      return normalizeRecentRoots(raw);
    } catch {
      return [];
    }
  },

  async openInExplorer(dirPath: string | null, subDir?: string): Promise<string | null> {
    if (!isTauri() || !dirPath) return null;
    return invoke<string>('core_open_in_explorer', {
      dirPath,
      subDir: subDir ?? null
    });
  },

  async listTree(rootDir: string | null): Promise<DocTreeNode[]> {
    if (isTauri() && rootDir) {
      const raw = await invoke<unknown>('doc_list_tree', { rootDir });
      return normalizeBackendTree(raw);
    }
    return buildTreeFromMap(getDemoVault());
  },

  async readFile(rootDir: string | null, relPath: string): Promise<DocReadResult> {
    const cleanRel = normalizeRelPath(relPath);
    if (isTauri() && rootDir) {
      const raw = await invoke<Record<string, unknown>>('doc_read_file', {
        rootDir,
        relPath: cleanRel
      });
      const content = String(raw.content ?? '');
      const mtimeMs = Number(raw.mtimeMs ?? raw.mtime_ms ?? Date.now());
      const sizeBytes = Number(raw.sizeBytes ?? raw.size_bytes ?? new TextEncoder().encode(content).length);
      return { relPath: String(raw.relPath ?? cleanRel), content, mtimeMs, sizeBytes };
    }
    const vault = getDemoVault();
    const entry = vault[cleanRel];
    if (!entry) {
      throw new Error(`找不到文档：${cleanRel}`);
    }
    return {
      relPath: cleanRel,
      content: entry.content,
      mtimeMs: entry.mtimeMs,
      sizeBytes: new TextEncoder().encode(entry.content).length
    };
  },

  async saveFile(
    rootDir: string | null,
    relPath: string,
    content: string,
    expectedMtimeMs?: number | null
  ): Promise<DocSaveResult> {
    const cleanRel = normalizeRelPath(relPath);
    if (isTauri() && rootDir) {
      try {
        const raw = await invoke<Record<string, unknown>>('doc_save_file', {
          rootDir,
          relPath: cleanRel,
          content,
          expectedMtimeMs: expectedMtimeMs ?? null
        });
        const conflict = Boolean(raw.conflict);
        const mtimeMs = Number(raw.mtimeMs ?? raw.mtime_ms ?? Date.now());
        const diskContent =
          typeof raw.diskContent === 'string'
            ? raw.diskContent
            : typeof raw.disk_content === 'string'
              ? raw.disk_content
              : typeof raw.currentContent === 'string'
                ? raw.currentContent
                : undefined;
        return {
          relPath: cleanRel,
          mtimeMs,
          conflict,
          currentMtimeMs: conflict ? mtimeMs : undefined,
          currentContent: diskContent,
          message: typeof raw.message === 'string' ? raw.message : undefined
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/conflict|冲突|mtime/i.test(msg)) {
          return {
            relPath: cleanRel,
            mtimeMs: expectedMtimeMs ?? Date.now(),
            conflict: true,
            message: msg
          };
        }
        throw err;
      }
    }

    const vault = getDemoVault();
    const existing = vault[cleanRel];
    if (existing && expectedMtimeMs != null && existing.mtimeMs !== expectedMtimeMs) {
      return {
        relPath: cleanRel,
        mtimeMs: existing.mtimeMs,
        conflict: true,
        currentMtimeMs: existing.mtimeMs,
        currentContent: existing.content,
        message: '检测到外部新版本，保存已暂缓'
      };
    }
    const nextMtime = Date.now();
    vault[cleanRel] = { content, mtimeMs: nextMtime };
    persistDemoVault();
    return {
      relPath: cleanRel,
      mtimeMs: nextMtime,
      conflict: false
    };
  },

  async createFile(rootDir: string | null, relPath: string, initialContent = ''): Promise<DocReadResult> {
    const cleanRel = normalizeRelPath(relPath);
    if (isTauri() && rootDir) {
      const raw = await invoke<Record<string, unknown>>('doc_create_file', {
        rootDir,
        relPath: cleanRel,
        initialContent
      });
      const content = String(raw.content ?? initialContent);
      return {
        relPath: String(raw.relPath ?? raw.rel_path ?? cleanRel),
        content,
        mtimeMs: Number(raw.mtimeMs ?? raw.mtime_ms ?? Date.now()),
        sizeBytes: Number(raw.sizeBytes ?? new TextEncoder().encode(content).length)
      };
    }
    const vault = getDemoVault();
    if (vault[cleanRel]) {
      throw new Error(`文件已存在：${cleanRel}`);
    }
    const now = Date.now();
    vault[cleanRel] = { content: initialContent, mtimeMs: now };
    persistDemoVault();
    return {
      relPath: cleanRel,
      content: initialContent,
      mtimeMs: now,
      sizeBytes: new TextEncoder().encode(initialContent).length
    };
  },

  async renameFile(rootDir: string | null, oldRelPath: string, newRelPath: string): Promise<string> {
    const cleanOld = normalizeRelPath(oldRelPath);
    const cleanNew = normalizeRelPath(newRelPath);
    if (isTauri() && rootDir) {
      const renamed = await invoke<string>('doc_rename_file', {
        rootDir,
        oldRelPath: cleanOld,
        newRelPath: cleanNew
      });
      return normalizeRelPath(renamed || cleanNew);
    }
    const vault = getDemoVault();
    const entry = vault[cleanOld];
    if (!entry) throw new Error(`原文件不存在：${cleanOld}`);
    if (vault[cleanNew]) throw new Error(`目标文件名已存在：${cleanNew}`);
    delete vault[cleanOld];
    vault[cleanNew] = { ...entry, mtimeMs: Date.now() };
    persistDemoVault();
    return cleanNew;
  },

  async deleteFile(rootDir: string | null, relPath: string): Promise<void> {
    const cleanRel = normalizeRelPath(relPath);
    if (isTauri() && rootDir) {
      await invoke('doc_delete_file', { rootDir, relPath: cleanRel });
      return;
    }
    const vault = getDemoVault();
    delete vault[cleanRel];
    persistDemoVault();
  },

  async saveAsset(
    rootDir: string | null,
    filename: string,
    base64Data: string
  ): Promise<DocSaveAssetResult> {
    if (isTauri() && rootDir) {
      const raw = await invoke<Record<string, unknown>>('doc_save_asset', {
        rootDir,
        filename,
        base64Data
      });
      const assetPath = String(raw.assetPath ?? raw.asset_path ?? `assets/${filename}`);
      const fullPath = String(raw.fullPath ?? raw.full_path ?? '');
      return {
        assetPath,
        fullPath,
        previewUrl: fullPath ? convertFileSrc(fullPath) : base64Data
      };
    }
    return {
      assetPath: base64Data,
      fullPath: '',
      previewUrl: base64Data
    };
  },

  async watchDir(rootDir: string | null): Promise<boolean> {
    if (!isTauri() || !rootDir) return false;
    try {
      await invoke('doc_watch_dir', { rootDir });
      return true;
    } catch {
      return false;
    }
  },

  async unwatchDir(_rootDir?: string | null): Promise<void> {
    if (!isTauri()) return;
    try {
      await invoke('doc_unwatch_dir');
    } catch {
      // 忽略取消监听异常
    }
  },

  async listenFsChanged(handler: (event: DocFsChangedEvent) => void): Promise<() => void> {
    if (!isTauri()) return () => {};
    try {
      return await listen<Record<string, unknown>>('doc-fs-changed', (ev) => {
        const payload = ev.payload ?? {};
        const pathsRaw = payload.changedPaths ?? payload.changed_paths ?? payload.paths ?? payload.relPaths;
        const paths = Array.isArray(pathsRaw)
          ? pathsRaw.map((p) => normalizeRelPath(String(p)))
          : typeof payload.path === 'string'
            ? [normalizeRelPath(payload.path)]
            : [];
        handler({
          dirPath: String(payload.rootDir ?? payload.root_dir ?? payload.dirPath ?? ''),
          paths,
          kind: String(payload.kind ?? 'modify')
        });
      });
    } catch {
      return () => {};
    }
  },

  async gitStatus(rootDir: string | null): Promise<DocGitStatus> {
    if (isTauri() && rootDir) {
      try {
        const raw = await invoke<Record<string, unknown>>('doc_git_status', { rootDir });
        const filesRaw = (raw.changedFiles ?? raw.changed_files ?? raw.files ?? []) as unknown[];
        const changedFiles: DocGitFileStatus[] = Array.isArray(filesRaw)
          ? filesRaw.map((f) => {
              if (typeof f === 'string') return { path: f, status: 'M' };
              const obj = f as Record<string, unknown>;
              return {
                path: String(obj.path ?? ''),
                status: String(obj.status ?? 'M')
              };
            })
          : [];
        const changedCount = Number(raw.dirtyCount ?? raw.dirty_count ?? raw.changedCount ?? changedFiles.length);
        return {
          isRepo: Boolean(raw.isRepo ?? raw.is_repo ?? false),
          branch: String(raw.branch ?? 'main'),
          clean: changedCount === 0,
          changedCount,
          changedFiles
        };
      } catch {
        return { isRepo: false, branch: '', clean: true, changedCount: 0, changedFiles: [] };
      }
    }

    // 示范库模拟 Git 状态（与最新一次本地快照比对）
    const vault = getDemoVault();
    const log = getDemoGitLog();
    const headFiles = log[0]?.files ?? {};
    const changedFiles: DocGitFileStatus[] = [];
    const allPaths = new Set([...Object.keys(vault), ...Object.keys(headFiles)]);
    for (const p of allPaths) {
      if (!vault[p] && headFiles[p] !== undefined) {
        changedFiles.push({ path: p, status: 'D' });
      } else if (vault[p] && headFiles[p] === undefined) {
        changedFiles.push({ path: p, status: 'A' });
      } else if (vault[p] && vault[p]!.content !== headFiles[p]) {
        changedFiles.push({ path: p, status: 'M' });
      }
    }
    return {
      isRepo: true,
      branch: 'demo-local',
      clean: changedFiles.length === 0,
      changedCount: changedFiles.length,
      changedFiles
    };
  },

  async gitLog(rootDir: string | null, relPath?: string | null, limit = 25): Promise<DocGitCommit[]> {
    if (isTauri() && rootDir) {
      try {
        const raw = await invoke<unknown[]>('doc_git_log', {
          rootDir,
          relPath: relPath ? normalizeRelPath(relPath) : null,
          limit
        });
        if (!Array.isArray(raw)) return [];
        return raw
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((obj) => {
            const hash = String(obj.hash ?? obj.id ?? '');
            return {
              hash,
              shortHash: String(obj.shortHash ?? obj.short_hash ?? hash.slice(0, 7)),
              message: String(obj.message ?? obj.summary ?? ''),
              author: String(obj.author ?? ''),
              date: String(obj.date ?? obj.timestamp ?? '')
            };
          });
      } catch {
        return [];
      }
    }
    return getDemoGitLog()
      .slice(0, limit)
      .map(({ hash, shortHash, message, author, date }) => ({
        hash,
        shortHash,
        message,
        author,
        date
      }));
  },

  async gitCommit(rootDir: string | null, message: string): Promise<{ ok: boolean; message: string }> {
    const cleanMsg = message.trim();
    if (!cleanMsg) return { ok: false, message: '提交说明不能为空' };
    if (isTauri() && rootDir) {
      const shortHash = await invoke<string>('doc_git_commit', { rootDir, message: cleanMsg });
      return { ok: true, message: shortHash ? `已提交至本地 Git (${shortHash})` : '已提交至本地 Git 仓库' };
    }
    const vault = getDemoVault();
    const snapshot: Record<string, string> = {};
    for (const [k, v] of Object.entries(vault)) {
      snapshot[k] = v.content;
    }
    const rand = Math.random().toString(16).slice(2, 10) + Date.now().toString(16);
    const hash = rand.padEnd(40, '0').slice(0, 40);
    const log = getDemoGitLog();
    log.unshift({
      hash,
      shortHash: hash.slice(0, 7),
      message: cleanMsg,
      author: '本地快照',
      date: new Date().toLocaleString('zh-CN', { hour12: false }),
      files: snapshot
    });
    persistDemoGit();
    return { ok: true, message: `已创建本地示范快照 (${hash.slice(0, 7)})` };
  },

  async gitRestoreFile(
    rootDir: string | null,
    relPath: string,
    commitHash: string
  ): Promise<DocReadResult> {
    const cleanRel = normalizeRelPath(relPath);
    if (isTauri() && rootDir) {
      const historicalContent = await invoke<string>('doc_git_restore_file', {
        rootDir,
        commitHash,
        relPath: cleanRel
      });
      const saved = await docAdapter.saveFile(rootDir, cleanRel, historicalContent, null);
      return {
        relPath: cleanRel,
        content: historicalContent,
        mtimeMs: saved.mtimeMs,
        sizeBytes: new TextEncoder().encode(historicalContent).length
      };
    }
    const log = getDemoGitLog();
    const target = log.find((c) => c.hash === commitHash || c.shortHash === commitHash);
    if (!target || target.files[cleanRel] === undefined) {
      throw new Error(`提交 ${commitHash.slice(0, 7)} 中不存在 ${cleanRel}`);
    }
    const vault = getDemoVault();
    const now = Date.now();
    vault[cleanRel] = { content: target.files[cleanRel]!, mtimeMs: now };
    persistDemoVault();
    return {
      relPath: cleanRel,
      content: target.files[cleanRel]!,
      mtimeMs: now,
      sizeBytes: new TextEncoder().encode(target.files[cleanRel]!).length
    };
  },

  async typstCompile(rootDir: string | null, relPath: string): Promise<DocTypstCompileResult> {
    const cleanRel = normalizeRelPath(relPath);
    if (isTauri() && rootDir) {
      try {
        const raw = await invoke<Record<string, unknown>>('doc_typst_compile', {
          rootDir,
          relPath: cleanRel
        });
        const ok = Boolean(raw.ok);
        const pdfBase64 =
          typeof raw.pdfBase64 === 'string'
            ? raw.pdfBase64
            : typeof raw.pdf_base64 === 'string'
              ? raw.pdf_base64
              : undefined;
        let pdfUrl: string | undefined;
        if (pdfBase64) {
          const bin = atob(pdfBase64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          pdfUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        }
        return {
          ok,
          installed: Boolean(raw.typstAvailable ?? raw.typst_available ?? raw.installed ?? true),
          pdfBase64,
          pdfUrl,
          error: typeof raw.error === 'string' ? raw.error : undefined,
          hint: typeof raw.hint === 'string' ? raw.hint : undefined
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const notInstalled = /not found|找不到|ENOENT|未安装|typst/i.test(msg);
        return {
          ok: false,
          installed: !notInstalled,
          error: msg,
          hint: notInstalled
            ? '未检测到本机 typst 可执行文件，可通过 winget install Typst.Typst 或 cargo install --locked typst-cli 按需安装。'
            : undefined
        };
      }
    }
    return {
      ok: false,
      installed: false,
      error: '当前处于内置示范库 / 未绑定本地目录模式，需在桌面端打开本地文档目录并安装本机 Typst CLI 后实时编译 PDF。',
      hint: '可选安装命令：winget install Typst.Typst 或 cargo install --locked typst-cli'
    };
  }
};
