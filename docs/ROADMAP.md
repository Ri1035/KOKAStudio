# KOKAStudio 分阶段实施路线图与防上下文淹没手册 (ROADMAP)

> 版本规范：严格执行**两段式版本号（逢 10 进 1）**：`v1.0` → `v1.1` → … → `v1.9` → `v2.0`，严禁出现 `v1.0.0`、`1.11.0` 等多段版本号。
> 工程原则：**性能与 UX 绝对优先**（不为了缩体积而削减体验或降级编译优化，Rust 发布档采用 `opt-level = 3`，完整保留本地高质量排版、丝滑动画与实时监听）。
> 同步纪律：每完成一个版本里程碑，必须运行前后端全量自动化测试 + `node scripts/verify-clean.mjs` 合规校验 + 桌面端直接构建与实机调试（不再单独调试 Web 端），确认 `version.json`、`CHANGELOG.md`、`docs/WORKLOG.md` 全部写入后再执行 `git commit` 与 `git push`。

---

## 1. 上下文分层策略（防上下文淹没）

由于三个源项目合计超过 17 万行代码，开发过程严禁在单次无边界修改中混杂多个工作台：

1. **状态外置**：所有架构契约以 `docs/MERGE-MASTER-PLAN.md`、`docs/WORKSPACE-LAYOUT.md` 与本文件为唯一准绳；每步进展实时写入 `docs/WORKLOG.md`。
2. **模块物理隔离**：
   - 外壳与共享基建：`src/shell/`、`src/shared/`、`crates/studio-*`
   - 游戏构建工作台：`src/workspaces/game/`、`crates/game-engine/`
   - 文档批注工作台：`src/workspaces/doc/`、`crates/doc-engine/`
   - 小说创作工作台：`src/workspaces/novel/`、`crates/novel-engine/`
3. **子任务委派**：大体量工作台文件迁移与编译对齐通过独立子任务按目录边界推进，主线只消费精炼的测试与构建结果并执行最终集成验收。

---

## 2. 版本迭代里程碑规划

### `v1.0` — 三合一桌面底座 + 左上角切换器 + 可替换主题系统 + 「游戏构建」工作台

- **交付目标**：
  1. 搭建 Tauri v2 + Vite 6 + React 19 + Tailwind CSS + Rust Cargo Workspace（`studio-protocol`、`studio-license`、`studio-core`、`game-engine`、`doc-engine`、`novel-engine`、`src-tauri`）。
  2. 基于 `assets/icons/koka-studio.svg` 生成全套 Tauri 桌面与托盘图标。
  3. 实现**左上角主图标触发器 + 弹出式三工作台切换页面（Workspace Switcher）**，默认启动进入「游戏构建」页面，支持设置默认打开页面与在设置中直接切换工作台。
  4. 实现 **`game-canvas` 风格 UI 主题引擎**（支持 `gamec-dark` / `gamec-light` / `midnight-cyan` / `warm-paper` 预设及自定义 JSON 主题包导入替换扩展接口）。
  5. 1:1 完整迁入 `game-canvas v3.0`（含多项目工作区快切、多选编排、分组框、Tiptap v3 原位编辑、外部 JSON/CSV 引擎表双向同步、`.agent_bridge`、AI SSE 毫秒级中断、系统托盘与退出落盘屏障）。
- **验收门禁**：
  - `npm test`（含 `game-canvas` 54 项单测 + 外壳主题/切换器单测）全绿；
  - `cargo test --workspace` 与 `cargo clippy --workspace --all-targets -- -D warnings` 0 警告全绿；
  - `npm run build` 0 错误；
  - `node scripts/verify-clean.mjs` 合规检查通过；
  - `ego-browser` 实机核验：默认打开游戏构建、点击左上角主图标弹出切换页、全局设置切换默认页与 UI 主题替换正常。

### `v1.1` — 洁净室重构并上线「文档批注」工作台（`KOKA-MKEditor`）

