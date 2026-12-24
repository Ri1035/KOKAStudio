# 更新日志 (CHANGELOG)

版本号严格采用两段格式（逢 10 进 1）：`v1.0` → `v1.1` → … → `v1.9` → `v2.0`。

## v2.4 (2026-12-24)

### 全面深度 Bug 审计根治、三工作台全功能联动自检、精品 README 与方案 3 正式发行
- **全代码库深度审计并根治 8 项 P0/P1 核心 Bug（152 个前后端 Tauri IPC 命令 100% 校验对齐）**：
  - **[P0 崩溃修复 — 游戏构建]** 修复 [fsAdapter.ts](src/workspaces/game/adapters/fsAdapter.ts) 中 `hydrateProjectAssets` 与 `stripEmbeddedDataUrlsForDisk` 未防御缺失 `blocks` 的 `groupNode` 导致桌面端打开随包游戏示例时报 `TypeError` 崩溃的问题，补齐数组防御与空 `blocks` / `ports` 自动规整；
  - **[P0 示例与 Schema 对齐 — 游戏构建]** 重构 [generate-examples.mjs](scripts/generate-examples.mjs) 与随包 `examples/游戏构建-全功能示例/project.json`，全面对齐 `schema.ts`：修正外部数据表字段由旧误写 `externalFile` 为真实 `fileBinding.filePath`、修正非法 `category`/`status` 枚举、补齐图片块 `filename`/`description` 与 `groupNode` 完整节点结构，并新增 `RULE-01` 红线锁与跨画布传送门 `PORTAL-01` 实操实例（87 个随包文件全面刷新）；
  - **[P0 巡检漏报修复 — Rust 维护引擎]** 升级 [maintenance.rs](crates/studio-core/src/maintenance.rs) 游戏构建健康巡检，完整识别标准 schema 的 `data.portalTarget.{canvasId,nodeId}`、`block.kind` 与 `block.fileBinding.filePath`（同时向下兼容旧别名）；
  - **[P0 巡检误报根除 — Rust 维护引擎]** 升级 [maintenance.rs](crates/studio-core/src/maintenance.rs) 小说创作健康巡检 `parse_frontmatter_names_and_assets`，完整解析 YAML 多行 `aliases:` 列表及 `header:`/`flag:`/`emblem:`/`gallery:`/`avatars:` `- url:`，在真实随包 87 文件示例上达成 **0 断链、0 缺图、0 误报孤立附件**；
  - **[P1 子目录导出缺图修复 — 文档批注]** 升级 [exportMd.ts](src/workspaces/doc/core/exportMd.ts) 的 `resolveLocalImage` 为父目录栈安全规范化算法：支持子目录文档（如 `修订档案/04-版本审校与冲突处理演练.md` 中的 `../assets/doc-workflow.svg`）合法回溯至工作区内父级资产，同时严格拦截越出工作区根目录的路径穿越；同步修正图文 ZIP 内的 Markdown 相对路径保留子目录层级；
  - **[P1 导出裂图修复 — 文档批注]** 在 [docAssets.ts](src/workspaces/doc/core/docAssets.ts) 补齐 `decodeURIComponent` 修复中文与空格 URL 编码图片裂图；在 [DocWorkspace.tsx](src/workspaces/doc/DocWorkspace.tsx) 新增 `inlineLocalImagesForExport`，导出自包含 HTML 时自动内联本地图片为 Base64 `data:` URI，图文 ZIP 同步打包收集到的原始图片资产；
  - **[P1 联动刷新修复 — 小说创作]** 为 [ChapterEventLinks.tsx](src/workspaces/novel/features/novel/components/ChapterEventLinks.tsx) 补充 `DATA_UPDATED_EVENT` 监听与 `entry.id` 依赖，解决新建事件或切换 Vault 后章节关联事件列表停留在旧缓存的问题；
  - **[P1 导出漏图修复 — 小说创作]** 增强 [epub.ts](src/workspaces/novel/features/novel/epub.ts) 的 `buildEpubEntries`，打包章内插图时同步扫描章节正文 Markdown `![...](src)` 内联图片，防止未登记在 `chapter.images` 中的内联插图丢失。
- **三工作台全功能与内部联动端到端自检**：
  - 新增 [allWorkspacesEndToEnd.test.ts](tests/v24/allWorkspacesEndToEnd.test.ts)（4 项全链路端到端验证）与 Rust 真实随包示例零误报巡检测试，全面验证三大工作台核心编辑、内部联动（画布/传送门/红线锁/数据绑定/导出、阅读↔编辑↔批注双向跳转/图文导出、卷章↔事件/双链/EPUB/Word 导出）及底座主题/巡检/备份联动。
- **原创品牌视觉横幅与 README 精品化升级**：
  - 原创设计三原色高清 SVG 视觉横幅 [assets/banner.svg](assets/banner.svg)（`1280×360`，0 AI 水印，内置三工作台微缩 UI 线框示意图），并全面重构美化 [README.md](README.md)（首屏视觉、徽章矩阵、4 宫格亮点卡片、方案 3 离线/轻装下载表、三工作台图文全景、折叠式快捷键与 FAQ、87 文件示例导览与架构图）。
- **彻底卸载旧版重装与正式桌面包交付（`opt-level = 3`，方案 3 纯离线零依赖，不内置 Typst 二进制）**：
  - Windows NSIS 简体中文方案 3 纯离线安装包：**`296.46 MiB`**（`310,864,437` 字节，`release/KOKAStudio_v2.4_x64-setup.exe`，SHA-256: `00299A47291AF5B7D41B4C46E2A76F04437335F6FA7CA5784310A06216F9F00B`）；
  - 单文件绿色主程序：**`30.18 MiB`**（`31,649,280` 字节，`release/KOKAStudio_v2.4.exe`，SHA-256: `2A8C118038A0B3B3F73B10200ECD1BB170E713F4D90ACA76BF5651857E8A3D46`）；
  - 本机彻底静默卸载旧版 `KOKAStudio 2.3.0`（独立软件 `节点地图-KOKA 3.0.0` 完好保留）后全新重装 `KOKAStudio v2.4`，并同步发布 GitHub Release `v2.4`。

### 测试与验证
- 前端 Vitest：**141 文件 / 1,038 项单测全绿**；`tsc --noEmit` 与 Vite 6 生产构建 0 错误。
- Rust 桌面端 `cargo test --workspace`：**142 / 142 项单测全绿**（含真实随包示例零误报巡检与标准 schema 游戏巡检单测）；激活后端 `server/license-server`：**5 / 5 项集成测试全绿**；`cargo clippy --workspace --all-targets -- -D warnings`：**0 警告**。
- 全项目测试总计 **1,185 / 1,185 全绿**；`npm run verify:clean` 合规校验通过（`v2.4`）；三大只读源仓库保持 **0 改动**；本机卸载重装实机启动核验注册表 `DisplayVersion: 2.4.0`、`examples/` 87 文件完整释放、无冗余 `typst.exe`、主窗口 `KOKAStudio v2.4` 及双本机网关实时返回 `200 OK`。

## v2.3 (2026-12-24)

### 文档批注深度还原、全实例示例重构与方案 3 纯离线零依赖分发
- **文档批注对标原项目（`KOKA-MKEditor`）深度还原编辑与交互体验**：
  - **双向跳转与快捷巡航全面补齐**：
    - 修复 [DocNotesPanel.tsx](src/workspaces/doc/components/DocNotesPanel.tsx) 点击整张批注卡片主体仅选中不跳转的缺陷：点击整张卡片或顶部显式定位徽标（`L行号`）均立即触发 `onSelectNote` + `onJumpToQuote`（无论有无「原文：」行均必跳转），激活批注所在分组被折叠时自动展开并滚入视野；
    - 升级 [DocWorkspace.tsx](src/workspaces/doc/DocWorkspace.tsx) 中的 `handleJumpToQuote()` 为三态全场景精准定位（批注阅读态按 `quoteOccurrence` 精确定位高亮/前置段落、富文本编辑态新增 `findQuoteRangeInEditor()` 跳过 `blockquote` 定位同词第 N 处并兜底定位对应批注块、Markdown 源码态直达行号选中），并新增 `Alt + ↑ / ↓` 批注巡航快捷键。
  - **富文本编辑态排版样式、SVG 连线与操作工具条全面对齐**：
    - 补齐 [doc.css](src/workspaces/doc/doc.css) 中 `.koka-doc-tiptap .koka-tiptap` 全套标题/段落/列表/待办/代码块/普通引用块及五色批注块（`data-note-kind="question|disagreement|answer|tip|annotation"`）原位排版样式，强化 `.is-jump-highlight` 脉冲闪烁定位反馈；
    - 升级 [DocRichEditor.tsx](src/workspaces/doc/components/DocRichEditor.tsx)：新增撤销/重做按钮、自定义行列数插表面板（2–12 行 × 2–8 列 + 快捷预设）、自动为批注引用块标注五色视觉标记、光标落入批注块时显示原位上下文操作条（定位右侧栏 / 上移 / 下移 / 删除）、彻底移除硬编码占位文本改用原位紧凑新建批注弹层（自动带入所选文字或当前段落作为原文，支持 `Ctrl + Enter` 提交）；
    - [DocWorkspace.tsx](src/workspaces/doc/DocWorkspace.tsx) 的 `redrawLinesNow()` 完整放通富文本编辑态按需 SVG 贝塞尔连线与滚动实时重绘。
