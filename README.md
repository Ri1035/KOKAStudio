# KOKAStudio

**游戏节点构建 · Markdown/Typst 批注协作 · 轻小说创作 三合一本地优先桌面工作台**

> 当前版本：**`v1.9` 正式版**（双层设置彻底分离 · 三工作台原生可拖拽侧栏 · 新手引导与示例 · 默认/自选存储路径与全量崩溃保护 · 性能与 UX 优先 `opt-level = 3` 构建）
> 本地发布产物：NSIS 简体中文安装包 **`10.93 MiB`**（`release/KOKAStudio_v1.9_x64-setup.exe`） · 独立主程序 **`29.17 MiB`**（`release/KOKAStudio_v1.9.exe`）
> 托管仓库：`https://github.com/Ri1035/KOKAStudio`

---

## 1. 三大工作台与核心定位

`KOKAStudio` 基于 **Tauri v2 + Vite 6 + React 19 + Tailwind CSS v4 + Rust Cargo Workspace（7 Crates）** 构建，将三款本地优先创作工具整合为单一桌面应用，通过**左上角主图标弹出切换页**或**全局设置**秒级保活切换（默认启动进入「游戏构建」，可在设置中自由修改默认启动页与可替换 UI 主题）：

| 一级工作台 | 来源基线 | 专属图标 | 核心能力 | 数据真源形态 |
| --- | --- | --- | --- | --- |
| **游戏构建**（默认启动页） | `game-canvas v3.0` | `assets/icons/game-canvas.svg` | 自由块节点画布、宽屏数值总表、多选对齐编排、外部 JSON/CSV 数据表双向同步、`.agent_bridge` 与 `@novel:*` 跨页只读引用 | 项目目录 `project.json` + `assets/` + `exports/` + `.snapshots/` |
| **文档批注** | `KOKA-MKEditor v6.8`（洁净室重构） | `assets/icons/mkeditor-doc.svg` | 四栏自适应布局、划词批注、五色 SVG 贝塞尔连线、Tiptap v3 原位编辑、原生文件监听/Git/Typst、流式 AI 审稿助手与一键挂载跨页审稿 | 任意本地 Markdown / Typst 文件夹（批注以标准引用块内嵌于正文） |
| **小说创作** | `WOC-Studio-Ri v6.2` | `assets/icons/woc-novel.svg` | 多文件 Markdown 设定库、角色/势力/事件三维联动、7 档时间线与大事年表、关系图、画布、SQLite FTS5 全文倒排索引与多格式导出 | 多文件 Markdown Vault（YAML frontmatter）+ `.ocstudio/` 元数据 |

---

## 2. 版本演进一览（`v1.0` → `v1.9`）

- **`v1.0`**：搭建 7 Crate Rust Workspace、左上角主图标切换弹层、系统托盘 + 4 秒退出落盘屏障、`ThemeRegistry` 可替换 UI 主题引擎，1:1 迁入「游戏构建」工作台。
- **`v1.1`**：0 行 GPL 洁净室重构并上线「文档批注」工作台（`crates/doc-engine` + `notify` 实时监听 + `mtime` 冲突保护 + 原生 Git/Typst + SVG 五色连线），确立性能与 UX 优先原则（`opt-level = 3`）。
- **`v1.2`**：完整迁入「小说创作」工作台（775 前端文件 + 16 Rust 模块 + `.ws-novel` 零泄露样式隔离 + 完整保留可变衬线字体），三工作台底座全打通。
- **`v1.3`**：统一 AI 配置中心（三页共用 + 系统钥匙串同步）、文档批注内置流式 AI 审稿助手、以及防跨域/防 DNS 重绑定的本机 `127.0.0.1` 外部 Agent HTTP 网关（`studio-agent.json`）。
- **`v1.4`**：Rust SQLite FTS5 + 中文子串双路高速索引、同 IP 项目包（`koka-workspace.json`）管理、「游戏构建」`@novel:*` 只读引用胶囊点击跳页与「文档批注」一键跨页挂载审稿。
- **`v1.5`**：桌面端 Ed25519 离线买断授权四态闭环（本机脱敏设备指纹、离线证书即时结构预检与验签、激活码在线换证、本地优先不锁文件承诺）+ 独立轻量 Rust Axum 激活后端（`server/license-server/`）。
- **`v1.6`**：根治全局 `body.select-none` 选字阻断、建立三工作台统一退出落盘屏障（`quitBarrier`）与启动防拉回竞态保护，打通「游戏构建」全容器 `--koka-*` 语义主题穿透与右键菜单防裁切。
- **`v1.7`**：对照 `KOKA-MKEditor v6.8` 深度还原「文档批注」核心体验——根治带 YAML Frontmatter 文档打字光标回跳首行 Bug、修复下划线与截图粘贴、新增拖图落盘/制表符粘贴转表/表内工具条/编辑态右键插批注、2 秒无感自动保存、`Ctrl+E` 丝滑互切、三态连线（默认当前）、三档分块视图、悬浮恢复胶囊与独立字数统计浮窗。
- **`v1.8`**：根治「小说创作」宽弹窗压窄至 384px Bug（`SettingsDialog` 恢复舒展 `576×748`）、为 20+ 处全局键盘/粘贴/拖拽/滚轮监听补齐后台隔离守卫、收口 `RelationGraph` Portal 至 `#overlay-root` 并无损保护 `body.overflow`，完成全链路实机终检与 `opt-level = 3` 正式安装包交付。
- **`v1.9`**：暂缓跨页联动默认入口聚焦单工作台体验；彻底分离「KOKAStudio 主设置（全局）」与三大工作台专属局部设置并统一术语；左上角与各设置弹窗全链路醒目标注两段式版本号 `v1.9` 与三引擎基线；还原三大工作台可拖拽缩放与可折叠侧栏；补齐三大工作台新手「使用指南」与一键「加载内置示例」；统一默认存储路径至 `<系统文档>\KOKAStudio\{游戏构建,文档批注,小说创作}` 且支持自选目录，并新增三工作台独立崩溃隔离罩与文档批注崩溃恢复草稿。

