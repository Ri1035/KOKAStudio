#!/usr/bin/env node
/**
 * 确定性生成 KOKAStudio 随软件分发的全功能示例目录 `examples/`：
 * - examples/文档批注-全功能示例/
 * - examples/小说创作-全功能示例/
 * - examples/游戏构建-全功能示例/
 *
 * 所有文件均采用纯 UTF-8 编码与原创内容/矢量配图，供安装包 `bundle.resources` 原样分发，
 * 也供桌面端一键克隆为本地可写副本打开。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const EXAMPLES_DIR = path.join(ROOT, 'examples');

function writeUtf8(relPath, content) {
  const fullPath = path.join(EXAMPLES_DIR, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content.replace(/\r\n/g, '\n'), 'utf8');
}

function escapeXml(value) {
  return String(value).replace(/[<>&"']/g, (ch) => (
    { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[ch] ?? ch
  ));
}

function yamlStr(val) {
  return JSON.stringify(String(val));
}

/* ============================================================================
 * 1. 总导览 README
 * ========================================================================== */
function buildExamplesReadme() {
  writeUtf8(
    'README.md',
    `# KOKAStudio 随包全功能示例库

本目录随 **KOKAStudio** 安装包一起分发，包含三大工作台各自覆盖全部核心功能与内部联动的完整示例项目：

| 示例文件夹 | 对应工作台 | 核心展示内容 |
| :--- | :--- | :--- |
| \`文档批注-全功能示例/\` | **文档批注** | 五色引用块批注、同词多次锚定、无原文独立批注、\`✅\` 采纳与一键替换原文、三态视图（批注阅读/富文本编辑/源码）、三态 SVG 连线、三档分块、KaTeX 公式、复杂表格、本地矢量配图、Typst 论文 \`.typ\` 与多级子目录 |
| \`小说创作-全功能示例/\` | **小说创作** | 原生磁盘 Vault（《纸上港编年史》）：5 角色 + 2 国家 + 11 时间线事件 + 6 设定词条 + 1 张交互世界地图（高清底图 + 政治国界/航线标注 + 10+ 实体锚点）+ 1 书 3 卷 10 章长篇小说（显式章节关联事件 + 正文双向内链）+ 3 历史纪元 + 5 条世界线 + 2 块自由构思画布 + 灵感便签 + 14 天写作进度 + 25 张原创矢量插图 |
| \`游戏构建-全功能示例/\` | **游戏构建** | 多画布自由块节点工程 \`project.json\` + 外部联动 CSV 数值表 \`tables/unit_stats.csv\` + 本地流程图 \`assets/battle-loop.svg\` + 策划导出稿 \`exports/01_战斗系统策划导出示范.md\`，覆盖跨画布 \`@DATA-*\` 引用、反向引用、宽屏数值总表、分组框、多选编排与外部数据表双向同步 |

## 推荐打开方式

1. **软件内一键加载（推荐）**：在对应工作台顶栏点击 **「指南」→「载入全功能示例」**，软件会自动将本目录中的只读母版克隆一份独立可写副本到您的「本地存储目录」（默认位于 \`文档\\KOKAStudio\\<工作台>\`），可放心随意编辑、演练，并随时一键重置。
2. **手动打开**：也可以直接复制任意子文件夹到您的个人盘符，通过各工作台的「打开目录 / 打开工程」载入。
`
  );
}

/* ============================================================================
 * 2. 文档批注全功能示例（examples/文档批注-全功能示例/）
 * ========================================================================== */
function buildDocSvgWorkflow() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="420" viewBox="0 0 960 420">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
    <linearGradient id="card" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1e293b"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
  </defs>
  <rect width="960" height="420" rx="18" fill="url(#bg)"/>
  <rect x="20" y="20" width="920" height="380" rx="14" fill="none" stroke="#334155" stroke-width="1.5"/>
  <text x="48" y="66" fill="#f8fafc" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="24" font-weight="700">KOKAStudio 文档批注工作台 · 四栏协同与纯文本批注闭环</text>
  <text x="48" y="94" fill="#94a3b8" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="14">Markdown / Typst 本地优先 · 内嵌引用块批注 · 五色 SVG 原文连线 · 无感自动保存与崩溃草稿保护</text>

  <g transform="translate(48, 128)">
    <rect width="190" height="225" rx="12" fill="url(#card)" stroke="#38bdf8" stroke-width="1.6"/>
    <text x="18" y="34" fill="#38bdf8" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="15" font-weight="700">① 左侧文档列表</text>
    <text x="18" y="64" fill="#cbd5e1" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">• 多级目录折叠与检索</text>
    <text x="18" y="90" fill="#cbd5e1" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">• 星标收藏 / 重命名</text>
    <text x="18" y="116" fill="#cbd5e1" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">• 实时外部写盘监听</text>
    <text x="18" y="142" fill="#cbd5e1" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">• 拖拽调宽 &amp; Ctrl+B</text>
    <rect x="18" y="170" width="154" height="34" rx="8" fill="#0ea5e9" fill-opacity="0.16" stroke="#38bdf8" stroke-opacity="0.5"/>
    <text x="32" y="192" fill="#7dd3fc" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">Git 历史抽屉 &amp; 冲突保护</text>
  </g>

  <g transform="translate(264, 128)">
    <rect width="156" height="225" rx="12" fill="url(#card)" stroke="#a78bfa" stroke-width="1.6"/>
    <text x="16" y="34" fill="#c4b5fd" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="15" font-weight="700">② 大纲导航</text>
    <text x="16" y="64" fill="#cbd5e1" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">• H1 / H2 / H3 联动</text>
    <text x="16" y="90" fill="#cbd5e1" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">• 当前阅读位置高亮</text>
    <text x="16" y="116" fill="#cbd5e1" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">• 点击平滑跳转脉冲</text>
    <text x="16" y="142" fill="#cbd5e1" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">• 拖拽调宽双击复位</text>
    <rect x="16" y="170" width="124" height="34" rx="8" fill="#8b5cf6" fill-opacity="0.16" stroke="#a78bfa" stroke-opacity="0.5"/>
    <text x="28" y="192" fill="#ddd6fe" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">精准 1-based 行映射</text>
  </g>

  <g transform="translate(446, 128)">
    <rect width="232" height="225" rx="12" fill="url(#card)" stroke="#34d399" stroke-width="1.6"/>
    <text x="18" y="34" fill="#6ee7b7" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="15" font-weight="700">③ 中央三态正文区</text>
    <text x="18" y="64" fill="#cbd5e1" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">• 批注阅读：划词浮条 + 任务勾选</text>
    <text x="18" y="90" fill="#cbd5e1" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">• 富文本编辑：Tiptap + 贴图转表</text>
    <text x="18" y="116" fill="#cbd5e1" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">• 源码态 / Typst：精确控制与预览</text>
    <text x="18" y="142" fill="#cbd5e1" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">• Ctrl+E 丝滑切换保持滚动进度</text>
    <rect x="18" y="170" width="196" height="34" rx="8" fill="#10b981" fill-opacity="0.16" stroke="#34d399" stroke-opacity="0.5"/>
    <text x="30" y="192" fill="#a7f3d0" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">KaTeX 公式 · 高亮代码 · 本地配图</text>
  </g>

  <g transform="translate(704, 128)">
    <rect width="208" height="225" rx="12" fill="url(#card)" stroke="#f59e0b" stroke-width="1.6"/>
    <text x="18" y="34" fill="#fcd34d" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="15" font-weight="700">④ 右侧批注协作栏</text>
    <text x="18" y="64" fill="#cbd5e1" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">• ❓ 问题 / ⁉️ 分歧 / 💬 回复</text>
    <text x="18" y="90" fill="#cbd5e1" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">• [!TIP] 提示 / 🖍️ 批注 / ✅ 采纳</text>
    <text x="18" y="116" fill="#cbd5e1" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">• 一键回复并替换正文原文 (⇄)</text>
    <text x="18" y="142" fill="#cbd5e1" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">• 连线三态 &amp; H2/H1/平铺分块</text>
    <rect x="18" y="170" width="172" height="34" rx="8" fill="#f59e0b" fill-opacity="0.16" stroke="#f59e0b" stroke-opacity="0.5"/>
    <text x="28" y="192" fill="#fde68a" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12">流式审稿助手 &amp; Ctrl+\\ 折叠</text>
  </g>

  <path d="M 678 215 C 692 215, 690 215, 704 215" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-dasharray="4 3"/>
  <path d="M 420 215 C 434 215, 432 215, 446 215" fill="none" stroke="#a78bfa" stroke-width="2.2"/>
  <path d="M 238 215 C 252 215, 250 215, 264 215" fill="none" stroke="#38bdf8" stroke-width="2.2"/>
</svg>
`;
}

function buildDocSvgArchitecture() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="920" height="360" viewBox="0 0 920 360">
  <defs>
    <linearGradient id="archBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#111827"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
  </defs>
  <rect width="920" height="360" rx="16" fill="url(#archBg)"/>
  <text x="40" y="52" fill="#f8fafc" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="22" font-weight="700">本地优先数据真源与零锁定安全边界</text>
  <text x="40" y="78" fill="#94a3b8" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="13">所有文件均以标准 Markdown / Typst / JSON / CSV 落盘，天然适配 Git 与任意外部编辑器</text>

  <g transform="translate(40, 110)">
    <rect width="256" height="196" rx="12" fill="#1e293b" stroke="#60a5fa" stroke-width="1.5"/>
    <text x="20" y="36" fill="#93c5fd" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="15" font-weight="700">1. 文件系统真源</text>
    <text x="20" y="68" fill="#e2e8f0" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12.5">• 原子临时文件写入 + rename</text>
    <text x="20" y="96" fill="#e2e8f0" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12.5">• 毫秒级 mtime 乐观并发校验</text>
    <text x="20" y="124" fill="#e2e8f0" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12.5">• 外部编辑即时横幅提示合并</text>
    <text x="20" y="152" fill="#e2e8f0" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12.5">• 内容寻址 assets/ 归档防重复</text>
  </g>

  <g transform="translate(332, 110)">
    <rect width="256" height="196" rx="12" fill="#1e293b" stroke="#34d399" stroke-width="1.5"/>
    <text x="20" y="36" fill="#6ee7b7" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="15" font-weight="700">2. 崩溃保护与退出屏障</text>
    <text x="20" y="68" fill="#e2e8f0" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12.5">• 600ms 节流未落盘草稿备份</text>
    <text x="20" y="96" fill="#e2e8f0" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12.5">• 2 秒无感防抖自动落盘</text>
    <text x="20" y="124" fill="#e2e8f0" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12.5">• 三工作台独立 ErrorBoundary</text>
    <text x="20" y="152" fill="#e2e8f0" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12.5">• 关窗/托盘统一落盘屏障</text>
  </g>

  <g transform="translate(624, 110)">
    <rect width="256" height="196" rx="12" fill="#1e293b" stroke="#f59e0b" stroke-width="1.5"/>
    <text x="20" y="36" fill="#fcd34d" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="15" font-weight="700">3. 交付与多格式导出</text>
    <text x="20" y="68" fill="#e2e8f0" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12.5">• 图片占位 Markdown 往返导出</text>
    <text x="20" y="96" fill="#e2e8f0" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12.5">• 单文件自包含 HTML（含批注）</text>
    <text x="20" y="124" fill="#e2e8f0" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12.5">• 一键打包图文 ZIP 归档</text>
    <text x="20" y="152" fill="#e2e8f0" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="12.5">• Typst 原生 PDF / SVG 排版</text>
  </g>
</svg>
`;
}

