# KOKAStudio 三合一合并与 Rust 重构总体实施方案

> 版本：正式实施基线 `v1.0`（2026-12-23）
> 目标路径：`C:\Users\29969\Desktop\KOKA\KOKAStudio`
> 源项目状态：`game-canvas`（`v3.0` 已成型）· `KOKA-MKEditor`（`v6.8` 已完成）· `WOC-Studio-Ri`（`v6.2` 已完成）

---

## 1. 源项目基线精准盘点

基于对三个本地仓库源码、依赖树与测试基线的只读扫描，汇总真实工程指标如下：

### 1.1 体量与技术栈现状

| 指标 | `WOC-Studio-Ri` (`v6.2`) | `game-canvas` (`v3.0`) | `KOKA-MKEditor` (`v6.8`) |
| --- | --- | --- | --- |
| **前端代码规模** | 772 文件 / ~140,150 行 | 56 文件 / ~16,500 行 | ~45 自研文件 / ~18,229 行（不含测试与 mdhouse） |
| **Rust 代码规模** | 16 文件 / ~6,505 行 | 4 文件 / ~1,600 行（含多项目快切、引擎表白名单与测试） | 0 行（当前为 Bun + Python 补丁 + C#/PS1 启动器） |
| **构建工具与框架** | Next.js 16 (`output: 'export'`) + React 19 + Tailwind v4 | Vite 6 + React 18 + Tailwind v3 | Bun 1.4+ + Preact（寄生于全局 `mdhouse 2.3.0`） |
| **编辑器内核** | `@tiptap/*` `3.35.1`（ProseMirror） | `@tiptap/*` `3.35.3` + `@tiptap/markdown` | Milkdown Crepe `7.23`（ProseMirror） |
| **画布与布局** | `@xyflow/react` `12.10.2` + `@dagrejs/dagre` `3.1.4` | `@xyflow/react` `12.4.4` + `@dagrejs/dagre` `3.1.4` | 原生 SVG 批注连线（无节点画布） |
| **自动化测试基线** | Vitest 113 文件 / 860 用例 + 31 项审计 + Rust 61 用例 | Vitest 11 文件 / 54 用例 + Rust 19 用例（0 Clippy 警告） | Bun 数据层 206 项 + 迁移 18 项 + 19 套 UI 回归 |
| **当前打包产物** | NSIS `10.04 MB` / `app.exe` `25.9 MB` | NSIS `2.97 MB` / `exe` `9.54 MB` | 补丁包 `2.8 MB` + **首次需联网拉 ~365 MB (Bun + mdhouse)** |
| **上游协议约束** | MIT（上游 OC Studio） | 100% 自研（依赖均为 MIT / Apache-2.0） | 上游 `mdhouse` 为 **GPL-2.0-only**（合并时必须剥离） |

### 1.2 关键迁移接缝扫描结论（低阻力验证）

1. **WOC 脱离 Next.js 16 切入 Vite 6 阻力极低**：
   - 全仓 772 个前端文件中，`from 'next/*'` **仅有 2 处**，且均为客户端懒加载 `import dynamic from 'next/dynamic'`：
     - `src/app/page.tsx:3`
     - `src/features/inspirations/components/InspirationQuickNote.tsx:14`
   - 结论：无需改动路由架构（WOC 本就是单页工作台 SPA），用轻量 `React.lazy` 包装器即可 1:1 平替 `next/dynamic`，彻底摆脱 Next.js 构建层。
2. **WOC 剥离已冻结的 Capacitor 移动端仅涉 9 个文件（15 处动态导入）**：
   - 集中在 `src/lib/adapters/capacitor-adapter.ts`、`src/lib/{haptics,image-service,KeyboardContext,media-download,useBackButton,video-upload}.ts`、`src/lib/export/download.ts`、`src/features/map/export.ts`、`src/components/shared/mobile-text-selection/clipboard.ts`。
   - 结论：统一收敛为桌面 Tauri v2 + 浏览器预览双分支，直接移除 7 个 `@capacitor/*` 依赖包。