- **交付目标**：
  1. 严格遵循 GPL-2.0 洁净室红线（0 行 `mdhouse` 代码），迁入 `KOKA-MKEditor` 原创批注语法解析（`> ❓/⁉️/💬/[!TIP]`）、锚点计算、引用块编辑回写、带图导出与中英文字数统计纯逻辑。
  2. 实装 `crates/doc-engine`：本地 Markdown/Typst 目录树扫描、带 `baseMtime` 整数毫秒冲突保护的原子保存与批注操作、`notify` 原生实时文件监听推送、内容寻址 `assets/` 归档与按需 `typst` CLI 编译预览。
  3. 采用 `game-canvas` 统一工程风格与新图标 `assets/icons/mkeditor-doc.svg` 构建 React + Tiptap v3 四栏文档批注工作台（左侧文件树 + 可折叠 H1–H3 大纲 + 中央原位渲染编辑器 + 右侧批注栏与 SVG 原文连线）。
- **验收门禁**：
  - 批注解析、引用块增删改回复、替换原文、导出与字数统计单测全绿；
  - `cargo test --workspace` 全绿；
  - `node scripts/verify-clean.mjs`（确认 0 行 `mdhouse` 引用、无水印、两段版本号 `v1.1`）通过；
  - `ego-browser` 实机核验：通过左上角主图标切换至「文档批注」页，文档渲染、批注筛选/新增/回复/连线高亮与切换保活全部正常。

### `v1.2` — 迁入「小说创作」工作台（`WOC-Studio-Ri`）+ 三工作台底座打通与正式打包

- **交付目标**：
  1. 迁入 `WOC-Studio-Ri` 至 `src/workspaces/novel/` 与 `crates/novel-engine`，替换 2 处 `next/dynamic`，剥离 9 处 `@capacitor/*` 移动端分支，隔离 `--oc-*` 样式作用域，左上角无缝接入主图标切换入口，使用 `assets/icons/woc-novel.svg`。
  2. 打通三工作台共享 AI 模型配置、系统托盘右键快速切换三工作台、统一退出落盘屏障（`app-quit-requested`）及 `studio-license` Ed25519 离线验签底座。
  3. 执行 `npm run tauri:build` 产出 Windows NSIS 简体中文安装包与独立 `.exe` 主程序，验证生产 CSP 与包体积。
- **验收门禁**：
  - 三大工作台 Vitest 单测与 Rust Workspace 测试全绿；
  - `npm run tauri:build` 正式打包成功，记录安装包与主程序精确字节体积；
  - `ego-browser` 实机核验三个页面来回保活切换、设置修改默认启动页、UI 主题切换无串色；
  - `node scripts/verify-clean.mjs` 通过，全部版本与日志写入并推送至 GitHub `Ri1035/KOKAStudio`。

---

## 3. 深度融合与商业化就绪阶段（`v1.3` → `v1.5`）

### `v1.3` — 统一 AI 配置中心（三页共用）+ 文档 AI 审稿助手 + 统一本机外部 Agent HTTP 网关

- **交付目标**：
  1. **三合一全局 AI 配置中心**：在 `StudioSettingsModal` 新增「AI 模型与外部 Agent」页签，统一管理 Base URL、API Key、模型选择、预设服务商快填（DeepSeek / OpenAI / Ollama / LM Studio）与一键拉取模型测试；修改一次实时同步至「游戏构建」「文档批注」「小说创作」三个工作台。
  2. **文档批注内置流式 AI 审稿助手**：在「文档批注」右侧协作栏接入统一 `core_ai_chat_stream` / `core_ai_cancel_stream` 流式通道，支持针对当前文档一键发起流式审稿并单点将审稿建议写入标准 `> ❓ / ⁉️ / 💬 Agent:` 批注块，支持毫秒级中止与单步撤销。
  3. **统一本机外部 Agent HTTP 网关（`crates/studio-core/src/agent_gateway.rs`）**：仅绑定 `127.0.0.1` 随机端口，写发现文件 `%APPDATA%\com.koka.studio\studio-agent.json`，严格防跨域（拒绝外部 `Origin` / `Sec-Fetch-Site`）与防 DNS 重绑定（严格 `Host` 校验），统一暴露 `/api/v1/status`、`/api/v1/doc/{tree,file,annotate}`、`/api/v1/game/{state,patch}` 与 `/api/v1/novel/status`，前端提供一键复制接入提示词。
- **验收门禁**：
  - Rust 网关集成测试（本地真实 TCP 请求验证防跨域拒绝、`/api/v1/status`、`/api/v1/doc/annotate` 含 `expectedMtimeMs` 校验、`/api/v1/game/patch` 投递信箱）+ 前端 AI 同步与审稿解析单测全绿；
  - `ego-browser` 实机核验全局设置 AI 配置页、外部 Agent 状态展示与文档批注 AI 审稿面板；
  - `npm run verify:clean` 通过并推送 `v1.3` 标签。

