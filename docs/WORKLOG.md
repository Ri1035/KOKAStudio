# KOKAStudio 工程执行与验证日志 (WORKLOG)

本文件记录每次阶段性实施的同步基线、关键技术决策、自验证数据与版本提交检查，防止长周期开发上下文丢失。

---

## 2026-12-24 — `v2.4` 全面深度 Bug 审计修复、三工作台联动全测、精品 README 与 GitHub Release 发行

- **专项计划与全面审计**：
  - 编写 [docs/V24-PLAN.md](V24-PLAN.md)，执行全项目自动化静态扫描（确认前后端 **152 个 Tauri IPC 命令 100% 匹配**、三大工作台全局键盘/粘贴监听全部受活跃门控隔离）并逐模块深审核心源码，实锤并彻底根治 **8 项 P0/P1 真 Bug**：
    1. `src/workspaces/game/adapters/fsAdapter.ts`：补齐 `groupNode` 缺失 `blocks` 防御与规整，消除桌面端打开随包游戏示例时的 `TypeError` 崩溃；
    2. `scripts/generate-examples.mjs` & `examples/游戏构建-全功能示例/project.json`：100% 对齐 `schema.ts`（修复 `fileBinding.filePath`、合法枚举、图片块字段、`groupNode` 完整数据、新增 `RULE-01` 红线锁与 `PORTAL-01` 跨画布传送门），重新生成 87 个随包文件；
    3. `crates/studio-core/src/maintenance.rs`（游戏巡检）：完整兼容标准 `data.portalTarget.{canvasId,nodeId}`、`block.kind` 与 `block.fileBinding.filePath`；
    4. `crates/studio-core/src/maintenance.rs`（小说巡检）：补齐 YAML 多行 `aliases:` 与多字段附件 URL 解析，真实随包 87 文件示例实现 **0 断链、0 缺图、0 误报孤立附件**；
    5. `src/workspaces/doc/core/exportMd.ts` & `DocWorkspace.tsx`：支持子目录文档合法 `../assets/...` 父级回溯同时阻断越出工作区根目录的目录穿越，并修正图文 ZIP 内 Markdown 路径保留子目录层级；
    6. `src/workspaces/doc/core/docAssets.ts` & `DocWorkspace.tsx`：补齐中文/空格 URL 解码，并在导出自包含 HTML / 图文 ZIP 时自动将本地图片内联为 Base64 `data:` URI 并同步打包原图；
    7. `src/workspaces/novel/features/novel/components/ChapterEventLinks.tsx`：补充 `DATA_UPDATED_EVENT` 监听与 `entry.id` 依赖，修复新建事件或切换 Vault 后关联列表陈旧问题；
    8. `src/workspaces/novel/features/novel/epub.ts`：同步扫描章节正文 Markdown 内联 `![...](src)` 图片并纳入 EPUB 资源清单，防止正文内联插图丢失。
- **全功能端到端回归与品牌视觉升级**：
  - 新增 `tests/v24/allWorkspacesEndToEnd.test.ts` 4 大端到端测试与 Rust 2 项巡检单测，同步更新 `tests/doc/exportAndWordCount.test.ts` 与 `tests/shell/v20ExamplesAndLinks.test.ts` 边界断言。
  - 原创绘制 [assets/banner.svg](../assets/banner.svg) 品牌横幅（`1280×360`）并全面重构美化 [README.md](../README.md)。
- **全量测试、正式打包、卸载重装实机验证与 GitHub Release**：
  - `npm test`：**141 files / 1,038 tests passed**；`tsc --noEmit` & `npm run build`：0 errors。
  - 桌面端 `cargo test --workspace`：**142 tests passed**；激活后端 `server/license-server` `cargo test`：**5 tests passed**；`cargo clippy --workspace --all-targets -- -D warnings`：**0 warnings**（合计 **1,185 / 1,185 全绿**）。
  - `npm run verify:clean`：`v2.4` 合规校验通过；三大只读源仓库保持 `CLEAN`（0 改动）。
  - `npm run tauri:build`（`opt-level = 3` 性能优先 + 方案 3 纯离线零依赖正式构建，不内置 Typst 引擎）：
    - NSIS 简体中文纯离线安装包：`310,864,437` 字节（**`296.46 MiB`**，`release/KOKAStudio_v2.4_x64-setup.exe`，SHA-256: `00299A47291AF5B7D41B4C46E2A76F04437335F6FA7CA5784310A06216F9F00B`）
    - 单文件绿色主程序：`31,649,280` 字节（**`30.18 MiB`**，`release/KOKAStudio_v2.4.exe`，SHA-256: `2A8C118038A0B3B3F73B10200ECD1BB170E713F4D90ACA76BF5651857E8A3D46`）
    - 已清理 `release/KOKAStudio_v2.3*` 旧归档。
  - 本机静默彻底卸载旧版 `KOKAStudio 2.3.0`（保留 `节点地图-KOKA 3.0.0`）→ 全新静默安装 `KOKAStudio_v2.4_x64-setup.exe /S` → 实机启动 `C:\Users\29969\AppData\Local\KOKAStudio\koka-studio.exe` 核验：`DisplayVersion: 2.4.0`、无冗余 `typst.exe`、`examples/` 87 文件与 `fileBinding` / `PORTAL-01` 完整落盘、原生窗口标题 `KOKAStudio v2.4`、双本机网关 `/api/v1/status` 实时返回 `200 OK`。

---

## 2026-12-24 — `v2.3` 文档批注原型深度还原、全实例示例重构与方案 3 纯离线零依赖桌面交付