- **文档批注全功能实操示例重构（每个功能既有说明更有活体可点实例）**：
  - 重构 [scripts/generate-examples.mjs](scripts/generate-examples.mjs) 中的随包 `examples/文档批注-全功能示例/00-全功能交互手册.md` 及 [docAdapter.ts](src/workspaces/doc/adapters/docAdapter.ts) 内置首屏默认 `00-使用指南.md`，单篇即配齐 `❓ 问题`、`⁉️ 分歧`、`💬 回答/结论`、`[!TIP] 提示`、`🖍️ 兼容批注` 全五类实操实例、多轮回复与 `✅` 采纳、同词多次精准锚定（不串位）、一键替换原文（`⇄`）、无原文独立批注、普通无标记引用块、任务清单、KaTeX 公式与代码围栏隔离演示，并为旧版本缓存提供 `v23` 一次性平滑升级；
  - 修正随包 `03-学术论文Typst实战.typ` 与内置 `03-Typst论文样章.typ` 中的数学公式为标准 Typst 语法并优化 Windows 字体回退；放行 [tauri.conf.json](src-tauri/tauri.conf.json) 生产 CSP 中的 `frame-src/object-src blob: data:`，保障用户按需安装本机 Typst CLI 后 PDF 预览在正式安装包内正常呈现。
- **方案 3 纯离线零依赖全量分发（不内置 Typst 二进制以控包体）**：
  - 在 [src-tauri/tauri.conf.json](src-tauri/tauri.conf.json) 启用 `bundle.windows.webviewInstallMode: { "type": "offlineInstaller", "silent": true }`，内嵌微软官方 Evergreen WebView2 完整离线安装器：目标机已有 WebView2（Win11 / 新 Win10）秒跳过，纯断网老旧 Win10 自动静默离线补装，全程零联网与零 Node/Python/VC++ 运行库依赖；
  - 同步提供轻量联网引导覆盖配置 [src-tauri/tauri.lite.conf.json](src-tauri/tauri.lite.conf.json) 与 `npm run tauri:build:lite` 脚本，按需切换打包模式；Typst 保持可选外部 CLI 按需调用。
- **性能优先正式桌面安装包构建与本机静默安装实机验收（`opt-level = 3`）**：
  - Windows NSIS 简体中文方案 3 纯离线零依赖安装包：**`296.46 MiB`**（`310,857,121` 字节，`release/KOKAStudio_v2.3_x64-setup.exe`，含微软完整离线 WebView2 安装器与 87 个随包示例）；独立主程序：**`30.18 MiB`**（`31,641,088` 字节，`release/KOKAStudio_v2.3.exe`）；已清理旧版 `release/KOKAStudio_v2.2*` 归档，并保留本机独立旧软件 `节点地图-KOKA 3.0.0`。

### 测试与验证
- 前端 Vitest 提升至 **140 文件 / 1,034 项单测全绿**（新增 [docInteractionsAndExamples.test.ts](tests/v23/docInteractionsAndExamples.test.ts) 4 项单测，严检随包/内置示例五类批注及同词/无原文/回复采纳、编辑态同词跳过引用块定位与整卡点击直达跳转）；`tsc --noEmit` 与 Vite 6 生产构建 0 错误。
- Rust 桌面端 `cargo test --workspace` **140 / 140 项单测全绿**，独立激活后端 `server/license-server` **5 / 5 项集成测试全绿**，`cargo clippy --workspace --all-targets -- -D warnings` **0 警告**。
- `npm run verify:clean` 合规校验通过（`v2.3`）；三大只读源仓库保持 **0 改动**；本机静默安装更新耗时 `21.83s`（已有 WebView2 自动跳过），实机核验注册表 `DisplayVersion: 2.3.0`、`examples/` 87 文件与全五类批注实例、原生窗口 `KOKAStudio v2.3` 及双本机网关实时返回 `200 OK`。

## v2.2 (2026-12-24)

### 本地数据健康巡检、增量压缩 ZIP 备份安全回滚与可视化 UI 主题工坊
- **Rust 统一本地数据健康巡检与孤立附件安全回收（`crates/studio-core/src/maintenance.rs`）**：
  - 统一扫描三大工作台本地项目目录（同时兼容单项目目录与默认存储根目录多项目自动探测）：
    - **游戏构建**：检出损坏 `project.json`、跨画布失效传送门（目标画布/节点不存在）、缺失本地图片块、失效外部 JSON/CSV 数据表绑定及 `assets/` 中未引用孤立附件；
    - **文档批注**：检出 Markdown / Typst 中失效的本地相对路径图片及 `assets/` 中未引用孤立附件；
    - **小说创作**：检出正文 `[[双链]]` 断链、Frontmatter 与正文缺失附件/底图及 `附件/` 目录中未引用孤立附件。
  - **绝对安全回收**：勾选孤立附件后统一移入对应工作台 `.koka_trash_audit/<时间戳>/` 保留相对结构（强校验路径防越界且仅允许回收附件目录文件，绝不硬删除任何文稿或配置）。
- **本地增量压缩 ZIP 备份与一键安全回滚**：
  - 支持自选备份目录、定期备份提醒周期（关闭 / 1 / 3 / 7 / 14 / 30 天）与到期温和提示；
  - 创建 Deflate 压缩 ZIP 归档并写入 `koka-backup-manifest.json`（含每文件 SHA-256 校验值及相对上次同工作台备份的新增/修改/删除/未变增量统计）；
  - 安全回滚内置三重防护：**防 Zip Slip 路径越界预检 → 每文件 SHA-256 完整性核验 → 回滚前强制生成 `pre-restore-safety-*.zip` 保护快照**，并通过原子写盘恢复。
  - 注册 `core_run_health_audit`、`core_clean_orphan_assets`、`core_create_studio_backup`、`core_list_studio_backups`、`core_restore_studio_backup` 与 `core_open_backup_dir` 6 项 Tauri 底座命令，主设置左侧栏新增独立 **「巡检与备份」** 页签（[MaintenancePanel.tsx](src/shared/shell/MaintenancePanel.tsx)）。
- **可视化 UI 主题工坊（所见即所得免手写 JSON）**：
  - 新建 [themeWorkshop.ts](src/shared/theme/themeWorkshop.ts) 与 [ThemeWorkshopPanel.tsx](src/shared/shell/ThemeWorkshopPanel.tsx)，嵌入主设置 **「外观与换肤」** 页签；
  - 支持从当前主题一键起稿、4 套精选调色盘灵感（翡翠森境 / 琥珀暮光 / 玫瑰石英 / 午夜紫霓）、5 个核心色原生拾色器智能派生 13 项完整 `--koka-*` 令牌、高级 8 项派生令牌精细微调、**WCAG 2.1 可读性对比度实时自检（AAA/AA 等级）**、三合一微缩预览、全局实时全窗试看、一键保存应用与桌面端原生导出 `.json` 主题包。
- **范围边界坚守**：小说创作工作台保持轻小说精简模式（`LIGHT_NOVEL_MODE = true`）；跨工作台同 IP 联动与商业化买断激活上线保持底层占位。
- **性能优先正式桌面安装包构建与本机更新安装（`opt-level = 3`）**：
  - Windows NSIS 简体中文安装包：**`11.22 MiB`**（`11,767,087` 字节，`release/KOKAStudio_v2.2_x64-setup.exe`）；独立主程序：**`30.17 MiB`**（`31,639,040` 字节，`release/KOKAStudio_v2.2.exe`）；已清理旧版 `release/KOKAStudio_v2.0*` 归档并保留独立软件 `节点地图-KOKA 3.0.0`。

### 测试与验证
- 前端 Vitest 提升至 **139 文件 / 1,030 项单测全绿**（新增 [themeWorkshopAndMaintenance.test.ts](tests/v22/themeWorkshopAndMaintenance.test.ts) 6 项单测）；`tsc --noEmit` 与 Vite 6 生产构建 0 错误。
- Rust 桌面端 `cargo test --workspace` 提升至 **140 / 140 项单测全绿**（新增三工作台巡检/安全回收、增量备份差异/保护快照回滚、Zip Slip 阻断等 4 项核心集成与协议单测），激活后端 `server/license-server` **5 / 5 项集成测试全绿**，`cargo clippy --workspace --all-targets -- -D warnings` **0 警告**。
- `npm run verify:clean` 合规校验通过（`v2.2`）；三大只读源仓库均保持 **0 改动**；本机静默安装与桌面端进程实机启动核验主窗口 `KOKAStudio v2.2`、`examples/` 87 文件与双本机网关实时 `200 OK`。