3. **`game-canvas` 最新安全底座可直接升级为全软件通用标准**：
   - `game-canvas` 最新完成的 `AuthorizedDirs` 路径白名单、`atomic_write_bytes` + `.bak` 自动备份、`app-quit-requested` 退出落盘屏障、零依赖 `CancelSignal` 毫秒级中断 SSE 流、以及 `is_loopback_url` `.no_proxy()` 本机模型直连连接池，正是整个 `KOKAStudio` 共享 Rust 底座 `studio-core` 的最佳现成蓝本。

---

## 2. 产品与交互融合设计（同一软件 · 三个工作台）

### 2.1 左上角主图标入口、弹出式工作台切换页与默认页机制

为保证三个工作台原生顶栏空间零挤压，采用**「左上角主图标触发器 + 弹出式切换页面 + 设置中心双路控制」**架构：

```text
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ [KOKA主图标▾] │ 当前激活工作台原生顶栏（默认启动：游戏构建 · 支持在设置中修改默认启动页） │
├──────────────┴───────────────────────────────────────────────────────────────────────┤
│   点击左上角 [KOKA主图标] 弹出「工作台切换页面」浮层：                                   │
│   ┌────────────────────┐  ┌────────────────────┐  ┌────────────────────┐             │
│   │ [game-canvas.svg]  │  │ [mkeditor-doc.svg] │  │ [woc-novel.svg]    │             │
│   │ 游戏构建 (默认)     │  │ 文档批注            │  │ 小说创作            │             │
│   │ 节点画布与数值总表  │  │ 实时审稿与侧边批注  │  │ 世界观与长篇写作    │             │
│   │ [进入] [设为默认]   │  │ [进入] [设为默认]   │  │ [进入] [设为默认]   │             │
│   └────────────────────┘  └────────────────────┘  └────────────────────┘             │
│   底部快捷栏：[打开全局设置（切换工作台 / 默认启动页 / UI 主题替换）]   快捷键 Alt+1/2/3 │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

- **核心交互约定（已拍板）**：
  1. **默认打开工作台**：首次启动默认直接进入**「游戏构建」（`game-canvas`）**页面；
  2. **左上角主图标切换器**：应用左上角固定展示三合一主图标（`assets/icons/koka-studio.svg`），点击即弹出「工作台切换页面」，可直观点击三张工作台卡片切换当前页面，也可一键将任意页面设为下次默认打开页面；
  3. **全局设置双控**：在全局设置面板中同时提供**「立即切换当前工作台」**与**「默认启动工作台」**配置项，修改后实时持久化；
  4. **保活挂载**：采用首次访问懒挂载 + 保活隐藏（`visitedWorkspaces` + `hidden`），在三个页面之间来回切换不丢失画布视口、编辑器光标、滚动位置与未保存状态。

- **桌面窗口外壳与图标资产统一**：
  - **三合一主应用图标**：使用已归档的 `assets/icons/koka-studio.svg`（源 `3in 1035.svg`，`1600×1600`），在 M0 阶段通过 `npx tauri icon assets/icons/koka-studio.svg` 生成 `src-tauri/icons/` 全套多尺寸 PNG 与 Windows `.ico`（用于主窗口、任务栏、系统托盘及 NSIS 安装包）；
  - **三个子工作台专属图标**：
    - 「小说创作」沿用原图标 `assets/icons/woc-novel.svg`（源 `WOC-Studio-Ri/src-tauri/icons/app-icon.svg`）；
    - 「游戏构建」沿用原图标 `assets/icons/game-canvas.svg`（源 `game-canvas/public/app-icon.svg`）；
    - 「文档批注」改用新图标 `assets/icons/mkeditor-doc.svg`（源 `1035emk.svg`，原独立 `KOKA-MKEditor` 仓库保持不动，合并版不再迁移其旧版绿色房屋 `docs/logo.svg`）；
  - 统一系统托盘驻留（左键秒唤主窗，右键：快速切到小说/游戏/文档、隐藏到托盘、关闭时最小化开关、完全退出）；
  - 统一 `tauri-plugin-single-instance` 防双开（重复双击图标或拖入项目文件夹时直接唤醒已有窗口）；
  - 统一 `tauri-plugin-window-state` 记住窗口尺寸与最大化状态；
  - 统一退出拦截屏障：关闭或托盘退出时广播 `app-quit-requested`，等待三个工作台中任何处于 `dirty` 状态的自动保存队列刷盘完成（最长 4 秒超时兜底）后再退出进程。

### 2.2 工作区目录绑定：既支持「各自独立」也支持「同 IP 共根」

顶栏右侧的「项目绑定胶囊」支持两种绑定模式：

1. **独立目录模式（默认）**：
   - 三个工作台各自记忆最近打开的目录列表（`recentProjects.novel` / `recentProjects.game` / `recentProjects.doc`）。
   - 例如：小说绑 `D:\Novels\纸上港`，游戏绑 `D:\Games\AntagonVS`，文档绑 `D:\Papers\毕设论文`，三者完全独立。
2. **联动项目包模式（同世界观 IP 模式，可选）**：
   - 用户创建一个统一项目根目录（包含可选的 `koka-workspace.json` 清单），约定子目录：
     ```text
     MyIP-Project/
     ├── koka-workspace.json   # 记录三个工作台对应的子目录路径与联动开关
     ├── world-novel/          # 小说创作 Vault（角色/事件/章节 .md + .ocstudio/）
     ├── game-design/          # 游戏构建目录（project.json + assets/ + exports/）
     └── docs-review/          # 文档批注目录（评审稿 .md / 设定集 .typ + assets/）
     ```
   - **跨页只读联动（M6 阶段启用）**：
     - 在「游戏构建」的 Tiptap 编辑器与表格 `@引用` 选择器中，除本画布 `@FLOW-01` / `@DATA-03:row` 外，可输入 `@novel:角色名` / `@novel:事件名` 只读调出小说库角色/事件摘要卡并支持一键切页跳转；
     - 在「文档批注」页面中，可直接将 `world-novel/` 的章节目录或 `game-design/exports/` 挂载为审阅源，用侧边批注栏（问题/分歧/回答/提示）做审稿批注。

### 2.3 统一 `game-canvas` 工程视觉风格与可扩展 UI 主题替换系统

整体视觉统一采用 **`game-canvas` 的现代桌面工程台风格**（深色 `#0d1117` 画布底 / `#161b22` 顶栏与浮层 / `slate` 边框 / `indigo` 强调色；浅色纯白面板 / `slate-50` 底色 / `indigo-600` 强调色），并建立**可替换 UI 主题架构**：