- **专项计划与范围确认**：
  - 编写 [docs/V23-PLAN.md](V23-PLAN.md)，按用户明确指示落实：**方案 3 纯离线零依赖分发**（不内置 Typst 二进制，保留本机可选 Typst CLI 调用并放行桌面端 CSP `frame-src/object-src blob:`）、**文档批注对标只读源 `KOKA-MKEditor` 深度还原**、**全实例交互示例重构**；小说工作台继续保持轻小说精简模式，跨页同 IP 联动与商业化买断上线保持底层占位。
- **核心落地内容**：
  - **文档批注双向跳转与富文本编辑深度还原**：
    - `src/workspaces/doc/core/notes.ts` 新增 `findQuoteRangeInEditor()`（跳过 `blockquote` 精准定位正文同词第 `N` 处原文）；
    - `src/workspaces/doc/doc.css` 补齐 `.koka-doc-tiptap .koka-tiptap` 全套 Markdown 原位排版与五色批注块（`data-note-kind`）样式及强化 `.is-jump-highlight` 脉冲高亮；
    - `src/workspaces/doc/components/DocNotesPanel.tsx` 修复点击整张卡片与顶部定位徽标即触发 `onSelectNote` + `onJumpToQuote`（无原文批注亦必跳），激活项所在分组折叠时自动展开并滚动定位；
    - `src/workspaces/doc/components/DocRichEditor.tsx` 补齐撤销/重做、自定义行列数插表面板（2–12 行 × 2–8 列）、批注块五色标注、光标批注上下文操作条与原位紧凑新建批注弹层（彻底消除硬编码占位符）；
    - `src/workspaces/doc/DocWorkspace.tsx` 升级 `handleJumpToQuote()` 为三态全场景定位，放通编辑态 SVG 贝塞尔连线与滚动实时重绘，并新增 `Alt + ↑ / ↓` 批注巡航快捷键。
  - **全实例示例重构**：
    - `scripts/generate-examples.mjs`（刷新 `examples/` 共 87 文件）与 `src/workspaces/doc/adapters/docAdapter.ts` 均将首篇文档升级为「讲解 + 活体实例」配套版本，单篇覆盖 `❓`/`⁉️`/`💬`/`[!TIP]`/`🖍️` 五色实例、多轮回复 `✅` 采纳、同词多次锚定、一键替换原文与无原文独立批注，并修复两处 `.typ` 示例中的数学公式为标准 Typst 语法。
  - **方案 3 纯离线零依赖分发**：
    - `src-tauri/tauri.conf.json` 启用 `webviewInstallMode: { "type": "offlineInstaller", "silent": true }` 并补充 PDF 预览 CSP 规则；新增 `src-tauri/tauri.lite.conf.json` 与 `tauri:build:lite` 作为轻量联网引导可选项。
- **全量测试、正式打包与本机实机验收**：
  - `npm test`：**140 files / 1,034 tests passed**（新增 `tests/v23/docInteractionsAndExamples.test.ts` 4 项）；`tsc --noEmit` & `npm run build`：0 errors。
  - 桌面端 `cargo test --workspace`：**140 tests passed**；激活后端 `server/license-server` `cargo test`：**5 tests passed**；`cargo clippy --workspace --all-targets -- -D warnings`：**0 warnings**。
  - `npm run verify:clean`：`v2.3` 合规校验通过；三大只读源仓库均保持 `CLEAN`（0 改动）。
  - `npm run tauri:build`（`opt-level = 3` 性能优先 + 方案 3 纯离线零依赖正式构建）：
    - NSIS 简体中文纯离线安装包：`310,857,121` 字节（**`296.46 MiB`**，`release/KOKAStudio_v2.3_x64-setup.exe`，内嵌微软完整离线 WebView2 安装器与 87 个示例文件）
    - 独立主程序：`31,641,088` 字节（**`30.18 MiB`**，`release/KOKAStudio_v2.3.exe`）
    - 已清理 `release/KOKAStudio_v2.2*` 旧归档，保留本机独立旧软件 `节点地图-KOKA 3.0.0`。
  - 本机静默安装 `KOKAStudio_v2.3_x64-setup.exe /S`（耗时 `21.83s`，自动跳过已有 WebView2）并直接启动 `C:\Users\29969\AppData\Local\KOKAStudio\koka-studio.exe` 实机核验：`DisplayVersion: 2.3.0`、安装目录无冗余 `typst.exe`、`examples/` 87 文件与全部五类批注实例完整落盘、原生窗口 `KOKAStudio v2.3` 及双本机网关实时返回 `200 OK`。

---

## 2026-12-24 — `v2.2` 本地健康巡检、增量 ZIP 备份安全回滚、可视化 UI 主题工坊与桌面正式交付