function buildDocExamples() {
  const base = '文档批注-全功能示例';
  writeUtf8(`${base}/assets/doc-workflow.svg`, buildDocSvgWorkflow());
  writeUtf8(`${base}/assets/studio-arch.svg`, buildDocSvgArchitecture());

  writeUtf8(
    `${base}/00-全功能交互手册.md`,
    `---
title: 文档批注全功能交互手册（讲解 + 活体实例）
author: KOKAStudio 示例工坊
version: v2.3
status: 全功能演练就绪
tags: [交互手册, 五色批注, 双向跳转, 富文本, 导出, Typst, 崩溃保护]
---

# 文档批注工作台 · 全功能交互手册

欢迎打开随软件分发的 **「文档批注-全功能示例」**！本手册坚持 **「每讲一个功能，紧跟一个可当场点击验证的活体实例」**：你可以直接点击右侧每一张批注卡片，体验正文平滑跳转、高亮脉冲、SVG 原文连线、回复采纳与一键替换原文。

![文档批注四栏协同全流程](assets/doc-workflow.svg)

> 注：这是一条**普通无标记引用块**。无论阅读态还是编辑态它都会原样留在正文里，不会被误抽离为右侧协作批注，用于书写引言、摘要或免责声明。

## 一、五种批注类型实操演练（点击右侧卡片即可跳转高亮）

在「批注阅读」态中**拖选任意正文文字**会弹出划词浮条；在「富文本编辑」态（按 \`Ctrl + E\` 切入）中可点击工具条批注按钮或**右键段落**弹出原位批注框。所有批注均以标准 Markdown 引用块存入正文，零私有数据库。

下面五句话分别挂接了全部 5 种批注类型，请逐一点击右侧对应卡片（或按 \`Alt + ↑ / ↓\` 巡航），观察**正文滚动定位、同色高亮与贝塞尔连线**：

1. **❓ 问题（红色）**：用于提出待作者核实或补充的疑问——例如，请确认这里的本地存储方案是否支持完全离线运行。
2. **⁉️ 分歧（蓝色）**：用于标记存在不同意见、需要评审定夺的争议点——例如，冲突发生时究竟应该自动覆盖旧稿，还是弹出横幅由人决定。
3. **💬 回答 / 结论（灰色）**：用于直接记录已经拍板的结论或独立点评——例如，三工作台均以开放纯文本文件作为本地唯一数据真源。
4. **✦ 提示（金黄色 \`[!TIP]\`）**：用于补充写作提醒、排版规范或协作贴士——例如，导出自包含 HTML 时支持浅色、暗黑与印刷纸张三种主题。
5. **🖍️ 兼容批注（紫色）**：兼容旧文档里的经典 \`🖍️\` 标记，同样支持定位、连线、回复与编辑。

> ❓ 问题实例：请确认当前文档批注数据是否 100% 以纯文本落盘，断网离线能否正常编辑与导出？
>
> 原文：请确认这里的本地存储方案是否支持完全离线运行

> ⁉️ 分歧实例：关于并发冲突处理策略存在两种意见——自动静默合并可能误改正文，建议改为顶部非阻塞横幅让作者确认！
>
> 原文：冲突发生时究竟应该自动覆盖旧稿，还是弹出横幅由人决定

> 💬 结论实例：已拍板采用开放纯文本真源（Markdown / Typst），所有批注随正文一起纳入 Git 追踪，零数据库锁定。
>
> 原文：三工作台均以开放纯文本文件作为本地唯一数据真源

> [!TIP]
> 提示实例：点击顶栏「导出」可直出浅色版、暗黑版与印刷纸张版离线 HTML，导出后双击浏览器打开仍可随时切换皮肤与打印；同时在右侧批注栏顶部可循环切换 **连线：当前 → 全部 → 关闭**。
>
> 原文：导出自包含 HTML 时支持浅色、暗黑与印刷纸张三种主题

> 🖍️ 兼容批注实例：这是一条带原文锚点的 🖍️ 批注示例，点选本卡片或正文紫色高亮可双向平滑跳转！
>
> 原文：兼容旧文档里的经典

## 二、多轮回复采纳、同词多次锚定与一键替换原文

### 2.1 多轮回复与 ✅ 已采纳闭环

每条批注下方都可以追加多条 \`💬\` 回复，点击回复右上角的 **「采纳」** 即可切换 \`✅ 已采纳\` 状态；展开或折叠回复线程不会影响正文排版。

下面这句演示「提问 → 审校人补充数据 → 采纳定稿」完整讨论链：

工作台在停止输入 2 秒后自动防抖保存，并以 600ms 节流同步写入本地崩溃恢复草稿。

> ❓ 多轮讨论实例：2 秒自动保存的窗口期内若突然断电，刚输入的文字会丢失吗？
>
> 原文：以 600ms 节流同步写入本地崩溃恢复草稿
>
> 💬 审校人：不会。除 2 秒自动落盘外，系统每 600ms 都会把未落盘改动记入本地恢复草稿，重启打开文档时顶部会自动弹出「恢复草稿」横幅。
>
> 💬 ✅ 已采纳该双保险说明，并在主设置「巡检与备份」中补充了残留草稿清理入口。

### 2.2 同词多次出现精准锚定（绝不串位）

当同一句短语在正文中出现两次时，两条批注会按出现次序分别精准锁定第 1 处与第 2 处，点击右侧两条卡片可亲眼验证连线绝不串位：

第一处提到「本地优先协作引擎」强调纯文本读写与毫秒级本地监听。

中间隔开一段普通正文，方便你观察上下滚动与 SVG 连线的准确落点。

第二处提到「本地优先协作引擎」强调无需账号登录即可完整使用全部批注与导出功能。

> ❓ 同词第 1 处实例：这条问题批注精准指向第一处「本地优先协作引擎」。
>
> 原文：本地优先协作引擎

> ⁉️ 同词第 2 处实例：这条分歧批注精准指向第二处「本地优先协作引擎」，绝不会串到第一处！
>
> 原文：本地优先协作引擎

### 2.3 一键「回复并替换原文（⇄）」与无原文独立批注

在右侧卡片中点击 **「替换原文」** 或回复框旁的 **\`⇄\`** 按钮，可以把正文里的旧措辞一步定稿并自动标为 \`✅ 已采纳\`。现在就可以试试把下面这句中的「待润色表述」直接替换掉：

在审稿定稿阶段，借助一键替换功能可以把「待润色表述」直接升级为正式条款，无需切回源码手动查找替换。

> ❓ 一键替换演练：建议将「待润色表述」替换为「可追溯的正式定稿条款」，直接点击下方回复里的「替换原文」按钮体验！
>
> 原文：待润色表述
>
> 💬 可追溯的正式定稿条款

> ❓ 无原文独立批注实例：这条批注刻意没有写「原文：」行。它会自动锚定到紧邻的前一段落底部并绘制连线，点击右侧栏顶部的 **「无原文」** 筛选按钮即可一键筛出这类总评批注！

## 三、三态视图互切、富文本排版与公式/代码/表格演示

按 **\`Ctrl + E\`** 可在 **「批注阅读」↔「富文本编辑」** 之间丝滑互切并自动继承滚动位置（**编辑态同样支持点击右侧批注卡片精准跳转、查看五色批注块与按需 SVG 连线**）；顶栏也可随时切入 **「Markdown 源码」**。

| 类型 | 侧栏/连线配色 | 标准 Markdown 标记 | 典型使用场景 |
| :--- | :--- | :--- | :--- |
| **问题** | 红色 | \`> ❓ ...\` | 提出疑问、待核实数据与逻辑漏洞 |
| **分歧** | 蓝色 | \`> ⁉️ ...\` | 标记有争议的方案、待评审拍板 |
| **回答** | 灰色 | \`> 💬 ...\` | 记录结论、跟进回复与 \`✅\` 采纳状态 |
| **提示** | 金黄色 | \`> [!TIP]\` | 写作提示、操作技巧与注意事项 |
| **兼容批注** | 紫色 | \`> 🖍️ ...\` | 兼容历史批注块，可继续编辑与回复 |

### 3.1 可直接点击勾选的任务演练清单

在阅读态直接点击下列复选框，系统会同步回写源码并触发自动保存：

- [x] 点击右侧任意批注卡片（或按 \`Alt + ↑ / ↓\`），验证正文自动滚动定位与脉冲高亮
- [x] 拖动左侧「文档列表」、中间「大纲栏」与右侧「批注栏」边缘自由调宽（双击分割线复位）
- [ ] 按 \`Ctrl + E\` 切入「富文本编辑」态，体验撤销/重做、自定义行列插表、右键插批注与编辑态 SVG 连线
- [ ] 在阅读态拖选正文任意文字，使用划词浮条新建一条新的 ❓ 问题或 ⁉️ 分歧批注
- [ ] 点击左侧 **\`03-学术论文Typst实战.typ\`**，在本机安装 Typst CLI 后体验一键编译 PDF 与报错行号直达

### 3.2 KaTeX 数学公式与代码围栏隔离

行内公式如三次贝塞尔连线 $B(t) = (1-t)^3 P_0 + 3(1-t)^2 t P_1 + 3(1-t)t^2 P_2 + t^3 P_3$，以及块级公式：

$$
\\mathcal{L}(\\theta) = -\\frac{1}{N} \\sum_{i=1}^{N} \\left[ y_i \\log \\hat{y}_i + (1 - y_i) \\log (1 - \\hat{y}_i) \\right]
$$

代码块内部出现的 \`> ❓\`、\`> ⁉️\` 或 \`> [!TIP]\` 会被解析器严格隔离，绝不会被误识别为右侧真实批注：

\`\`\`markdown
> ❓ 代码块里的批注语法演示不会被抽离到右侧批注栏
>
> 原文：仅作语法示范
\`\`\`

## 四、存储、冲突保护与随包文档集群导览

![本地优先架构与崩溃保护](assets/studio-arch.svg)

1. **双层设置分离**：顶栏右侧齿轮打开 **「文档批注偏好（仅当前工作台）」**；左上角主图标旁打开 **「KOKAStudio 主设置（全局）」**（含可视化 UI 主题工坊与「巡检与备份」中心）。
2. **随包全功能文档集群**：
   - **\`01-策划案深度审稿实战.md\`**：体验密集多章节分块审稿、筛选与一键复制批注清单；
   - **\`02-排版公式与图表压测.md\`**：体验顶栏整宽视图、多语言高亮、矩阵公式与本地配图；
   - **\`03-学术论文Typst实战.typ\`**：体验原生 \`.typ\` 源码编辑，配合本机 Typst CLI 可一键编译 PDF 并支持报错行号点击直达；
   - **\`修订档案/04-版本审校与冲突处理演练.md\`**：体验多级子目录与跨目录相对路径图片。
`
  );

  writeUtf8(
    `${base}/01-策划案深度审稿实战.md`,
    `---
title: 《纸上港》玩法与世界观策划案 · 深度审稿实战
author: 策划评审组
status: 二审定稿中
---

# 《纸上港》玩法与世界观策划案 · 深度审稿实战

> 本文件模拟真实团队策划稿多轮评审现场，分布于多个二级与三级标题下，推荐在右侧批注栏切换 **「按二级分块 / 按一级分块 / 全部平铺」** 与 **「只看无原文」** 体验高效定位，并试试点击 **「复制批注清单」** 一键汇总全部待办。

## 一、核心世界观与核心循环

纸上港是一座依靠「灯塔吞噬公共记忆」来稳定航线的海湾港城。玩家扮演见习测绘师沈砚，在每日潮汐退去后的限时探索窗口内，修复被抹去的航道记忆并决定哪些历史值得向全城公开。

> ❓ 「记忆消耗」作为核心资源，会不会让玩家在前期产生强烈的损失厌恶而不敢探索？
>
> 原文：修复被抹去的航道记忆
>
> 💬 数值策划：前两章引入「纸上船坞担保机制」，玩家提交记忆前可先预览收益，且关键支线允许用空白船籍抵扣首次代价。
>
> 💬 ✅ 已采纳该缓冲方案，请补充到第二章数值表。

### 1.1 昼夜潮汐节奏

每个游戏日分为 **晨雾测绘、正午雨市、黄昏修船、夜潮潜入** 四个阶段，其中「夜潮潜入」仅在低潮期开放潮下档案库入口。

> [!TIP]
> 建议在 HUD 右上角增加「距离下一次涨潮倒计时」的视觉刻度，强化时间压迫感同时避免玩家突然被困。
>
> 原文：夜潮潜入

## 二、阵营博弈与声望规则

港城由 **港务公所、纸上船坞、白鸦邮局** 三方构成动态平衡，玩家递交测绘底稿的对象将直接影响区域航线通行权与结局分支。

| 阵营名称 | 核心资源 | 声望满级奖励 | 敌对触发条件 |
| :--- | :--- | :--- | :--- |
| 港务公所 | 正式船籍与灯塔钥匙 | 解锁全海湾官方海图 | 连续两次伪造批文被查获 |
| 纸上船坞 | 无籍快艇与防潮纸浆 | 开放隐藏暗渠快旅 | 协助公所查封浮动船台 |
| 白鸦邮局 | 跨世界线信件情报 | 获得「平行港预知信」 | 私拆超过三封无主信件 |

> ⁉️ 「敌对触发条件」如果是一次性不可逆惩罚，会导致多周目收集成本过高，建议改为阶段性戒严 + 赎买任务！
>
> 原文：连续两次伪造批文被查获
>
> 💬 系统策划：同意，调整为「声望跌至 -30 触发 3 日戒严，可通过递交合法航道测绘稿修复声望」。

## 三、审稿定稿检查清单

- [x] 核对三阵营声望表与结局分岔条件
- [ ] 将「戒严与声望修复」机制补写进 2.1 节正文
- [ ] 导出单文件 HTML 发给美术与程序团队异步传阅

> 🖍️ 整体叙事与系统耦合度非常高，定稿前请顺手点击右下角状态栏的 **字数区** 核查中文字数与预计阅读时长。
`
  );

  writeUtf8(
    `${base}/02-排版公式与图表压测.md`,
    `---
title: 排版、代码高亮、数学公式与整宽视图压测
author: KOKA 排版验证组
status: 已验证
---

# 排版、代码高亮、数学公式与整宽视图压测

点击顶栏 **「整宽显示」** 按钮可对比标准阅读栏宽与宽屏表格/公式阅读体验。

## 一、本地矢量配图与内容寻址

下方图片直接通过相对路径 \`assets/studio-arch.svg\` 引用，在桌面端自动经安全协议映射呈现，在导出单文件 HTML 时也会自动打包内嵌：

![本地优先安全架构图](assets/studio-arch.svg)

> [!TIP]
> 切换到「富文本编辑」态后，可以直接按 \`Ctrl + V\` 粘贴屏幕截图，或直接从电脑文件夹拖入 PNG/JPG/WebP 图片，系统会自动按内容哈希归档到 \`assets/\` 目录避免重复占用磁盘。
>
> 原文：相对路径 \`assets/studio-arch.svg\`

## 二、多语言代码语法高亮

\`\`\`rust
/// 乐观并发保存校验：防止覆盖外部编辑器刚刚写入的磁盘改动
pub fn check_mtime_conflict(expected_ms: Option<i64>, current_ms: i64) -> Result<(), String> {
    if let Some(expected) = expected_ms {
        if (current_ms - expected).abs() > 1 {
            return Err(format!("检测到外部修改冲突：expected={expected}, current={current_ms}"));
        }
    }
    Ok(())
}
\`\`\`

\`\`\`typescript
export function clampPaneWidth(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}
\`\`\`

## 三、复杂 KaTeX 数学排版

状态转移矩阵与期望收益公式：

$$
\\mathbf{P} = \\begin{pmatrix}
0.70 & 0.20 & 0.10 \\\\
0.15 & 0.65 & 0.20 \\\\
0.05 & 0.25 & 0.70
\\end{pmatrix}, \\qquad
\\mathbb{E}[R_t] = \\sum_{k=0}^{\\infty} \\gamma^k r_{t+k+1}
$$

## 四、宽屏多列表格（推荐开启顶栏整宽模式）

| 能力维度 | 批注阅读态 | 富文本编辑态 | Markdown 源码态 | 外部编辑器协同 |
| :--- | :--- | :--- | :--- | :--- |
| 五色引用块批注 | 自动剥离 + 高亮 + 连线 | 原位展示 + 右键快捷插入 | 原始纯文本精确编辑 | 100% 标准 Markdown 可读 |
| 图片资源管理 | 相对路径即时解析渲染 | 粘贴/拖图自动哈希落盘 | 保持 \`assets/\` 相对路径 | 零私有二进制封装 |
| 数学公式渲染 | KaTeX 行内/块级排版 | 源码无损保留 | 直接编辑 LaTeX 语法 | 兼容主流预览器 |
| 撤销与崩溃保护 | 批注增删改单步回退 | Tiptap 历史栈 + 600ms 草稿 | 编辑器历史 + 自动保存 | mtime 冲突横幅安全合并 |
`
  );

  writeUtf8(
    `${base}/03-学术论文Typst实战.typ`,
    `#set page(
  paper: "a4",
  margin: (x: 2.2cm, y: 2.4cm),
  numbering: "1 / 1",
)
#set text(
  font: ("Microsoft YaHei", "SimSun", "Segoe UI"),
  size: 11pt,
  lang: "zh",
)
#set heading(numbering: "1.1 ")

#align(center)[
  #text(size: 18pt, weight: "bold")[本地优先文档协作与纯文本批注锚定方法研究]
  #v(0.6em)
  #text(size: 10.5pt, fill: luma(90))[KOKAStudio Typst 学术排版全功能示例 · v2.3]
]

#v(1em)

= 摘要

本文示范 KOKAStudio 文档批注工作台对 \`.typ\` 源码的原生编辑与诊断支持。本机安装 Typst CLI 后，点击「编译 PDF 预览」即可直接离线生成高保真矢量 PDF；若源码存在语法或函数错误，右侧诊断栏支持点击任意报错行直接高亮选中出错源码。

= 核心锚定模型

设正文第 $i$ 条批注所引用的原文片段为 $q_i$，其在批注序列中的同文本出现次序为 $k_i in NN$。通过归一空白后的跨节点 DOM 扫描函数：

$
  "Anchor"(q_i, k_i) = "Range"("flatten"(D), q_i, k_i)
$

在阅读态实时计算锚点边界框，并通过三次贝塞尔曲线连接正文与右侧协作卡片。

= 方案对比

#table(
  columns: (auto, 1fr, 1fr),
  inset: 8pt,
  align: horizon,
  [*维度*], [*传统私有批注库*], [*纯文本内嵌引用块批注*],
  [Git 友好度], [需维护独立映射表，易错位], [纯文本同文件随行演进],
  [外部工具协同], [需专用插件或私有 SDK], [直接读写标准 Markdown],
  [长期归档成本], [高度绑定单一软件], [零锁定，纯文本永久可读],
)
`
  );

  writeUtf8(
    `${base}/修订档案/04-版本审校与冲突处理演练.md`,
    `---
title: 多级子目录与跨目录图片引用演练
author: 档案审校组
status: 归档
---

# 多级子目录与跨目录图片引用演练

本文件位于子目录 **\`修订档案/\`** 下，用于验证：

1. 左侧文件树的多级文件夹折叠/展开、关键词实时过滤、重命名与星标收藏；
2. 跨目录相对路径图片解析（\`../assets/doc-workflow.svg\`）：

![跨目录引用示意图](../assets/doc-workflow.svg)

3. 顶栏 **Git 历史抽屉**：当当前文档目录初始化为 Git 仓库时，可一键查看提交历史、文件变更状态与单文件 Diff。

> ❓ 如果在子目录文档里插入截图，图片会保存到哪里？
>
> 原文：跨目录相对路径图片解析
>
> 💬 会按当前目录规范落盘至根目录 \`assets/\` 并写入正确的相对路径，确保不同层级文档都能稳定显示图片。
`
  );
}