## v2.1 (2026-12-24)

### 高保真多格式导出与排版体验深化（保持轻小说精简模式）
- **小说创作：整书高保真 EPUB 3.0 / 印刷级 Word / PDF 模板升级**：
  - 新建零依赖标准 EPUB 3.0 电子书生成器 [epub.ts](src/workspaces/novel/features/novel/epub.ts)（复用 store-only ZIP，严格首条目无压缩 `mimetype`，完整包含 `META-INF/container.xml`、`OEBPS/content.opf`、`nav.xhtml` + `toc.ncx` 双目录、中文排版 CSS、封面页、扉页简介、可选正文目录、可选章节大纲卡片与章内插图打包）。
  - 增强 [export.ts](src/workspaces/novel/features/novel/export.ts)、[docx.ts](src/workspaces/novel/features/novel/docx.ts) 与 [preview-doc.ts](src/workspaces/novel/features/novel/preview-doc.ts)：新增「封面与扉页」「章节目录」「章首附带章节大纲」「卷章另起一页」配置与实时预览同步。
  - 升级 [NovelPanel.tsx](src/workspaces/novel/components/shared/export/NovelPanel.tsx)：新增 `EPUB` 格式（`PNG / PDF / EPUB / Word / MD / TXT` 六格式全齐），全格式桌面端升级为原生保存对话框 + Rust `save_bytes` 直接落盘。
- **游戏构建：画布高清矢量/长图导出、分组策划书与外部表逐格差异对比**：
  - 新建 [canvasVisualExporter.ts](src/workspaces/game/utils/canvasVisualExporter.ts)：按真实画布坐标导出完整高清无损 `.svg` 矢量图与 2x 超清 `.png` 长图（不受视口缩放裁切，完整呈现分组框、节点卡片、红线锁、连线与标签，适配明暗配色）。
  - 升级 [markdownExporter.ts](src/workspaces/game/utils/markdownExporter.ts)：新增 `buildGroupedDesignDocMarkdown` 按「画布 → 分组框 → 节点」一键生成带目录与进度汇总表的结构化策划说明书 `DESIGN_DOC.md`。
  - 升级 [TopToolbar.tsx](src/workspaces/game/components/TopToolbar.tsx)、[useProjectIO.ts](src/workspaces/game/hooks/useProjectIO.ts) 与 [App.tsx](src/workspaces/game/App.tsx) 统一「导出」复合菜单。
  - 升级 [TableEngineSyncBar.tsx](src/workspaces/game/components/TableEngineSyncBar.tsx)：外部 JSON/CSV 同步差异弹窗新增「逐单元格对照表 / 卡片摘要」切换、按类型筛选（全部/修改/新增/删除）、展开全部明细与一键复制差异摘要。
- **文档批注：自包含 HTML 三主题定制与 Typst 报错行号直达定位**：
  - 升级 [exportMd.ts](src/workspaces/doc/core/exportMd.ts)、[DocTopBar.tsx](src/workspaces/doc/components/DocTopBar.tsx) 与 [DocWorkspace.tsx](src/workspaces/doc/DocWorkspace.tsx)：支持「浅色版 / 暗黑版 / 印刷纸张版（含 `@media print` 防分页截断）」三套自包含 HTML 审稿模板，导出后离线双击仍可即时切换版式与打印，并全面接入桌面端原生保存框。
  - 新建 [typstDiagnostics.ts](src/workspaces/doc/core/typstDiagnostics.ts) 并升级 [DocTypstView.tsx](src/workspaces/doc/components/DocTypstView.tsx)：解析 Typst CLI 多条错误/告警行列号与建议，左侧源码区新增同步滚动行号槽与错误行高亮，右侧点击任意诊断直达并选中源码出错行。

### 测试与验证
- 前端 Vitest 提升至 **138 文件 / 1,024 项单测全绿**（新增 [exportAndTypst.test.ts](tests/v21/exportAndTypst.test.ts) 5 项全覆盖单测）；`tsc --noEmit` 与 Vite 6 生产构建 0 错误。
- Rust 桌面端 `cargo test --workspace` **136 / 136 单测全绿**，`cargo clippy --workspace --all-targets -- -D warnings` **0 警告**；`npm run verify:clean` 合规通过（`v2.1`）。

## v2.0 (2026-12-24)

### 随软件分发全功能示例包 · 三工作台内部联动根治 · 小说纯桌面端整合 · 精品 README
- **确认事项处理与旧版清理**：
  - 保留本机独立软件 `节点地图-KOKA 3.0.0`（未改动）；彻底删除遗留目录 `release/KOKAStudio 小说示例` 与 `release/KOKAStudio_v1.9*` 旧版归档。