- **范围与架构落地**：
  - **Rust 维护引擎（`crates/studio-core/src/maintenance.rs` + `studio-protocol` + `src-tauri`）**：
    - 为 `studio-core` 接入工作区 `zip` / `sha2` / `walkdir` / `regex`，实现三工作台统一健康巡检（游戏失效传送门/缺图/缺外部表/孤立附件、文档缺图/孤立附件、小说 `[[断链]]`/缺附件/孤立附件，兼容单项目目录与默认存储总目录自动探测）、孤立附件安全移入 `.koka_trash_audit/<时间戳>/`（二次路径保护绝不硬删）、带每文件 SHA-256 与相对上次增量统计的 Deflate ZIP 备份及防 Zip Slip + 回滚前 `pre-restore-safety-*.zip` 保护快照的一键回滚。
    - 协议扩展 `StudioShellSettings`（`backupDir` / `backupReminderDays` / `lastBackupAtMs`）及 12 项巡检/备份 DTO，并在 `src-tauri` 注册 6 项 `core_*` 命令。
  - **前端主题工坊与巡检维护界面**：
    - 新建 `src/shared/theme/themeWorkshop.ts` 与 `src/shared/shell/ThemeWorkshopPanel.tsx`：5 核心色智能派生 13 项色板、4 套调色盘灵感、WCAG 2.1 对比度评级、三合一微缩实时预览、全局试看与桌面端原生导出 JSON。
    - 新建 `src/shared/shell/MaintenancePanel.tsx` 并在 `StudioSettingsModal` 左侧栏新增独立「巡检与备份」页签，整合统一巡检、孤立附件勾选安全回收、崩溃草稿清理、自选备份目录、定期备份提醒周期、历史 ZIP 备份清单与二次确认安全回滚。
- **全量测试与正式打包实机验证**：
  - `npm test`：**139 files / 1,030 tests passed**（新增 `tests/v22/themeWorkshopAndMaintenance.test.ts` 6 项）；`tsc --noEmit` & `npm run build`：0 errors。
  - 桌面端 `cargo test --workspace`：**140 tests passed**；激活后端 `server/license-server` `cargo test`：**5 tests passed**；`cargo clippy --workspace --all-targets -- -D warnings`：**0 warnings**。
  - `npm run verify:clean`：`v2.2` 合规校验通过；三大只读源仓库核验 0 改动。
  - `npm run tauri:build`（`opt-level = 3` 性能优先正式构建）：
    - NSIS 简体中文安装包：`11,767,087` 字节（**`11.22 MiB`**，`release/KOKAStudio_v2.2_x64-setup.exe`）
    - 独立主程序：`31,639,040` 字节（**`30.17 MiB`**，`release/KOKAStudio_v2.2.exe`）
    - 已清理 `release/KOKAStudio_v2.0*` 旧归档，保留 `节点地图-KOKA 3.0.0`。
  - 本机静默安装 `KOKAStudio_v2.2_x64-setup.exe /S` 并直接启动 `C:\Users\29969\AppData\Local\KOKAStudio\koka-studio.exe` 实机核验：`DisplayVersion: 2.2.0`、`examples/` 87 文件完整嵌套目录树、主窗口标题 `KOKAStudio v2.2` 及双本机网关实时响应正常。

---

## 2026-12-24 — `v2.1` 高保真多格式导出与排版体验深化（保持轻小说精简模式）

- **专项计划外置**：编写 [docs/V21-V22-PLAN.md](V21-V22-PLAN.md)，明确保持原 `WOC-Studio-Ri` 轻小说精简模式、跨页同 IP 联动与买断上线保持占位。
- **核心落地内容**：
  - **小说创作**：新增零依赖标准 EPUB 3.0 电子书生成器（`features/novel/epub.ts`），增强 DOCX/PDF/MD/TXT 封面扉页、目录页、章节大纲附带与卷章分页配置并实时反映于左侧预览，全格式升级为桌面端原生保存框落盘（`save_bytes`）。
  - **游戏构建**：新增全画布无损矢量 SVG 与 2x 高清 PNG 长图导出（`utils/canvasVisualExporter.ts`），新增按分组框生成结构化策划书 `DESIGN_DOC.md`，升级外部 JSON/CSV 同步弹窗为逐单元格对照表 + 变更筛选 + 展开全部 + 摘要复制。
  - **文档批注**：升级自包含 HTML 导出支持「浅色 / 暗黑 / 印刷纸张」三套主题与离线切肤/打印栏并接入桌面原生保存框；新增 `typstDiagnostics.ts` 与带行号槽/错误行高亮的 `DocTypstView`，支持点击编译诊断直达源码出错行。
- **自验证记录**：
  - `npm test`：**138 files / 1,024 tests passed**（新增 `tests/v21/exportAndTypst.test.ts` 5 项）；`tsc --noEmit` & `npm run build`：0 errors。
  - `cargo test --workspace`：**136 tests passed**；`cargo clippy --workspace --all-targets -- -D warnings`：**0 warnings**；`npm run verify:clean`：`v2.1` 通过。

---

## 2026-12-24 — `v2.0` 随包全功能示例（`examples/`）、三工作台联动根治、小说纯桌面端整合与精品 README 交付

- **专项计划外置与文档升级**：编写 [docs/V20-PLAN.md](V20-PLAN.md)，全面重构美化 [README.md](../README.md)，并在 [docs/ROADMAP.md](ROADMAP.md) 更新桌面端直调纪律与 `v2.1` ~ `v2.3` 下一阶段演进规划。
- **两项确认事项落地**：
  1. 本机独立软件 `节点地图-KOKA 3.0.0` 保持原样未动；
  2. 旧遗留目录 `release/KOKAStudio 小说示例` 及 `release/KOKAStudio_v1.9*` 已彻底清理。