/* ============================================================================
 * 3. 小说创作全功能示例（examples/小说创作-全功能示例/）
 *    100% 遵循 WOC-Studio-Ri Vault 磁盘格式（可被 scanVault 零告警直读）
 * ========================================================================== */
const NOVEL_ART_SPECS = [
  { key: 'portrait-shen', title: '沈砚', subtitle: '把岸线留给明天', motif: 'portrait', palette: ['#142a3a', '#d3a968', '#e9dfc9', '#315d6d'], portrait: true },
  { key: 'portrait-gu', title: '顾潮生', subtitle: '记得每艘沉船', motif: 'portrait', palette: ['#1b2830', '#8da4a5', '#d8c7a7', '#5e7377'], portrait: true },
  { key: 'portrait-lu', title: '陆葵', subtitle: '先补能补的', motif: 'portrait', palette: ['#29322e', '#d78858', '#ead8b8', '#647e66'], portrait: true },
  { key: 'portrait-qin', title: '秦渺', subtitle: '秩序先保护谁', motif: 'portrait', palette: ['#1d2638', '#a7b8d2', '#e5e7df', '#52647f'], portrait: true },
  { key: 'portrait-mo', title: '莫铃', subtitle: '尚未寄到', motif: 'portrait', palette: ['#30243a', '#c79ac5', '#eee1d3', '#735f86'], portrait: true },
  { key: 'header-shen', title: '测绘房', subtitle: '七截铅笔与空白船籍', motif: 'harbor', palette: ['#163344', '#b78c56', '#e3d7b9', '#316475'] },
  { key: 'header-gu', title: '迟鸥号', subtitle: '烟盒背面的航线', motif: 'fog', palette: ['#1b2a30', '#849a9a', '#d7c8ad', '#4c6569'] },
  { key: 'header-lu', title: '纸上船坞', subtitle: '七座浮台同时开门', motif: 'shipyard', palette: ['#253730', '#ce8458', '#e4d4b7', '#5a7c68'] },
  { key: 'header-qin', title: '船籍司', subtitle: '一枚裂开的蓝鲸铜印', motif: 'harbor', palette: ['#1b2940', '#9eabc5', '#e1e3dc', '#4f6484'] },
  { key: 'header-mo', title: '白鸦邮局', subtitle: '二十七格信柜', motif: 'post', palette: ['#33273d', '#c499bf', '#eddfd0', '#786386'] },
  { key: 'gallery-dock', title: '浮动船台', subtitle: '修补不等于复原', motif: 'shipyard', palette: ['#183440', '#d49b66', '#e9dcc1', '#3d7580'] },
  { key: 'gallery-archive', title: '潮下档案库', subtitle: '书架也是街道', motif: 'paper', palette: ['#172634', '#7892a5', '#ded8c6', '#344d63'] },
  { key: 'gallery-lighthouse', title: '北堤夜守', subtitle: '七分钟黑夜', motif: 'lighthouse', palette: ['#111c31', '#e0b66b', '#e7dbc4', '#354768'] },
  { key: 'gallery-post', title: '白鸦分拣台', subtitle: '查无此人，尚未寄到', motif: 'post', palette: ['#34283d', '#b78bb4', '#e6d7c6', '#6e5c7a'] },
  { key: 'gallery-rain', title: '东埠雨市', subtitle: '一段记忆一次出价', motif: 'fog', palette: ['#20303d', '#91a3b4', '#e4d8c7', '#486478'] },
  { key: 'country-flag', title: '澜屿联邦', subtitle: '十二主岛 · 各自书写', motif: 'flag', palette: ['#143448', '#d1a05f', '#efe3c9', '#2b6e78'] },
  { key: 'country-beixi', title: '北汐盟港', subtitle: '不熄灯的对照之城', motif: 'flag', palette: ['#1e293b', '#7dd3fc', '#e2e8f0', '#334155'] },
  { key: 'entry-harbor', title: '港务公所', subtitle: '慢半刻的钟', motif: 'harbor', palette: ['#173142', '#b78b57', '#e1d6bf', '#426576'] },
  { key: 'entry-paper', title: '潮汐纸', subtitle: '曾经写下，曾被否认', motif: 'paper', palette: ['#233342', '#c8ad7a', '#f0e5ce', '#5a7781'] },
  { key: 'entry-lighthouse', title: '北堤灯塔', subtitle: '灯光与记忆的旧约', motif: 'lighthouse', palette: ['#172238', '#e0b56d', '#ece0c8', '#3f536f'] },
  { key: 'entry-shipyard', title: '纸上船坞', subtitle: '先救人，再补手续', motif: 'shipyard', palette: ['#26362f', '#cc8b5a', '#e8d7b9', '#5b7d67'] },
  { key: 'entry-calendar', title: '雨潮历', subtitle: '一年十三潮', motif: 'calendar', palette: ['#243044', '#9eb2c4', '#e8ddc7', '#526e86'] },
  { key: 'entry-post', title: '白鸦邮局', subtitle: '跨线只寄一封', motif: 'post', palette: ['#32273a', '#c39abc', '#eadccc', '#76627f'] },
  { key: 'event-fog', title: '雾中来信', subtitle: '地址是明天', motif: 'fog', palette: ['#1b3544', '#9bb7b7', '#e8ddc6', '#497480'] },
  { key: 'event-storm', title: '逆潮之夜', subtitle: '所有版本同时成立', motif: 'storm', palette: ['#171e32', '#8d83b4', '#ded9df', '#424c76'] },
  { key: 'event-dawn', title: '纸上黎明', subtitle: '允许彼此修改', motif: 'dawn', palette: ['#284354', '#e2ab67', '#f3e3c4', '#d27866'] },
];

