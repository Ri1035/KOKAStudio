# KOKAStudio 分阶段实施路线图与防上下文淹没手册 (ROADMAP)

> 版本规范：严格执行**两段式版本号（逢 10 进 1）**：`v1.0` → `v1.1` → … → `v1.9` → `v2.0`，严禁出现 `v1.0.0`、`1.11.0` 等多段版本号。
> 工程原则：**性能与 UX 绝对优先**（不为了缩体积而削减体验或降级编译优化，Rust 发布档采用 `opt-level = 3`，完整保留本地高质量排版、丝滑动画与实时监听）。
> 同步纪律：每完成一个版本里程碑，必须运行自动化测试 + `node scripts/verify-clean.mjs` 合规校验 + `ego-browser` 界面实机自验证，确认 `version.json`、`CHANGELOG.md`、`docs/WORKLOG.md` 全部写入后再执行 `git commit` 与 `git push`。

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
