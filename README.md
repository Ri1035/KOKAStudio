<div align="center">

<picture>
  <img src="assets/banner.svg" alt="KOKAStudio v2.4 — 三合一本地优先创作工作台" width="100%" />
</picture>

<br />

[![Version](https://img.shields.io/badge/Release-v2.4-2563eb?style=for-the-badge)](https://github.com/Ri1035/KOKAStudio/releases)
[![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white)](src-tauri/tauri.conf.json)
[![Rust](https://img.shields.io/badge/Rust-7%20Crates-EA580C?style=for-the-badge&logo=rust&logoColor=white)](Cargo.toml)
[![React](https://img.shields.io/badge/React%2019-Vite%206-0ea5e9?style=for-the-badge&logo=react&logoColor=white)](package.json)
[![Offline](https://img.shields.io/badge/Windows-纯离线零依赖直装-16b582?style=for-the-badge)](#-下载与安装)
[![License](https://img.shields.io/badge/License-MIT%20·%200%20GPL-10b981?style=for-the-badge)](LICENSE)

<p>
  <a href="#-核心亮点">核心亮点</a> •
  <a href="#-下载与安装">下载与安装</a> •
  <a href="#-三大工作台全景">三大工作台</a> •
  <a href="#-随包全功能示例-examples">全功能示例</a> •
  <a href="#-技术架构">技术架构</a> •
  <a href="#-开发与构建">开发与构建</a> •
  <a href="#-常见问题-faq">FAQ</a>
</p>

</div>

---

> **KOKAStudio** 是一款面向游戏策划、文档审稿与轻小说创作者的 **三合一本地优先桌面工作台**。
> 所有文稿、数值表与设定均以 **开放纯文本（Markdown / Typst / JSON / CSV）** 落在您自己的电脑硬盘上——**不绑云端、不锁格式、断网全功能可用**，通过左上角主图标实现三工作台零重载保活秒切。

---

## ✨ 核心亮点

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>⚡ 三合一保活秒切 · 双层设置分离</h3>
      <p>左上角常驻品牌主图标与两段式版本号，点击弹出切换页或按 <code>Alt+1/2/3</code>、<code>Alt+W</code> 零重载秒切。<b>主设置（全局）</b>管启动页、主题、AI、存储与备份；<b>三工作台专属设置</b>各管画布、批注与创作偏好，清清爽爽零混淆。</p>
    </td>
    <td width="50%" valign="top">
      <h3>🗂 100% 本地纯文本 · 零锁定</h3>
      <p>每个项目都是标准可读目录：游戏画布存 <code>project.json</code> + CSV/JSON 表，文档批注用标准 Markdown 引用块随行 Git，轻小说存多文件 Markdown Vault。随时可用任意外部工具或 Git 协作，绝不绑架创作资产。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>📦 方案 3 纯离线零依赖直装</h3>
      <p>正式 Windows 安装包内置微软官方 Evergreen WebView2 完整离线安装器：已有 WebView2（Win11 / 新 Win10）<b>自动跳过秒装</b>；纯断网老旧 Win10 <b>自动静默离线补装</b>，无需 VC++ / Node / Python 运行库。</p>
    </td>
    <td width="50%" valign="top">
      <h3>🛡 巡检备份 · 主题工坊 · 崩溃保护</h3>
      <p>内置 <b>Rust 本地数据健康巡检</b>（失效传送门/缺图/断链/孤立附件安全移入回收区）、<b>增量 ZIP 备份与保护快照回滚</b>、<b>所见即所得 UI 主题工坊</b>（WCAG 2.1 对比度自检），外加独立错误边界与统一退出落盘屏障。</p>
    </td>
  </tr>
</table>

---

## 📥 下载与安装

前往 [**GitHub Releases**](https://github.com/Ri1035/KOKAStudio/releases) 下载最新 Windows x64 正式发行版：

| 发行版本 | 适用场景 | 外部依赖 | 说明 |
| :--- | :--- | :--- | :--- |
| **`KOKAStudio_v2.4_x64-setup.exe`**<br>*(推荐 · 方案 3 纯离线直装版)* | 所有 Windows 10 / 11 电脑（含**纯断网/老旧机器**） | **零依赖** | 内置微软 WebView2 完整离线安装器与 87 文件全功能示例；目标机已有 WebView2 时秒跳过，全程离线直装。 |
| **`KOKAStudio_v2.4.exe`**<br>*(单文件绿色主程序)* | 已有 WebView2 的 Windows 10 / 11 便携运行 | 需系统已有 WebView2 | 性能优先 `opt-level = 3` 编译，静态链接 CRT 与 SQLite。 |
| *轻装联网引导构建（源码自编）* | 带宽受限自编译场景 | 安装时自动联网补装 WebView2 | 运行 `npm run tauri:build:lite` 可产出约 ~12 MiB 轻装安装包。 |

> **可选外部工具**：文档批注工作台内置 `.typ` 源码编辑器与报错行号直达诊断；如需编译 `.typ` 为 PDF，本机按需安装 `winget install Typst.Typst` 即可自动识别调用（未随包内置以保持主包整洁）。

---

## 🧩 三大工作台全景

<table>
  <thead>
    <tr>
      <th align="center" width="12%">工作台</th>
      <th width="20%">定位与默认入口</th>
      <th width="46%">核心能力与内部联动</th>
      <th width="22%">开放本地真源</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center"><img src="assets/icons/game-canvas.svg" width="44" alt="游戏构建" /><br /><b>游戏构建</b></td>
      <td><code>Alt + 1</code><br /><i>默认启动页（可在主设置更换）</i></td>
      <td>
        • 多画布自由块节点（Markdown / 嵌套数值表 / 本地图片块 / 自定义端口）<br />
        • 分组框归组、宽屏数值总表、<b>外部 JSON/CSV 引擎表双向同步与逐单元格 Diff</b><br />
        • 跨画布 <code>@节点ID</code> 引用点击直达、反向引用溯源与 <b>跨画布代理传送门</b><br />
        • 红线删除锁、历史快照回滚、高清无损 SVG / 2x PNG 长图与分组策划书 <code>DESIGN_DOC.md</code> 导出
      </td>
      <td><code>project.json</code><br /><code>assets/</code><br /><code>tables/</code><br /><code>exports/</code><br /><code>.snapshots/</code></td>
    </tr>
    <tr>
      <td align="center"><img src="assets/icons/mkeditor-doc.svg" width="44" alt="文档批注" /><br /><b>文档批注</b></td>
      <td><code>Alt + 2</code><br /><i>0 GPL 洁净室重构</i></td>
      <td>
        • 四栏可拖拽自适应布局（文件树 / H1–H3 大纲 / 三态正文 / 批注协作栏）<br />
        • 五色纯文本内嵌批注（<code>❓ 问题</code> / <code>⁉️ 分歧</code> / <code>💬 回答</code> / <code>[!TIP] 提示</code> / <code>🖍️ 批注</code>）<br />
        • <b>整卡点击双向跳转 + <code>Alt+↑/↓</code> 巡航 + 阅读/编辑双态 SVG 贝塞尔连线</b><br />
        • <code>Ctrl+E</code> 阅读↔Tiptap 富文本互切（原位弹窗插批注 / 自定义行列插表 / 光标上下文条 / 贴图落盘）<br />
        • 同词多次精准锚定、<code>✅</code> 采纳与一键替换原文（<code>⇄</code>）、<code>mtime</code> 冲突横幅、三主题真·离线单文件 HTML（图片自动内联）与图文 ZIP 导出、原生 Git 抽屉与 Typst 诊断
      </td>
      <td>任意本地 <code>.md</code> / <code>.typ</code> 目录<br /><code>assets/</code>（内容寻址去重）</td>
    </tr>
    <tr>
      <td align="center"><img src="assets/icons/woc-novel.svg" width="44" alt="小说创作" /><br /><b>小说创作</b></td>
      <td><code>Alt + 3</code><br /><i>轻小说精简模式 · 纯桌面端</i></td>
      <td>
        • 多文件 Markdown Vault（角色 / 事件 / 时期 / 卷章正文本地落盘）<br />
        • <b>关系图谱</b>、<b>5 轨多世界线与 7 档时间线</b>、<b>便携自由构思画布</b><br />
        • 章节显式关联事件一键直达 + 正文 <code>[[双向内链]]</code> + 全局引用中心<br />
        • Rust <b>SQLite FTS5 全文倒排索引</b>毫秒级检索与灵感便签/写作进度统计<br />
        • 零依赖 <b>EPUB 3.0 / Word (DOCX) / PDF / PNG / MD / TXT</b> 六格式整书导出（封面/目录/大纲/插图实时预览）
      </td>
      <td>Markdown Vault<br /><code>oc-studio.json</code><br /><code>.ocstudio/</code><br /><code>附件/</code></td>
    </tr>
  </tbody>
</table>

<details>
<summary><b>⌨️ 全局与三大工作台常用快捷键速查（点击展开）</b></summary>

| 作用域 | 快捷键 | 功能说明 |
| :--- | :--- | :--- |
| **全局外壳** | `Alt + W` / `Alt + 1 / 2 / 3` | 弹出工作台切换页 / 秒切游戏构建 · 文档批注 · 小说创作 |
| **全局外壳** | `Ctrl + ,` | 打开「KOKAStudio 主设置（全局）」 |
| **游戏构建** | `Ctrl + K` / `Ctrl + S` / `T` | 命令面板与全局搜索 / 保存项目 / 上下游依赖溯源高亮 |
| **游戏构建** | `Ctrl + Z / Y` / `Ctrl + B` / `Ctrl + \` | 撤销重做 / 折叠左侧目录 / 折叠右侧检查器 |
| **文档批注** | `Ctrl + E` / `Alt + ↑ / ↓` | 批注阅读↔富文本编辑丝滑互切 / 批注上下巡航跳转 |
| **文档批注** | `Ctrl + F` / `Ctrl + B` / `Ctrl + \` | 查找替换 / 折叠左侧文件树 / 折叠右侧批注栏 |
| **小说创作** | `Ctrl + S` / `Ctrl + B` / `Ctrl + F` | 触发安全落盘屏障 / 收起侧栏 / 编辑器内查找替换 |

</details>

---

## 📚 随包全功能示例（`examples/`）

正式安装包通过 Tauri `bundle.resources` 将完整独立目录 **`examples/`（87 个文件）** 随软件原样释放至 `<安装目录>\examples\`。在任意工作台点击顶栏 **「指南 → 载入全功能示例」**，即可一键克隆可写副本到本地目录自由演练并随时重置：

```text
examples/
├── README.md                          # 三工作台全功能示例总导览
├── 游戏构建-全功能示例/                # 星穹战术系统（双画布 + 分组框 + 红线锁 + 跨画布传送门）
│   ├── project.json                   # 100% 标准 Schema，含 @DATA-01 跨画布引用与 PORTAL-01 传送门
│   ├── tables/unit_stats.csv          # 与 DATA-01 节点双向绑定的外部 CSV 数值表
│   ├── assets/battle-loop.svg         # 本地矢量战斗循环流程图
│   └── exports/01_战斗系统策划导出示范.md
├── 文档批注-全功能示例/                # 每个功能均配「清晰讲解 + 活体可点实例」
│   ├── 00-全功能交互手册.md            # 五色批注、多轮采纳、同词多次锚定、一键替换、无原文、公式与代码隔离
│   ├── 01-策划案深度审稿实战.md        # 多章节密集审稿、三档分块、无原文筛选与清单复制
│   ├── 02-排版公式与图表压测.md        # 宽屏多列表格、多语言高亮、KaTeX 矩阵与本地架构图
│   ├── 03-学术论文Typst实战.typ        # 标准 Typst 学术排版源码（含报错行号直达演练）
│   ├── 修订档案/04-版本审校与冲突处理演练.md  # 多级子目录折叠与 ../assets/ 跨目录图片打包
│   └── assets/{doc-workflow,studio-arch}.svg
└── 小说创作-全功能示例/                # 完整原生磁盘 Vault（《纸上港编年史》· 75 文件）
    ├── oc-studio.json                 # Vault 元信息标记
    ├── 角色/ · 事件/ · 时期/ · 小说/   # 5 角色、11 事件、3 纪元、1 书 3 卷 10 章（全量关联事件与双链）
    ├── 国家/ · 世界观/ · 地图/         # 完整设定扩展数据与矢量底图政治标注（0 断链 0 裂图）
    ├── 附件/                          # 26 张原创高清矢量立绘、场景与插图
    └── .ocstudio/                     # 标签、5 世界线、2 自由画布、灵感便签与写作进度
```

---

## 🏗 技术架构

```mermaid
flowchart TB
    subgraph Shell["KOKAStudio 桌面外壳 · Tauri v2 (单实例 · 系统托盘 · 独立 ErrorBoundary · 统一退出落盘屏障 · 主题工坊)"]
        Top["左上角主图标切换页 [ 游戏构建 | 文档批注 | 小说创作 ]  +  KOKAStudio 主设置 (全局)"]
        subgraph Pages["前端三工作台懒挂载保活层 · Vite 6 + React 19 + Tailwind v4 + Tiptap v3 + @xyflow/react v12"]
            P1["游戏构建工作台\n自由块画布 · 跨画布传送门 · 外部 CSV/JSON 双向同步"]
            P2["文档批注工作台\n四栏自适应 · 双态 SVG 五色连线 · 真离线 HTML/ZIP"]
            P3["小说创作工作台\nMarkdown Vault · 关系图 · 多世界线 · EPUB 3 整书导出"]
        end
    end

    subgraph RustWS["Rust Cargo Workspace · 7 Crates (opt-level = 3)"]
        Proto["studio-protocol\n前后端强类型协议"]
        Core["studio-core\n白名单守卫 · 原子 IO · 巡检与增量 ZIP 备份 · AI SSE · Agent 网关"]
        Lic["studio-license\nSHA-256 设备指纹 · Ed25519 离线验签底座"]
        Game["game-engine\nproject.json 事务 · 外部数据表 · 快照 · 信箱"]
        Doc["doc-engine\n目录树 · mtime 并发锁 · 内容寻址图片 · 原生 Git · Typst CLI"]
        Novel["novel-engine\nVault 扫描写盘 · Asset Scope 放行 · SQLite FTS5"]
    end

    subgraph Bundle["随包分发资产与可选扩展"]
        Ex["examples/ (87 文件)\n三工作台全功能示例母版"]
        WV["WebView2 Offline Installer\n方案 3 纯离线零依赖运行时"]
        Srv["server/license-server\n独立可选 Rust Axum 激活后端"]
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
    Shell -.一键克隆/重置.-> Ex
    Shell -.零依赖离线兜底.-> WV
    Lic -.按需通信占位.-> Srv
```

---

## 🚀 开发与构建

### 环境要求
- **Node.js** `>= 20` & **npm** `>= 10`
- **Rust** `stable`（Windows 需 MSVC 工具链）

### 常用指令

```powershell
# 1. 安装前端依赖
npm install

# 2. 确定性生成随包全功能示例目录 examples/（87 文件）
node scripts/generate-examples.mjs

# 3. 前端类型检查、全量单测与生产构建
npm run typecheck
npm test
npm run build

# 4. Rust 工作区全量测试与零警告 Clippy 校验
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings

# 5. 启动 Tauri 原生桌面开发模式
npm run tauri:dev

# 6. 构建方案 3 纯离线零依赖正式安装包（opt-level = 3，内置离线 WebView2）
npm run tauri:build

# （可选）构建联网引导轻装安装包（约 ~12 MiB）
npm run tauri:build:lite

# 7. 两段式版本号、无水印、安全与 0 GPL 洁净室合规终检
npm run verify:clean
```

<details>
<summary><b>🔧 可选独立激活后端构建说明（<code>server/license-server/</code>）</b></summary>

```powershell
cd server/license-server
cargo test
cargo clippy --all-targets -- -D warnings
cargo build --release
```

详细接口与部署参数见 [server/license-server/README.md](server/license-server/README.md)。

</details>

---

## ❓ 常见问题 FAQ

<details>
<summary><b>1. 安装包发给没有网络或老旧 Win10 的朋友，需要额外装环境吗？</b></summary>
<p><b>不需要。</b>正式发行版 <code>KOKAStudio_v2.4_x64-setup.exe</code> 已采用方案 3 纯离线零依赖构建：静态链接 VC++ 运行库与 SQLite，并内嵌微软官方 Evergreen WebView2 完整离线安装器。目标电脑若已有 WebView2（绝大多数 Win11 与新 Win10）会自动秒跳过；断网老机器则自动静默补装，全程无需联网或安装 Node/Python。</p>
</details>

<details>
<summary><b>2. 我的创作文件保存在哪里？卸载重装会丢数据吗？</b></summary>
<p>默认本地存储根目录为 <code>文档\KOKAStudio\{游戏构建, 文档批注, 小说创作}</code>，您也可以在「主设置 → 存储与崩溃保护」中为总目录或三个工作台分别指定任意磁盘路径。卸载或重装软件<b>绝不会删除</b>您的项目目录与创作数据。</p>
</details>

<details>
<summary><b>3. 突然断电或外部编辑器同时修改文件会导致丢稿吗？</b></summary>
<p>三工作台分别运行在独立 <code>WorkspaceErrorBoundary</code> 错误隔离罩内，配备 2 秒自动保存、文档 600ms 崩溃恢复草稿、乐观并发 <code>mtime</code> 外部冲突非阻塞合并横幅、游戏历史快照、统一退出落盘屏障，以及「主设置 → 巡检与备份」的本地增量 ZIP 备份与回滚前自动保护快照。</p>
</details>

<details>
<summary><b>4. 如何自定义软件配色与外观主题？</b></summary>
<p>点击左上角主图标旁的齿轮进入 <b>「主设置 → 外观与换肤」</b>，可一键切换内置主题，或在 <b>可视化 UI 主题工坊</b> 中通过 5 个核心色自动派生全套 13 项色板（附带 WCAG 2.1 可读性对比度自检与三合一实时预览），并支持导出/导入 <code>.json</code> 主题包分享。</p>
</details>

---

## 🗺 版本演进

完整变更明细与工程验证数据见 [CHANGELOG.md](CHANGELOG.md)、[docs/ROADMAP.md](docs/ROADMAP.md) 与 [docs/WORKLOG.md](docs/WORKLOG.md)。

| 版本 | 核心里程碑 |
| :--- | :--- |
| **`v2.4`** *(当前)* | 全面代码与三工作台联动深度 Bug 审计根治（修复游戏示例加载崩溃/外部 CSV 绑定字段/传送门与巡检误漏报、文档子目录图片 ZIP 与真离线 HTML 内联、小说章节事件实时刷新与 EPUB 正文插图打包）、三工作台全功能端到端自跑回归套件、全新 SVG 视觉横幅与精品 README、正式发行重装 |
| **`v2.3`** | 文档批注对标原项目深度还原（整卡点击跳转 / `Alt+↑/↓` 巡航 / 编辑态五色批注块与 SVG 连线 / 原位弹窗插批注 / 自定义行列插表 / 光标操作条）、全实例交互示例重构与方案 3 纯离线零依赖全量分发 |
| **`v2.2`** | Rust 统一本地数据健康巡检与孤立附件安全回收、本地增量压缩 ZIP 备份与保护快照安全回滚、可视化 UI 主题工坊 |
| **`v2.1`** | 高保真多格式导出深化（小说 EPUB 3.0 / 印刷级 DOCX & PDF 实时预览、游戏高清 SVG / 2x PNG 长图与分组策划书及外部表逐格 Diff、文档三主题 HTML 与 Typst 报错行直达） |
| **`v2.0`** | 随包独立 `examples/` 全功能示例包（87 文件）、三工作台内部联动根治、小说全面纯桌面端整合 |
| **`v1.0` ~ `v1.9`** | 三合一桌面底座、三大工作台洁净室迁入、统一 AI 与本机 Agent 网关、FTS5 索引、Ed25519 离线买断底座、双层设置分离与可拖拽原生侧栏 |

---

<div align="center">

**开源协议**：原创集成、外壳与洁净室重构代码采用 [MIT License](LICENSE) · 桌面端与后端均保持 **0 强制 GPL/AGPL 依赖**

<sub>品牌图标：<a href="assets/icons/koka-studio.svg">主图标</a> · <a href="assets/icons/game-canvas.svg">游戏构建</a> · <a href="assets/icons/mkeditor-doc.svg">文档批注</a> · <a href="assets/icons/woc-novel.svg">小说创作</a> · 计划文档：<a href="docs/MERGE-MASTER-PLAN.md">总体架构</a> · <a href="docs/V24-PLAN.md">v2.4 专项计划</a></sub>

</div>