- **随软件分发一起走的独立全功能示例目录（`examples/`，共 87 个文件）**：
  - 通过 Tauri v2 `bundle.resources`（`"../examples/": "examples/"`）保留完整嵌套子目录树（含 `.ocstudio/` 隐藏目录）随安装包释放至 `<安装目录>\examples\`，并提供确定性生成脚本 [scripts/generate-examples.mjs](scripts/generate-examples.mjs)。
  - **文档批注全功能示例（`examples/文档批注-全功能示例/`）**：5 篇多层级示例（`00-全功能交互手册.md`、`01-策划案深度审稿实战.md`、`02-排版公式与图表压测.md`、`03-学术论文Typst实战.typ`、`修订档案/04-版本审校与冲突处理演练.md`）+ 2 张原创本地矢量配图 `assets/{doc-workflow,studio-arch}.svg`，覆盖五色批注、同词多次锚定、无原文独立批注、替换原文、三态连线、三档分块、KaTeX 公式、GFM 表格、任务清单、本地配图与 Typst 排版全能力。
  - **小说创作全功能示例（`examples/小说创作-全功能示例/`）**：完整原生磁盘 Vault《纸上港编年史》（75 文件），涵盖 2 国家（澜屿联邦、北汐盟港）、5 角色、11 事件、6 分类设定词条、1 张交互世界地图（高清矢量底图 + 国界与航线政治标注 + 10 个跨实体地图锚点）、1 书 3 卷 10 章长篇小说（全量绑定 `linked_events` 关联事件与正文 `[[内链]]`）、3 历史纪元、6 彩色标签、5 条世界线、2 块便携自由构思画布（`.ocstudio/canvases.json`）、灵感便签、14 天写作进度及 26 张原创矢量插图。
  - **游戏构建全功能示例（`examples/游戏构建-全功能示例/`）**：双画布 `project.json` + 双向绑定 CSV 数值表 `tables/unit_stats.csv` + 本地流程图 `assets/battle-loop.svg` + 策划导出稿 `exports/01_战斗系统策划导出示范.md`。
  - Rust 底座新增 `core_get_bundled_examples_info`、`core_install_bundled_example`、`core_open_bundled_examples_dir`，三工作台指南弹窗、文件菜单与主设置「存储与崩溃保护」全接入随包示例一键克隆可写副本、重置示例与系统目录浏览。
- **深度排查并修复三大工作台核心 Bug 与内部联动缺陷**：
  - **【P0 · 小说桌面端本地图片与地图底图权限缺失】**：在 [crates/novel-engine/src/vault.rs](crates/novel-engine/src/vault.rs)、[crates/novel-engine/src/window_fx.rs](crates/novel-engine/src/window_fx.rs) 与 [src-tauri/src/lib.rs](src-tauri/src/lib.rs) 中统一接入 `app.asset_protocol_scope().allow_directory(..., true)`，根治桌面端打开本地 Vault 时头像、封面、图库与地图底图 403 裂图问题；同步在 [map/services.ts](src/workspaces/novel/features/map/services.ts) 放行 `.svg` 矢量地图底图。
  - **【P0 · 文档批注本地相对路径配图裂图】**：新建 [docAssets.ts](src/workspaces/doc/core/docAssets.ts)，升级 [markdownRender.ts](src/workspaces/doc/core/markdownRender.ts)、[DocReadingView.tsx](src/workspaces/doc/components/DocReadingView.tsx) 与 [DocRichEditor.tsx](src/workspaces/doc/components/DocRichEditor.tsx)（注册原生轻量 `DocImage` Tiptap 节点），实现阅读态与编辑态本地相对路径配图（含子目录 `../assets/`）无损渲染且回写源码零污染。
  - **【P1 · 小说内部双向联动全打通】**：
    - [ReferenceCenter.tsx](src/workspaces/novel/features/references/ReferenceCenter.tsx)：补齐角色 `countryId`/`relatedCharacters`/`relatedNotes` 与世界观词条 `relations`/`references` 的结构化引用；
    - [ChapterEventLinks.tsx](src/workspaces/novel/features/novel/components/ChapterEventLinks.tsx)：升级章节顶部关联事件胶囊为可点击直达事件详情的交互按钮；
    - [storage.ts](src/workspaces/novel/features/canvas-index/storage.ts) & [CanvasIndexView.tsx](src/workspaces/novel/features/canvas-index/CanvasIndexView.tsx)：支持从磁盘 `.ocstudio/canvases.json` 按实体名动态绑定当前会话 ID 自动导入自由画布，并在切换笔记库（`vaultRoot` 变化）时自动重载新库画布；
    - [AppShell.tsx](src/workspaces/novel/components/layout/AppShell.tsx)：换库与重载时强制 `loadWorldlines(true)`、`loadInfoGroups(true)`，彻底消除残留旧库状态。
- **小说工作台全面移除 Web 端预览分支并整合至纯桌面端**：
  - 彻底移除 [AppShell.tsx](src/workspaces/novel/components/layout/AppShell.tsx) 中的 `DevMockBadge`（`DEV · Mock`）、[VaultGate.tsx](src/workspaces/novel/features/vault/components/VaultGate.tsx) 中的浏览器自动播种与无落盘 `demoBypass` 假演示模式、[CanvasIndexView.tsx](src/workspaces/novel/features/canvas-index/CanvasIndexView.tsx) 中的 `key === 'mock'` 分支及 [AgentTab.tsx](src/workspaces/novel/components/settings/tabs/AgentTab.tsx) / [AnimationBlock.tsx](src/workspaces/novel/components/shared/template-blocks/AnimationBlock.tsx) 中的 Web 预览提示；[MenuBar.tsx](src/workspaces/novel/components/layout/MenuBar.tsx) 与 [MenuBarMenus.tsx](src/workspaces/novel/components/layout/MenuBarMenus.tsx) 统一纯桌面端直连随包全功能示例。
- **全面美化 [README.md](README.md) 与演进规划**：
  - 升级项目横幅、状态徽章、三工作台能力全景表、随包 `examples/` 结构导览、Mermaid 技术架构图与开发构建指令；在 [docs/ROADMAP.md](docs/ROADMAP.md) 明确 `v2.1` ~ `v2.3` 后续演进路线。
- **性能优先正式桌面安装包构建与本机直接调试（`opt-level = 3`）**：
  - Windows NSIS 简体中文安装包：**`11.00 MiB`**（`11,534,058` 字节，`release/KOKAStudio_v2.0_x64-setup.exe`）；独立主程序：**`29.30 MiB`**（`30,725,632` 字节，`release/KOKAStudio_v2.0.exe`）。
  - 实测静默安装更新至本机 `C:\Users\29969\AppData\Local\KOKAStudio`（注册表 `DisplayVersion: 2.0.0`），核验安装目录下 `examples/` 精确释放全部 87 个文件与完整嵌套目录树，并直接启动已安装 `koka-studio.exe` 验证主窗口 `KOKAStudio v2.0` 与双本机服务网关实时返回 `200 OK`。

### 测试与验证
- 前端 Vitest 提升至 **137 文件 / 1,019 项单测全绿**（新增 [v20ExamplesAndLinks.test.ts](tests/shell/v20ExamplesAndLinks.test.ts) 全量真解析磁盘 `examples/` 校验 0 坏链 0 裂图）；`tsc --noEmit` 与 Vite 6 生产构建 0 错误。
- Rust 桌面端 `cargo test --workspace` 提升至 **136 / 136 项单测全绿**（新增随包示例递归复制/复用/重置单测），独立激活后端 `server/license-server` **5 / 5 项集成测试全绿**；`cargo clippy --workspace --all-targets -- -D warnings` **0 警告**。
- `node scripts/verify-clean.mjs` 合规校验通过（`v2.0`）；三个只读源仓库（`game-canvas`、`KOKA-MKEditor`、`WOC-Studio-Ri`）核验均 **0 改动**。

## v1.9 (2026-12-24)

### 架构整理与体验升级（双层设置彻底分离 · 原生可拖拽侧栏 · 引导指南与内置示例 · 存储路径与崩溃保护）
- **暂缓跨工作台联动机制（保留底层、默认收起）**：
  - 在 [studioStore.ts](src/shared/shell/studioStore.ts) 中新增 `ipLinkFeatureEnabled`（默认 `false`），在主设置、工作台切换页与文档批注目录菜单中默认收敛同 IP 项目包与跨页联动入口，专注先把三大工作台各自打磨至与原软件同样顺手；底层 `ipWorkspaceStore` 与 Rust `ip_workspace.rs` 及单测完整保留，待指令即可一键开启。
- **双层设置彻底分离与统一术语规范**：
  - **第一层「KOKAStudio 主设置（全局 · 影响全部工作台）」**：左上角 [StudioCornerTrigger.tsx](src/shared/shell/StudioCornerTrigger.tsx) 常驻标注 `KOKAStudio v1.9` 并在紧邻位置新增独立主设置快捷按钮（`Ctrl+,`）；[StudioSettingsModal.tsx](src/shared/shell/StudioSettingsModal.tsx) 新增「存储与崩溃保护」页签与完整「版本构成卡」（显示宿主 `v1.9` 与三引擎基线 `v3.0` / `v6.8` / `v6.2`），并修复 `useEffect` 位于条件返回后触发的 React Hooks 顺序异常。
  - **第二层三工作台专属局部设置（各带专属图标与 `仅当前工作台` 徽标）**：
    - 游戏构建「**游戏画布设置**」（[SettingsModal.tsx](src/workspaces/game/components/SettingsModal.tsx)）：彻底移除与主设置重复的系统托盘、退出、浅暗主题和独立 AI 表单，聚焦画布/快照/存储与快捷键；
    - 文档批注「**文档批注偏好**」（新建 [DocPreferencesModal.tsx](src/workspaces/doc/components/DocPreferencesModal.tsx)）：顶栏右侧齿轮独立打开文档专属偏好（自动保存、默认连线/分块、侧栏宽度复位、本地存储目录、崩溃草稿管理与快捷键），不再误跳主设置；
    - 小说创作「**小说创作设置**」（[SettingsDialog.tsx](src/workspaces/novel/components/settings/SettingsDialog.tsx)、[AboutTab.tsx](src/workspaces/novel/components/settings/tabs/AboutTab.tsx)）：侧栏入口更名「创作设置」，顶栏与关于页清晰注明「小说引擎 v6.2 · 宿主 KOKAStudio v1.9」。
- **还原三工作台原生可拖拽缩放与折叠侧栏逻辑**：
  - **游戏构建**（[SidebarTree.tsx](src/workspaces/game/components/SidebarTree.tsx)、[App.tsx](src/workspaces/game/App.tsx)）：左侧目录栏由固定宽改为 180–400px 拖拽缩放（双击复位 240px，持久化 `sidebarLeftWidth`），拖拽结束无损还原 `body.style`。
  - **文档批注**（[DocWorkspace.tsx](src/workspaces/doc/DocWorkspace.tsx)、[DocFileTree.tsx](src/workspaces/doc/components/DocFileTree.tsx)、[DocOutlinePane.tsx](src/workspaces/doc/components/DocOutlinePane.tsx)、[DocNotesPanel.tsx](src/workspaces/doc/components/DocNotesPanel.tsx)）：左侧文件树（170–420px）、大纲栏（150–340px）与右侧批注栏（260–560px）全部支持边缘拖拽缩放与双击复位，拖拽结束自动重绘 SVG 连线；补齐 `Ctrl+\` 切换批注栏，并将文件树默认自动展开视口宽度阈值优化为 `860px`。
  - **小说创作**（[Sidebar.tsx](src/workspaces/novel/components/layout/Sidebar.tsx)、[MenuBar.tsx](src/workspaces/novel/components/layout/MenuBar.tsx)、[AppShell.tsx](src/workspaces/novel/components/layout/AppShell.tsx)）：在顶栏左侧新增直观的侧栏折叠/展开按钮，补齐非编辑器态 `Ctrl+B` 快捷键，并修复侧栏拖拽结束无损还原 `body.style`。
- **补齐三大工作台新手「使用指南」与「加载内置示例」**：
  - 新建共享引导体系 [workspaceGuides.ts](src/shared/guides/workspaceGuides.ts) 与 [WorkspaceGuideModal.tsx](src/shared/guides/WorkspaceGuideModal.tsx)，三大工作台顶栏均提供「指南」入口（含核心流程、快捷键与一键加载内置示例）；文档批注内置示范库新增 `00-使用指南.md`（共 4 篇，旧版本升级自动一次性补齐不覆写用户已有修改）。
- **默认/自选本地存储路径与全量崩溃保护升级**：
  - Rust 底座（[crates/studio-protocol/src/lib.rs](crates/studio-protocol/src/lib.rs)、[src-tauri/src/lib.rs](src-tauri/src/lib.rs)、[crates/novel-engine/src/window_fx.rs](crates/novel-engine/src/window_fx.rs)）新增 `core_get_storage_paths`、`core_pick_storage_dir`、`core_ensure_and_open_storage_dir`；默认统一落盘 `<系统文档>\KOKAStudio\{游戏构建,文档批注,小说创作}`，三工作台目录选择框自动预定位至对应路径，并修复小说内置示例不再写入 `.exe` 程序安装目录旁。
  - 新增顶层三工作台独立崩溃隔离罩 [WorkspaceErrorBoundary.tsx](src/shared/shell/WorkspaceErrorBoundary.tsx) 与文档批注 600ms 节流未落盘草稿恢复机制 [docCrashRecovery.ts](src/workspaces/doc/core/docCrashRecovery.ts)（含顶部非阻塞恢复横幅）。
- **性能优先正式桌面安装包构建与本机换新（`opt-level = 3`）**：
  - Windows NSIS 简体中文安装包：**`10.93 MiB`**（`11,463,937` 字节，`release/KOKAStudio_v1.9_x64-setup.exe`）；独立主程序：**`29.17 MiB`**（`30,585,344` 字节，`release/KOKAStudio_v1.9.exe`）。
  - 清理 `release/` 下 `v1.2` / `v1.5` / `v1.8` 旧版产物与桌面过期 `KOKAStudio_v1.2.exe - 快捷方式.lnk`，本机已静默安装更新至 `KOKAStudio v1.9` 正式版并刷新桌面快捷方式。

### 测试与验证
- 前端 Vitest 提升至 **136 文件 / 1,016 项单测全绿**（新增 [v19ParityAndIsolation.test.tsx](tests/shell/v19ParityAndIsolation.test.tsx) 6 项）；`tsc --noEmit` 与 Vite 6 生产构建 0 错误。
- Rust 桌面端 `cargo test --workspace` 提升至 **135 / 135 项单测全绿**，独立激活后端 `server/license-server` **5 / 5 项集成测试全绿**；桌面端与服务端两处 `cargo clippy --all-targets -- -D warnings` 均 **0 警告**。
- `node scripts/verify-clean.mjs` 合规校验通过；三个只读源仓库（`game-canvas`、`KOKA-MKEditor`、`WOC-Studio-Ri`）核验均 **0 改动**。
- 本地 `ego-browser` 全链路实机终检全项绿灯：左上角 `v1.9` 与独立主设置（含 4 项存储目录与三引擎版本卡、默认隐藏联动卡片）、游戏构建局部去重与左栏拖拽 `240px → 300px → 双击复位 240px`、文档批注 `00-使用指南.md` 与独立偏好弹窗、文件树（`295px → 350px`）与批注栏（`390px → 440px`）真实鼠标拖拽及崩溃恢复草稿横幅、小说创作「创作设置」（`571px` 宽）与顶栏侧栏折叠按钮及三套指南弹窗，全程 `runtimeErrors: []`。

## v1.8 (2026-12-24)

### 修复与体验优化（「小说创作 · `WOC-Studio-Ri`」弹窗尺寸、作用域与后台事件彻底隔离）
- **根治桌面宽弹窗压窄 Bug（[dialog.tsx](src/workspaces/novel/components/ui/dialog.tsx)、[SettingsDialog.tsx](src/workspaces/novel/components/settings/SettingsDialog.tsx)）**：
  - 移除 `DialogContent` 基础样式中覆盖无前缀 `max-w-*` 的 `sm:max-w-sm`，改用无前缀响应式安全上限 `max-w-[min(calc(100%-2rem),24rem)]`，并为 `SettingsDialog` 显式配置桌面端舒适宽度 `sm:max-w-xl`（实机实测弹窗尺寸由 `384 × 748` 恢复为 `576 × 748`，五页签彻底舒展不拥挤）。
- **彻底隔离小说工作台 20+ 处后台全局监听与 capture 截胡事件**：
  - 为 `useImagePasteDrop.ts`（capture 阶段 `paste`/`dragover`/`dragleave`/`drop`）、`FindReplaceBar.tsx`、`OutlinePanel.tsx`、`CoverFlow.tsx`（capture 阶段 `wheel`）、`use-dismissable-layer.ts`、`use-menu-keyboard.ts`、`BlockTypeMenu.tsx`、`LinkPopover.tsx`、`ToolbarMenu.tsx`、`useEditorBubbleMenu.ts`、`ExportCenter.tsx`、`FullscreenViewer.tsx`、`list-dnd.tsx`、`MobileActionSheet.tsx`、`TemplateComposer.tsx`、`AnimationBlock.tsx`、`CategoryDialog.tsx`、`MapAnchorPicker.tsx`、`MapControlBar.tsx`、`MapDetailDialog.tsx`、`MapView.tsx`、`RelationGraph.tsx`、`TrashView.tsx`、`VaultOverlay.tsx`、`useMobileSelectionEvents.ts` 及 `plugins/agent/components/ui/primitives.tsx` 全面接入 `isNovelInteractionActive()` 守卫，确保小说工作台保活隐藏时绝不抢走游戏构建或文档批注的剪贴板粘贴、滚轮、查找、方向键与 `Escape`。
- **Portal 作用域收敛与 `body.overflow` 保护性还原**：
  - 修复 [RelationGraph.tsx](src/workspaces/novel/features/relations/components/RelationGraph.tsx) 拖拽残影直接 `createPortal(..., document.body)` 脱离 `.ws-novel` 的问题，统一收口至 `#overlay-root`。
  - 修复 [FullscreenViewer.tsx](src/workspaces/novel/components/shared/FullscreenViewer.tsx) 与 [ImageCropper.tsx](src/workspaces/novel/components/shared/ImageCropper.tsx) 关闭时强制写死 `document.body.style.overflow = ''` 的副作用，改为保存并在卸载/关闭时精准还原 `previousOverflow`。
  - 为 [AppShell.tsx](src/workspaces/novel/components/layout/AppShell.tsx) 主内容区 `<main>` 显式补充 `select-text`，保障三工作台正文与资料区全员顺畅选字。