- **核心落地内容**：
  - **随包全功能示例目录 `examples/`（87 个文件）**：编写确定性生成脚本 `scripts/generate-examples.mjs` 生成三工作台全功能示例母版（文档批注 7 文件含 5 篇多层级文档+2 张矢量图 / 小说创作 75 文件完整原生 Vault 含双国、5 角色、11 事件、6 词条、高清矢量海湾地图与标注、3 卷 10 章带显式关联事件、3 纪元、5 世界线、2 自由画布、26 张矢量插图 / 游戏构建 4 文件含双画布、CSV 绑定表、矢量流程图与导出示范）。
  - **Rust 底座与 Tauri 资源打包**：新增 `core_get_bundled_examples_info` / `core_install_bundled_example` / `core_open_bundled_examples_dir`；为 `novel-engine` 与宿主启动补全 `asset_protocol_scope().allow_directory(..., true)` 根治桌面端小说图片 403 裂图；**桌面端实机安装核验首次捕获 Tauri v2 `"../examples/**/*": "examples/"` glob 拍扁子目录问题，立即按官方文档修正为目录斜杠映射 `"../examples/": "examples/"` 并干净重装验证完整嵌套目录树（含 `.ocstudio/` 隐藏目录）100% 原样释放！**
  - **三工作台内部联动修复**：文档批注新增 `docAssets.ts` 与原生 `DocImage` Tiptap 节点修复阅读态/编辑态本地相对路径配图并保持源码无损；小说创作修复引用中心补齐角色与词条结构化关系、`ChapterEventLinks` 关联事件胶囊点击直达事件详情、`storage.ts` + `CanvasIndexView` 支持 `.ocstudio/canvases.json` 便携双画布随库导入与换库自动重载、`AppShell` 换库强制刷新世界线与信息组、`map/services.ts` 放行 `.svg` 底图。
  - **小说工作台去 Web 端并全面整合至桌面端**：移除 `AppShell` 的 `DevMockBadge`、`VaultGate` 的浏览器自动播种与脱离磁盘的 `demoBypass`、`CanvasIndexView` 的 `key === 'mock'` 分支及 `AgentTab`/`AnimationBlock` 浏览器预览提示；统一顶栏指南弹窗与「文件 › 载入示例小说…」菜单均纯桌面端直连随包全功能示例。