### `v1.4` — Rust 高性能 FTS5 索引 + 同 IP 项目包（`koka-workspace.json`）跨工作台联动

- **交付目标**：
  1. **Rust 高性能 Vault 摘要扫描与 SQLite FTS5 全文倒排索引（`crates/novel-engine/src/fast_index.rs`）**：多线程/零冗余扫描小说 Markdown Frontmatter 实体摘要（角色/事件/势力/世界观/章节）并构建 FTS5 倒排索引，为大库提供毫秒级全文检索与跨页只读查询能力。
  2. **同 IP 项目包（`koka-workspace.json`）管理**：在全局设置与顶层切换页提供「同 IP 联动项目包」绑定/新建能力，统一管理 `novelDir` / `gameDir` / `docDir` 映射，同时 100% 兼容各工作台独立目录模式。
  3. **跨工作台只读联动**：
     - 「游戏构建」的 `@引用` 选择器与正文胶囊支持 `@novel:角色名` / `@novel:事件名` 只读引用与悬停摘要卡片，点击一键跳转至「小说创作」工作台；
     - 「文档批注」目录胶囊支持一键挂载当前绑定小说库章节或游戏构建 `exports/` 目录进行四栏批注审稿，绝不污染源目录元数据。
- **验收门禁**：
  - `novel-engine` FTS5 检索与实体摘要、同 IP 项目包读写、`@novel:*` 解析单测全绿；
  - `ego-browser` 实机核验同 IP 项目包绑定、游戏画布 `@novel:*` 引用卡片与一键跨页跳转；
  - `npm run verify:clean` 通过并推送 `v1.4` 标签。

### `v1.5` — Ed25519 离线买断授权完整闭环 + 轻量 Rust Axum 激活后端 + 正式桌面安装包交付

- **交付目标**：
  1. **桌面端离线买断授权完整闭环（`crates/studio-license` + `StudioSettingsModal`）**：完善设备指纹摘要、Ed25519 离线验签状态机（`DevUnlocked` / `Trial` / `BuyoutActivated` / `ExpiredReadOnly`）、许可证激活/导出/解绑及只读降级不锁文件保护。
  2. **独立轻量 Rust 授权激活后端（`server/license-server/`）**：基于 Rust + Axum + SQLite 实现发卡订单 Webhook 发码、设备数上限校验、Ed25519 离线证书签发与自助换机解绑，复用 `crates/studio-protocol` 共享数据结构并附带集成测试与部署文档。
  3. **性能优先（`opt-level = 3`）正式桌面打包与全链路最终回归验收**。
- **验收门禁**：
  - 桌面端 Workspace + `server/license-server` 全套 Rust 测试 + 前端全套单测 100% 通过，0 Clippy 警告，0 GPL 依赖；
  - `npm run tauri:build` 正式打包成功并归档两段式命名安装包至 `release/`；
  - `ego-browser` 全链路终检与 `npm run verify:clean` 通过，推送 `v1.5` 标签至 GitHub。

---

## 4. 原型交互深度还原与 UX 体验精磨阶段（`v1.6` → `v1.8`）

详细问题清单与源码/实机定位证据见 [docs/UX-PARITY-AUDIT.md](UX-PARITY-AUDIT.md)。

### `v1.6` — 全局选字/退出屏障根治 + 「游戏构建」主题全穿透与交互打磨

- **交付目标**：
  1. 移除 `index.html` 的全局 `body.select-none`，全面恢复文档批注划词、编辑器拖选与只读文本选字能力。
  2. 建立三工作台统一退出落盘屏障（`src/shared/shell/quitBarrier.ts`）与 `studioStore` 启动防拉回竞态保护。
  3. 深度打通游戏构建工作台的 `--koka-*` 可替换主题穿透（侧栏、检查器、状态栏、画布背景与节点卡片统一换肤）、统一「画布与项目设置」认知与主题双向同步、增强右键菜单视口边界防裁切。

### `v1.7` — 「文档批注（`KOKA-MKEditor`）」原型交互深度还原