---

## 3. 架构概览

```mermaid
flowchart TB
    subgraph Shell["KOKAStudio 桌面外壳 (Tauri v2 · 单实例 · 系统托盘 · 退出落盘屏障 · ThemeRegistry)"]
        Nav["左上角主图标切换页：[ 游戏构建 ]  [ 文档批注 ]  [ 小说创作 ]  |  [ 全局设置 / AI / 网关 / 买断授权 ]"]
        subgraph Pages["前端三工作台懒挂载保活层 (Vite 6 + React 19 + Tiptap v3 + @xyflow/react v12)"]
            P1["游戏构建工作台\n(自由块画布 · 宽屏数值表 · @novel:* 只读引用)"]
            P2["文档批注工作台\n(四栏自适应 · SVG 贝塞尔连线 · 流式 AI 审稿)"]
            P3["小说创作工作台\n(Vault · 7档时间线 · 关系图 · FTS5 检索)"]
        end
    end

    subgraph RustWS["Rust Cargo Workspace (7 Crates)"]
        Proto["crates/studio-protocol\n桌面端与后端共享协议结构"]
        Core["crates/studio-core\nAuthorizedDirs白名单 · 原子IO · AI SSE直连池 · 本机Agent网关 · 同IP项目包"]
        Lic["crates/studio-license\nSHA-256设备指纹 · Ed25519离线验签四态状态机 · 在线换证客户端"]
        Game["crates/game-engine\nproject.json事务 · 外部数据表绑定 · 快照 · .agent_bridge信箱"]
        Doc["crates/doc-engine\n目录树 · mtime冲突保护 · 内容寻址图片 · 原生Git · Typst缓存"]
        Novel["crates/novel-engine\nVault读写 · SQLite FTS5倒排索引 · 小说助手 · 本机HTTP网关"]
    end

    subgraph Server["可选独立轻量激活后端 (server/license-server)"]
        Axum["Rust + Axum 0.8 + SQLite + Ed25519\n发卡Webhook幂等发码 · 设备名额校验 · 离线证书签发 · 换机解绑"]
    end

    Nav --> Pages
    P1 --> Game
    P2 --> Doc
    P3 --> Novel
    Game --> Core
    Doc --> Core
    Novel --> Core
    Core --> Proto
    Lic --> Proto
    Lic -.首次激活/解绑按需通信.-> Axum
    Axum --> Proto
```

---

## 4. 快速开发、测试与构建

### 桌面端开发与验收

```powershell
# 安装前端依赖
npm install

# 前端类型检查、全量单测（136 文件 / 1,016 用例）与生产构建
npm run typecheck
npm test
npm run build

# Rust 桌面端全量单测（135 用例）与零警告 Clippy 检查
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings

# 启动 Tauri 桌面端开发模式
npm run tauri:dev

# 性能优先（opt-level = 3）正式打包 Windows NSIS 安装包
npm run tauri:build

# 合规、版本号（两段式逢10进1）与洁净室自动校验
npm run verify:clean
```

### 独立买断激活后端（`server/license-server/`）

```powershell
cd server/license-server
cargo test
cargo clippy --all-targets -- -D warnings
cargo build --release
```

详细环境变量与生产部署指引见 [server/license-server/README.md](server/license-server/README.md)。

---

## 5. 品牌图标与项目文档导航

- **图标资产**：主图标 [`assets/icons/koka-studio.svg`](assets/icons/koka-studio.svg)、游戏构建 [`assets/icons/game-canvas.svg`](assets/icons/game-canvas.svg)、文档批注 [`assets/icons/mkeditor-doc.svg`](assets/icons/mkeditor-doc.svg)、小说创作 [`assets/icons/woc-novel.svg`](assets/icons/woc-novel.svg)。
- **工程文档**：
  - [AGENTS.md](AGENTS.md) — 源仓库只读保护、性能与 UX 优先、洁净室合规与两段版本号规范
  - [CHANGELOG.md](CHANGELOG.md) — `v1.0` → `v1.8` 完整版本更新日志
  - [docs/WORKLOG.md](docs/WORKLOG.md) — 各版本实施基线、自验证数据与打包体积台账
  - [docs/UX-PARITY-AUDIT.md](docs/UX-PARITY-AUDIT.md) — 三工作台原型交互体检与 `v1.6` → `v1.8` 整改闭环台账
  - [docs/ROADMAP.md](docs/ROADMAP.md) — 分阶段路线图与上下文分层手册
  - [docs/MERGE-MASTER-PLAN.md](docs/MERGE-MASTER-PLAN.md) — 总体合并与 Rust 重构技术方案
  - [docs/WORKSPACE-LAYOUT.md](docs/WORKSPACE-LAYOUT.md) — 目录映射与模块职责总表
  - [LICENSE-THIRD-PARTY.md](LICENSE-THIRD-PARTY.md) — 第三方开源许可声明（全仓 0 强制 GPL/AGPL 依赖）