- **全链路自验证、正式打包与桌面端直接实机调试记录**：
  - `npm test`：**137 files / 1,019 tests passed**（新增 `tests/shell/v20ExamplesAndLinks.test.ts` 真解析校验三套磁盘全功能示例 0 坏链 0 裂图）；`tsc --noEmit` & `npm run build`：0 errors。
  - 桌面端 `cargo test --workspace`：**136 tests passed**；激活后端 `server/license-server` `cargo test`：**5 tests passed**；`cargo clippy --workspace --all-targets -- -D warnings`：**0 warnings**。
  - `npm run verify:clean`：`v2.0` 合规校验通过；三个只读源仓库（`game-canvas`、`KOKA-MKEditor`、`WOC-Studio-Ri`）核验均 **0 改动**。
  - `npm run tauri:build`（`opt-level = 3` 性能优先正式构建）：
    - NSIS 简体中文安装包：`11,534,058` 字节（**`11.00 MiB`**，`release/KOKAStudio_v2.0_x64-setup.exe`）
    - 独立主程序：`30,725,632` 字节（**`29.30 MiB`**，`release/KOKAStudio_v2.0.exe`）
  - **本机安装与桌面端直接实机调试**：静默安装 `KOKAStudio_v2.0_x64-setup.exe /S`（`ExitCode: 0`），注册表更新为 `KOKAStudio 2.0.0`，桌面 `KOKAStudio.lnk` 刷新，`C:\Users\29969\AppData\Local\KOKAStudio\examples\` 实测完整释放 87 文件与全部嵌套目录；直接启动 `koka-studio.exe` 验证原生主窗口标题 `KOKAStudio v2.0`、PID 与 `studio-agent.json` 一致、统一网关与小说 Agent 双服务就绪且 `/api/v1/status` 返回 `{"ok":true,"running":true}`。

---

## 2026-12-24 — `v1.9` 双层设置分离、原生可拖拽侧栏、引导示例、存储路径与崩溃保护交付及本机换新

- **专项计划外置**：编写 [docs/V19-PLAN.md](V19-PLAN.md)（含完整跨工作台统一术语表与七大交付项）并同步 [docs/ROADMAP.md](ROADMAP.md)。
- **核心落地内容**：
  - **暂缓联动默认收敛**：`studioStore.ipLinkFeatureEnabled` 默认置为 `false`，收敛主设置、切换页与文档顶栏的跨页联动入口，底层代码与单测完整保留待后续开启。
  - **双层设置彻底区分与版本透传**：左上角常驻 `KOKAStudio v1.9` 与独立「主设置」快捷按钮；主设置新增「存储与崩溃保护」页签与三引擎版本构成卡；三工作台分别正名为「游戏画布设置」「文档批注偏好（全新独立弹窗）」「小说创作设置（入口更名创作设置）」并移除游戏重复托盘/主题/AI 表单。
  - **原生侧栏还原**：游戏构建左侧栏升级 180–400px 拖拽缩放 + 双击复位 240px；文档批注文件树/大纲/批注三侧栏全量支持拖拽缩放 + 双击复位 + SVG 连线重绘 + `Ctrl+\` 切换；小说创作顶栏新增侧栏折叠按钮与非编辑器态 `Ctrl+B` 并无损保护 `body.style`。
  - **新手引导与示例**：新建 `workspaceGuides.ts` 与 `WorkspaceGuideModal.tsx`，三工作台顶栏统一提供「指南」与一键「加载内置示例」；文档示范库新增 `00-使用指南.md` 并为旧版缓存一次性补齐。
  - **存储路径与全量崩溃保护**：Rust 新增 `core_get_storage_paths` / `core_pick_storage_dir` / `core_ensure_and_open_storage_dir`，统一默认目录 `<系统文档>\KOKAStudio\{游戏构建,文档批注,小说创作}`，修复 `create_demo_vault` 不再写入 `.exe` 安装目录旁；前端新增三工作台独立 `WorkspaceErrorBoundary` 与文档批注 600ms 节流 `docCrashRecovery` 草稿恢复横幅。
- **实机抓 Bug 收获**：
  - `ego-browser` 实机首次点击主设置按钮即捕获 `StudioSettingsModal` 中一处 `useEffect` 误置于 `if (!open) return null` 后导致的 React Hooks 顺序异常，立即前移修复并补充闭合→展开回归单测。
  - 实机核验发现老版本 `localStorage` 示范库缓存未包含新增的 `00-使用指南.md` 且文档文件树在 `< 1040px` 窗口下自动隐藏，随即将阈值优化为 `860px` 并加入一次性升级补齐逻辑，随后全链路实机验收一次全绿。
- **全链路自验证、正式打包与本机安装记录**：
  - `npm test`：**136 files / 1,016 tests passed**（新增 `tests/shell/v19ParityAndIsolation.test.tsx` 6 项）；`tsc --noEmit` & `npm run build`：0 errors。
  - 桌面端 `cargo test --workspace`：**135 tests passed**；激活后端 `server/license-server` `cargo test`：**5 tests passed**；两处 `cargo clippy --all-targets -- -D warnings` 均 **0 warnings**。
  - `npm run verify:clean`：`v1.9` 合规校验通过；三个只读源仓库（`game-canvas`、`KOKA-MKEditor`、`WOC-Studio-Ri`）核验均 **0 改动**。
  - `ego-browser` 全链路终检全绿：`cornerVersion: "v1.9"`、主设置与存储页签/版本卡/联动隐藏全通过、游戏左栏拖拽 `240 → 300 → 240`、文档文件树拖拽 `295 → 350` 与批注栏拖拽 `390 → 440` 及崩溃草稿横幅恢复/忽略、小说创作设置宽度 `571px` 与顶栏侧栏折叠、三套指南弹窗全部通过，全程 `runtimeErrors: []`。
  - `npm run tauri:build`（`opt-level = 3` 性能优先正式构建）：
    - NSIS 简体中文安装包：`11,463,937` 字节（**`10.93 MiB`**，`release/KOKAStudio_v1.9_x64-setup.exe`）
    - 独立主程序：`30,585,344` 字节（**`29.17 MiB`**，`release/KOKAStudio_v1.9.exe`）
  - **本机旧版清理与安装更新**：清理 `release/` 下 `v1.2` / `v1.5` / `v1.8` 旧版产物及桌面过期 `KOKAStudio_v1.2.exe - 快捷方式.lnk`，静默安装 `KOKAStudio_v1.9_x64-setup.exe /S`（`ExitCode: 0`，安装至 `C:\Users\29969\AppData\Local\KOKAStudio`，注册表 `DisplayVersion: 1.9.0`，桌面更新为 `KOKAStudio.lnk`；独立旧软件 `节点地图-KOKA 3.0.0` 保持未改动）。

---

## 2026-12-24 — `v1.8` 小说创作深度隔离根治、三工作台全链路终检与性能优先正式打包交付

- **核心修复与优化**：
  - 根治 `DialogContent` 的 `sm:max-w-sm` 压窄调用方弹窗宽度 Bug，并升级 `SettingsDialog` 为 `sm:max-w-xl`（桌面实机由 `384×748` 恢复至 `576×748`）。
  - 全面为小说工作台 20+ 个组件与 Hook 的全局事件监听器（特别是 `useImagePasteDrop` capture 粘贴/拖图、`CoverFlow` capture 滚轮、`FindReplaceBar`、`OutlinePanel`、`use-dismissable-layer`、`use-menu-keyboard`、`CategoryDialog`、`MapView`/`MapAnchorPicker`/`MapControlBar`/`MapDetailDialog`、`RelationGraph`、`TrashView`、`VaultOverlay`、`ExportCenter`、`TemplateComposer`、`list-dnd`、`FullscreenViewer`、`useMobileSelectionEvents`、`primitives` 等）补齐 `isNovelInteractionActive()` 后台守卫。
  - 修复 `RelationGraph` 拖影 Portal 泄露至 `document.body` 的问题并收口至 `#overlay-root`；修复 `FullscreenViewer`/`ImageCropper` 对 `document.body.style.overflow` 的破坏性清空为无损保存还原；为小说主内容区补充 `select-text`。
- **全链路自验证与正式打包记录**：
  - `npm test`：**135 files / 1,010 tests passed**（新增 `tests/novel/v18StudioIsolation.test.tsx` 6 项）；`tsc --noEmit` & `npm run build`：0 errors。
  - 桌面端 `cargo test --workspace`：**133 tests passed**；激活后端 `server/license-server` `cargo test`：**5 tests passed**；两处 `cargo clippy --all-targets -- -D warnings` 均 **0 warnings**。
  - `npm run verify:clean`：`v1.8` 合规校验通过；三个只读源仓库（`game-canvas`、`KOKA-MKEditor`、`WOC-Studio-Ri`）核验均 **0 改动**。
  - `ego-browser` 三工作台终检通过：`novelSettingsDialogRect: 576×748`、`insideOverlayRoot: true`、`insideWsNovel: true`、`novelMainUserSelect: "text"`、`docProseUserSelect: "text"`、`afterCtrlKInGame.novelOverlayChildren: 0`、`novelOverlayAfterDocShortcuts: 0`、`docRichEnteredViaCtrlE: true`、`docReadingRestoredViaCtrlE: true`、`runtimeErrors: []`。
  - `npm run tauri:build`（`opt-level = 3` 性能优先正式构建）：
    - NSIS 简体中文安装包：`11,444,489` 字节（**`10.91 MiB`**，`release/KOKAStudio_v1.8_x64-setup.exe`）
    - 独立主程序：`30,541,824` 字节（**`29.13 MiB`**，`release/KOKAStudio_v1.8.exe`）