- **性能优先正式桌面安装包构建（`opt-level = 3`）**：
  - 完成 `v1.8` 全量正式发行构建：Windows NSIS 简体中文安装包 **`10.91 MiB`**（`11,444,489` 字节，`release/KOKAStudio_v1.8_x64-setup.exe`），独立主程序 **`29.13 MiB`**（`30,541,824` 字节，`release/KOKAStudio_v1.8.exe`）。

### 测试与验证
- 前端 Vitest 提升至 **135 文件 / 1,010 项单测全绿**（新增 [v18StudioIsolation.test.tsx](tests/novel/v18StudioIsolation.test.tsx) 6 项隔离回归单测）；`tsc --noEmit` 与 Vite 6 生产构建 0 错误。
- Rust 桌面端 `cargo test --workspace` **133 / 133 项单测全绿**，独立激活后端 `server/license-server` **5 / 5 项集成测试全绿**；桌面端与服务端两处 `cargo clippy --all-targets -- -D warnings` 均 **0 警告**。
- `node scripts/verify-clean.mjs` 合规校验通过；三个只读源仓库（`game-canvas`、`KOKA-MKEditor`、`WOC-Studio-Ri`）核验均 **0 改动**。
- `ego-browser` 三工作台全链路实机终检全通过：小说设置弹窗实测 `576 × 748` 且严格位于 `.ws-novel #overlay-root`、三工作台正文 `userSelect` 均正常可选、切离小说页后 `Ctrl+K`/`Ctrl+F` 后台 `novelOverlayChildren: 0`（零串键）、文档 `Ctrl+E` 互切与暖岩/暗黑主题切换全程 `runtimeErrors: []`。

## v1.7 (2026-12-24)

### 新增与原型还原（「文档批注 · `KOKA-MKEditor`」深度交互对齐）
- **富文本编辑器四大痛点根治与原版交互还原（[DocRichEditor.tsx](src/workspaces/doc/components/DocRichEditor.tsx)）**：
  - 修复带 YAML Frontmatter 文档在原位编辑时每次输入多拼空行触发 `setContent` 导致**光标跳回首行**的隐蔽 P0 Bug。
  - 注册 `@tiptap/extension-underline` 恢复下划线格式按钮；改用 `editorRef` 彻底修复 `handlePaste` 闭包捕获 `null` 导致截图粘贴失效；补齐拖拽本地图片直接落盘 `assets/` 与 **Excel / WPS 制表符粘贴自动转为 GFM 表格**。
  - 新增**表内上下文工具条**（`＋行` / `＋列` / `−行` / `−列` / `转文本` / `删除表格`），插入表格后自动落焦首格即时唤出；新增**富文本编辑态正文右键菜单**（插入问题/分歧/提示批注、普通段落整段转为批注块）。