1. **语义化主题令牌与主题注册表（`ThemeRegistry`）**：
   - 根节点通过 `data-koka-theme="<themeId>"` 与 `.dark` 类同步驱动 `--koka-bg-canvas`、`--koka-bg-surface`、`--koka-bg-elevated`、`--koka-border`、`--koka-text-main`、`--koka-text-muted`、`--koka-accent`、`--koka-accent-soft` 等语义 CSS 变量；
   - 默认内置主题：`gamec-dark`（默认：节点地图深色）、`gamec-light`（节点地图浅色），并内置扩展预设（如 `midnight-cyan` 深海青、`warm-paper` 暖纸墨韵）及**自定义 JSON 主题包导入/替换预留接口**（`registerCustomTheme` / 本地自定义主题持久化）；
2. **三工作台作用域防串色**：
   - 三个工作台容器分别包裹 `.ws-game`、`.ws-doc`、`.ws-novel` 作用域；
   - 外壳切换器、全局设置、「游戏构建」与「文档批注」直接消费 `--koka-*` 主题令牌；「小说创作」在保留内部 `--oc-*` 纸面排版兼容的同时与顶层明暗及主题状态联动。

---

## 3. Rust Workspace 核心重构架构

遵循**「厚 Rust 核心引擎 + 薄 Tauri v2 前端交互壳」**原则，前端专注 React Flow 画布交互、Tiptap v3 富文本输入与图表渲染；所有磁盘 IO、监听、索引、校验、导出、网络流与授权校验全部收敛至 Rust Workspace。