---

## 2026-12-24 — `v1.7` 文档批注（`KOKA-MKEditor`）原型交互深度还原交付

- **核心交付与实机抓 Bug 收获**：
  - 实机测试当场捕获并根治 `DocRichEditor` 中带 YAML Frontmatter 文档每次编辑多拼 `\n` 导致 `setContent` 重建、**光标跳回首行**的 P0 缺陷。
  - 修复 `Underline` 未注册与 `handlePaste` 闭包 `editor = null` 失效问题；新增拖图落盘 `assets/`、Excel/WPS 制表符粘贴自动转表、表内操作工具条（含「转文本」）与编辑态正文右键插批注/转批注。
  - 对齐 `KOKA-MKEditor v6.8` 高频交互：2 秒防抖自动保存 + 切文档/切视图/退出屏障保护、`Ctrl+E` 阅读/编辑互切与滚动比例继承、三态连线（当前/全部/关闭，默认当前）、三档分块视图（H2/H1/平铺）、无原文筛选、一键复制 Markdown 批注清单、侧栏/正文编号开关、同节 ↑/↓ 排序、回复并替换（`⇄`）、收起侧栏右下角「显示批注 N」胶囊、整宽切换、大纲 `H3` 切换与独立字数统计浮窗。
- **自验证记录**：
  - `npm test`：134 files / 1,004 tests passed；`tsc --noEmit` & `npm run build`：0 errors。
  - `cargo test --workspace`：133 tests passed；`cargo clippy --workspace --all-targets -- -D warnings`：0 warnings。
  - `npm run verify:clean`：`v1.7` 合规通过。
  - `ego-browser` 实机逐项验证通过（含 Frontmatter 打字不跳光标与插表瞬间唤出表内工具条并成功转文本）。

---

## 2026-12-24 — `v1.6` 全局选字与退出屏障根治 + 游戏构建主题全穿透交付

- **背景与专项体检**：对照三个只读源仓库并结合 `ego-browser` 实机交互巡检，形成 [docs/UX-PARITY-AUDIT.md](UX-PARITY-AUDIT.md)，按 `v1.6` → `v1.8` 分阶段推进原型还原与 UX 精磨。
- **核心修复与优化**：
  - 移除 `index.html` 全局 `body.select-none`，恢复三工作台正文划词与选字；
  - 新建 `src/shared/shell/quitBarrier.ts` 集中管理三工作台退出与托盘落盘，消除游戏与小说抢先退出竞态；
  - 修复 `studioStore.hydrateFromBackend()` 启动期覆盖用户手动切页竞态；
  - 打通 `.ws-game` 对 `--koka-*` 语义主题的全容器穿透（画布/侧栏/检查器/状态栏/Controls/MiniMap）、明确「画布与项目设置」认知、升级 `ContextMenu` 实测宽高防视口裁切。
- **自验证记录**：
  - `npm test`：133 files / 998 tests passed；`tsc --noEmit` & `npm run build`：0 errors。
  - `cargo test --workspace`：133 tests passed；`cargo clippy --workspace --all-targets -- -D warnings`：0 warnings。
  - `npm run verify:clean`：`v1.6` 合规通过。
  - `ego-browser` 实机核验：`bodyUserSelect: "auto"`、`docProseSelect: "auto"`、`gamec-warm` 暖岩纸感穿透至游戏侧栏/状态栏/ReactFlow 画布、`画布与项目设置` 标题清晰区分。

---

## 2026-12-23 — `v1.5` Ed25519 离线买断闭环、独立轻量 Axum 激活后端与正式桌面打包收官

- **核心交付**：
  - **桌面端离线买断闭环**：`crates/studio-license` 完整落地本机单向脱敏 SHA-256 设备指纹、四态授权状态机（`dev_unlocked` / `trial` / `buyout_activated` / `expired_read_only`）、无外部依赖 RFC3339 有效期判定、设备匹配验签、`sign_license_payload` 与 `activate_online_in_dir`；`src-tauri` 注册全部 5 项 `license_*` 命令；前端新增 `src/shared/license/licenseClient.ts` 并升级 `StudioSettingsModal`「托盘与授权关于」为双模式离线买断管理面板。
  - **独立轻量 Axum 激活后端**：新建 `server/license-server/`（Rust + Axum 0.8 + SQLite + Ed25519），物理隔离于桌面端 Workspace，提供 `/health`、`/api/v1/orders/webhook`、`/api/v1/licenses/activate`、`/api/v1/licenses/deactivate` 4 个标准端点与部署说明 `README.md`。