function buildNovelArtSvg(spec) {
  const width = spec.portrait ? 640 : 960;
  const height = spec.portrait ? 800 : 540;
  const [dark, light, paper, accent] = spec.palette;
  const titleX = spec.portrait ? 42 : 54;
  const titleY = spec.portrait ? 84 : 108;
  const waves = `<g fill="none" stroke="${paper}" stroke-opacity=".28" stroke-width="2">
    <path d="M0 405 Q120 375 240 405 T480 405 T720 405 T960 405"/>
    <path d="M0 438 Q120 408 240 438 T480 438 T720 438 T960 438"/>
  </g>`;
  let motif = waves;
  if (spec.motif === 'portrait') {
    motif = `<g transform="translate(320 96)">
      <circle cx="0" cy="150" r="138" fill="${accent}" opacity=".7"/>
      <path d="M-145 520 Q-140 345 0 328 Q140 345 145 520Z" fill="${dark}" stroke="${light}" stroke-width="5"/>
      <ellipse cx="0" cy="164" rx="93" ry="118" fill="${paper}"/>
      <path d="M-94 153 Q-96 20 4 31 Q107 38 91 166 L65 103 Q-5 130-80 89Z" fill="${dark}"/>
      <path d="M-48 173h29m38 0h29M-9 218q20 13 40 0" fill="none" stroke="${dark}" stroke-width="7" stroke-linecap="round"/>
      <circle cx="92" cy="292" r="22" fill="${light}"/>
    </g>`;
  } else if (spec.motif === 'lighthouse') {
    motif = `${waves}<g><path d="M630 400L665 105h70l38 295Z" fill="${paper}"/><path d="M653 105h94v-58h-94Z" fill="${accent}"/><path d="M640 47L500 5v90Z" fill="${light}" opacity=".38"/><path d="M749 47L900 5v90Z" fill="${light}" opacity=".38"/></g>`;
  } else if (spec.motif === 'flag') {
    motif = `${waves}<g><path d="M185 70v365" stroke="${paper}" stroke-width="14"/><path d="M195 80h510L590 235l115 115H195Z" fill="${accent}"/><circle cx="505" cy="150" r="46" fill="${light}"/></g>`;
  } else if (spec.motif === 'dawn') {
    motif = `${waves}<circle cx="700" cy="225" r="118" fill="${light}"/><path d="M0 350Q210 230 410 345T960 320V540H0Z" fill="${accent}" opacity=".65"/>`;
  } else {
    motif = `${waves}<g fill="${accent}" stroke="${paper}" stroke-width="4"><rect x="520" y="135" width="110" height="255" rx="6"/><rect x="650" y="100" width="120" height="290" rx="6"/><rect x="790" y="190" width="85" height="200" rx="6"/></g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${dark}"/><stop offset="1" stop-color="${accent}"/></linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#bg)"/>
  <path d="M28 28H${width - 28}V${height - 28}H28Z" fill="none" stroke="${paper}" stroke-opacity=".35" stroke-width="2"/>
  ${motif}
  <text x="${titleX}" y="${titleY}" fill="${paper}" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="${spec.portrait ? 44 : 48}" font-weight="700" letter-spacing="4">${escapeXml(spec.title)}</text>
  <text x="${titleX}" y="${titleY + 42}" fill="${light}" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="20" letter-spacing="2">${escapeXml(spec.subtitle)}</text>
  <text x="${width - 210}" y="${height - 44}" fill="${paper}" opacity=".75" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="16">纸上港编年史 · 全功能示例</text>
</svg>
`;
}

function buildNovelWorldMapSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="920" viewBox="0 0 1400 920">
  <defs>
    <linearGradient id="sea" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#dbe9f4"/>
      <stop offset="55%" stop-color="#c3dced"/>
      <stop offset="100%" stop-color="#accce0"/>
    </linearGradient>
    <linearGradient id="landMain" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ede2c8"/>
      <stop offset="100%" stop-color="#d9c69e"/>
    </linearGradient>
    <linearGradient id="landNorth" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#e3e8df"/>
      <stop offset="100%" stop-color="#c9d4c4"/>
    </linearGradient>
    <pattern id="grid" width="70" height="70" patternUnits="userSpaceOnUse">
      <path d="M 70 0 L 0 0 0 70" fill="none" stroke="#3b6b8a" stroke-opacity="0.11" stroke-width="1"/>
    </pattern>
  </defs>

  <!-- 海域与经纬网格 -->
  <rect width="1400" height="920" fill="url(#sea)"/>
  <rect width="1400" height="920" fill="url(#grid)"/>

  <!-- 等深线 -->
  <path d="M 110 740 C 260 660, 480 710, 690 610 C 890 520, 1120 640, 1300 540" fill="none" stroke="#5b8aa8" stroke-opacity="0.28" stroke-width="2" stroke-dasharray="10 8"/>
  <path d="M 90 300 C 310 340, 560 220, 810 290 C 1020 350, 1210 240, 1340 280" fill="none" stroke="#5b8aa8" stroke-opacity="0.24" stroke-width="2" stroke-dasharray="8 8"/>

  <!-- 澜屿联邦主岛群（纸上港核心湾） -->
  <path d="M 220 430 C 245 315, 390 250, 540 285 C 670 315, 760 390, 742 520 C 724 645, 595 725, 445 712 C 300 698, 195 570, 220 430 Z"
        fill="url(#landMain)" stroke="#8c7350" stroke-width="3.5"/>
  <!-- 纸上港内湾水面 -->
  <path d="M 430 435 C 485 405, 595 420, 625 485 C 650 545, 585 605, 505 592 C 425 580, 390 485, 430 435 Z"
        fill="#bdd7e8" stroke="#6f8da1" stroke-width="2"/>
  <!-- 东埠半岛与浮岛 -->
  <path d="M 790 560 C 845 510, 955 520, 995 590 C 1025 645, 965 720, 880 715 C 805 710, 755 620, 790 560 Z"
        fill="url(#landMain)" stroke="#8c7350" stroke-width="3"/>
  <ellipse cx="320" cy="765" rx="74" ry="42" fill="url(#landMain)" stroke="#8c7350" stroke-width="2.5"/>

  <!-- 北汐盟港群岛（东北对照海域） -->
  <path d="M 885 170 C 970 115, 1140 125, 1240 205 C 1300 255, 1285 375, 1185 420 C 1085 462, 935 425, 875 345 C 825 280, 835 205, 885 170 Z"
        fill="url(#landNorth)" stroke="#5b7265" stroke-width="3.5"/>
  <ellipse cx="1225" cy="485" rx="52" ry="30" fill="url(#landNorth)" stroke="#5b7265" stroke-width="2.5"/>

  <!-- 地形山脊示意 -->
  <g fill="none" stroke="#9e8762" stroke-width="2.2" stroke-linecap="round">
    <path d="M 290 430 l 24 -34 l 24 34 m 10 0 l 20 -28 l 20 28"/>
    <path d="M 1030 245 l 26 -36 l 26 36 m 12 0 l 22 -30 l 22 30"/>
  </g>

  <!-- 地标文字 -->
  <text x="415" y="345" fill="#4a3b26" font-family="Microsoft YaHei, serif" font-size="24" font-weight="700">澜屿联邦 · 纸上港主岛</text>
  <text x="485" y="516" fill="#2c536d" font-family="Microsoft YaHei, serif" font-size="16" font-weight="600">中央逆潮水道</text>
  <text x="845" y="638" fill="#54432b" font-family="Microsoft YaHei, serif" font-size="18" font-weight="700">东埠雨市半岛</text>
  <text x="975" y="305" fill="#2e463a" font-family="Microsoft YaHei, serif" font-size="24" font-weight="700">北汐盟港群岛</text>
  <text x="720" y="395" fill="#2e5670" font-family="Microsoft YaHei, serif" font-size="15">镜面锚地（跨线航道）</text>

  <!-- 地图边框与图题 -->
  <rect x="24" y="24" width="1352" height="872" rx="10" fill="none" stroke="#475569" stroke-width="2.5"/>
  <rect x="34" y="34" width="1332" height="852" rx="6" fill="none" stroke="#475569" stroke-opacity="0.45" stroke-width="1"/>
  <g transform="translate(56, 56)">
    <rect width="372" height="92" rx="10" fill="#f8f4e8" fill-opacity="0.92" stroke="#8c7350" stroke-width="2"/>
    <text x="20" y="38" fill="#2c2419" font-family="Microsoft YaHei, serif" font-size="24" font-weight="700">纸上港海湾全图</text>
    <text x="20" y="68" fill="#6b5b43" font-family="Microsoft YaHei, sans-serif" font-size="13">雨潮历 1294 年测绘底本 · 点击图钉直达国家 / 地点 / 事件</text>
  </g>

  <!-- 指北针 -->
  <g transform="translate(1310, 110)">
    <circle r="38" fill="#f8f4e8" fill-opacity="0.9" stroke="#64748b" stroke-width="2"/>
    <polygon points="0,-28 7,-4 0,-10 -7,-4" fill="#b45309"/>
    <polygon points="0,28 7,4 0,10 -7,4" fill="#475569"/>
    <text x="-6" y="-32" fill="#1e293b" font-family="serif" font-size="14" font-weight="700">N</text>
  </g>
</svg>
`;
}

function buildNovelExamples() {
  const base = '小说创作-全功能示例';
  const mapName = '纸上港海湾全图';
  const mapRelPath = `.ocstudio/maps/${mapName}.svg`;

  // 1. 写入全部原创矢量插图与地图底图
  for (const spec of NOVEL_ART_SPECS) {
    writeUtf8(`${base}/附件/demo-${spec.key}.svg`, buildNovelArtSvg(spec));
  }
  writeUtf8(`${base}/${mapRelPath}`, buildNovelWorldMapSvg());

  // 2. 根目录 oc-studio.json 标记
  writeUtf8(
    `${base}/oc-studio.json`,
    `${JSON.stringify(
      {
        app: 'oc-studio',
        schemaVersion: 1,
        project: {
          worldName: '纸上港编年史 · 全功能示例',
          tagline: '一座靠删去记忆维持航线的港城，覆盖角色/国家/事件/多世界线/关系图/世界地图/双画布/长篇小说全功能联动。',
          cover: '附件/demo-event-dawn.svg',
        },
      },
      null,
      2
    )}\n`
  );

  // 3. .ocstudio/tags.json
  writeUtf8(
    `${base}/.ocstudio/tags.json`,
    `${JSON.stringify(
      {
        version: 1,
        tags: {
          主线: { color: 'var(--oc-accent-3)', category: '叙事' },
          人物弧光: { color: 'var(--oc-accent-5)', category: '角色' },
          关键转折: { color: 'var(--oc-accent-4)', category: '叙事' },
          可改写: { color: 'var(--oc-accent-6)', category: '示例' },
          港口群像: { color: 'var(--oc-accent-1)', category: '角色' },
          潮汐谜团: { color: 'var(--oc-accent-2)', category: '线索' },
        },
      },
      null,
      2
    )}\n`
  );

  // 4. .ocstudio/worldlines.json（5 条完整世界线）
  writeUtf8(
    `${base}/.ocstudio/worldlines.json`,
    `${JSON.stringify(
      {
        version: 1,
        worldlines: [
          { id: 'main', name: '主线', kind: 'main', color: 'var(--oc-accent-1)', parentId: null, direction: 'forward', order: 0 },
          { id: 'paper-good', name: '向好·名字被记住', kind: 'good', color: 'var(--oc-accent-3)', parentId: 'main', direction: 'forward', order: 1, mergeIntoId: 'main' },
          { id: 'paper-bad', name: '崩坏·唯一底稿', kind: 'bad', color: 'var(--oc-accent-4)', parentId: 'main', direction: 'forward', order: 2 },
          { id: 'paper-parallel', name: '平行·不熄灯的港', kind: 'parallel', color: 'var(--oc-accent-2)', parentId: 'main', direction: 'forward', order: 3, mergeIntoId: 'main' },
          { id: 'paper-reverse', name: '逆流·向昨日退去', kind: 'reverse', color: 'var(--oc-accent-5)', parentId: 'main', direction: 'reverse', order: 4 },
        ],
      },
      null,
      2
    )}\n`
  );

  // 5. .ocstudio/inspirations.json（创作灵感便签 + 全功能体验清单）
  const now = Date.now();
  const makeTipTapJson = (lines) => JSON.stringify({
    type: 'doc',
    content: lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
  });
  writeUtf8(
    `${base}/.ocstudio/inspirations.json`,
    `${JSON.stringify(
      {
        version: 1,
        items: [
          {
            id: 'insp-guide-checklist',
            title: '全功能联动体验打卡清单（推荐先看）',
            content: makeTipTapJson([
              '1. 角色与国家联动：打开「角色 → 沈砚」，查看所属国家「澜屿联邦」、人物关系连线与参与事件；切到「国家 → 澜屿联邦 / 北汐盟港」可见自动聚合的成员与关联事件。',
              '2. 关系图谱：进入左侧「关系图」，拖拽任意角色/国家/事件节点，点击节点上的打开按钮直达详情页。',
              '3. 多世界线时间线：进入「时间线」，筛选主线/向好线/崩坏线/平行线/逆流线，查看 3 大历史纪元与三幕剧张力曲线。',
              '4. 交互世界地图：进入「地图」，可见「纸上港海湾全图」高清底图、两国国界与跨海航线标注、以及 10+ 实体图钉，点击任意图钉直达详情。',
              '5. 小说正文与章节事件联动：进入「小说 → 纸上港」，每章顶部都绑定了「关联事件」（点击直达事件详情），正文包含可点击的实体引用胶囊。',
              '6. 全局引用中心与自由画布：进入「引用中心」查看全部正文与结构化双向引用；进入「画布」体验两块预设剧情板。',
            ]),
            createdAt: now - 3600_000 * 12,
            updatedAt: now - 3600_000 * 2,
          },
          {
            id: 'insp-alt-ending',
            title: '改写分支灵感：如果顾潮生没有烧掉烟盒航线？',
            content: makeTipTapJson([
              '可以在「时间线」里选中「灯塔第一次熄灭」新建一条自定义支线，并在「自由画布 → 纸上港·改写工作台」新增便签卡测试剧情走向。',
            ]),
            createdAt: now - 3600_000 * 6,
            updatedAt: now - 3600_000,
          },
          {
            id: 'insp-beixi-trade',
            title: '双城对照设定：北汐盟港的公共记忆馆',
            content: makeTipTapJson([
              '北汐盟港从未签署熄灯公约，他们把每一次海难刻在潮汐碑廊上；与澜屿联邦的遗忘秩序形成强烈对照。',
            ]),
            createdAt: now - 3600_000 * 3,
            updatedAt: now - 1800_000,
          },
        ],
      },
      null,
      2
    )}\n`
  );

  // 6. .ocstudio/writing-progress.json（近 14 天真实写作热力与目标进度）
  const daily = {};
  const today = new Date();
  const sampleDailyWords = [1200, 1850, 960, 2140, 1680, 0, 2450, 1920, 1340, 2760, 1580, 2080, 1460, 2240];
  for (let i = 0; i < sampleDailyWords.length; i += 1) {
    const d = new Date(today.getTime() - (sampleDailyWords.length - 1 - i) * 86400_000);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (sampleDailyWords[i] > 0) daily[key] = sampleDailyWords[i];
  }
  writeUtf8(
    `${base}/.ocstudio/writing-progress.json`,
    `${JSON.stringify(
      {
        version: 1,
        books: {
          '纸上港': {
            goalWords: 36000,
            dailyGoalWords: 1500,
            totalWords: 23660,
            daily,
          },
        },
      },
      null,
      2
    )}\n`
  );

  // 7. 国家（2 个国家：澜屿联邦 + 北汐盟港，含地图锚点与关系图坐标）
  writeUtf8(
    `${base}/国家/澜屿联邦.md`,
    `---
title: 澜屿联邦
aliases:
  - 纸上港联邦
description: 由十二座主岛组成的港城联邦，各岛共享海图，却保留各自的记忆制度。
system: 岛议会与港务公所双轨治理；重大灯务决策须公开听证。
geography: 主岛环抱一片会随逆潮改变形状的平静海湾，北堤灯塔扼守出海咽喉。
culture: 居民把未寄出的信折成白鸦，视为允许他人保留秘密的礼貌。
flag: 附件/demo-country-flag.svg
header: 附件/demo-event-dawn.svg
gallery:
  - url: 附件/demo-gallery-dock.svg
    caption: 联邦主岛与浮动船台
tags:
  - 港口群像
  - 可改写
graph_position:
  x: 420
  y: 80
map_position:
  x: 0.36
  y: 0.48
map_id: ${mapName}
---

澜屿联邦不是统一的记忆国家。各岛可以决定自己的档案制度，但不得替其他岛删除历史。

首都 [[港务公所]] 所在的纸上港是熄灯公约最后一次适用的港口，由 [[北堤灯塔]] 与 [[纸上船坞]] 共同维系航运秩序；在海湾东北方向，则与拒绝熄灯的 [[北汐盟港]] 隔海相望。
`
  );

  writeUtf8(
    `${base}/国家/北汐盟港.md`,
    `---
title: 北汐盟港
aliases:
  - 不熄灯的港
description: 位于内海东北方的自由港城联盟，从未签署熄灯公约，以公共记忆馆保存历代航海史。
system: 行业行会联席议事制，记忆馆馆员拥有独立档案封存权。
geography: 群岛地势高峻，天然深水良港无需依赖灯塔改写海象。
culture: 每年雨潮末夜举办灯船纪念祭，公开朗读所有沉船与失踪者的姓名。
flag: 附件/demo-country-beixi.svg
header: 附件/demo-gallery-lighthouse.svg
gallery:
  - url: 附件/demo-gallery-post.svg
    caption: 北汐盟港公共记忆馆外廊
tags:
  - 潮汐谜团
  - 可改写
graph_position:
  x: 880
  y: 80
map_position:
  x: 0.77
  y: 0.28
map_id: ${mapName}
---

北汐盟港是 [[澜屿联邦]] 在镜面锚地另一侧的现实对照：这里从未通过删除记忆换取风平浪静。

[[莫铃]] 在 [[白鸦邮局]] 收到的跨线来信中，反复记录着北汐盟港的潮位与天气，也在 [[双港重逢]] 中把两座城市的命运正式连在了一起。
`
  );

  // 8. 时期（3 个历史纪元）
  const periods = [
    { name: '静默潮期', startTime: '1260-01-01', endTime: '1279-12-31', color: 'var(--oc-accent-5)' },
    { name: '开港年代', startTime: '1280-01-01', endTime: '1293-12-31', color: 'var(--oc-accent-3)' },
    { name: '纸潮纪元', startTime: '1294-01-01', endTime: '1320-12-31', color: 'var(--oc-accent-1)' },
  ];
  for (const p of periods) {
    writeUtf8(
      `${base}/时期/${p.name}.md`,
      `---
title: ${p.name}
startTime: ${yamlStr(p.startTime)}
endTime: ${yamlStr(p.endTime)}
color: ${yamlStr(p.color)}
---
`
    );
  }

  // 9. 世界观分类词条（6 个核心设定词条，含地点地图锚点、词条关系与正文内链）
  const entries = [
    {
      title: '港务公所',
      category: '组织',
      summary: '管理船籍、灯务与潮讯的机构，也是旧公约的执行者。',
      cover: '附件/demo-entry-harbor.svg',
      tags: ['潮汐谜团'],
      relations: [{ name: '北堤灯塔', relation: '管辖' }, { name: '雨潮历', relation: '制定雨潮历' }],
      graphPosition: { x: 160, y: 520 },
      mapPosition: { x: 0.31, y: 0.42 },
      body: `公所大厅的钟永远慢半刻，好让每一艘船都来得及补办手续。这个善意后来成为拖延真相的借口。\n\n测绘房的 [[沈砚]] 与船籍司的 [[秦渺]] 共处于公所体系之中，却因 [[空白船籍]] 走上了截然不同的道路。`,
    },
    {
      title: '潮汐纸',
      category: '器物',
      summary: '受潮后显出被删文字的纸，使用者的某段记忆会成为墨迹。',
      cover: '附件/demo-entry-paper.svg',
      tags: ['潮汐谜团', '可改写'],
      relations: [{ name: '纸上船坞', relation: '造船材料' }, { name: '白鸦邮局', relation: '特殊信纸' }],
      graphPosition: { x: 360, y: 560 },
      body: `潮汐纸不是预言工具，它只显示“曾经被写下又被人否认”的内容。\n\n[[陆葵]] 在 [[纸上船坞]] 改良了纸浆配方，使 [[沈砚]] 书写时能够保留记忆副本而不被单方面吞噬。`,
    },
    {
      title: '北堤灯塔',
      category: '地点',
      summary: '灯光通过吞没一段公共记忆来稳定港城边界。',
      cover: '附件/demo-entry-lighthouse.svg',
      tags: ['主线', '关键转折'],
      relations: [{ name: '港务公所', relation: '隶属' }, { name: '雨潮历', relation: '依逆潮点灯' }],
      graphPosition: { x: 560, y: 520 },
      mapPosition: { x: 0.44, y: 0.31 },
      body: `灯塔有十二级没有编号的台阶，每一级对应一次被抹去的海难。\n\n旧任看守 [[顾潮生]] 曾在 [[灯塔第一次熄灭]] 中揭开旧约真相；在 [[纸上黎明]] 之后，灯室改为由港民轮值讲述记忆的公共交换所。`,
    },
    {
      title: '纸上船坞',
      category: '地点',
      summary: '接纳无船籍者的开放船坞，船体可以随记忆改变形状。',
      cover: '附件/demo-entry-shipyard.svg',
      tags: ['港口群像', '可改写'],
      relations: [{ name: '潮汐纸', relation: '改良纸浆' }, { name: '白鸦邮局', relation: '共用暗渠' }],
      graphPosition: { x: 760, y: 560 },
      mapPosition: { x: 0.33, y: 0.58 },
      body: `船坞不收“建造许可证”，只收一份由两名港民签名的靠岸担保。\n\n[[陆葵]] 在这里建起七座浮台，也正是在此救下了 [[失名的乘客]] 中的无名少年。`,
    },
    {
      title: '雨潮历',
      category: '制度',
      summary: '以潮差而非月份安排港城事务的历法，标出可投递跨线信件的逆潮。',
      cover: '附件/demo-entry-calendar.svg',
      tags: ['潮汐谜团'],
      relations: [{ name: '白鸦邮局', relation: '决定邮路' }, { name: '北堤灯塔', relation: '决定灯期' }],
      graphPosition: { x: 960, y: 520 },
      body: `雨潮历没有星期日，只有“留岸日”。这一天所有官方档案停止改写。\n\n[[莫铃]] 在历书边缘抄录 [[北汐盟港]] 的潮差刻度，成为 [[逆潮之夜]] 前最重要的导航依据。`,
    },
    {
      title: '白鸦邮局',
      category: '组织',
      summary: '接收无法投递之信的小店，也是跨世界线唯一的通信节点。',
      cover: '附件/demo-entry-post.svg',
      tags: ['港口群像', '潮汐谜团'],
      relations: [{ name: '纸上船坞', relation: '共用暗渠' }, { name: '雨潮历', relation: '依照逆潮投递' }],
      graphPosition: { x: 1150, y: 560 },
      mapPosition: { x: 0.63, y: 0.64 },
      body: `邮局二十七格信柜中，最后一格没有门牌，专门放寄件人不敢承认的信。\n\n掌柜 [[莫铃]] 与藏身此处的 [[顾潮生]] 共同守护着从 [[雾中收信]] 开始的全部线索。`,
    },
  ];
  for (const item of entries) {
    const relBlock = item.relations.map((r) => `  - name: ${r.name}\n    relation: ${r.relation}`).join('\n');
    const tagBlock = item.tags.map((t) => `  - ${t}`).join('\n');
    const mapBlock = item.mapPosition
      ? `map_position:\n  x: ${item.mapPosition.x}\n  y: ${item.mapPosition.y}\nmap_id: ${mapName}\n`
      : '';
    writeUtf8(
      `${base}/世界观/${item.title}.md`,
      `---
title: ${item.title}
category: ${item.category}
summary: ${yamlStr(item.summary)}
cover: ${item.cover}
avatar: ${item.cover}
gallery:
  - url: ${item.cover}
    caption: ${yamlStr(`${item.title} · 设定场景`)}
tags:
${tagBlock}
relations:
${relBlock}
graph_position:
  x: ${item.graphPosition.x}
  y: ${item.graphPosition.y}
${mapBlock}---

${item.body}
`
    );
  }

  // 10. 交互世界地图实体（带底图、宽高及国界多边形 + 跨海航线政治标注！）
  const mapAnnotations = [
    {
      id: 'border-lanyu',
      kind: 'border',
      color: '蓝',
      fill: '蓝',
      points: [
        { x: 0.16, y: 0.34 },
        { x: 0.42, y: 0.26 },
        { x: 0.56, y: 0.42 },
        { x: 0.52, y: 0.77 },
        { x: 0.24, y: 0.76 },
        { x: 0.14, y: 0.54 },
      ],
    },
    {
      id: 'border-beixi',
      kind: 'border',
      color: '青',
      fill: '青',
      points: [
        { x: 0.61, y: 0.17 },
        { x: 0.87, y: 0.14 },
        { x: 0.92, y: 0.38 },
        { x: 0.82, y: 0.48 },
        { x: 0.62, y: 0.39 },
      ],
    },
    {
      id: 'road-cross-sea',
      kind: 'road',
      color: '金',
      points: [
        { x: 0.33, y: 0.58 },
        { x: 0.44, y: 0.49 },
        { x: 0.56, y: 0.41 },
        { x: 0.68, y: 0.34 },
        { x: 0.77, y: 0.28 },
      ],
    },
    {
      id: 'road-east-rain',
      kind: 'road',
      color: '红',
      points: [
        { x: 0.31, y: 0.42 },
        { x: 0.46, y: 0.52 },
        { x: 0.63, y: 0.64 },
      ],
    },
  ];
  writeUtf8(
    `${base}/地图/${mapName}.md`,
    `---
title: ${mapName}
category: 地图
summary: 澜屿联邦纸上港主岛、东埠雨市与北汐盟港全海域测绘图（含国界多边形、跨线航道与 10+ 实体锚点）。
map_image: ${mapRelPath}
map_width: 1400
map_height: 920
map_mode: terrain
map_annotations: ${yamlStr(JSON.stringify(mapAnnotations))}
---

本图完整演示小说创作工作台的交互地图联动能力：

- **蓝色区域**为 [[澜屿联邦]] 主岛群范围，**青色区域**为 [[北汐盟港]] 群岛范围；
- **金色折线**标示经由镜面锚地的跨海航道，**红色折线**连接港务公所与东埠雨市；
- 点击画布上的国家、地点与事件图钉，可直接跳转查看对应实体档案；也可切换到标注/锚点模式继续拖摆新的坐标。
`
  );

  // 11. 角色（5 位核心群像，完整关联国家、关系网、相关词条与图库）
  const characters = [
    {
      name: '沈砚',
      aliases: ['小砚', '画岸人'],
      race: '人类',
      element: '纸',
      occupation: '见习测绘师',
      faction: '港务公所·测绘房',
      country: '澜屿联邦',
      height: '171cm',
      birthday: '1272-02-19',
      bio: '能把记忆画成岸线，却唯独画不出母亲失踪那天的海。说话留半句，画图不留空白。',
      lifeStory: '在灯塔巷长大，十二岁进入测绘房。母亲留下的空白船籍把他引向潮下档案库。',
      avatar: '附件/demo-portrait-shen.svg',
      header: '附件/demo-header-shen.svg',
      gallery: [
        { url: '附件/demo-gallery-dock.svg', caption: '沈砚第一次画出会移动的岸线' },
        { url: '附件/demo-gallery-archive.svg', caption: '潮下档案库的背影' },
      ],
      tags: ['港口群像', '主线', '人物弧光'],
      relations: [
        { name: '顾潮生', relation: '师徒' },
        { name: '陆葵', relation: '彼此托付' },
        { name: '秦渺', relation: '从对立到同盟' },
      ],
      relatedNotes: [
        { name: '潮汐纸', relation: '天赋媒介' },
        { name: '港务公所', relation: '供职处所' },
      ],
      graphPosition: { x: 240, y: 260 },
      body: `沈砚的测绘本从不写“大概”。每一扇窗、每一段系缆绳都有编号，只有母亲那一页始终空白。\n\n自 [[雾中收信]] 收到寄往明天的信后，他与 [[顾潮生]]、[[陆葵]] 一步步揭开了 [[北堤灯塔]] 隐藏的旧约。`,
    },
    {
      name: '顾潮生',
      aliases: ['顾船长', '老潮'],
      race: '人类',
      element: '纸',
      occupation: '退役引航员',
      faction: '白鸦邮局',
      country: '澜屿联邦',
      height: '184cm',
      birthday: '1239-09-03',
      bio: '记得所有沉船的名字，却故意忘掉自己曾是港务公所的首席引航员。',
      lifeStory: '三十年前主持第一次熄灯，救下整港人，也把自己的名字从公开档案里划去。',
      avatar: '附件/demo-portrait-gu.svg',
      header: '附件/demo-header-gu.svg',
      gallery: [
        { url: '附件/demo-gallery-lighthouse.svg', caption: '顾潮生守着熄灭的灯塔' },
        { url: '附件/demo-gallery-post.svg', caption: '白鸦邮局的旧船长' },
      ],
      tags: ['港口群像', '潮汐谜团'],
      relations: [
        { name: '沈砚', relation: '师徒' },
        { name: '莫铃', relation: '旧友' },
        { name: '秦渺', relation: '旧部' },
      ],
      relatedNotes: [
        { name: '北堤灯塔', relation: '旧任看守' },
        { name: '白鸦邮局', relation: '藏身之所' },
      ],
      graphPosition: { x: 470, y: 260 },
      body: `顾潮生把航线写在烟盒背面，写完就烧。他说真正的引航员不该让一张图替活人做决定。\n\n在 [[潮下档案库]] 中，[[沈砚]] 与 [[秦渺]] 终于见到了他当年亲笔签下的删改令。`,
    },
    {
      name: '陆葵',
      aliases: ['葵姐'],
      race: '人类',
      element: '纸',
      occupation: '修船匠',
      faction: '纸上船坞',
      country: '澜屿联邦',
      height: '176cm',
      birthday: '1267-06-11',
      bio: '专治“不可能修好”：漏水的船、褪色的名字、以及不肯求助的人。',
      lifeStory: '出身东埠木工家庭，在船难后改建纸上船坞，让没有船籍的人也能出海。',
      avatar: '附件/demo-portrait-lu.svg',
      header: '附件/demo-header-lu.svg',
      gallery: [
        { url: '附件/demo-gallery-dock.svg', caption: '陆葵的浮动船台' },
        { url: '附件/demo-gallery-rain.svg', caption: '雨市里的纸伞铺' },
      ],
      tags: ['港口群像', '人物弧光'],
      relations: [
        { name: '沈砚', relation: '彼此托付' },
        { name: '莫铃', relation: '义姐妹' },
        { name: '顾潮生', relation: '修船债主' },
      ],
      relatedNotes: [
        { name: '纸上船坞', relation: '经营者' },
        { name: '潮汐纸', relation: '改良者' },
      ],
      graphPosition: { x: 700, y: 260 },
      body: `陆葵不认“报废”两个字。她把碎船板拆开，纹理朝向一改，就能成为另一艘船的肋骨。\n\n在 [[纸上船坞]] 救下小满的那一夜，她用 [[潮汐纸]] 替无名者留下了第一份靠岸担保。`,
    },
    {
      name: '秦渺',
      aliases: ['秦关员'],
      race: '人类',
      element: '纸',
      occupation: '船籍审查官',
      faction: '港务公所·船籍司',
      country: '澜屿联邦',
      height: '168cm',
      birthday: '1261-12-28',
      bio: '相信秩序是一座不漏水的堤坝，直到发现堤坝由被删去的名字砌成。',
      lifeStory: '凭出色记忆力进入船籍司，是熄灯公约最坚决的执行者，也是第一位公开反对它的人。',
      avatar: '附件/demo-portrait-qin.svg',
      header: '附件/demo-header-qin.svg',
      gallery: [
        { url: '附件/demo-gallery-archive.svg', caption: '秦渺核对双重船籍' },
        { url: '附件/demo-gallery-rain.svg', caption: '雨市竞价的监察人' },
      ],
      tags: ['关键转折', '人物弧光'],
      relations: [
        { name: '沈砚', relation: '从对立到同盟' },
        { name: '顾潮生', relation: '旧上司' },
        { name: '莫铃', relation: '秘密线人' },
      ],
      relatedNotes: [
        { name: '港务公所', relation: '供职机构' },
        { name: '雨潮历', relation: '公约维护者' },
      ],
      graphPosition: { x: 930, y: 260 },
      body: `秦渺能背出每一艘合法船只的吃水线，却从未问过没有船籍的人怎样靠岸。\n\n在 [[熄灯公约]] 公开听证会上，她把自己的蓝鲸铜印放在长桌正中，成为改写旧约的关键推手。`,
    },
    {
      name: '莫铃',
      aliases: ['铃铛', '白鸦掌柜'],
      race: '潮灵',
      element: '潮',
      occupation: '邮差与情报商',
      faction: '白鸦邮局',
      country: '北汐盟港',
      height: '159cm',
      birthday: '1270-04-01',
      bio: '经营无人认领的信，也从邮票背面读出另一座港的天气。',
      lifeStory: '随一场逆潮由北汐盟港来到纸上港，能在平行世界线之间投递一封且仅一封信。',
      avatar: '附件/demo-portrait-mo.svg',
      header: '附件/demo-header-mo.svg',
      gallery: [
        { url: '附件/demo-gallery-post.svg', caption: '莫铃与白鸦分拣台' },
        { url: '附件/demo-gallery-lighthouse.svg', caption: '等待逆潮的邮差' },
      ],
      tags: ['潮汐谜团', '可改写'],
      relations: [
        { name: '陆葵', relation: '义姐妹' },
        { name: '顾潮生', relation: '旧友' },
        { name: '秦渺', relation: '秘密线人' },
      ],
      relatedNotes: [
        { name: '白鸦邮局', relation: '掌柜' },
        { name: '雨潮历', relation: '逆潮观察者' },
      ],
      graphPosition: { x: 1160, y: 260 },
      body: `莫铃的店里没有“查无此人”，只有“尚未寄到”。来自 [[北汐盟港]] 的她把无法投递的信按潮汐分类，而不是按年份。\n\n直到 [[逆潮之夜]]，她才终于拆开一直留给自己的那封信。`,
    },
  ];
  for (const c of characters) {
    const aliasBlock = c.aliases.map((a) => `  - ${a}`).join('\n');
    const galleryBlock = c.gallery.map((g) => `  - url: ${g.url}\n    caption: ${yamlStr(g.caption)}`).join('\n');
    const tagBlock = c.tags.map((t) => `  - ${t}`).join('\n');
    const relBlock = c.relations.map((r) => `  - name: ${r.name}\n    relation: ${r.relation}`).join('\n');
    const noteBlock = c.relatedNotes.map((r) => `  - name: ${r.name}\n    relation: ${r.relation}`).join('\n');
    writeUtf8(
      `${base}/角色/${c.name}.md`,
      `---
title: ${c.name}
aliases:
${aliasBlock}
race: ${c.race}
element: ${c.element}
occupation: ${c.occupation}
faction: ${c.faction}
country: ${c.country}
height: ${c.height}
birthday: ${yamlStr(c.birthday)}
bio: ${yamlStr(c.bio)}
lifeStory: ${yamlStr(c.lifeStory)}
isMajor: true
avatar: ${c.avatar}
header: ${c.header}
gallery:
${galleryBlock}
avatars:
  - url: ${c.avatar}
    type: portrait
  - url: ${c.header}
    type: fullbody
relations:
${relBlock}
related_notes:
${noteBlock}
tags:
${tagBlock}
graph_position:
  x: ${c.graphPosition.x}
  y: ${c.graphPosition.y}
---

${c.body}
`
    );
  }

  // 12. 事件（11 个核心剧情事件，含世界线、参与者、国家、因果连线、叙事张力与地图锚点）
  const events = [
    {
      title: '雾中收信', time: '1294-03-12', location: '白鸦邮局',
      summary: '沈砚收到母亲十二年前写下、地址却是明天的信。',
      characters: ['沈砚', '莫铃'], countries: ['澜屿联邦'], worldlines: ['main'],
      relations: [{ name: '空白船籍', relation: '信纸引出船籍' }],
      tags: ['主线', '潮汐谜团'], isMajor: true, header: '附件/demo-event-fog.svg',
      narrative: { act: 1, chapter: '序章·寄往明天的信', beat: '激励事件', order: 1, tension: 24, emotion: 12 },
      mapPosition: { x: 0.61, y: 0.61 },
      body: '雾把码头缩成一间屋子，信却从屋子外寄来。[[莫铃]] 在 [[白鸦邮局]] 认出了那种邮戳：只有尚未发生的天气才会留下。',
    },
    {
      title: '空白船籍', time: '1294-03-13', endTime: '1294-03-14', location: '港务公所',
      summary: '一艘没有名字的船靠岸，所有登记笔同时写不出字。',
      characters: ['沈砚', '秦渺'], countries: ['澜屿联邦'], worldlines: ['main', 'paper-parallel'],
      relations: [{ name: '灯塔第一次熄灭', relation: '触发灯灭' }, { name: '雨市竞价', relation: '船籍流入雨市' }],
      tags: ['主线', '关键转折'], isMajor: true, header: '附件/demo-event-fog.svg',
      narrative: { act: 1, chapter: '第一章·没有名字的船', beat: '进入未知', order: 2, tension: 38, emotion: -8 },
      body: '空白船籍每天多出一页，记载一个尚未被港城遗忘的人。[[秦渺]] 下令封档，[[沈砚]] 却偷偷在 [[港务公所]] 留下了拓片。',
    },
    {
      title: '灯塔第一次熄灭', time: '1294-04-02', location: '北堤灯塔',
      summary: '灯塔熄灭七分钟，港内所有影子脱离主人。',
      characters: ['沈砚', '顾潮生'], countries: ['澜屿联邦'], worldlines: ['main'],
      relations: [{ name: '潮下档案库', relation: '影子指向地下' }],
      tags: ['关键转折', '潮汐谜团'], isMajor: true, header: '附件/demo-event-storm.svg',
      narrative: { act: 1, chapter: '第二章·七分钟黑夜', beat: '第一次代价', order: 3, tension: 55, emotion: -30 },
      mapPosition: { x: 0.47, y: 0.34 },
      body: '灯灭之后，船只仍然安全，因为海底伸出许多纸做的手托住它们。[[顾潮生]] 承认，这不是 [[北堤灯塔]] 第一次熄灭。',
    },
    {
      title: '雨市竞价', time: '1294-04-18', location: '东埠雨市',
      summary: '买家不用钱币，而用一段愿意交出的记忆竞标。',
      characters: ['陆葵', '莫铃', '秦渺'], countries: ['澜屿联邦'], worldlines: ['main'],
      relations: [{ name: '失名的乘客', relation: '拍下乘客名单' }],
      tags: ['港口群像'], isMajor: false, header: '附件/demo-event-fog.svg',
      narrative: { act: 1, chapter: '第三章·记忆的价钱', beat: '盟友集结', order: 4, tension: 48, emotion: 20 },
      mapPosition: { x: 0.65, y: 0.69 },
      body: '[[陆葵]] 用一次失败换回半张船图，[[莫铃]] 则用一封死信换来买家名单；[[秦渺]] 第一次直面合法交易背后的冷酷。',
    },
    {
      title: '失名的乘客', time: '1294-05-06', location: '纸上船坞',
      summary: '众人救下一名从空白船走下来的孩子，他只能回答“还没轮到我”。',
      characters: ['沈砚', '陆葵', '秦渺'], countries: ['澜屿联邦'], worldlines: ['main', 'paper-good', 'paper-bad'],
      relations: [{ name: '潮下档案库', relation: '寻找原名' }, { name: '双港重逢', relation: '平行港的分岔' }],
      tags: ['主线', '人物弧光'], isMajor: true, header: '附件/demo-event-dawn.svg',
      narrative: { act: 2, chapter: '第四章·还没轮到我', beat: '中点抉择', order: 5, tension: 63, emotion: -22 },
      body: '[[陆葵]] 在 [[纸上船坞]] 给孩子取名小满，名字让他拥有了影子，也成为向好线与崩坏线的关键分岔点。',
    },
    {
      title: '潮下档案库', time: '1294-06-21', endTime: '1294-06-22', location: '港底负三层',
      summary: '退潮露出地下书库，沈砚找到整座城市被改写的底稿。',
      characters: ['沈砚', '顾潮生', '秦渺'], countries: ['澜屿联邦'], worldlines: ['main', 'paper-bad'],
      relations: [{ name: '熄灯公约', relation: '发现熄灯公约' }],
      tags: ['潮汐谜团', '关键转折'], isMajor: true, header: '附件/demo-event-storm.svg',
      narrative: { act: 2, chapter: '第五章·潮下书库', beat: '真相揭露', order: 6, tension: 76, emotion: -48 },
      mapPosition: { x: 0.39, y: 0.52 },
      body: '每座书架都是一条被放弃的街道。[[顾潮生]] 的名字在第一页，职务是“删改执行人”。',
    },
    {
      title: '双港重逢', time: '1294-07-09', location: '镜面锚地',
      summary: '平行港与北汐盟港的来客抵达，带来从未实行熄灯公约的对照真相。',
      characters: ['莫铃', '陆葵', '沈砚'], countries: ['澜屿联邦', '北汐盟港'], worldlines: ['main', 'paper-parallel'],
      relations: [{ name: '纸鲸跃港', relation: '唤醒纸鲸' }],
      tags: ['港口群像', '可改写'], isMajor: false, header: '附件/demo-event-dawn.svg',
      narrative: { act: 2, chapter: '第六章·另一个没有熄灯的港', beat: '对照世界', order: 7, tension: 58, emotion: 42 },
      mapPosition: { x: 0.56, y: 0.41 },
      body: '来自 [[北汐盟港]] 的船队在镜面锚地与众人会合，证明痛苦与遗忘并不是维持秩序的唯一燃料。',
    },
    {
      title: '纸鲸跃港', time: '1294-08-15', location: '中央水道',
      summary: '由废弃信纸组成的巨鲸跃出水面，把失落名字撒满全城。',
      characters: ['沈砚', '陆葵', '莫铃'], countries: ['澜屿联邦'], worldlines: ['main', 'paper-good'],
      relations: [{ name: '熄灯公约', relation: '迫使公所谈判' }],
      tags: ['主线', '关键转折'], isMajor: true, header: '附件/demo-event-dawn.svg',
      narrative: { act: 2, chapter: '第七章·满城都是名字', beat: '反攻开始', order: 8, tension: 82, emotion: 65 },
      mapPosition: { x: 0.43, y: 0.56 },
      body: '纸鲸没有撞坏任何屋顶，只把未投递的 [[潮汐纸]] 信笺贴在每一扇门上，逼迫 [[港务公所]] 公开议程。',
    },
    {
      title: '熄灯公约', time: '1294-09-03', location: '港务公所大厅',
      summary: '秦渺公开旧约，港民投票决定灯塔是否继续吞噬记忆。',
      characters: ['秦渺', '顾潮生', '沈砚'], countries: ['澜屿联邦'], worldlines: ['main', 'paper-bad'],
      relations: [{ name: '逆潮之夜', relation: '引发最后的逆潮' }],
      tags: ['主线', '关键转折'], isMajor: true, header: '附件/demo-event-storm.svg',
      narrative: { act: 3, chapter: '第八章·把灯交给谁', beat: '公开对峙', order: 9, tension: 88, emotion: -12 },
      body: '[[秦渺]] 把蓝鲸铜印放在长桌正中，意味着每一次表决都能追溯到她自己。',
    },
    {
      title: '逆潮之夜', time: '1294-10-27', endTime: '1294-10-28', location: '北堤外海',
      summary: '海水向昨日退去，众人只有一夜决定保留哪一种港城。',
      characters: ['沈砚', '顾潮生', '陆葵', '秦渺', '莫铃'], countries: ['澜屿联邦', '北汐盟港'], worldlines: ['main', 'paper-reverse', 'paper-bad'],
      relations: [{ name: '纸上黎明', relation: '汇入最终选择' }],
      tags: ['主线', '潮汐谜团'], isMajor: true, header: '附件/demo-event-storm.svg',
      narrative: { act: 3, chapter: '终章·纸上黎明', beat: '高潮', order: 10, tension: 100, emotion: -60 },
      body: '[[莫铃]] 终于拆开写给自己的信，[[顾潮生]] 走向 [[北堤灯塔]]，而 [[沈砚]] 铺开空白船籍让每个人亲手写下去留。',
    },
    {
      title: '纸上黎明', time: '1294-11-01', location: '全线·北堤灯塔',
      summary: '灯塔改为记忆交换所，向好线汇回主线，新船籍写下第一行。',
      characters: ['沈砚', '顾潮生', '陆葵', '秦渺', '莫铃'], countries: ['澜屿联邦', '北汐盟港'], worldlines: ['main', 'paper-good', 'paper-parallel', 'paper-reverse'],
      relations: [],
      tags: ['主线', '人物弧光', '可改写'], isMajor: true, header: '附件/demo-event-dawn.svg',
      narrative: { act: 3, chapter: '终章·纸上黎明', beat: '收束与新平衡', order: 11, tension: 36, emotion: 82 },
      body: '灯没有再亮成一束命令，而变成许多扇窗里不同的光；[[澜屿联邦]] 与 [[北汐盟港]] 正式恢复直航。',
    },
  ];
  for (const e of events) {
    const charBlock = e.characters.map((c) => `  - ${c}`).join('\n');
    const countryBlock = e.countries.map((c) => `  - ${c}`).join('\n');
    const wlBlock = e.worldlines.map((w) => `  - ${w}`).join('\n');
    const tagBlock = e.tags.map((t) => `  - ${t}`).join('\n');
    const relBlock = e.relations.length
      ? `relations:\n${e.relations.map((r) => `  - name: ${r.name}\n    relation: ${r.relation}`).join('\n')}\n`
      : '';
    const mapBlock = e.mapPosition
      ? `map_position:\n  x: ${e.mapPosition.x}\n  y: ${e.mapPosition.y}\nmap_id: ${mapName}\n`
      : '';
    const endBlock = e.endTime ? `endTime: ${yamlStr(e.endTime)}\n` : '';
    writeUtf8(
      `${base}/事件/${e.title}.md`,
      `---
title: ${e.title}
time: ${yamlStr(e.time)}
${endBlock}location: ${e.location}
summary: ${yamlStr(e.summary)}
isMajor: ${e.isMajor}
characters:
${charBlock}
countries:
${countryBlock}
worldlines:
${wlBlock}
header: ${e.header}
images:
  - url: ${e.header}
    caption: ${yamlStr(`${e.title} · 场景图`)}
${relBlock}tags:
${tagBlock}
narrative:
  act: ${e.narrative.act}
  chapter: ${yamlStr(e.narrative.chapter)}
  beat: ${yamlStr(e.narrative.beat)}
  order: ${e.narrative.order}
  tension: ${e.narrative.tension}
  emotion: ${e.narrative.emotion}
${mapBlock}---

${e.body}
`
    );
  }

  // 13. 长篇小说（1 书 + 3 卷 + 10 章，全部带显式 `linked_events` 与正文 `[[内链]]`）
  writeUtf8(
    `${base}/小说/纸上港.md`,
    `---
title: 纸上港
category: 小说
order: 1
novel_author: 纸上港示例工坊
novel_synopsis: 一座靠删去记忆维持航线的港城，一群把名字重新写回纸上的人。十章完整短篇，覆盖卷章大纲、章节关联事件、正文双向引用与写作进度统计。
novel_target_words: 36000
novel_notes: 建议点击任意章节顶部的「关联事件」胶囊直达时间线事件详情，或进入左侧「地图 / 关系图 / 引用中心 / 画布」体验完整联动。
novel_cover: 附件/demo-event-dawn.svg
---

《纸上港》是一部关于记忆、公共规则与互相修改的港城群像小说。本示例将全软件 13 大核心功能与真实创作流程完整串联起来：你可以从任何一章继续续写、修改章节大纲或绑定新的时间线事件。
`
  );

  const volumes = [
    { title: '序卷·未寄出的地址', order: 1, summary: '一封越过年月的信，让沈砚重新看向空白。' },
    { title: '第一卷·潮水记得', order: 2, summary: '第一章至第四章：船籍、灯塔与记忆交易。' },
    { title: '第二卷·把名字写回来', order: 3, summary: '第五章至第八章与终章：真相、公共选择和另一种黎明。' },
  ];
  for (const v of volumes) {
    writeUtf8(
      `${base}/小说/${v.title}.md`,
      `---
title: ${v.title}
category: 小说
parent: 纸上港
order: ${v.order}
---

${v.summary}
`
    );
  }

  const chapters = [
    {
      title: '序章·寄往明天的信', parent: '序卷·未寄出的地址', order: 1,
      linkedEvents: ['雾中收信'],
      outline: '沈砚在白鸦邮局收到母亲十二年前寄出的信，邮戳日期竟是明天，由此开启全书主线。',
      body: `晨雾漫过栈桥时，[[沈砚]] 正在校对第三号系缆柱的刻度。[[莫铃]] 从 [[白鸦邮局]] 的风铃下探出半个身子，递来一封边角微潮的 [[潮汐纸]] 信封。\n\n“查无此人，尚未寄到——但这一封地址写着你的名字，邮戳盖的是明天。”\n\n> 演练提示：点击本章节顶部的「关联事件 · 雾中收信」可直接跳转到时间线事件详情页；点击正文中的彩色胶囊可直达对应角色或世界观设定。`,
    },
    {
      title: '第一章·没有名字的船', parent: '第一卷·潮水记得', order: 1,
      linkedEvents: ['空白船籍'],
      outline: '无名船靠岸引发船籍登记失灵，秦渺封档、沈砚偷留拓片。',
      body: `潮水退到第三根石桩时，一艘没有旗帜的木船安静地停在 [[港务公所]] 码头前。[[秦渺]] 提笔登记，墨水却在纸面瞬间化作水雾。\n\n[[沈砚]] 趁着换墨的空当，将那页不断浮现新名字的 [[空白船籍]] 临摹在了随身测绘本的背面。`,
    },
    {
      title: '第二章·七分钟黑夜', parent: '第一卷·潮水记得', order: 2,
      linkedEvents: ['灯塔第一次熄灭'],
      outline: '北堤灯塔熄灭七分钟，顾潮生道出灯塔吞噬记忆维持航线的隐秘。',
      body: `钟楼敲过九下，[[北堤灯塔]] 毫无征兆地暗了下去。全港的影子沿着石阶朝海岸滑去，直到 [[顾潮生]] 提着一盏防风煤油灯拦在 [[沈砚]] 身前。\n\n“别回头看影子，”老引航员压低声音，“那是港城欠下却不敢认领的旧账。”`,
    },
    {
      title: '第三章·记忆的价钱', parent: '第一卷·潮水记得', order: 3,
      linkedEvents: ['雨市竞价'],
      outline: '陆葵、莫铃与秦渺在东埠雨市交锋，揭开记忆交易链条。',
      body: `东埠雨市开市时从不亮灯，只听雨滴落在油纸伞上的节拍报价。[[陆葵]] 用自己第一次造船失败的记忆换来半张旧航图，[[莫铃]] 递出无主信件换下买家名录，而站在暗廊里的 [[秦渺]] 第一次对自己维护的秩序产生了动摇。`,
    },
    {
      title: '第四章·还没轮到我', parent: '第一卷·潮水记得', order: 4,
      linkedEvents: ['失名的乘客'],
      outline: '纸上船坞救下无名少年小满，故事在此分岔出向好与崩坏两条世界线。',
      body: `七座浮台同时亮起桐油灯，[[陆葵]] 把浑身湿透的孩子拉上 [[纸上船坞]] 甲板。他记不清自己从哪座岛来，只重复着“还没轮到我”。\n\n[[沈砚]] 在新纸上写下“小满”两个字，[[秦渺]] 站在门外沉默良久，终于没有盖下封存章。`,
    },
    {
      title: '第五章·潮下书库', parent: '第二卷·把名字写回来', order: 1,
      linkedEvents: ['潮下档案库'],
      outline: '大退潮露出港底负三层地下档案库，众人发现十二年前海难底稿。',
      body: `退潮露出石阶尽头的铜门，整座 [[潮下档案库]] 像一座沉没的城。每一排书架都标着一条已被遗忘的街道名，而在最前排的封存卷宗上，赫然签着 [[顾潮生]] 三十年前的职务印记。`,
    },
    {
      title: '第六章·另一个没有熄灯的港', parent: '第二卷·把名字写回来', order: 2,
      linkedEvents: ['双港重逢'],
      outline: '镜面锚地迎来北汐盟港船队，展现拒绝遗忘的另一种可能。',
      body: `逆潮前夜的镜面锚地平静如玻璃，挂着 [[北汐盟港]] 旗帜的快船穿雾而来。[[莫铃]] 展开来自另一座港城的《公共记忆馆年报》，向 [[陆葵]] 与 [[沈砚]] 证明：记住海难的人，同样能够驶出风浪。`,
    },
    {
      title: '第七章·满城都是名字', parent: '第二卷·把名字写回来', order: 3,
      linkedEvents: ['纸鲸跃港'],
      outline: '废弃信纸汇聚成纸鲸跃过中央水道，把被删名字送回每户门前。',
      body: `[[白鸦邮局]] 二十七格信柜同时弹开，数以万计的 [[潮汐纸]] 飞入中央水道，化作百米纸鲸跃出浪尖。它没有撞塌任何屋檐，只把每一份曾被抹去的姓名轻轻贴在了港民门扉上。`,
    },
    {
      title: '第八章·把灯交给谁', parent: '第二卷·把名字写回来', order: 4,
      linkedEvents: ['熄灯公约'],
      outline: '港务公所大厅召开公开听证，秦渺亮出铜印推动表决。',
      body: `[[港务公所]] 大厅第一次在留岸日彻夜通明。[[秦渺]] 当众宣读旧约全文，将蓝鲸铜印推向长桌中央，邀请所有 [[澜屿联邦]] 港民用公开签名决定灯塔未来的去向。`,
    },
    {
      title: '终章·纸上黎明', parent: '第二卷·把名字写回来', order: 5,
      linkedEvents: ['逆潮之夜', '纸上黎明'],
      outline: '逆潮之夜众人共同守望，灯塔转为记忆交换所，双港重启直航。',
      body: `海水退向昨日又在拂晓前缓缓归岸。[[莫铃]] 拆开留给自己的信，[[顾潮生]] 交出灯室钥匙，[[沈砚]]、[[陆葵]] 与 [[秦渺]] 在新船籍首页一起写下第一行公约——从今往后，无人可以替他人选择遗忘。\n\n晨光掠过 [[北堤灯塔]]，通往 [[北汐盟港]] 的第一班白帆正缓缓离港。`,
    },
  ];
  for (const ch of chapters) {
    const evBlock = ch.linkedEvents.map((e) => `  - ${e}`).join('\n');
    writeUtf8(
      `${base}/小说/${ch.title}.md`,
      `---
title: ${ch.title}
category: 小说
parent: ${ch.parent}
order: ${ch.order}
chapter_outline: ${yamlStr(ch.outline)}
linked_events:
${evBlock}
---

${ch.body}
`
    );
  }

  // 14. .ocstudio/canvases.json（双自由构思画布，按实体名称便携引用，加载时自动映射到当前会话 ID）
  const portableBoards = {
    version: 1,
    boards: [
      {
        id: 'board-paper-main',
        name: '纸上港·故事总图',
        updatedAt: now,
        nodes: [
          {
            id: 'note-guide',
            kind: 'note',
            x: 60,
            y: 40,
            width: 300,
            height: 170,
            title: '自由画布联动说明',
            body: '本画布随示例 Vault 一起落盘（.ocstudio/canvases.json）。双击下方角色、事件或国家卡片即可直达详情页；自由拖拽排版也会自动随库保存。',
            accent: 'amber',
          },
          { id: 'card-shen', kind: 'entity', entityType: 'character', entityTitle: '沈砚', x: 60, y: 250, width: 220, height: 130 },
          { id: 'card-gu', kind: 'entity', entityType: 'character', entityTitle: '顾潮生', x: 330, y: 250, width: 220, height: 130 },
          { id: 'card-qin', kind: 'entity', entityType: 'character', entityTitle: '秦渺', x: 600, y: 250, width: 220, height: 130 },
          { id: 'card-lanyu', kind: 'entity', entityType: 'country', entityTitle: '澜屿联邦', x: 410, y: 40, width: 230, height: 140 },
          { id: 'card-beixi', kind: 'entity', entityType: 'country', entityTitle: '北汐盟港', x: 690, y: 40, width: 230, height: 140 },
          { id: 'card-ev-letter', kind: 'entity', entityType: 'event', entityTitle: '雾中收信', x: 60, y: 440, width: 240, height: 120 },
          { id: 'card-ev-passenger', kind: 'entity', entityType: 'event', entityTitle: '失名的乘客', x: 350, y: 440, width: 240, height: 120 },
          { id: 'card-ev-dawn', kind: 'entity', entityType: 'event', entityTitle: '纸上黎明', x: 640, y: 440, width: 240, height: 120 },
        ],
        edges: [
          { id: 'e-1', source: 'card-shen', target: 'card-gu', label: '师徒' },
          { id: 'e-2', source: 'card-shen', target: 'card-qin', label: '从对立到同盟' },
          { id: 'e-3', source: 'card-ev-letter', target: 'card-ev-passenger', label: '中点分岔' },
          { id: 'e-4', source: 'card-ev-passenger', target: 'card-ev-dawn', label: '终局汇合' },
          { id: 'e-5', source: 'card-lanyu', target: 'card-beixi', label: '双港对照' },
        ],
      },
      {
        id: 'board-paper-rewrite',
        name: '纸上港·改写工作台',
        updatedAt: now - 1000,
        nodes: [
          {
            id: 'note-rewrite-1',
            kind: 'note',
            x: 80,
            y: 60,
            width: 340,
            height: 180,
            title: '分支改写实验区',
            body: '试着把「第四章·还没轮到我」或「第八章·把灯交给谁」拖到画布旁，记录你设想的新支线结局，再配合时间线的多世界线对比张力曲线。',
            accent: 'teal',
          },
          { id: 'card-lu', kind: 'entity', entityType: 'character', entityTitle: '陆葵', x: 480, y: 60, width: 220, height: 130 },
          { id: 'card-mo', kind: 'entity', entityType: 'character', entityTitle: '莫铃', x: 480, y: 230, width: 220, height: 130 },
          { id: 'card-lighthouse', kind: 'entity', entityType: 'world', entityTitle: '北堤灯塔', x: 100, y: 280, width: 240, height: 125 },
        ],
        edges: [
          { id: 'e-r1', source: 'card-lu', target: 'card-mo', label: '义姐妹 / 暗渠互通' },
          { id: 'e-r2', source: 'note-rewrite-1', target: 'card-lighthouse', label: '核心意象' },
        ],
      },
    ],
  };
  writeUtf8(`${base}/.ocstudio/canvases.json`, `${JSON.stringify(portableBoards, null, 2)}\n`);
}

/* ============================================================================
 * 4. 游戏构建全功能示例（examples/游戏构建-全功能示例/）
 * ========================================================================== */
function buildGameBattleLoopSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="320" viewBox="0 0 840 320">
  <rect width="840" height="320" rx="14" fill="#0f172a"/>
  <text x="36" y="48" fill="#f8fafc" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="20" font-weight="700">核心战斗循环 · 战术暂停与指令队列</text>
  <g transform="translate(36, 92)">
    <rect width="160" height="140" rx="12" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
    <text x="20" y="42" fill="#7dd3fc" font-family="Microsoft YaHei, sans-serif" font-size="15" font-weight="700">1. 战术暂停</text>
    <text x="20" y="74" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">冻结位移与冷却</text>
    <text x="20" y="98" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">保留指令入队</text>
  </g>
  <g transform="translate(238, 92)">
    <rect width="160" height="140" rx="12" fill="#1e293b" stroke="#a78bfa" stroke-width="2"/>
    <text x="20" y="42" fill="#c4b5fd" font-family="Microsoft YaHei, sans-serif" font-size="15" font-weight="700">2. 状态机校验</text>
    <text x="20" y="74" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">7 态显式流转</text>
    <text x="20" y="98" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">禁止隐式跳转</text>
  </g>
  <g transform="translate(440, 92)">
    <rect width="160" height="140" rx="12" fill="#1e293b" stroke="#34d399" stroke-width="2"/>
    <text x="20" y="42" fill="#6ee7b7" font-family="Microsoft YaHei, sans-serif" font-size="15" font-weight="700">3. 仇恨与伤害</text>
    <text x="20" y="74" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">确定性平局规则</text>
    <text x="20" y="98" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">护甲后置乘法序</text>
  </g>
  <g transform="translate(642, 92)">
    <rect width="160" height="140" rx="12" fill="#1e293b" stroke="#f59e0b" stroke-width="2"/>
    <text x="20" y="42" fill="#fcd34d" font-family="Microsoft YaHei, sans-serif" font-size="15" font-weight="700">4. 外部数值表</text>
    <text x="20" y="74" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">CSV 双向同步</text>
    <text x="20" y="98" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">策划零手抄误差</text>
  </g>
  <path d="M196 162 H238 M398 162 H440 M600 162 H642" stroke="#94a3b8" stroke-width="2.5" marker-end="url(#arrow)"/>
  <text x="36" y="282" fill="#94a3b8" font-family="Microsoft YaHei, sans-serif" font-size="12">本图作为「图片块」嵌入节点 FLOW-01，展示游戏构建对本地 assets/ 资源的原生渲染与归档能力。</text>
</svg>
`;
}