### 3.1 Cargo Workspace 七模块划分

```text
KOKAStudio/
├── Cargo.toml                  # Workspace 根配置（统一依赖版本与 release/dev-release 编译档）
├── crates/
│   ├── studio-protocol/        # 纯数据结构与契约（无平台重依赖，未来可直接给 Rust Axum 后端复用）
│   ├── studio-license/         # 买断制离线验签（Ed25519）、设备指纹摘要、试用与功能权益门控
│   ├── studio-core/            # 共享底座：AuthorizedDirs 白名单、原子写+备份、notify 文件监听、
│   │                           #          内容寻址图片归档、AutoGit 后台任务、AI SSE 流式连接池、
│   │                           #          系统钥匙串、统一本机 Agent 网关（HTTP / MCP）
│   ├── novel-engine/           # 小说引擎：Markdown+YAML 高速并行扫描、SQLite 全文与引用索引、
│   │                           #          按日大事年表连续性体检、缩略图缓存、.docx / .ocbak 打包
│   ├── game-engine/            # 游戏引擎：project.json 校验与快照、外部 JSON/CSV 引擎表读写、
│   │                           #          图拓扑 BFS Trace 与静态体检、.agent_bridge 目录信箱、施工包生成
│   └── doc-engine/             # 文档引擎：批注引用块解析/定位/原子回写、mtime 毫秒级冲突检测、
│                               #          带批注自包含 HTML/MD 导出、Typst CLI 按 mtime 缓存编译
└── src-tauri/                  # Tauri v2 桌面薄壳：窗口/Mica、系统托盘、单实例、命令路由注册
```

### 3.2 Tauri 命令命名空间规范（彻底杜绝撞名）

为避免三个项目原有命令（如 `get_settings`、`save_bytes`、`cancel_stream` 等）冲突，所有 Tauri `#[tauri::command]` 按模块前缀分组：

- `core_*`：`core_authorize_dir`、`core_pick_dir`、`core_open_in_explorer`、`core_ai_chat_stream`、`core_ai_cancel_stream`、`core_ai_list_models`、`core_secret_set/get`、`core_autogit_status/commit/restore`、`core_tray_set_policy`、`core_request_quit`
- `license_*`：`license_get_status`、`license_activate`、`license_deactivate`
- `novel_*`：`novel_vault_probe`、`novel_vault_scan`、`novel_vault_write`、`novel_search`、`novel_continuity_check`、`novel_export_docx/backup`、`novel_assistant_*`
- `game_*`：`game_read_project`、`game_write_project`、`game_save_asset`、`game_snapshot_*`、`game_engine_table_*`、`game_bridge_*`、`game_lint_project`
- `doc_*`：`doc_watch_dir`、`doc_list_tree`、`doc_read_file`、`doc_save_file`、`doc_apply_note_op`、`doc_save_asset`、`doc_export_annotated`、`doc_typst_compile`

### 3.3 五项关键的 Rust 下沉重构点

1. **原生目录监听总线（替代 `mdhouse` 的 Bun watcher 与前端轮询）**：
   - 在 `studio-core` 基于 `notify`（带 150ms 去抖与忽略 `.git` / `.snapshots` / `.ocstudio/thumbs` 过滤）建立统一监听池，通过 Tauri `Channel` / `emit` 向前端推送 `fs:changed` 事件。
   - 「文档批注」实现外部 AI 写 `.md` 毫秒级无感刷新；「游戏构建」的 `.agent_bridge/inbox` 从前端定时轮询升级为事件驱动即时响应；「小说创作」可实时感知外部编辑器修改。
