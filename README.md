<div align="center">

<img src="assets/icons/koka-studio.svg" alt="KOKAStudio" width="96" height="96" />

# KOKAStudio

**游戏节点构建 · Markdown/Typst 批注协作 · 轻小说创作**
*三合一本地优先创作工作台*

[![Version](https://img.shields.io/badge/Version-v2.3-2563eb?style=for-the-badge)](version.json)
[![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white)](src-tauri/tauri.conf.json)
[![Rust](https://img.shields.io/badge/Rust-7%20Crates%20Workspace-EA580C?style=for-the-badge&logo=rust&logoColor=white)](Cargo.toml)
[![React](https://img.shields.io/badge/React-19%20%2B%20Vite%206-0ea5e9?style=for-the-badge&logo=react&logoColor=white)](package.json)
[![License](https://img.shields.io/badge/License-MIT-10b981?style=for-the-badge)](LICENSE)

[核心亮点](#-核心亮点) · [三大工作台](#-三大工作台能力全景) · [随包全功能示例](#-随软件分发的全功能示例包-examples) · [架构设计](#-技术架构) · [开发与构建](#-开发测试与构建) · [演进路线](#-演进路线与后续计划)

</div>

---

> **当前正式版本：`v2.3`**（纯离线零依赖全量安装 + 文档批注深度还原与全实例示例 + 性能优先 `opt-level = 3` 构建）
> **仓库地址**：[`https://github.com/Ri1035/KOKAStudio`](https://github.com/Ri1035/KOKAStudio)

## ✨ 核心亮点

| 特性维度 | 设计原则与工程实现 |
| :--- | :--- |
| **三合一秒级保活切换** | 左上角固定主图标胶囊（常驻标注当前两段式版本号），点击弹出工作台切换页或按 `Alt+1/2/3`、`Alt+W` 零重载秒切；默认启动进入「游戏构建」，可在主设置自由更换默认启动页。 |
| **100% 本地优先 · 零锁定** | 所有项目数据均以开放纯文本（Markdown / Typst / JSON / CSV）落盘在用户本地磁盘，天然适配 Git 与任意外部编辑器；绝不绑架用户文件，断网离线全功能可用。 |
| **双层设置彻底分离** | **第一层「KOKAStudio 主设置（全局）」**统一掌管启动页、可替换主题换肤、统一 AI 配置、默认本地存储目录、托盘与买断授权；**第二层三工作台专属局部设置**各管各的画布/阅读/创作偏好，零混淆零重复。 |
| **原生可拖拽与可折叠侧栏** | 三大工作台所有侧边栏均支持边缘拖拽调宽、双击分割线复位、宽度持久化与 `Ctrl+B` / `Ctrl+\` 快捷收起展开。 |
| **可视化主题工坊与数据巡检备份** | 主设置内置可视化 UI 主题工坊（5 核心色智能派生 13 项令牌、WCAG 2.1 对比度自检与三合一实时预览），以及统一本地健康巡检（断链/缺图/孤立附件安全回收）与增量压缩 ZIP 备份/保护快照安全回滚。 |
| **纯离线零依赖直装分发** | 正式安装包内置微软 WebView2 完整离线安装器（已有 WebView2 秒跳过，纯断网老旧 Win10 自动静默补装），零 Node/Python/VC++ 外部运行库依赖；另提供 `tauri:build:lite` 轻装打包选项（Typst 继续保留外部 CLI 按需调用，不增加体积）。 |
| **随包全功能示例（`examples/`）** | 安装包自带独立 `examples/` 目录，完整覆盖三工作台全部核心能力与内部联动；在各工作台「指南」中可一键克隆独立可写副本到本地目录随意演练并随时重置。 |
| **全链路崩溃保护与退出屏障** | 三工作台运行在独立 `WorkspaceErrorBoundary` 隔离罩内，配合自动保存、乐观并发 `mtime` 冲突横幅、文档 600ms 崩溃草稿恢复、游戏快照与统一退出落盘屏障，彻底杜绝丢稿。 |

---

## 🧩 三大工作台能力全景

| 工作台 | 专属图标 | 引擎基线 | 核心能力与内部联动 | 本地数据真源 |
| :--- | :---: | :---: | :--- | :--- |
| **游戏构建**<br>*(默认启动页)* | <img src="assets/icons/game-canvas.svg" width="32" /> | `v3.0` | 多画布自由块节点编排（正文/表格/本地图片/端口）、分组框、宽屏数值总表、外部 JSON/CSV 数据表双向同步、跨画布 `@节点ID` 引用与反向引用、红线删除锁、历史快照与 Markdown 策划导出 | 项目文件夹 `project.json` + `assets/` + `tables/` + `exports/` + `.snapshots/` |
| **文档批注**<br>*(0 GPL 洁净室重构)* | <img src="assets/icons/mkeditor-doc.svg" width="32" /> | `v6.8` | 四栏自适应布局（文件树 / H1–H3 大纲 / 正文 / 批注协作栏）、五色内嵌引用块批注（`❓/⁉️/💬/[!TIP]/🖍️`）、三态 SVG 贝塞尔连线、一键回复并替换原文（`⇄`）、`Ctrl+E` 阅读↔Tiptap 富文本互切、本地相对路径配图解析、粘贴截图/Excel 自动建表、KaTeX 公式、原生 Git 抽屉、Typst 编译预览与 HTML/ZIP 导出 | 任意本地 Markdown / Typst 文件夹 + `assets/` |
| **小说创作**<br>*(多文件设定库)* | <img src="assets/icons/woc-novel.svg" width="32" /> | `v6.2` | 多文件 Markdown Vault、角色/国家/事件/词条三维联动、**交互世界地图**（矢量/位图底图 + 政治国界/航线标注 + 实体锚点直达）、**关系图谱**、**5 轨多世界线与 7 档时间线**、**双自由构思画布**、**10 章分卷长篇小说**（章节显式关联事件一键直达 + 正文 `[[内链]]`）、**全局引用中心**、SQLite FTS5 全文倒排索引与多格式导出 | 多文件 Markdown Vault（YAML Frontmatter）+ `.ocstudio/` + `附件/` |

---

## 📦 随软件分发的全功能示例包（`examples/`）

正式安装包通过 Tauri `bundle.resources` 将独立目录 **`examples/`** 原样释放到软件安装目录（`<安装目录>\examples\`），无需联网即可离线体验三工作台全部功能：

```text
examples/
├── README.md                          # 全功能示例总导览
├── 文档批注-全功能示例/
│   ├── 00-全功能交互手册.md            # 五色批注、同词锚定、替换原文、公式、任务清单、本地配图
│   ├── 01-策划案深度审稿实战.md        # 多章节密集审稿、三档分块、无原文筛选与清单复制
│   ├── 02-排版公式与图表压测.md        # 宽屏多列表格、多语言高亮、复杂 KaTeX 矩阵与本地架构图
│   ├── 03-学术论文Typst实战.typ        # 原生 Typst 学术排版源码与实时预览示例
│   ├── 修订档案/04-版本审校与冲突处理演练.md  # 多级子目录折叠与跨目录相对路径配图
│   └── assets/{doc-workflow,studio-arch}.svg
├── 小说创作-全功能示例/                # 完整原生磁盘 Vault（《纸上港编年史》）
│   ├── oc-studio.json                 # Vault 标记与作品元信息
│   ├── 国家/                          # 澜屿联邦、北汐盟港（双国对照 + 地图锚点）
│   ├── 角色/                          # 沈砚、顾潮生、陆葵、秦渺、莫铃（立绘 + 关系网 + 词条联动）
│   ├── 事件/                          # 11 个剧情事件（多世界线 + 参与者 + 叙事张力 + 地图锚点）
│   ├── 世界观/                        # 6 个分类设定词条（组织/器物/地点/制度）
│   ├── 地图/纸上港海湾全图.md          # 绑定高清矢量海湾底图 + 政治国界与跨海航线标注
│   ├── 小说/                          # 1 书 3 卷 10 章正文（每章绑定关联事件 + 正文双向内链）
│   ├── 时期/                          # 3 大历史纪元
│   ├── 附件/                          # 26 张原创高清矢量角色立绘、旗帜与场景插图
│   └── .ocstudio/                     # tags / worldlines / inspirations / writing-progress / canvases / maps
└── 游戏构建-全功能示例/
    ├── project.json                   # 双画布战术系统（分组框 + 图片块 + 嵌套表 + 跨画布 @DATA 引用）
    ├── tables/unit_stats.csv          # 与画布节点双向绑定的外部 CSV 数值表
    ├── assets/battle-loop.svg         # 本地矢量战斗循环流程图
    └── exports/01_战斗系统策划导出示范.md
```

> **使用方式**：在任意工作台点击顶栏 **「指南」→「加载全功能示例」**，软件会自动从随包母版克隆一份独立可写副本至您的「本地存储目录」（默认 `文档\KOKAStudio\{游戏构建,文档批注,小说创作}`），随时可随意改写或点击 **「重置示例」** 恢复如初。

---

## 🏗 技术架构

```mermaid
flowchart TB
    subgraph Shell["KOKAStudio 桌面外壳 · Tauri v2 (单实例 · 系统托盘 · 独立 ErrorBoundary · 统一退出落盘屏障 · ThemeRegistry)"]
        Top["左上角主图标切换页 [ 游戏构建 | 文档批注 | 小说创作 ]  +  KOKAStudio 主设置 (全局)"]
        subgraph Pages["前端三工作台懒挂载保活层 · Vite 6 + React 19 + Tiptap v3 + @xyflow/react v12"]
            P1["游戏构建工作台\n自由块画布 · 宽屏数值总表 · 外部表同步"]
            P2["文档批注工作台\n四栏自适应 · SVG 五色连线 · 流式审稿"]
            P3["小说创作工作台\nVault · 交互地图 · 关系图 · 多世界线 · 双画布"]
        end
    end

    subgraph RustWS["Rust Cargo Workspace · 7 Crates (opt-level = 3)"]
        Proto["studio-protocol\n前后端共享协议结构"]
        Core["studio-core\nAuthorizedDirs 白名单 · 原子 IO · AI SSE 池 · 本机 Agent 网关"]
        Lic["studio-license\nSHA-256 设备指纹 · Ed25519 离线买断验签四态状态机"]
        Game["game-engine\nproject.json 事务 · 外部数据表 · 快照 · 信箱"]
        Doc["doc-engine\n目录树 · mtime 冲突保护 · 内容寻址图片 · 原生 Git · Typst"]
        Novel["novel-engine\nVault 读写 · Asset Scope 放行 · SQLite FTS5 · 创作助手"]
    end

    subgraph Bundle["随软件分发资源与可选后端"]
        Ex["examples/\n三工作台全功能示例母版 (bundle.resources)"]
        Srv["server/license-server\n独立可选 Rust Axum + SQLite 激活后端"]
    end

    Top --> Pages
    P1 --> Game
    P2 --> Doc
    P3 --> Novel
    Game --> Core
    Doc --> Core
    Novel --> Core
    Core --> Proto
    Lic --> Proto
    Shell -.一键克隆/查看.-> Ex
    Lic -.首次激活/换机按需通信.-> Srv
```

---

## 🚀 开发、测试与构建

### 环境要求
- **Node.js** `>= 20` & **npm** `>= 10`
- **Rust** `stable`（Windows 需 MSVC 工具链与 WebView2 Runtime）

### 常用命令

```powershell
# 1. 安装前端依赖
npm install

# 2. 重新确定性生成随包全功能示例目录 examples/
node scripts/generate-examples.mjs

# 3. 前端类型检查、全量单测与生产构建
npm run typecheck
npm test
npm run build

# 4. Rust 桌面端全量单测与零警告 Clippy 检查
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings

# 5. 启动 Tauri 桌面端开发模式
npm run tauri:dev

# 6. 性能优先（opt-level = 3）正式打包：构建方案 3 纯离线零依赖 NSIS 安装包
npm run tauri:build

# （可选）若需要极小体积的联网引导轻装安装包（约 12 MiB）
npm run tauri:build:lite

# 7. 两段式版本号、无水印、安全与洁净室合规校验
npm run verify:clean
```

### 可选独立买断激活后端（`server/license-server/`）

```powershell
cd server/license-server
cargo test
cargo clippy --all-targets -- -D warnings
cargo build --release
```

详细部署与环境变量配置见 [server/license-server/README.md](server/license-server/README.md)。

---

## 🗺 演进路线与后续计划

完整里程碑与工程验收记录见 [docs/ROADMAP.md](docs/ROADMAP.md)、[CHANGELOG.md](CHANGELOG.md) 与 [docs/WORKLOG.md](docs/WORKLOG.md)。

- **`v1.0` ~ `v1.5`**：三合一底座搭建、三大工作台洁净室迁入、统一 AI 与本机 Agent HTTP 网关、SQLite FTS5 索引与 Ed25519 离线买断闭环落地。
- **`v1.6` ~ `v1.9`**：全局选字与退出落盘屏障根治、三大工作台原型深度还原、双层设置彻底分离、原生可拖拽侧栏、引导指南与统一存储/崩溃保护。
- **`v2.0`**：随软件分发 `examples/` 全功能示例包（87 文件）、修复三工作台内部联动、小说全面整合至纯桌面端。
- **`v2.1`**：高保真多格式导出与排版深化（小说零依赖 EPUB 3.0 / 印刷级 DOCX & PDF 封面目录大纲实时预览、游戏高清矢量 SVG / 2x PNG 长图与分组策划书及外部表逐格差异对比、文档批注三主题离线 HTML 与 Typst 报错行号直达）。
- **`v2.2`**：Rust 统一本地数据健康巡检（断链/缺图/缺表/孤立附件安全移入回收区）、本地增量压缩 ZIP 备份与带回滚前保护快照的安全回滚、以及所见即所得可视化 UI 主题工坊（智能派生 13 项色板 + WCAG 2.1 对比度检查 + 三合一实时预览）。
- **`v2.3`（当前）**：文档批注对标原项目深度还原（整卡点击跳转 + 顶部定位徽标 + `Alt+↑/↓` 巡航、富文本编辑态按需 SVG 贝塞尔连线与五色批注块渲染、原位批注弹窗、撤销重做、自定义行列插表、光标批注操作条）、全实例交互示例重构（首屏指南与随包手册均配齐问题/分歧/回答/提示/批注/同词多次/替换/无原文实操实例）与方案 3 纯离线零依赖全量分发（内置微软离线 WebView2 安装器，Typst 保留按需外部 CLI）。
- **后续预留占位（按需开启）**：
  - **跨页同 IP 联动（当前保持占位暂缓）**：待需要时开启 `ipLinkFeatureEnabled`，打通同 IP 项目包跨页只读引用与联合审稿。
  - **商业化与买断激活上线（当前保持占位暂缓）**：已预置 Ed25519 离线买断底座与独立 Axum 激活服务，当前保持本地全功能开放。

---

## 📂 工程文档与图标资产

- **架构与计划**：[总体合并方案](docs/MERGE-MASTER-PLAN.md) · [目录契约](docs/WORKSPACE-LAYOUT.md) · [分阶段路线图](docs/ROADMAP.md) · [v2.3 专项计划](docs/V23-PLAN.md) · [更新日志](CHANGELOG.md) · [工程验证日志](docs/WORKLOG.md)
- **品牌图标**：主图标 [`koka-studio.svg`](assets/icons/koka-studio.svg) · 游戏构建 [`game-canvas.svg`](assets/icons/game-canvas.svg) · 文档批注 [`mkeditor-doc.svg`](assets/icons/mkeditor-doc.svg) · 小说创作 [`woc-novel.svg`](assets/icons/woc-novel.svg)
- **开源协议**：本项目原创集成、外壳与重构代码采用 [MIT License](LICENSE)，桌面端与后端均保持 **0 强制 GPL/AGPL 依赖**。