- **交付目标**：
  1. 修复 `DocRichEditor` 下划线失效、粘贴图片闭包 Bug，补齐拖拽图片落盘 `assets/`、Excel/WPS 制表符粘贴转表格、表内操作工具条与编辑态右键插批注/转为批注。
  2. 还原 2 秒防抖自动保存 + 切文档/退出落盘保护、`Ctrl+E` 阅读/编辑丝滑互切、三态 SVG 连线（当前/全部/关闭，默认「当前」）及编辑态批注双向定位。
  3. 还原右侧批注栏分块视图（H2/H1/平铺）、只看无原文、一键复制批注 Markdown 清单、侧栏/正文编号独立开关、回复并替换（`⇄`）、同节排序（↑/↓）、收起侧栏右下角「显示批注 N」悬浮胶囊、整宽切换与独立字数统计浮窗。

### `v1.8` — 「小说创作（`WOC-Studio-Ri`）」串键/弹窗根治 + 全量终检与正式打包

- **交付目标**：
  1. 为小说工作台全部 20+ 处全局键盘与 `paste` 监听器补齐 `isNovelInteractionActive()` 门控，杜绝跨页抢 `Ctrl+K` / `Ctrl+F` / `Ctrl+V`。
  2. 修复 `DialogContent` 压窄 `SettingsDialog` 为 384px 的布局 Bug、`RelationGraph` 脱离 `#overlay-root` 的 Portal 泄露与 `FullscreenViewer`/`ImageCropper` 清除 `body.overflow` 副作用，接入统一 `quitBarrier`。
  3. 全链路 `ego-browser` 实机终检 + `opt-level = 3` 性能优先正式桌面安装包构建（`release/KOKAStudio_v1.8_x64-setup.exe`）并推送至 GitHub。

---

## 5. 单工作台极致还原、双层设置分离与随包全功能示例（`v1.9` → `v2.0`）

### `v1.9` — 主/局部双层设置分离 + 原生可拖拽侧栏 + 引导示例 + 存储路径与崩溃保护

完整实施方案与跨工作台统一术语表见 [docs/V19-PLAN.md](V19-PLAN.md)。

- **已交付**：暂缓跨页联动默认入口；彻底分离「KOKAStudio 主设置（全局）」与三大工作台专属局部设置；全链路醒目标注两段式版本号；还原三工作台可拖拽/可折叠侧栏；补齐新手「使用指南」；统一默认/自选存储路径并落地独立 `WorkspaceErrorBoundary` 与文档崩溃恢复草稿。

### `v2.0` — 随分发全功能示例包（`examples/`）+ 三工作台内部联动缺陷根治 + 精品 README

完整专项计划见 [docs/V20-PLAN.md](V20-PLAN.md)。

- **交付目标**：
  1. 制作随安装包资源目录分发的 `examples/` 全功能示例包（文档批注 5 篇 + 2 张本地矢量图 / 小说创作 13 大核心模块原生 Vault + 26 张矢量插图 + 高清海湾地图与双自由画布 / 游戏构建双画布 + 流程图 + 外部 CSV 数值表绑定）。
  2. 根治小说创作桌面端 `asset_protocol_scope` 本地图片权限缺失、引用中心遗漏结构化关系、章节关联事件不可点击直达、自由画布未随库导入与换库未重载、换库世界线未强制刷新、以及文档批注相对路径图片在阅读与富文本态未解析等核心真问题，并彻底移除小说工作台 Web 预览/Mock 分支全面整合为纯桌面端原生磁盘笔记库体验。
  3. 全面重构美化 `README.md`，构建并安装 `v2.0` 正式桌面版，清理 `v1.9` 旧版归档。

---

## 6. 深化体验与本地运维闭环阶段（`v2.1` → `v2.2`，已完成）

详细架构方案与验收标准见 [docs/V21-V22-PLAN.md](V21-V22-PLAN.md)。

### `v2.1` — 高保真多格式导出与排版体验深化（已交付）
- **小说创作（保持轻小说精简模式）**：零依赖标准 EPUB 3.0 生成器、DOCX/PDF/MD/TXT 封面/目录/大纲/卷章分页模板与左侧实时预览同步、全格式原生保存框落盘。
- **游戏构建**：全画布高清无损 SVG / 2x PNG 长图导出、按分组框生成结构化策划书 `DESIGN_DOC.md`，以及外部 JSON/CSV 同步逐单元格差异对比表与筛选。
- **文档批注**：自包含 HTML 审稿导出三主题（浅色/暗黑/印刷纸张 + 离线切肤打印栏）与 Typst 编译报错行号槽高亮及点击直达。