2. **小说 Vault 扫描与索引下沉（分两步淘汰沉重的前端全量解析）**：
   - **第一步（迁入兼容期）**：保留 WOC 现有 `vault_scan` 接口契约，先跑通 860 条前端测试；
   - **第二步（Rust 提速期）**：在 `novel-engine` 中用 Rust 多线程（`walkdir` + YAML frontmatter 切分 + `rusqlite` FTS5 索引）直接输出结构化实体摘要与增量变更，把百篇以上大库的首屏打开与全局 `Ctrl+K` 检索延迟降低一个数量级，同时把 `.ocbak` 图片打包与 256px 缩略图生成搬进 Rust，消除 JS `FileReader` 内存翻倍问题。
3. **统一 AI 流式推理引擎（融合 `game-canvas` 与 WOC 双侧精华）**：
   - 融合 `game-canvas` 的 `is_loopback_url` 无代理本机连接池 + `CancelSignal` 毫秒级流式中断 + UTF-8 跨包字节行缓冲，以及 WOC 的 `keyring` 系统钥匙串存储与多会话管理（`rusqlite`）。
4. **内置 AutoGit 版本守护（替代 `KOKA-MKEditor` 外部 `autogit.ts` 进程）**：
   - 由 `studio-core` 的 Tokio 后台定时任务托管，不拉起任何外部常驻子进程（彻底消灭升级打包时日志文件锁死与孤儿进程问题），不仅服务「文档批注」，也可按开关为「小说创作」和「游戏构建」提供定时本地 Git 快照。
5. **统一本机外部 Agent 网关**：
   - 将 WOC 的 `127.0.0.1` 免令牌防跨域 HTTP + MCP 桥、`KOKA-MKEditor` 的文档批注 Agent 协议（`docs / annotations / propose` 带 `baseMtime` 校验）与 `game-canvas` 的画布补丁能力整合到同一个本机服务端口（单一发现文件 `%APPDATA%\com.koka.studio\agent.json`）：
     - `/api/v1/status`（返回当前激活工作台与三个工作台绑定路径）
     - `/api/v1/novel/*`（读写角色/事件/章节/时间线）
     - `/api/v1/game/*`（读取拓扑状态、投递画布补丁并自动留快照，同时保留 `.agent_bridge/` 目录信箱兼容）
     - `/api/v1/doc/*`（读取文档与批注、回复批注、带 `baseMtime` 替换原文）

---

## 4. 三大工作台迁移与重构实施细则

### 4.1 工作台 A：「游戏构建」（源自 `game-canvas v2.9+`）

- **迁移策略**：直接平移 + 适配层换绑（工作量最小，最先落地验证新壳）。
- **具体动作**：
  1. 将 `game-canvas/src/{components,hooks,services,store,types,utils,templates}` 迁入 `src/workspaces/game/`，升级 React 类型至 React 19。
  2. 修改 `src/workspaces/game/adapters/fsAdapter.ts`，将底层 `invoke` 名称切换至 `game_*` 与 `core_*` 命名空间。
  3. 将 `game-canvas/src-tauri/src/fs_ops.rs` 中的通用部分（`AuthorizedDirs`、`atomic_write_bytes`）提炼至 `crates/studio-core`，游戏项目专有读写（`project.json`、`project.json.bak`、外部引擎 JSON/CSV 表绑定、`.agent_bridge`）迁入 `crates/game-engine`。
  4. **增量同步预案**：在 `game-canvas` 最终封版前，保持 `src/workspaces/game/` 内部文件拆分与原仓 1:1 对应，新增改动可通过单文件比对在 10 分钟内同步完毕。

### 4.2 工作台 B：「文档批注」（源自 `KOKA-MKEditor v6.8`）