- **全链路自验证与正式打包记录**：
  - `npm test`：**132 files / 994 tests passed**；`tsc --noEmit` & `npm run build`：0 errors。
  - 桌面端 `cargo test --workspace`：**133 tests passed**；`cargo clippy --workspace --all-targets -- -D warnings`：**0 warnings**。
  - 激活后端 `server/license-server` `cargo test`：**5 end-to-end integration tests passed**（含真实本地 TCP 在线换证 + 停机离线重载）；`cargo clippy --all-targets -- -D warnings`：**0 warnings**。
  - 许可证依赖审计：桌面端与激活后端均为 **0 个强制 GPL/AGPL 依赖**（唯一含 GPL 字样的 `r-efi` 为 `MIT OR Apache-2.0 OR LGPL-2.1-or-later` 三选一宽松许可）。
  - `ego-browser` 实机验收：核验 `KOKAStudio v1.5` 标题、`[data-testid="license-panel"]` 设备指纹复制、离线证书即时结构预检/激活/解绑恢复、激活码在线换证双模式切换及跨工作台切页保活零报错通过。
  - `npm run tauri:build`（`opt-level = 3` 性能优先正式构建）：
    - NSIS 简体中文安装包：`11,436,385` 字节（**`10.91 MiB`**，`release/KOKAStudio_v1.5_x64-setup.exe`）
    - 独立主程序：`30,539,264` 字节（**`29.12 MiB`**，`release/KOKAStudio_v1.5.exe`）
  - 源仓库只读保护核验：`game-canvas`、`WOC-Studio-Ri`、`KOKA-MKEditor` 均 `git status --short` 为空（0 改动）。
  - `npm run verify:clean`：`v1.5` 两段版本号、无 AI 水印、无明文凭证、无 GPL 污染全部通过。

---

## 2026-12-23 — `v1.4` Rust FTS5 全文索引与同 IP 项目包跨页联动交付

- **核心交付**：
  - Rust：`crates/novel-engine/src/fast_index.rs`（SQLite FTS5 + 中文子串双路检索与指纹缓存）+ `crates/studio-core/src/ip_workspace.rs`（`koka-workspace.json` 同 IP 项目包管理器）+ `src-tauri` 6 项异步/白名单新命令。
  - 前端：`src/shared/workspace-link/{novelRefParser,ipWorkspaceStore}.ts`、`StudioSettingsModal` 同 IP 项目包卡片、`WorkspaceSwitcherModal` 联动徽标、「游戏构建」`@novel:*` 琥珀色只读引用胶囊与点击跨页跳转、「文档批注」跨工作台一键挂载审稿。
- **自验证记录**：
  - `npm test`：131 files / 984 tests passed；`npm run build`：0 errors。
  - `cargo test --workspace`：129 tests passed；`cargo clippy --workspace --all-targets -- -D warnings`：0 warnings。
  - `npm run verify:clean`：`v1.4` 合规通过。
  - `ego-browser` 实机验收开启《纸上港》同 IP 联动示范包、切换页联动徽标、文档批注跨工作台快捷审稿菜单零报错。

---

## 2026-12-23 — `v1.3` 三合一统一 AI 配置、文档审稿助手与本机 Agent 网关交付

- **核心交付**：
  - Rust：`crates/studio-core/src/agent_gateway.rs`（8 个 REST 端点 + 防跨域/防 DNS 重绑定 + `studio-agent.json` 发现文件）+ `crates/studio-protocol` 网关协议 + `src-tauri` 共享 `Arc<AuthorizedDirs>` 与 3 项宿主命令（`core_agent_gateway_info` / `core_agent_gateway_sync` / `core_sync_ai_settings_to_all`）。
  - 前端：`src/shared/ai/{studioAiStore,studioAiClient,docAiReview}.ts`、`StudioSettingsModal` 新增「AI 与外部 Agent」页签、「游戏构建」AI 配置双向联动、「文档批注」新增 `DocAiReviewDrawer` 流式审稿助手。
- **自验证记录**：
  - `npm test`：130 files / 969 tests passed；`npm run build`：0 errors。
  - `cargo test --workspace`：116 tests passed；`cargo clippy --workspace --all-targets -- -D warnings`：0 warnings。
  - `npm run verify:clean`：`v1.3` 合规校验通过。
  - `ego-browser` 实机核验全局 AI/网关设置页截图及文档批注 AI 审稿抽屉零运行时错误。

---

## 2026-12-23 — `v1.2` 小说创作全量迁入、三合一联调与性能优先正式打包验收

- **源项目同步快照（严格只读，验证三源仓 0 改动）**：
  - `WOC-Studio-Ri`：同步自本地 `v6.2` 基线（775 个前端文件迁入 `src/workspaces/novel/`、16 个 Rust 模块迁入 `crates/novel-engine/`、113 个原单测 + 1 个集成单测迁入 `tests/novel/`、完整保留 `public/fonts/oc-serif.woff2` 与 `public/images/defaults/`）。
- **核心架构落地与问题修复**：
  - 全量移除 2 处 `next/dynamic` 与 10 个文件的 `@capacitor/*` 依赖；通过 `novel-scoped.css` 将所有 WOC 令牌与样式收拢在 `.ws-novel` 内，经构建产物扫描确认 0 处 unscoped CSS 泄露。
  - 修复保活隐藏状态下切回「文档批注」页时 SVG 连线不自动重绘的交互细节（监听 `activeWorkspace === 'doc'` 立即重绘）。
  - 全应用共享 Windows WebView2 禁用冗余浏览器快捷键（F5/Ctrl+R/Ctrl+P）与 `opt-level = 3` 性能优先编译。
- **全链路自验证记录**：
  - `npm test`：**129 files / 954 tests passed**（0 failed）。
  - `cargo test --workspace`：**106 tests passed**（0 failed）；`cargo clippy --workspace --all-targets -- -D warnings`：**0 warnings**；`cargo metadata` GPL 依赖计数：**0**。
  - `ego-browser` 实机全链路验收：默认进入「游戏构建」→「小说创作」→「文档批注」→「游戏构建」→ 二次重访「文档批注」（SVG 连线 2/2 即时重绘）→ 切换 `gamec-warm` / `gamec-dark` UI 主题，确认三页全保活、0 样式串色、`runtimeErrors: []`。
  - `npm run tauri:build`（`opt-level = 3` 性能优先正式构建）：
    - NSIS 简体中文安装包：`11,235,473` 字节（**`10.71 MiB`**，`release/KOKAStudio_v1.2_x64-setup.exe`）
    - 独立主程序：`29,747,712` 字节（**`28.37 MiB`**，`release/KOKAStudio_v1.2.exe`）
  - `npm run verify:clean`：`v1.2` 两段版本号、无 AI 水印、无明文凭证、无 GPL 污染全部通过。