function buildGameExamples() {
  const base = '游戏构建-全功能示例';
  const nowIso = '2026-12-24T00:00:00.000Z';

  writeUtf8(`${base}/assets/battle-loop.svg`, buildGameBattleLoopSvg());
  writeUtf8(
    `${base}/tables/unit_stats.csv`,
    `unit_id,name,role,hp,atk,armor,move_speed
U01,王庭盾卫,前排承伤,860,52,48,2.6
U02,星语弓手,远程输出,420,98,14,3.4
U03,潮汐祭司,团队治疗,490,46,18,3.0
U04,深渊骑士,精英首领,2400,136,42,2.9
`
  );

  const projectJson = {
    version: '3.0',
    name: '全功能示例：星穹战术系统（可自由编辑/重置）',
    updatedAt: nowIso,
    activeCanvasId: 'c_combat',
    canvases: [
      {
        id: 'c_combat',
        name: '01_战斗系统与核心红线',
        nodes: [
          {
            id: 'grp_core',
            type: 'groupNode',
            position: { x: 24, y: 12 },
            style: { width: 1020, height: 690 },
            data: {
              shortId: 'GRP-01',
              title: '核心战斗循环与规则红线（分组框示例）',
              category: 'flow',
              status: 'finalized',
              blocks: [],
              ports: [],
              isGroup: true,
              groupColor: '#6366f1',
              updatedAt: nowIso,
              locked: false,
            },
          },
          {
            id: 'n_flow_battle',
            type: 'gameNode',
            parentId: 'grp_core',
            position: { x: 32, y: 62 },
            data: {
              shortId: 'FLOW-01',
              title: '战斗主循环与战术暂停',
              category: 'flow',
              status: 'done',
              blocks: [
                {
                  id: 'b_guide',
                  kind: 'markdown',
                  title: '全功能体验导览',
                  content:
                    '- **跨画布引用**：点击 @DATA-01 可一键跳转至「02_核心数值表与外部同步」画布\n- **跨画布传送门**：点击右侧 @PORTAL-01 代理传送门卡片也可直达数值画布\n- **宽屏总表**：点击顶栏「总表」在统一视图编辑全项目数值表\n- **自由调宽侧栏**：拖动左侧「画布目录」边缘自由调宽（双击复位）\n- **图片块与嵌套表**：下方已演示本地矢量图与指令优先级表格',
                },
                {
                  id: 'b_img',
                  kind: 'image',
                  filename: 'battle-loop.svg',
                  src: 'assets/battle-loop.svg',
                  assetPath: 'assets/battle-loop.svg',
                  description: '战斗循环流程图（随包本地矢量图：演示项目内图片块归档与渲染）',
                  collapsed: false,
                  previewSize: 'md',
                },
                {
                  id: 'b_queue',
                  kind: 'table',
                  title: '指令优先级队列 (6 指令)',
                  columns: ['指令', '优先级', '语义'],
                  columnTypes: ['text', 'number', 'text'],
                  rows: [
                    ['RETREAT', '60', '撤到指定位置（最高）'],
                    ['FOCUS', '50', '集火目标 / 治疗队友'],
                    ['SKILL', '40', '施放白名单技能'],
                    ['ATTACK', '30', '攻击目标敌人'],
                    ['HOLD', '20', '原地驻守'],
                    ['MOVE', '10', '普通移动'],
                  ],
                },
              ],
              ports: [{ id: 'p_pause', side: 'out', label: '状态流转' }],
              updatedAt: nowIso,
              locked: false,
            },
          },
          {
            id: 'n_mech_dmg',
            type: 'gameNode',
            parentId: 'grp_core',
            position: { x: 520, y: 68 },
            data: {
              shortId: 'MECH-01',
              title: '伤害公式与确定性仇恨',
              category: 'mechanic',
              status: 'finalized',
              blocks: [
                {
                  id: 'b_dmg',
                  kind: 'markdown',
                  title: '严格乘法序与外部表引用',
                  content:
                    '`final = base × skill_mult × terrain_mod × crit_mod`\n`mitigated = final × 100 / (100 + max(0, armor))`\n\n基础属性真源见 @DATA-01（已双向绑定 `tables/unit_stats.csv`），技能倍率表见 @DATA-02。',
                },
              ],
              ports: [],
              updatedAt: nowIso,
              locked: false,
            },
          },
          {
            id: 'n_rule_ai',
            type: 'gameNode',
            parentId: 'grp_core',
            position: { x: 520, y: 318 },
            data: {
              shortId: 'RULE-01',
              title: '策划验收红线与快照回滚',
              category: 'lore',
              status: 'in_progress',
              blocks: [
                {
                  id: 'b_rule',
                  kind: 'markdown',
                  title: '防误操作与历史快照',
                  content:
                    '- 本节点已开启 **红线锁定**（防误删/防误覆写），可在属性检查器随时切换锁定态\n- 在右侧 **「属性检查器」** 可查看反向引用（谁引用了本节点）\n- 在顶栏 **「历史快照」** 可随时创建/回滚 `.snapshots/` 历史快照',
                },
              ],
              ports: [],
              updatedAt: nowIso,
              locked: true,
            },
          },
          {
            id: 'n_portal_units',
            type: 'gameNode',
            position: { x: 1110, y: 92 },
            data: {
              shortId: 'PORTAL-01',
              title: '传送门：单位属性真源',
              category: 'data_table',
              status: 'done',
              blocks: [],
              ports: [],
              portalTarget: {
                canvasId: 'c_data',
                nodeId: 'n_data_units',
              },
              updatedAt: nowIso,
              locked: false,
            },
          },
        ],
        edges: [
          {
            id: 'e_flow_dmg',
            source: 'n_flow_battle',
            target: 'n_mech_dmg',
            label: '触发攻击结算',
            animated: true,
          },
          {
            id: 'e_dmg_rule',
            source: 'n_mech_dmg',
            target: 'n_rule_ai',
            label: '校验红线',
          },
          {
            id: 'e_dmg_portal',
            source: 'n_mech_dmg',
            target: 'n_portal_units',
            label: '读取数值真源',
          },
        ],
      },
      {
        id: 'c_data',
        name: '02_核心数值表与外部同步',
        nodes: [
          {
            id: 'n_data_units',
            type: 'gameNode',
            position: { x: 80, y: 80 },
            data: {
              shortId: 'DATA-01',
              title: '基础单位属性表（已绑定外部 CSV）',
              category: 'data_table',
              status: 'done',
              blocks: [
                {
                  id: 'b_units',
                  kind: 'table',
                  title: '单位基础数值 (tables/unit_stats.csv)',
                  columns: ['unit_id', 'name', 'role', 'hp', 'atk', 'armor', 'move_speed'],
                  columnTypes: ['text', 'text', 'text', 'number', 'number', 'number', 'number'],
                  rows: [
                    ['U01', '王庭盾卫', '前排承伤', '860', '52', '48', '2.6'],
                    ['U02', '星语弓手', '远程输出', '420', '98', '14', '3.4'],
                    ['U03', '潮汐祭司', '团队治疗', '490', '46', '18', '3.0'],
                    ['U04', '深渊骑士', '精英首领', '2400', '136', '42', '2.9'],
                  ],
                  fileBinding: {
                    filePath: 'tables/unit_stats.csv',
                    format: 'csv',
                  },
                },
              ],
              ports: [],
              updatedAt: nowIso,
              locked: false,
            },
          },
          {
            id: 'n_data_skills',
            type: 'gameNode',
            position: { x: 640, y: 80 },
            data: {
              shortId: 'DATA-02',
              title: '技能倍率与冷却表',
              category: 'data_table',
              status: 'done',
              blocks: [
                {
                  id: 'b_skills',
                  kind: 'table',
                  title: '主动技能参数表',
                  columns: ['技能ID', '名称', '倍率', '冷却(秒)', '备注'],
                  columnTypes: ['text', 'text', 'number', 'number', 'text'],
                  rows: [
                    ['SK-01', '铁壁嘲讽', '0.8', '12', '全范围强制仇恨 3 秒'],
                    ['SK-02', '星落连射', '2.35', '9', '对低甲目标暴击率 +20%'],
                    ['SK-03', '潮汐祈愿', '1.6', '14', '恢复范围内友军生命'],
                  ],
                },
                {
                  id: 'b_ref_back',
                  kind: 'markdown',
                  title: '调用方回溯',
                  content: '本表被主循环 @FLOW-01 与伤害模块 @MECH-01 引用，选中节点可在检查器查看全部反向引用。',
                },
              ],
              ports: [],
              updatedAt: nowIso,
              locked: false,
            },
          },
        ],
        edges: [
          {
            id: 'e_units_skills',
            source: 'n_data_units',
            target: 'n_data_skills',
            label: '技能挂接单位',
          },
        ],
      },
    ],
  };

  writeUtf8(`${base}/project.json`, `${JSON.stringify(projectJson, null, 2)}\n`);
  writeUtf8(
    `${base}/exports/01_战斗系统策划导出示范.md`,
    `# 星穹战术系统 · 战斗模块导出示范

> 由「游戏构建」工作台导出的标准策划 Markdown 稿，可直接归档或交付研发评审。

## FLOW-01 战斗主循环与战术暂停

- 空格切换战术暂停，冻结移动、冷却与仇恨衰减，保留指令入队。
- 单位基础属性真源：\`tables/unit_stats.csv\`（与画布节点 \`DATA-01\` 双向绑定）。
`
  );
}

// 清空重建 examples/ 确保无脏残留
fs.rmSync(EXAMPLES_DIR, { recursive: true, force: true });
fs.mkdirSync(EXAMPLES_DIR, { recursive: true });

buildExamplesReadme();
buildDocExamples();
buildNovelExamples();
buildGameExamples();

function countFiles(dir) {
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) count += countFiles(full);
    else count += 1;
  }
  return count;
}

console.log(`✔ 已生成随包全功能示例目录 examples/（共 ${countFiles(EXAMPLES_DIR)} 个文件）`);