- **迁移策略**：**洁净室重构 UI 与后端 + 100% 保留批注语法与自研纯算法**。
- **具体动作**：
  1. **完整保留的数据与语法契约**（对现有 `vault/` 文档零迁移、直接打开即用）：
     - 正文内嵌引用块批注语法（`> ❓ 问题`、`> ⁉️ 分歧`、`> 💬 回答`、`> [!TIP]` / `> ✦ 提示`、`> 🖍️ 旧批注`、`原文：…`、`> 💬 ✅ 回复`）；
     - 内容寻址图片目录 `assets/<hash8>-<filename>`（单张 ≤ 8 MB，白名单 `png/jpg/gif/webp`）。
  2. **复用的自研纯逻辑模块**（清理任何 Preact/mdhouse 全局引用后迁入 `src/workspaces/doc/core/` 或下沉至 `crates/doc-engine`）：
     - 批注解析、定位锚点与序号计算（源自 `tools/blocks/koka-notes.ts`）；
     - 引用块增删改、回复、替换原文与段落转批注算法（源自 `tools/page-editor/block-edit.ts` 与 `tools/agent/koka-agent.ts`）；
     - 带图占位 Markdown 导出与自包含 Base64 HTML 导出（源自 `tools/blocks/koka-export-md.ts`）；
     - 中英文混合字数统计（源自 `tools/header/word-count.ts`）。
  3. **全新构建的 React + Tiptap v3 四栏工作台（`src/workspaces/doc/`）**：
     - 复用软件统一的 **Tiptap v3 + `@tiptap/markdown`** 作为渲染态原位编辑器（替代原 Milkdown Crepe，减少一套 ~400 KB 的重复 ProseMirror 打包体积，并统一中文输入法、斜杠菜单与表格操作手感）；
     - 四栏经典骨架：**左侧文件树 + 可折叠 H1–H3 大纲竖条 + 中间常驻工具条与渲染态正文 + 右侧 340px 批注栏（含 SVG 悬停/全显原文连线、`‹ i / n ›` 导航、按标题聚合、类型/关键词筛选、回复与替换面板）**；
     - 接入 `doc_typst_compile`：检测到 `.typ` 文件时调用本机 `typst` CLI 编译缓存 PDF 并在右侧/独立预览区实时刷新（未安装 `typst` 时友好提示，不影响 Markdown 功能）。

### 4.3 工作台 C：「小说创作」（源自 `WOC-Studio-Ri v6.2.0`）

- **迁移策略**：**先零业务改动平移进 Vite 6 跑通全量测试，再分批将重 IO 下沉至 Rust**（严禁一上来手改 14 万行业务逻辑）。
- **具体动作**：
  1. 将 `WOC-Studio-Ri/src/` 迁入 `src/workspaces/novel/`（配置路径别名 `@novel/*` 或分段保留 `@/*` 兼容映射，避免修改上千处 import）。
  2. 替换仅有的 2 处 `next/dynamic` 为基于 `React.lazy` + `<Suspense>` 的轻量 `clientDynamic()` 辅助函数；移除 `next`、`eslint-config-next` 及 7 个 `@capacitor/*` 依赖。
  3. 将原 `AppShell` 的顶栏窗口控制按钮与外层统一顶栏融合（在嵌入式工作台模式下隐藏重复的独立窗口右上角最小化/关闭按钮，统一由 `KOKAStudio` 顶层外壳接管）。
  4. 将 `WOC-Studio-Ri/src-tauri/src/{vault,journal,files,agent,agent_http}.rs` 迁入 `crates/novel-engine` 与 `crates/studio-core`，跑通全部 860 条前端单测、31 项审计脚本与 61 条 Rust 测试后，再启动 `novel-engine` 的 Rust 扫描分段与缩略图加速优化。

---

## 5. 商业化架构预留（买断制 + 轻量账号后端 + 合规）

### 5.1 授权与买断模型（`crates/studio-license`）

面向创作者群体，采用口碑最好、服务器成本最低的**「本地优先 + 离线可验签一次性买断」**架构：