- **无感自动保存、`Ctrl+E` 与统一退出屏障（[DocWorkspace.tsx](src/workspaces/doc/DocWorkspace.tsx)）**：
  - 实装 2 秒防抖自动保存（带乐观并发 `mtime` 冲突保护与状态栏 `已保存 · HH:mm:ss` 显示）、切换文档与切离编辑前自动落盘，并接入三工作台统一退出/托盘落盘屏障 `quitBarrier`。
  - 还原 **`Ctrl+E`** 快捷键在「批注阅读 ↔ 富文本编辑」间丝滑互切并继承滚动进度；支持阅读态直接点击勾选正文任务清单复选框；划词浮条自动防顶部越界翻转；大纲新增 `H3` 开关与点击跳转 1.2s 柔和脉冲高亮。
- **右侧批注协作栏全功能对齐（[DocNotesPanel.tsx](src/workspaces/doc/components/DocNotesPanel.tsx)、[docHelpers.ts](src/workspaces/doc/core/docHelpers.ts)）**：
  - 连线升级为原版三态循环：**连线: 当前（默认清爽）→ 全部 → 关闭**；编辑态点击批注卡片可自动滚动定位至对应引用块并脉冲高亮。
  - 新增三档批注分块视图（**按二级分块 / 按一级分块 / 全部平铺**，带小节折叠条）、**只看无原文**筛选、一键**复制批注 Markdown 清单**、**侧栏/正文编号独立开关**、同节批注**上移/下移排序（↑/↓）**、**回复并替换原文（`⇄`）**、替换面板回复快速填入，以及收起批注栏后右下角**「显示批注 N」悬浮恢复胶囊**。
  - 顶栏新增**整宽显示切换**，底部状态栏点击字数区弹出**独立字数统计明细浮窗**；所有批注视图偏好持久化至本地。

### 测试与验证
- 前端 Vitest 提升至 **134 文件 / 1,004 项单测全绿**（新增 [v17DocParity.test.ts](tests/doc/v17DocParity.test.ts) 6 项）；`tsc --noEmit` 与 Vite 6 生产构建 0 错误。
- Rust `cargo test --workspace` **133 / 133 项单测全绿**，`cargo clippy --workspace --all-targets -- -D warnings` **0 警告**。
- `node scripts/verify-clean.mjs` 合规通过；`ego-browser` 实机验收三态连线循环、三档分块、收起悬浮胶囊、整宽切换、独立字数浮窗、`Ctrl+E` 互切、Frontmatter 输入不跳光标、插表即唤表内工具条与表格转文本全部通过。

## v1.6 (2026-12-24)

### 修复与体验优化
- **根治全局文本选择阻断 Bug**：移除 [index.html](index.html) `<body>` 上硬编码的全局 `select-none`，改由各顶栏/工具条按需声明，全面恢复「文档批注」正文划词批注、Tiptap 富文本拖选、「小说创作」正文选字以及全部只读区域文字复制能力。
- **三工作台统一退出与托盘落盘屏障（[quitBarrier.ts](src/shared/shell/quitBarrier.ts)）**：
  - 由 [App.tsx](src/App.tsx) 唯一接管 `window-hidden-to-tray` 与 `app-quit-requested` 事件，并行等待所有已注册工作台完成落盘（带 2.8 秒超时熔断保护）后再统一调用一次 `core_quit_app`，彻底根治游戏工作台先保存完毕抢先退出导致文档/小说未落盘丢稿的竞态隐患。
  - 修复 [studioStore.ts](src/shared/shell/studioStore.ts) 启动异步回水（`hydrateFromBackend`）覆盖用户已主动切换工作台的拉回竞态，并为全局 `Alt+1/2/3/W` 快捷键增加 IME 输入法组合态保护。
- **「游戏构建」主题全穿透与交互细节精磨**：
  - 在 [main.css](src/styles/main.css) 与游戏核心容器落地 `--koka-*` 语义穿透（画布背景、左右侧栏、属性检查器、底部状态栏、Controls 与 MiniMap），切换「深海青」「暖岩纸感」或用户自定义 JSON 主题时全界面和谐一致。
  - 区分游戏顶栏齿轮与弹窗标题为「画布与项目设置」并实时同步全局托盘开关，消除与「KOKAStudio 全局设置」的入口混淆。
  - 升级画布 [ContextMenu.tsx](src/workspaces/game/components/ContextMenu.tsx) 动态测量实际菜单宽高，靠近视口右/下边缘时自动翻转防裁切。
- **外置专项整改计划文档**：新增 [docs/UX-PARITY-AUDIT.md](docs/UX-PARITY-AUDIT.md) 并同步更新 [docs/ROADMAP.md](docs/ROADMAP.md) 的 `v1.6` → `v1.8` 原型还原路线图。

### 测试与验证
- 前端 Vitest 提升至 **133 文件 / 998 项单测全绿**（新增 [quitBarrierAndStore.test.ts](tests/shell/quitBarrierAndStore.test.ts) 4 项）；`tsc --noEmit` 与 Vite 6 生产构建 0 错误。
- Rust `cargo test --workspace` **133 / 133 项单测全绿**，`cargo clippy --workspace --all-targets -- -D warnings` **0 警告**。
- `node scripts/verify-clean.mjs` 合规通过；`ego-browser` 实机验收全应用选字恢复、暖岩纸感主题穿透至游戏左右侧栏/画布/状态栏与设置区分全部通过。

## v1.5 (2026-12-23)

### 新增
- **Ed25519 离线买断授权完整闭环（`crates/studio-license` + `src-tauri` + `StudioSettingsModal`）**：
  - 升级 [crates/studio-license/src/lib.rs](crates/studio-license/src/lib.rs)：引入本地单向脱敏 SHA-256 设备指纹（`get_or_create_machine_id_hash`，仅存本地随机盐，不上传明文硬件信息）、四态授权状态机（`dev_unlocked` / `trial` / `buyout_activated` / `expired_read_only`）、无外部时间依赖的 RFC3339 到期判定、设备指纹绑定校验（`verify_license_for_device`）、公共签名入口（`sign_license_payload`）及激活码在线换证与本地内置公钥二次验签落盘（`activate_online_in_dir` / `deactivate_online`）。
  - 扩展 [crates/studio-protocol/src/lib.rs](crates/studio-protocol/src/lib.rs) 与 [src-tauri/src/lib.rs](src-tauri/src/lib.rs)，新增 `license_get_machine_id`、`license_activate_online` 共 5 项 `license_*` 授权命令（全软件原生 Rust 命令总计 141 项）以及前后端共享的发卡 Webhook / 激活 / 解绑协议结构。
  - 新增 [src/shared/license/licenseClient.ts](src/shared/license/licenseClient.ts) 并全面升级 [StudioSettingsModal.tsx](src/shared/shell/StudioSettingsModal.tsx)「托盘与授权关于」页签：展示四态授权徽标、本机设备指纹与一键复制、证书详情、授权信息回执复制、**「离线证书验签（带输入即时结构预检）」与「激活码在线换证」双模式表单**、移除本机证书解绑，以及显式「本地优先、绝不锁文件承诺」。
- **独立轻量级 Rust 买断激活后端（`server/license-server/`）**：
  - 基于 **Rust + Axum 0.8 + SQLite (`rusqlite` bundled) + Ed25519** 实现独立可自托管商业化授权服务（物理隔离于桌面 Workspace，不增加桌面端体积与依赖），直接复用 `studio-protocol` 与 `studio-license` 单一权威签名逻辑。
  - 提供 4 个标准 HTTP 端点：`GET /health`、`POST /api/v1/orders/webhook`（`X-Koka-Webhook-Secret` 鉴权 + 按 `orderId` 幂等签发 `KOKA-XXXX-XXXX-XXXX` 买断激活码）、`POST /api/v1/licenses/activate`（同设备幂等续签、设备数上限 `409 Conflict` 拦截与 Ed25519 离线证书签发）、`POST /api/v1/licenses/deactivate`（解绑旧设备释放名额），并附带完整部署文档 [server/license-server/README.md](server/license-server/README.md)。
- **性能优先正式桌面安装包构建（`opt-level = 3`）**：
  - 完成 `v1.5` 最终正式发行构建：Windows NSIS 简体中文安装包 **`10.91 MiB`**（`11,436,385` 字节，`release/KOKAStudio_v1.5_x64-setup.exe`），独立主程序 **`29.12 MiB`**（`30,539,264` 字节，`release/KOKAStudio_v1.5.exe`）。

### 测试与验证
- 前端 Vitest 提升至 **132 文件 / 994 项单测全绿**（新增 `tests/license/licenseClient.test.ts` 10 项）；`tsc --noEmit` 与 Vite 6 生产构建 0 错误。
- Rust 桌面端 `cargo test --workspace` 提升至 **133 / 133 项单测全绿**；独立激活后端 `server/license-server` **5 / 5 项端到端集成测试全绿**（含真实本地 TCP 在线换证 + 停机断网离线重加载验签闭环）；桌面端与服务端两处 `cargo clippy --all-targets -- -D warnings` 均 **0 警告**；许可证审计桌面端与服务端均 **0 个强制 GPL/AGPL 依赖**。
- `node scripts/verify-clean.mjs` 合规通过（两段式版本 `v1.5`、无 AI 水印、无明文凭证、无 GPL 污染）；`ego-browser` 实机验收双模式离线买断面板、设备指纹复制、结构预检/激活/解绑恢复与三页切换保活全部通过；核验三只读源仓库（`game-canvas`、`WOC-Studio-Ri`、`KOKA-MKEditor`）保持 0 改动。

