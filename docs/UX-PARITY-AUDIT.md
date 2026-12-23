# KOKAStudio 三工作台原型交互还原与 UX 深度整改计划 (`v1.6` → `v1.8`)

> 生成基线：`v1.5`（提交 `3e979f6`） · 对照只读源项目：`game-canvas v3.0`、`KOKA-MKEditor v6.8`、`WOC-Studio-Ri v6.2`
> 编写目的：将源码对比与 `ego-browser` 实机体检中定位的全部体感 Bug、跨页干扰与原型交互缺口结构化外置，分阶段在 `v1.6`、`v1.7`、`v1.8` 逐一根治，避免长周期迭代上下文淹没。

---

## 一、体检定位的问题总账（按严重度分级）

### P0 — 全局与跨工作台致命体验缺陷

| 编号 | 现象与根因 | 影响范围 | 目标版本 |
| :--- | :--- | :--- | :---: |
| **G-01** | `index.html` 在 `<body>` 写死 `select-none`，导致 `.koka-doc-prose`、`.ProseMirror`、`.ws-novel main` 计算样式全为 `user-select: none`，用户无法顺畅划词加批注、拖选编辑正文或复制只读内容 | 全应用三工作台 | `v1.6` |
| **G-02** | 三工作台退出落盘存在竞态：`game/hooks/useAutoSave.ts` 收到 `app-quit-requested` 后立刻调用 `quitApp()` 强制退出，不等待文档批注与小说创作落盘；且文档批注未接入退出/托盘落盘 | 全应用数据安全 | `v1.6` + `v1.7` + `v1.8` |
| **G-03** | `studioStore.hydrateFromBackend()` 异步返回时无条件覆写 `activeWorkspace = defaultWorkspace`，若用户启动后迅速手动切页会被突然拉回默认页 | 启动切换体验 | `v1.6` |
| **G-04** | 小说工作台保活隐藏在后台时，仍有 20+ 处全局 `window/document` 监听器（含 capture 阶段 `paste`、`Ctrl+F`、`Ctrl+K`、`Escape`、方向键）未门控 `isNovelInteractionActive()`，切回游戏/文档页后会抢走剪贴板截图粘贴、查找与快捷键 | 跨工作台串键/抢粘贴 | `v1.8` |

### P1 — 「游戏构建（`game-canvas v3.0`）」还原与主题体验问题

| 编号 | 现象与根因 | 目标修复方案 | 目标版本 |
| :--- | :--- | :--- | :---: |
| **GM-01** | 自定义主题穿透不彻底：切换到 `gamec-ocean`（深海青）、`gamec-warm`（暖岩纸感）或自定义 JSON 主题时，游戏工作台仅顶栏与最外层变色，左右侧栏、属性检查器、节点卡片、弹窗与画布仍硬编码 `bg-white dark:bg-[#161b22]`，视觉割裂 | 为游戏工作台外壳容器、侧栏、检查器、状态栏、画布背景、Controls/MiniMap 接入 `--koka-*` 语义变量映射，做到 4 套预设 + 自定义主题全页面和谐一致 | `v1.6` |
| **GM-02** | 设置入口认知冲突：游戏顶栏齿轮与外壳全局设置都叫「全局设置」，且游戏 `SettingsModal` 里的「暗黑/浅色」按钮仅改本地 `useProjectStore.theme` 未同步外壳 `useStudioStore` | 明确区分为「画布与项目设置」并内嵌跳转至 KOKAStudio 全局设置入口；`onChangeTheme` 双向同步 `useStudioStore`，彻底消除切页主题回弹 | `v1.6` |
| **GM-03** | 后台门控与边界细节：`ContextMenu` 靠近屏幕右/下边缘时可能被裁切；弹窗/快捷键/粘贴需 100% 绑定 `isGameForeground` 且不与外壳弹窗冲突 | 增强 `ContextMenu` 视口边界自动翻转与防裁切；全量核查 `useCanvasPaste`、`MarkdownModal`、`TableModal` 门控并接入统一 `quitBarrier` | `v1.6` |

### P1 — 「文档批注（`KOKA-MKEditor v6.8`）」原型交互缺口与编辑器 Bug

| 编号 | 现象与根因 | 目标修复方案（对照 `KOKA-MKEditor` 原型） | 目标版本 |
| :--- | :--- | :--- | :---: |
| **DOC-01** | `DocRichEditor` 点「下划线」按钮无效（未注册 `@tiptap/extension-underline`）；`handlePaste` 闭包捕获初始 `editor = null` 导致粘贴截图失灵；缺失拖拽图片落盘、表格内操作条与 Excel/WPS 制表符粘贴自动转表 | 注册 `Underline` 扩展；改用 `editorRef` 修复粘贴截图；支持拖拽图片落盘 `assets/`；光标入表显示表内工具条（+行/+列/-行/-列/删表/转文本）；支持制表符粘贴自动建表 | `v1.7` |
| **DOC-02** | 缺失原版核心无感持久化：无 2 秒防抖自动保存、切文档前未自动保存脏内容、未接入桌面退出落盘屏障；缺失 `Ctrl+E` 丝滑切换阅读/编辑态（切回阅读前自动保存） | 新增 2s 防抖自动保存（带乐观并发 `mtime` 冲突保护与 `已保存 · HH:mm:ss` 状态提示）、切文档/切阅读态自动保存、接入 `quitBarrier`、实装 `Ctrl+E` 快捷键 | `v1.7` |
| **DOC-03** | 连线默认全开（满屏蜘蛛网），切入「富文本编辑」态后 `svgLinesInRich = 0` 且点批注卡片无法跳至正文对应批注块 | 连线升级为原版三态循环：**当前（默认）→ 全部 → 关闭** 并持久化；支持编辑态与阅读态双向定位跳转（编辑态点卡片平滑定位至对应批注引用块并高亮脉冲） | `v1.7` |
| **DOC-04** | 右侧批注栏与正文交互缺少多项原版高频能力 | 对齐 `USAGE.md §3.2 & §4`：批注分块三态（按 H2 分块 / 按 H1 分块 / 全部平铺）、筛选新增「只看无原文」、一键「复制批注清单（Markdown）」、侧栏/正文编号独立开关、回复并替换（`⇄`）、同节批注上移/下移排序（↑/↓）、收起侧栏右下角「显示批注 N」悬浮胶囊、整宽切换、独立字数统计浮窗、编辑态右键插批注/转为批注、大纲 H1–H2/H3 切换与跳转高亮脉冲 | `v1.7` |