1. **离线加密许可证（Ed25519 非对称签名）**：
   - 许可证载荷（JSON）：`license_id`、`edition` (`trial` | `personal_buyout` | `supporter`)、`email_masked`、`machine_id_hash`、`activated_at`、`expires_at`（买断版为 `null`）、`features`。
   - 服务端使用 **Ed25519 私钥**对载荷签名；桌面端 `studio-license` 编译内置**公钥**。
   - **断网可用**：激活绑定一次后，许可证加密存储在本机配置目录，日常完全离线启动通过 Rust 原生验签，不强制联网登录，绝不锁死或加密用户本地创作文件（试用期结束后仍保持 100% 本地只读浏览与导出能力，仅限制新建/保存高级操作）。
2. **前期开发默认放行**：
   - 在单机合并阶段（M0–M6），`studio-license` 默认返回 `Edition::DevUnlocked`；待商业发布前（M7）只需开启验签门控与「设置 → 授权与账号」激活面板，三个业务工作台无需改动代码。

### 5.2 配套轻量后端服务规划（独立部署，共享 `studio-protocol`）

未来建设后端时，可在仓库外（或 `server/` 目录）使用 **Rust + Axum + SQLite/PostgreSQL** 构建极简微服务（单进程内存 ~25 MB）：

- **第一阶段接口（仅买断激活与换机，无需复杂注册）**：
  - `POST /api/webhooks/order`：接收发卡/支付平台（国内爱发电/面包多/发卡 Webhook，海外 Lemon Squeezy / Paddle）付款回调，自动生成买断激活码并发邮件；
  - `POST /api/license/activate`：校验激活码与设备数上限（如 1 码支持 3 台设备），签发 Ed25519 离线证书；
  - `POST /api/license/deactivate`：用户换电脑时自助解绑旧设备。
- **第二阶段接口（可选账号与增值服务）**：
  - 邮箱验证码/OAuth 登录 → 查看名下买断许可证与绑定设备；
  - 可选增值项：端到端加密云备份/同步对象存储签名、或官方代付 AI 模型额度转发。

---

## 6. 分阶段实施路线图（M0 → M7）

每完成一个阶段均要求**可编译、测试全绿、可独立运行验证**，绝不出现长达数周无法运行的中间态：

| 阶段 | 名称 | 核心交付内容 | 阶段验收门禁 |
| --- | --- | --- | --- |
| **M0** | **底座脚手架与 Cargo Workspace** | 初始化 Vite 6 + React 19 + Tailwind v4 + Tauri v2；建立 `studio-protocol` / `studio-core` / `studio-license` 空壳与 `AuthorizedDirs`、原子写、系统托盘、单实例、退出屏障、顶层三工作台切换栏骨架；固化 Node 26 Vitest 配置 | `cargo test --workspace` 全绿；`npm run tauri:build` 打出首个空壳三页切换安装包 |
| **M1** | **迁入「游戏构建」工作台** | 将 `game-canvas` 迁入 `src/workspaces/game/` 与 `crates/game-engine`；接入统一 AI SSE 代理与托盘退出自动落盘 | `game-canvas` 原有 49 项单测 + 17 项 Rust 测试全通；打开真实 `project.json` 编辑、宽屏表、分组框、Trace、`.agent_bridge` 行为 100% 一致 |
| **M2** | **洁净室重构「文档批注」工作台** | 实现 `crates/doc-engine`（批注解析/原子回写/`notify` 实时监听/AutoGit/Typst 编译缓存）+ React/Tiptap v3 四栏界面（文件树/大纲/正文/右侧批注栏与原文连线） | 迁入 `KOKA-MKEditor` 206 项纯数据与批注锚点单测全通；外部写 `.md` 界面 <300ms 自动刷新；确认 0 行 `mdhouse` GPL 代码 |
| **M3** | **迁入「小说创作」工作台** | 替换 2 处 `next/dynamic`、剥离 9 处 `@capacitor/*`，将 `WOC-Studio-Ri` 迁入 `src/workspaces/novel/` 与 `crates/novel-engine`；融合顶栏与主题作用域 | WOC 原有 860 项单测 + 31 项审计 + 61 项 Rust 测试全通；《纸上港》示例库、7 档时间线/大事年表、画布、导出全链路正常 |
| **M4** | **统一 AI 配置与外部 Agent 网关** | 合并三个工作台的模型配置与系统钥匙串（配一次全局通用）；统一本机 `127.0.0.1` 免令牌 Agent HTTP + MCP 服务（同时暴露 `/novel`、`/game`、`/doc` 三组能力） | 单份 API Key 在三个页面的内置助手均能流式对话与毫秒级中止；MCP 客户端一次连接可读写三类工作区 |
| **M5** | **Rust 性能深化与包体积瘦身** | `novel-engine` 落地 Rust 多线程 Vault 扫描分段、SQLite 全文索引与 Rust 缩略图/备份打包；清理重复前端依赖与字体/静态冗余；开启双档 LTO 打包优化 | 百篇级 Vault 扫描与检索耗时显著下降；三合一 NSIS 安装包控制在 **5 ~ 8 MB**；`cargo-deny` 许可证扫描 0 GPL 违规 |
| **M6** | **跨工作台联动（同 IP 项目包）** | 支持 `koka-workspace.json` 同根绑定；游戏画布 `@novel:*` 只读引用小说角色/事件卡；文档批注页直接挂载审阅小说章节与游戏导出规格文档 | 跨页 `@引用` 悬停预览与点击切页定位顺畅；任一工作台操作绝不损坏另一工作台文件 |
| **M7** | **买断授权激活与商业发行准备** | 实装 `studio-license` Ed25519 离线验签、试用/买断权益门控与激活界面；（可选）搭建 Rust Axum 最小发码激活后端与代码签名配置 | 离线验签、设备绑定/解绑、试用期满只读降级保护、全新 Windows 机器安装回归全部通过 |