## v1.4 (2026-12-23)

### 新增
- **Rust 高性能小说实体摘要与 SQLite FTS5 全文倒排索引（`crates/novel-engine/src/fast_index.rs`）**：
  - 高速扫描小说 Vault 的 YAML Frontmatter 与中文/英文目录语义（角色 / 事件 / 势力 / 世界观 / 章节），跳过 `.git` / `.ocstudio` / `.trash` / `assets` 等无关目录并提取纯文本摘要。
  - 基于内置 SQLite `FTS5` 虚表（`unicode61`）+ 普通表中文子串 `LIKE` 双路高召回策略，配合目录指纹缓存自动感知文件变动并毫秒级重建，通过异步 `spawn_blocking` 暴露 `novel_list_entities_summary` 与 `novel_fast_search` 零阻塞命令。
- **同 IP 项目包（`koka-workspace.json`）与三工作台跨页只读联动**：
  - 新增 [crates/studio-core/src/ip_workspace.rs](crates/studio-core/src/ip_workspace.rs) 与 4 项宿主命令（`core_pick_ip_workspace_dir` / `core_open_ip_workspace` / `core_get_ip_workspace` / `core_clear_ip_workspace`），安全解析相对路径防 `../` 越界，一键初始化或绑定 `world-novel/`、`game-design/`、`docs-review/` 三子目录，并自动登记白名单与同步外部 Agent 网关；100% 兼容默认独立目录模式，随时可安全解绑。
  - 在 [StudioSettingsModal.tsx](src/shared/shell/StudioSettingsModal.tsx) 新增「同 IP 项目包」管理卡片（支持桌面目录绑定与《纸上港》跨页联动示范包体验），并在 [WorkspaceSwitcherModal.tsx](src/shared/shell/WorkspaceSwitcherModal.tsx) 底部展示当前联动状态徽标。
  - **「游戏构建」`@novel:*` 只读引用联动**：[novelRefParser.ts](src/shared/workspace-link/novelRefParser.ts)、[RefPickerPopover.tsx](src/workspaces/game/components/RefPickerPopover.tsx)、[RichMarkdownEditor.tsx](src/workspaces/game/components/RichMarkdownEditor.tsx) 与 [MarkdownPreview.tsx](src/workspaces/game/components/MarkdownPreview.tsx) 支持检索与插入 `@novel:<实体名>` 琥珀金色只读胶囊（自动忽略邮箱与代码块，不干扰既有 `@FLOW-01` 节点引用），悬停展示小说设定摘要，点击一键切入「小说创作」工作台。
  - **「文档批注」一键跨工作台快捷审稿**：[DocTopBar.tsx](src/workspaces/doc/components/DocTopBar.tsx) 目录胶囊新增「跨工作台快捷审稿」分组，支持一键将当前游戏策划导出稿（`exports/`）或小说创作目录挂载至四栏批注阅读台进行划词批注与 SVG 连线审校。

### 测试与验证
- 前端 Vitest 提升至 **131 文件 / 984 项单测全绿**（新增 `tests/workspace-link/ipWorkspaceAndCrossRef.test.ts` 15 项）；`tsc --noEmit` 0 错误；Vite 6 生产构建 0 错误。
- Rust `cargo test --workspace` 提升至 **129 / 129 项单测全绿**（新增 `fast_index` 6 项、`ip_workspace` 5 项、`studio-protocol` 1 项、`src-tauri` 1 项）；`cargo clippy --workspace --all-targets -- -D warnings` **0 警告**。
- `node scripts/verify-clean.mjs` 合规通过（两段式版本 `v1.4`、无水印、无明文凭证、无 GPL 污染）；`ego-browser` 实机验收同 IP 项目包绑定、联动状态徽标与跨工作台审稿挂载零报错通过。

## v1.3 (2026-12-23)

### 新增
- **三工作台统一 AI 配置中心与钥匙串同步**：
  - 新增 [src/shared/ai/studioAiStore.ts](src/shared/ai/studioAiStore.ts) 与 [src/shared/ai/studioAiClient.ts](src/shared/ai/studioAiClient.ts)，在 [StudioSettingsModal.tsx](src/shared/shell/StudioSettingsModal.tsx) 中新增「AI 与外部 Agent」全局设置页签（支持 Ollama / LM Studio / DeepSeek / OpenAI 兼容一键预设、Base URL、带显隐保护的 API Key、模型拉取列表与 Temperature 滑块）。
  - 后端新增 `core_sync_ai_settings_to_all` 命令，原子持久化配置并同步写入系统钥匙串供小说助手复用；前端双向打通「游戏构建」AI 配置，做到「一次配置、三页共享」。
- **「文档批注」内置流式 AI 审稿助手**：
  - 新增 [src/shared/ai/docAiReview.ts](src/shared/ai/docAiReview.ts) 与 [DocAiReviewDrawer.tsx](src/workspaces/doc/components/DocAiReviewDrawer.tsx)，集成至文档批注右侧栏（与「批注列表」无遮挡切换，零挤压正文区）。
  - 支持 4 档审稿焦点预设与自定义提问、毫秒级「停止生成」中止、高容错结构化建议解析（JSON 围栏 / 裸 JSON / Markdown 批注块回退）及一键单条/全部写入标准 `> ❓ / ⁉️ / ✦ Agent:` 批注块（自动建立原文高亮与 SVG 贝塞尔连线）。
- **统一本机外部 Agent HTTP 网关（`127.0.0.1` 防跨域 & 防 DNS 重绑定）**：
  - 新增 [crates/studio-core/src/agent_gateway.rs](crates/studio-core/src/agent_gateway.rs)，随机空闲端口绑定本地回环，写入统一发现文件 `<config_dir>/studio-agent.json`，强制校验拒绝任意 `Origin` / 外部 `Sec-Fetch-Site` 与非法 `Host` 头，2 MiB 请求体上限，并提供可实时切换的 `writesEnabled` 读写开关。
  - 统一暴露 8 个端点：`GET /api/v1/status`、`GET /api/v1/doc/{tree,file}`、`POST /api/v1/doc/{annotate,append-note}`（含 `409 Conflict` 毫秒级乐观并发冲突保护）、`GET /api/v1/game/state`、`POST /api/v1/game/patch`（投递 `.agent_bridge/inbox`）与 `GET /api/v1/novel/status`；设置页提供一键复制三合一接入提示词。

### 测试与验证
- 前端 Vitest 提升至 **130 文件 / 969 项单测全绿**（新增 `tests/ai/studioAiAndReview.test.ts` 15 项）；`tsc --noEmit` 0 错误；Vite 6 生产构建 0 错误。
- Rust `cargo test --workspace` 提升至 **116 / 116 项单测全绿**（含 8 项真实本地 TCP 网关防跨域/防重绑定/冲突检测/投递补丁集成测试）；`cargo clippy --workspace --all-targets -- -D warnings` **0 警告**。
- `node scripts/verify-clean.mjs` 合规通过（两段式版本 `v1.3`、无水印、无明文凭证、无 GPL 污染）；`ego-browser` 实机验收全局 AI 设置与文档 AI 审稿面板零报错通过。

## v1.2 (2026-12-23)

### 新增
- **完整迁入并上线第三页面「小说创作」工作台（`WOC-Studio-Ri v6.2` 完整能力）**：
  - **`crates/novel-engine` 与 `src-tauri` 73 项小说及助手原生命令**：完整集成 Vault 磁盘扫描/原子写/乐观并发与回收站引擎、JSONL 创作时间线日志、本机 `127.0.0.1` 免令牌防跨域 Agent HTTP 网关、SQLite 对话与草稿库、系统钥匙串（`keyring`）API Key 托管、`create_demo_vault`（示例库目录 `KOKAStudio 小说示例`）及面向全应用的 Windows WebView2 浏览器加速键拦截（禁用 F5/Ctrl+R/Ctrl+P 误刷新）。全软件原生 Rust 命令总计 130 项，零命名冲突、0 GPL 依赖。
  - **775 个前端文件完整平移 + 零依赖减配（性能与 UX 优先）**：基于 `@/*` 路径别名无缝迁入《纸上港》示例库、角色/事件/势力/世界观、7 档时间线与按日大事年表、关系图、画布索引、灵感便签、回收站与多格式导出；完整保留 `public/fonts/oc-serif.woff2` 可变衬线字体与默认占位图标资源；替换全部 2 处 `next/dynamic` 为轻量 `React.lazy` 包装并彻底清除 10 个文件中的 `@capacitor/*` 移动端残留。
  - **CSS 严密作用域隔离与三合一外壳深度融合**：`novel-scoped.css` 通过 `@reference` 将全部 `--oc-*` 主题令牌与基础样式严格收拢至 `.ws-novel` 容器内（构建产物 unscoped 泄露命中为 0），在顶栏 `MenuBar` 与选库闸门 `VaultGate` 左上角统一嵌入 `<StudioCornerTrigger />` 与 `./icons/woc-novel.svg` 原项目图标，隐藏重复自绘窗口控制键，并为全部快捷键与右键拦截添加前台工作台门控与统一 `app-quit-requested` 落盘屏障协同。
