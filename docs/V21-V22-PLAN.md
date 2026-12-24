# KOKAStudio v2.1 & v2.2 专项交付计划（高保真导出排版深化 · 本地数据巡检与增量备份 · 可视化主题工坊）

> 创建日期：2026-12-24 · 基线版本：`v2.0`（`91ad167`） · 目标版本：`v2.0` → **`v2.1`** → **`v2.2`**（严格遵循两段式逢 10 进 1）
> 用户确认边界：
> 1. 小说工作台严格保持原 `WOC-Studio-Ri` **轻小说精简模式**（`LIGHT_NOVEL_MODE = true` 不改）。
> 2. 跨页同 IP 联动（`v2.3`）与商业化/买断激活上线保持现状占位，暂不推进。
> 3. 全程直接面向桌面端开发、测试与实机调试，不再打开浏览器调试 Web 端。

---

## 第一阶段：`v2.1` — 高保真多格式导出与排版体验深化

### 1. 小说创作（`src/workspaces/novel/`）
- **数据结构增强（`features/novel/export.ts`）**：
  - `NovelExportChapter` 补齐可选 `outline?: string` 字段，`flattenNovel` 透传 `chapterOutline`，完全向后兼容。
- **零依赖标准 EPUB 3.0 电子书导出（新建 `features/novel/epub.ts`）**：
  - 复用 `lib/zip.ts`（store-only，完美契合 EPUB 要求首个条目 `mimetype` 无压缩），生成标准 `META-INF/container.xml`、`OEBPS/content.opf`、`OEBPS/nav.xhtml`、`OEBPS/toc.ncx`、`OEBPS/style.css`、封面页、扉页/简介页、可选目录页、卷章 XHTML 与章内图片打包。
- **印刷级 DOCX 与导出中心深化（`features/novel/docx.ts`、`components/shared/export/NovelPanel.tsx`）**：
  - DOCX 新增可选 `includeCover`、`includeToc`（含层级缩进目录页）、`includeOutline`（章首附带章节大纲引用块）、`chapterPageBreak`（卷章另起一页）。
  - `NovelPanel.tsx` 导出格式新增 `EPUB`（共 `PNG / PDF / EPUB / Word / Markdown / TXT` 六大格式），新增「封面扉页 / 章节目录 / 附带章节大纲 / 卷章分页」实时配置与预览同步，桌面端直连 `saveBlobAs` 原生保存框。

### 2. 游戏构建（`src/workspaces/game/`）
- **画布高清矢量 SVG & 2x PNG 长图导出（新建 `utils/canvasVisualExporter.ts`）**：
  - 脱离视口裁切，按真实画布坐标精准渲染所有分组框、节点卡片（`shortId`、分类色条、状态标签、锁定图标、正文/表格摘要）与贝塞尔连线/箭头/标签；支持「浅色印刷 / 深色工程」主题切换，并可 2x 栅格化为高清 PNG 长图。
- **按分组框生成结构化章节策划书（`utils/markdownExporter.ts`）**：
  - 新增 `buildGroupedDesignDocMarkdown(project)`：自动生成全书目录、开发状态统计总览、按画布 → 分组框 → 节点组织的层级 Markdown 策划书。
- **外部数据表同步差异对比增强（`components/TableEngineSyncBar.tsx`、`utils/tableDataCodec.ts`）**：
  - 补齐单元格级逐项 Diff 明细（行标识、列名、磁盘值 vs 画布值双色对照、仅看变更筛选与 `.bak` 安全备份提示）。
- **顶栏与导出入口整合（`components/TopToolbar.tsx`、`App.tsx`）**：
  - 顶栏导出菜单统一提供：导出 Agent 规格包（MD）、按分组导出策划书（MD）、导出当前画布高清 SVG、导出当前画布高清 PNG 长图。

### 3. 文档批注（`src/workspaces/doc/`）
- **自包含 HTML 审稿导出主题定制（`core/exportMd.ts`、`components/DocTopBar.tsx`、`DocWorkspace.tsx`）**：
  - `buildAnnotatedHtml` 支持 `light`（清爽浅色）/ `dark`（极客暗黑）/ `paper`（印刷暖纸，含 `@media print` 防截断分页优化）三套内置主题，并在导出后的离线 HTML 页头附带免联网即时换肤与打印按钮。