### P1 — 「小说创作（`WOC-Studio-Ri v6.2`）」弹窗尺寸、样式副作用与串键修复

| 编号 | 现象与根因 | 目标修复方案 | 目标版本 |
| :--- | :--- | :--- | :---: |
| **NV-01** | `SettingsDialog` 等宽弹窗被 `DialogContent` 的 `sm:max-w-sm` 覆盖，在桌面上被压成 `384px × 748px` 瘦长条 | 修复 `dialog.tsx` 默认最大宽度优先级（取消强硬 `sm:` 前缀或让传入 `max-w-*` 正确生效），同时为 `SettingsDialog` 赋予舒适桌面宽度（`sm:max-w-xl`），核查全部弹窗无压窄/溢出 | `v1.8` |
| **NV-02** | 20+ 处全局 `window/document` 快捷键与 `paste` 监听未检查 `isNovelInteractionActive()`，隐藏态在后台抢事件 | 统一为小说工作台全部全局键盘/粘贴监听注入 `isNovelInteractionActive()` 守卫，确保切离小说页后 0 干扰 | `v1.8` |
| **NV-03** | `RelationGraph.tsx:1163` 直接 `createPortal(..., document.body)` 脱离 `.ws-novel` 作用域；`FullscreenViewer` / `ImageCropper` 关闭时 `document.body.style.overflow = ''` 破坏宿主视口锁 | 改用 `#overlay-root` 挂载；`overflow` 改为保存与恢复原有 `previousOverflow`；退出屏障统一接入 `studioQuitBarrier` | `v1.8` |
| **NV-04** | 小说工作台正文与设定详情区受全局选字影响且与外壳顶栏主题切换入口联动可进一步打磨 | 明确保障 `.ws-novel main` 可正常选字（`select-text`），保持原汁原味 WOC 纸墨排版与快捷键（`Ctrl+K` / `Ctrl+S` / `Ctrl+F` / 菜单栏助记键）全部 100% 还原可用 | `v1.8` |

---

## 二、分阶段执行与验收纪律

每完成一个版本（`v1.6` → `v1.7` → `v1.8`）必须满足全部 6 项硬门禁：
1. **单测全绿**：`npm run typecheck` + `npm test` + `cargo test --workspace` + `cargo clippy --workspace --all-targets -- -D warnings` 均 0 错误 0 警告。
2. **`ego-browser` 实机交互验收**：针对该版本修复的每一条缺陷，在本地实机渲染页面做确定性交互断言并关闭 `TaskSpace`。
3. **两段式版本号同步**：递增 `version.json`、`package.json`、`Cargo.toml`、`src-tauri/tauri.conf.json`、`index.html`。
4. **文档日志同步**：实时更新 `CHANGELOG.md`、`docs/WORKLOG.md`（收官 `v1.8` 同步 `README.md`）。
5. **合规与源仓只读校验**：`npm run verify:clean` 通过，三个源仓库保持 0 改动。
6. **Git 提交与推送**：打两段式版本标签并推送至 `https://github.com/Ri1035/KOKAStudio`。

---

## 三、整改关闭与实机验收闭环台账

| 阶段版本 | 已关闭编号 | 实机验收关键实测数据 | 自动化测试数 | 状态 |
| :---: | :--- | :--- | :--- | :---: |
| **`v1.6`** | `G-01`、`G-02`(底座+游戏/小说)、`G-03`、`GM-01`、`GM-02`、`GM-03` | `bodyUserSelect: "auto"`、`docProseSelect: "auto"`、`gamec-warm` 穿透至游戏全容器、「画布与项目设置」标题清晰区分 | 前端 133 文件 / 998 用例；Rust 133 用例 | 已发布 (`9fe3388`) |
| **`v1.7`** | `G-02`(文档接入)、`DOC-01`、`DOC-02`、`DOC-03`、`DOC-04` + 额外捕获 YAML Frontmatter 打字光标跳回首行 P0 Bug | 三态连线循环（默认当前）、三档分块、悬浮胶囊、整宽切换、独立字数浮窗、`Ctrl+E` 互切、Frontmatter 输入不跳光标、插表即唤表内工具条并转文本 | 前端 134 文件 / 1,004 用例；Rust 133 用例 | 已发布 (`75290e9`) |
| **`v1.8`** | `G-04`、`NV-01`、`NV-02`、`NV-03`、`NV-04` | 小说 `SettingsDialog` 实测由 `384×748` 恢复为 `576×748` 且严格位于 `.ws-novel #overlay-root`；`.ws-novel main` `userSelect: "text"`；小说页 `Ctrl+K` 正常，切回游戏/文档页后隐藏小说 `novelOverlayChildren: 0`（零串键）；全流程 `runtimeErrors: []` | 前端 135 文件 / 1,010 用例；Rust 桌面 133 + 激活后端 5 用例；Clippy 0 警告 | 已验收并完成正式打包 (`10.91 MiB`) |