---

## 7. 构建、打包瘦身与环境配置标准

### 7.1 Cargo 双档发布配置（兼顾日常快编与正式极致瘦身）

在根 `Cargo.toml` 中同时配置两套构建档：

```toml
# 日常本地增量打包自测（编译速度比全量 LTO 快约 2 倍）
[profile.dev-release]
inherits = "release"
opt-level = "s"
lto = "thin"
codegen-units = 16
strip = true

# 正式对外发行包（极致压缩体积）
[profile.release]
opt-level = "s"
lto = true
codegen-units = 1
panic = "abort"
strip = true
```

### 7.2 前端瘦身与依赖去重清单

合并时直接削减的重复或废弃依赖：
- **移除框架与移动端包**：`next`、`eslint-config-next`、`@capacitor/android`、`@capacitor/app`、`@capacitor/cli`、`@capacitor/clipboard`、`@capacitor/core`、`@capacitor/filesystem`、`@capacitor/haptics`、`@capacitor/keyboard`。
- **移除外部运行时与重复编辑器**：不再使用 `Bun`、`mdhouse`、`Milkdown Crepe`、`Preact`，全站统一复用单一版本的 `@tiptap/*` (`^3.35.3`)、`@xyflow/react` (`^12.10.2`)、`@dagrejs/dagre` (`^3.1.4`)、`lucide-react`、`zustand` (`^5.0.16`)。
- **Vite 6 分包策略**：按外壳共享层（`vendor-react`、`vendor-editor`、`vendor-flow`）与三个工作台异步 chunk（`ws-novel`、`ws-game`、`ws-doc`）做代码分割，启动首屏只加载当前激活的那一个工作台代码，保证三合一后的冷启动速度与单软件无异。

### 7.3 本机 Node 26 测试兼容固化

在 `package.json` 测试脚本与 `vitest.config.ts` 中默认注入 `NODE_OPTIONS=--no-experimental-webstorage`（或在 `vitest.setup.ts` 中显式挂载 `happy-dom` 的 `Storage` 实例覆盖 Node 26 实验性空 `localStorage`），确保在 Node `v24` ~ `v26+` 下直接运行 `npm test` 均 100% 稳定通过。