- **Typst 实时错误行定位（新建 `core/typstDiagnostics.ts`、升级 `components/DocTypstView.tsx`）**：
  - 解析 `typst compile` 标准错误与告警（行号/列号/摘要/建议）；源码区增加同步滚动行号槽与错误行高亮，右侧诊断卡片支持点击直达并选中源码出错行。

### `v2.1` 验收门禁
- 新增专项回归单测 `tests/v21/exportAndTypst.test.ts`（覆盖 EPUB 3.0 压缩包结构与目录/大纲、DOCX 目录/大纲/分页、游戏高清 SVG 与分组策划书、表格逐格 Diff、文档三主题 HTML 与 Typst 报错行号解析）。
- 前端 Vitest 全绿 + `tsc --noEmit` + `vite build` + Rust `cargo test --workspace` + `clippy -D warnings` + `npm run verify:clean`，推进 `v2.1` 并提交打标签推送。

---

## 第二阶段：`v2.2` — 本地数据健康巡检、增量备份回滚与可视化 UI 主题工坊

### 1. Rust 底座：统一本地健康巡检与增量 ZIP 备份/回滚引擎
- 新建 `crates/studio-core/src/maintenance.rs`，在 `crates/studio-protocol/src/lib.rs` 共享协议结构，在 `src-tauri/src/lib.rs` 注册以下 Tauri 命令：
  - `core_run_health_audit(req)`：扫描游戏构建（失效传送门、缺失本地图片块、失效外部表路径、孤立 `assets/`）、文档批注（缺失本地相对配图、孤立 `assets/`）、小说创作（缺失附件/地图底图、正文 `[[断链]]`、孤立 `附件/`），输出分级结构化报告。
  - `core_clean_orphan_assets(items)`：安全清理孤立附件（先移至 `.koka_trash_audit/<时间戳>/` 回收区而非物理硬删，保证绝对安全可找回）。
  - `core_create_studio_backup(req)`：使用 `zip` crate（deflate）将选定工作台打包为带 `koka-backup-manifest.json`（含文件清单、SHA-256 哈希、相对上次备份的新增/修改/删除增量统计）的标准 `.zip` 至 `<备份目录>`。
  - `core_list_studio_backups(backup_dir)`：列出全部历史本地备份包及其清单元数据。
  - `core_restore_studio_backup(req)`：先自动打一份回滚前保护快照 `pre-restore-safety-*.zip`，再带防 Zip Slip 路径穿越校验安全解压回滚目标目录。

### 2. 前端：可视化 UI 主题工坊（`src/shared/theme/themeWorkshop.ts` + `src/shared/shell/ThemeWorkshopPanel.tsx`）
- 在「KOKAStudio 主设置 → 外观与换肤」嵌入可视化主题工坊：
  - 无需手写 JSON，支持基于任意内置/自定义主题派生，提供明暗切换、4 套精选调色盘灵感、核心色拾色器、自动派生悬停/柔和/边框/次级文字色与 WCAG 对比度检测、三合一微缩界面实时预览、一键保存启用与 JSON 导出分享。

### 3. 前端：数据健康巡检与本地增量备份面板（`src/shared/shell/MaintenancePanel.tsx`）
- 在「KOKAStudio 主设置」新增「巡检与备份」页签：
  - 一键启动三工作台本地巡检，按工作台/严重度浏览问题清单，安全清理孤立附件与残留崩溃草稿；
  - 一键创建增量压缩备份、自定义本地备份目录、查看历史备份及相对上次变更摘要、一键安全回滚（自动先做保护快照）与自动备份提醒周期配置。

### `v2.2` 验收门禁与正式桌面端交付
- Rust `maintenance.rs` 集成单测（巡检 3 工作台各类故障 + 安全隔离孤立附件 + 增量备份对比 + 防 Zip Slip 安全回滚）全绿，`clippy -D warnings` 0 警告。
- 前端新增 `tests/v22/themeWorkshopAndMaintenance.test.ts` 全绿，全量 Vitest / `tsc` / `vite build` / `verify:clean` 全通过。
- 构建性能优先（`opt-level = 3`）正式桌面安装包 `release/KOKAStudio_v2.2_x64-setup.exe` 与 `release/KOKAStudio_v2.2.exe`，清理 `v2.0` 旧版产物，静默更新本机安装并直接启动桌面端实机校验主窗口、安装目录 `examples/` 与本机服务健康度。
- 更新 `version.json`、`CHANGELOG.md`、`docs/WORKLOG.md`、`docs/ROADMAP.md`、`README.md` 并提交打 `v2.2` 标签推送至 GitHub。