- **性能优先桌面端正式构建（`opt-level = 3`）**：
  - 完成 `npm run tauri:build` 正式发行构建，产出简体中文 Windows NSIS 安装包 **`10.71 MiB`**（`11,235,473` 字节，`release/KOKAStudio_v1.2_x64-setup.exe`）与独立主程序 **`28.37 MiB`**（`29,747,712` 字节，`release/KOKAStudio_v1.2.exe`）。

### 修复
- **多工作台保活切换回「文档批注」时 SVG 连线即时重绘**：在 `DocWorkspace` 中监听 `useStudioStore.activeWorkspace`，从 `hidden` 保活态切回文档批注页时 0 延迟重新绘制原文贝塞尔连线，彻底消除隐藏期间 `ResizeObserver` 清空 SVG 后的空白延迟。

### 测试与验证
- 前端 Vitest 提升至 **129 文件 / 954 项单测 100% 通过**（外壳 4 项 + 游戏构建 55 项 + 文档批注 31 项 + 小说创作 864 项）；`tsc --noEmit` 0 错误；Vite 6 生产异步分包构建 0 错误（入口 chunk 仅 40.89 kB）。
- Rust `cargo test --workspace` 提升至 **106 / 106 项单测 100% 通过**（`novel-engine` 62 + `game-engine` 16 + `doc-engine` 11 + `studio-core` 9 + `studio-license` 3 + `studio-protocol` 3 + `koka-studio` 2）；`cargo clippy --workspace --all-targets -- -D warnings` **0 警告**；`cargo metadata` 审计 **0 GPL 依赖**。
- `node scripts/verify-clean.mjs` 合规校验通过（两段式版本 `v1.2`、无 AI 水印、无明文凭证、无 GPL 代码污染）；`ego-browser` 实机核验三工作台来回保活切换、保活切回连线重绘、零样式串色、主题热替换与零运行时错误全部通过。

## v1.1 (2026-12-23)

### 新增
- **洁净室重构并上线「文档批注」工作台（`KOKA-MKEditor` 兼容 · 0 行 GPL 代码）**：
  - **`crates/doc-engine` 与 `src-tauri` 18 项 `doc_*` 原生命令**：实现递归目录树扫描与排序、毫秒级乐观并发 `expectedMtimeMs` 冲突拦截原子保存、安全新建/重命名/删除、SHA-256 内容寻址图片落盘去重（≤ 8 MiB 白名单）、`notify` 原生目录监听（150ms 防抖推送 `"doc-fs-changed"`）、免弹窗（`CREATE_NO_WINDOW`）内置 Git 快照/历史恢复与按 `mtime` 缓存的 Typst CLI 编译预览。
  - **四栏自适应工作台与 SVG 贝塞尔原文连线**：采用新图标 `assets/icons/mkeditor-doc.svg` 与 `game-canvas` 统一工程视觉风格（消费 `--koka-*` 可替换主题引擎），整合左侧文件树（收藏/过滤/新建/重命名/删除）、可折叠 H1–H3 大纲竖条、中央三态视图（批注阅读 / Tiptap v3 所见即所得富文本 / Markdown 源码 + Typst 分栏预览）与右侧 340px 批注协作栏。
  - **100% 兼容原有批注语法与工作流**：支持正文内嵌 `❓ 问题`、`⁉️ 分歧`、`💬 回答`、`[!TIP]`/`💡 提示`、`🖍️`/`❝ 旧批注`、`Agent:` 前缀、`原文：…` 同文序号锚定、`✅` 采纳回复线程、划词悬浮批注工具条、原文高亮与实时 SVG 五色贝塞尔连线、一键安全替换原文、图片占位 MD / 自包含 HTML / 零依赖 ZIP 导出及中英文字数统计。
- **性能与 UX 优先原则升级**：
  - 将 Rust 发布配置调整为 `opt-level = 3` 性能优先档，不以牺牲执行速度或交互体验换取体积压缩；为四栏文档工作台引入视口自适应防挤压收放逻辑。

### 修复
- **React StrictMode 下 SVG 连线 `rAF` 锁死修复**：修复 `DocWorkspace` 卸载清理取消 `requestAnimationFrame` 时未重置 `rafIdRef.current = null` 导致连线不重绘的问题，改为立即重绘叠加 `rAF` 节流，保障宽/窄屏下连线 0 延迟丝滑呈现。

### 测试与验证
- 前端 Vitest 提升至 **15 文件 / 90 项单测全绿**（新增 `tests/doc/` 31 项批注、块编辑、导出与字数统计单测）；Vite 6 生产构建 0 错误。
- Rust `cargo test --workspace` 提升至 **45 / 45 项单测全绿**（新增 `doc-engine` 11 项、协议与 `doc_watcher` 过滤单测）；`cargo clippy --workspace --all-targets -- -D warnings` **0 警告**。
- `node scripts/verify-clean.mjs` 合规校验通过（两段式版本 `v1.1`、0 行 `mdhouse` GPL 引用、无 AI 水印）；`ego-browser` 在 `1440×900` 实机核验四栏布局、原文高亮、五色 SVG 贝塞尔连线、Tiptap v3 富文本编辑态及切回「游戏构建」双页保活全部通过。

## v1.0 (2026-12-23)

### 新增
- **三合一桌面架构与 Cargo Workspace 七模块底座**：
  - 建立 `KOKAStudio` 7 模块 Rust Cargo Workspace（`studio-protocol` 共享协议、`studio-license` Ed25519 离线买断验签、`studio-core` 目录白名单/原子写/本机无代理直连 AI SSE 流式连接池、`game-engine` 游戏画布引擎、`doc-engine` 文档批注引擎底座、`novel-engine` 小说创作引擎底座、`src-tauri` Tauri v2 桌面宿主）。
  - 基于 `assets/icons/koka-studio.svg` 生成全套多尺寸桌面、系统托盘与 Windows NSIS 安装包图标，实现单实例唤醒、系统托盘后台驻留（右键支持快速切换三大工作台）及 4 秒 `app-quit-requested` 退出落盘屏障。
- **左上角主图标切换入口与全局设置双控机制**：
  - 应用左上角固定放置三合一主图标入口（`StudioCornerTrigger`），点击弹出「切换工作台页面」（`WorkspaceSwitcherModal`），直观展示「游戏构建」「文档批注」「小说创作」三张卡片、各自专属矢量图标、当前激活态、未保存草稿标记与 `Alt+1/2/3` 快捷键。
  - 默认启动自动打开「游戏构建」页面，同时支持在切换页卡片与全局设置面板中随时切换当前页面或修改下次默认启动页面。
- **`game-canvas` 工程视觉风格与可扩展 UI 主题替换系统**：
  - 建立基于 `--koka-*` CSS 语义令牌的 `ThemeRegistry` 主题引擎，内置 `gamec-dark`（节点地图深色工程，默认）、`gamec-light`（清爽浅色）、`gamec-ocean`（深海青）、`gamec-warm`（暖岩纸感）4 套主题，并提供 JSON 主题模板导出与自定义主题包校验导入替换接口。
- **完整迁入「游戏构建」工作台（`game-canvas v3.0` 基线）**：
  - 完整迁入自由块可视化节点画布、全局数值总表、框选多节点对齐/分布与跨画布整组复制粘贴、分组框 Sub-Flows、Tiptap v3 所见即所得原位编辑器、外部 JSON/CSV 游戏引擎数据表安全绑定与双向 Diff 同步、`.agent_bridge` 目录信箱、版本快照与施工包导出，全部 32 项 IPC 命令统一归入 `game_*` / `core_*` 命名空间并增加多工作台保活后台防串键门控。

### 测试与验证
- 前端 Vitest **12 文件 / 59 项单测全绿**；Vite 6 生产分包构建 0 错误。
- Rust `cargo test --workspace` **33 / 33 项单测全绿**（含本地真实 TCP HTTP SSE 跨分片中文流式解析、毫秒级流中断与 Ed25519 离线验签闭环）；`cargo clippy --workspace --all-targets -- -D warnings` **0 警告**。
- `node scripts/verify-clean.mjs` 合规校验通过（两段式版本号、无 AI 水印、无明文凭证、无 GPL 代码污染）；`ego-browser` 实机核验默认启动页、左上角主图标切换弹层与 UI 主题替换全部通过。