### `v2.2` — 本地增量备份、数据巡检与可视化主题工坊（已交付）
- **统一数据健康巡检中心**：Rust `studio-core::maintenance` 一键扫描三工作台失效传送门、缺失图片/附件、失效外部表、小说 `[[断链]]` 与孤立附件，勾选孤立附件安全移入 `.koka_trash_audit/<时间戳>/` 绝不硬删。
- **本地增量压缩 ZIP 备份与安全回滚**：支持自选备份目录、定期备份提醒周期、带每文件 SHA-256 与相对上次 `+新增/~修改/-删除` 差异清单的 ZIP 归档，以及防 Zip Slip + 回滚前自动保护快照（`pre-restore-safety-*.zip`）的一键安全回滚。
- **可视化 UI 主题工坊**：在「主设置 → 外观与换肤」内置所见即所得色板编辑器、4 套调色盘灵感、5 核心色智能派生 13 项色板、WCAG 2.1 可读性对比度自检、三合一微缩实时预览、全局实时试看与导出 JSON 主题包。

### `v2.3` — 文档批注深度还原、全实例示例重构与方案 3 纯离线零依赖分发（已交付）
详细专项方案见 [docs/V23-PLAN.md](V23-PLAN.md)。
- **文档批注对标原项目深度还原**：修复整卡点击直达正文跳转、顶部定位徽标与 `Alt+↑/↓` 批注巡航；补齐富文本编辑态完整原位排版样式、五色批注块自动识别着色、编辑态按需 SVG 贝塞尔连线、原位弹窗插批注（彻底消除硬编码占位符）、撤销/重做、自定义行列数插表与光标落入批注块时的上下文操作条。
- **全功能实操示例重构**：内置默认首屏指南与随包 `examples/文档批注-全功能示例/00-全功能交互手册.md` 均升级为「讲解 + 活体实例」一对一结构，完整囊括问题/分歧/回答/提示/兼容批注五类实例、多轮回复采纳、同词多次锚定、一键替换原文与无原文独立批注。
- **方案 3 纯离线零依赖全量分发**：配置 `webviewInstallMode: { type: "offlineInstaller", silent: true }` 内置微软 WebView2 离线安装器，实现纯断网零依赖离线安装（并保留 `tauri:build:lite` 轻装构建选项；Typst 继续保留外部 CLI 按需调用以控制包体整洁）。

### `v2.4` — 全面 Bug 深度审计修复、三工作台全功能自跑回归、精品 README 与正式发行重装（已交付）
详细专项方案见 [docs/V24-PLAN.md](V24-PLAN.md)。
- **8 项跨工作台 P0/P1 真 Bug 彻底根治**：修复游戏加载 `groupNode` 缺失 `blocks` 崩溃、随包游戏示例 Schema 错位（外部 CSV 绑定 `fileBinding`、合法分类/状态枚举、`ImageBlock`、新增跨画布传送门 `PORTAL-01`）、Rust 巡检引擎游戏漏报（`portalTarget`/`kind`/`fileBinding`）与小说多行 `aliases`/`gallery`/`header`/`flag` 误报、文档子目录 `../assets/` 打包与真·离线 HTML 图片自动内联及 URL 编码解码、小说章节关联事件实时刷新监听、以及 EPUB 3.0 正文内联图片注册。
- **三工作台全功能与内部联动自跑验证**：新增 `tests/v24/allWorkspacesEndToEnd.test.ts` 与 Rust 随包 87 文件零误报健康巡检集成测试。
- **门面美化与正式重装发行**：原创品牌三原色矢量横幅 `assets/banner.svg`、全面重塑 `README.md`，并在本机彻底卸载旧版后全新重装 `KOKAStudio v2.4` 实机验收与发布 GitHub Release。

### 后续预留（保持底层占位，待用户确认再启）
- 跨工作台同 IP 联动（`ipLinkFeatureEnabled`）与商业化买断激活服务上线继续保留现有底层架构占位，当前专注三大工作台各自本地优先单机体验。