---

## 2026-12-23 — `v1.1` 文档批注工作台洁净室重构与性能优先升级

- **原则更新**：按用户要求确立「性能与 UX 优先（不为了缩体积而缩体积）」，调整根 `Cargo.toml` 发布配置为 `opt-level = 3`，同步更新 `AGENTS.md` 与 `docs/ROADMAP.md`。
- **洁净室交付清单（0 行 `mdhouse` GPL 代码）**：
  - Rust 引擎：`crates/doc-engine`（目录树/乐观并发 `mtime` 保存/内容寻址图片/原生 Git/Typst 缓存）+ `crates/studio-protocol` 9 个文档协议类型 + `src-tauri/src/doc_watcher.rs`（`notify` 150ms 防抖实时监听）与 18 个 `doc_*` 命令。
  - 前端工作台：`src/shared/editor/wordCount.ts` + `src/workspaces/doc/`（四栏自适应工作台、三态视图、划词悬浮批注、SVG 五色贝塞尔连线、内置示范库）+ `tests/doc/` 31 项单测。
- **实机验证发现与当场修复**：
  1. `ego-browser` 窄屏实测发现四栏固定展开在 `<1040px` 视口挤压正文，已升级为响应式自适应展开与 `w-[300px] xl:w-[340px]` 右栏，确保任何窗口尺寸正文宽敞可读。
  2. `ego-browser` 实测抓出 React StrictMode 下 `cancelAnimationFrame` 未清空 `rafIdRef.current` 导致 SVG 连线被锁死的隐蔽 Bug，修复后实测 3 条贝塞尔连线丝滑渲染。
- **自验证记录**：
  - `npm test`：15 files / 90 tests passed。
  - `npm run build`：Vite 6 生产构建 0 错误。
  - `cargo test --workspace`：45 tests passed；`cargo clippy --workspace --all-targets -- -D warnings`：0 warnings。
  - `npm run verify:clean`：`v1.1` 合规通过。
  - `ego-browser` `1440×900` 实机截图核验通过。

---

## 2026-12-23 — `v1.0` 底座与「游戏构建」工作台交付验收

- **源项目同步快照（严格只读）**：
  - `game-canvas`：同步自本地 `v3.0` 基线（53 个源码文件迁入 `src/workspaces/game/`，11 个测试文件迁入 `tests/game/`，持久化与安全逻辑迁入 `crates/studio-core` 与 `crates/game-engine`）。
- **核心架构落地**：
  - 左上角 `StudioCornerTrigger` + `WorkspaceSwitcherModal` + `StudioSettingsModal` 三合一外壳完成，默认启动打开 `game`（「游戏构建」），支持卡片与设置双路切换及默认页持久化。
  - `ThemeRegistry` 实装 4 套预设主题与自定义 JSON 主题包导出/校验/导入热替换。
  - Cargo Workspace 7 模块（`studio-protocol`、`studio-license`、`studio-core`、`game-engine`、`doc-engine`、`novel-engine`、`src-tauri`）全部编译通过并对齐 38 项 `core_*` / `license_*` / `game_*` IPC 命令。
- **自验证记录**：
  - `npm test`：12 files / 59 tests passed。
  - `npm run build`：Vite 6 生产构建通过，按工作台异步 chunk 分离。
  - `cargo test --workspace`：33 tests passed（0 failed）。
  - `cargo clippy --workspace --all-targets -- -D warnings`：0 warnings。
  - `npm run verify:clean`：两段版本号 `v1.0`、无 AI 水印、无明文凭证、无 GPL 污染校验通过。
  - `ego-browser` 实机核验：验证首屏默认打开 `KOKAStudio v1.0 · 游戏构建`、点击左上角主图标弹出三工作台切换页、全局设置应用 `gamec-ocean` 主题替换及切页保活均通过。

---

## 2026-12-23 — 规划定稿与防淹没基建初始化

- **源项目只读基线确认**：
  - `game-canvas`：本地只读基线 `v3.0`（Vitest 11 文件 / 54 用例，Rust 19 用例，0 Clippy 警告）。
  - `KOKA-MKEditor`：本地只读基线 `v6.8`（`main` @ `3bea655`）。
  - `WOC-Studio-Ri`：本地只读基线 `v6.2`（`main` @ `0736c79`，Vitest 113 文件 / 860 用例，31 项审计）。
- **核心产品与交互拍板**：
  - 默认启动页面：`game`（「游戏构建」）。
  - 页面切换入口：应用左上角主图标（`koka-studio.svg`）点击弹出「工作台切换页面」，同时在全局设置面板中支持直接切换当前页面与配置默认打开页面。
  - 整体视觉与主题：采用 `game-canvas` 工程台风格，构建基于 `--koka-*` 语义令牌的 `ThemeRegistry` 可替换 UI 主题架构。
  - 版本与合规：严格执行 `v1.0` 逢 10 进 1 两段版本号，配备 `scripts/verify-clean.mjs` 自动拦截三段版本号、AI 水印/署名、明文凭证与 `mdhouse` GPL 污染。
