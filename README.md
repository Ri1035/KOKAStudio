# KOKAStudio

**轻小说创作 · 游戏节点构建 · Markdown/Typst 批注协作 三合一本地优先桌面工作台**

> 当前状态：**正式迭代中（当前版本 `v1.1`：已上线「游戏构建」与「文档批注」双工作台，正在接入「小说创作」）**
> 工作目录：`C:\Users\29969\Desktop\KOKA\KOKAStudio`

---

## 1. 项目定位

`KOKAStudio` 将现有的三款独立工具整合为**同一个 Tauri v2 + Rust Workspace 桌面应用程序**，在顶层作为**三个职责独立、底层互通的一级工作台页面**运行：

| 一级页面 | 来源项目 | 当前基线 | 核心场景 | 数据真源形态 |
| --- | --- | --- | --- | --- |
| **游戏构建** | `game-canvas`（节点地图-KOKA） | `v2.9` + 安全审查加固（持续微调中） | 独立游戏系统策划、宽屏数值表、具名端口连线、流程推演与编码施工包 | 项目目录 `project.json` + `assets/` + `exports/` + `.snapshots/` |
| **文档批注** | `KOKA-MKEditor` | `v6.8`（功能已完成） | 论文 / 技术文档 / AI 实时写盘刷新、右侧批注栏与原文连线、AutoGit、Typst 预览 | 任意本地 Markdown / Typst 文件夹（批注以标准引用块内嵌于正文） |
| **小说创作** | `WOC-Studio-Ri` | `v6.2`（功能已完成） | 轻小说长篇写作、世界观实体库、7 档时间线与按日大事年表、连续性体检、多格式出版导出 | 多文件 Markdown Vault（YAML frontmatter）+ `.ocstudio/` 元数据 |

---

## 2. 合并核心收益

1. **单一轻量桌面客户端**：统一使用 **Tauri v2 + Vite 6 + React 19 + Tailwind v4 + Rust Workspace**，安装包目标控制在 **5 ~ 8 MB**（NSIS），独立主程序约 **14 ~ 18 MB**，共享系统托盘驻留与单实例秒唤。
2. **根治外部运行时与许可证包袱**：`KOKA-MKEditor` 彻底脱离 **Bun（115 MB）+ mdhouse（250 MB，GPL-2.0-only）+ Python 补丁链**，改由 Rust 原生文件监听（`notify`）、内置 AutoGit 与统一编辑器内核驱动，实现 100% 离线单包运行并消除 GPL-2.0 传染风险。
3. **统一 AI 与外部 Agent 底座**：API Key（系统钥匙串 / 应用安全配置）、本地回环无代理直连连接池（Ollama / LM Studio / DeepSeek / OpenAI 兼容）、本机 HTTP + MCP 服务与 `.agent_bridge` 目录信箱只需配置一次，三个页面共用。
4. **Rust 核心引擎下沉**：将文件白名单安全读写、原子备份、目录实时监听、Vault 高速扫描与 SQLite 索引、图拓扑分析、时间线连续性体检及导出管线下沉至独立 Rust Crates，兼顾性能与长期可维护性。
5. **商业化就绪**：预留独立 `studio-license` 离线签名验签（Ed25519）与 `studio-protocol` 前后端共享协议层，为后续「一次性买断 + 可选轻量账号 / 云增值服务」留好无痛接缝。

---

## 3. 顶层架构概览

```mermaid
flowchart TB
    subgraph Shell["KOKAStudio 桌面外壳 (Tauri v2 · 单实例 · 系统托盘 · 退出落盘屏障)"]
        Nav["顶层工作台切换栏：[ 小说创作 ]  [ 游戏构建 ]  [ 文档批注 ]  |  [ 全局设置 / AI / 授权 ]"]
        subgraph Pages["前端工作台层 (Vite 6 + React 19 + Tiptap v3 + @xyflow/react v12)"]
            P1["小说创作工作台\n(Vault · 年表 · 画布 · 导出)"]
            P2["游戏构建工作台\n(自由块节点 · 宽屏表 · Trace · 施工包)"]
            P3["文档批注工作台\n(实时刷新 · 侧边批注连线 · Typst)"]
        end
    end

    subgraph RustWS["Rust Cargo Workspace (核心引擎层)"]
        Proto["crates/studio-protocol\n跨端/前后端共享模型与协议"]
        Core["crates/studio-core\nAuthorizedDirs白名单 · 原子IO · notify监听 · AutoGit · AI SSE代理 · Agent网关"]
        Lic["crates/studio-license\nEd25519离线买断验签 · 设备指纹 · 权益门控"]
        Novel["crates/novel-engine\nVault高速扫描 · SQLite索引 · 年表体检 · 文档/备份打包"]
        Game["crates/game-engine\nproject.json事务 · 外部数据表绑定 · 图体检 · .agent_bridge信箱"]
        Doc["crates/doc-engine\n批注解析与原子回写 · mtime冲突保护 · 带批注导出 · Typst编译缓存"]
    end

    Nav --> Pages
    P1 --> Novel
    P2 --> Game
    P3 --> Doc
    Novel --> Core
    Game --> Core
    Doc --> Core
    Core --> Lic
    Core --> Proto
```

---

## 4. 已归档品牌与工作台图标资产

四个矢量 SVG 图标均已统一归档在 `assets/icons/` 目录（原三个仓库均保持不动，仅在 `KOKAStudio` 合并版内按以下绑定生效）：

| 项目内路径 | 来源文件 | 字节 / SHA-256 | 用途绑定 |
| --- | --- | --- | --- |
| [`assets/icons/koka-studio.svg`](assets/icons/koka-studio.svg) | `Downloads\3in 1035.svg` | `36,710 B` / `68906844...590A8AE` | **三合一 `KOKAStudio` 软件整体主图标**（Tauri 应用图标 / NSIS 安装包 / 系统托盘 / 顶栏左上品牌位） |
| [`assets/icons/woc-novel.svg`](assets/icons/woc-novel.svg) | `WOC-Studio-Ri\src-tauri\icons\app-icon.svg` | `309,783 B` / `832DE3CD...173D14BA` | **「小说创作（WOC-Studio-Ri）」工作台图标**（沿用原项目图标：顶层页签 / 工作台空态与关于面板） |
| [`assets/icons/game-canvas.svg`](assets/icons/game-canvas.svg) | `game-canvas\public\app-icon.svg` | `37,792 B` / `CFC5D671...C15394C0` | **「游戏构建（节点地图-KOKA）」工作台图标**（沿用原项目图标：顶层页签 / 工作台空态与关于面板） |
| [`assets/icons/mkeditor-doc.svg`](assets/icons/mkeditor-doc.svg) | `Downloads\1035emk.svg` | `22,693 B` / `B8C56F6D...957CD65` | **「文档批注（KOKA-MKEditor）」工作台新图标**（顶层页签 / 文档页头品牌位 / 关于面板，替代旧版绿色房屋 `logo.svg`） |

---

## 5. 方案文档导航

| 文档 | 说明 |
| --- | --- |
| [AGENTS.md](AGENTS.md) | 源仓库只读保护纪律、`game-canvas` 增量同步约定、洁净室合规红线与版本规范 |
| [docs/MERGE-MASTER-PLAN.md](docs/MERGE-MASTER-PLAN.md) | **总体合并与 Rust 重构方案**：基线盘点、双模式目录绑定、Rust Crate 划分、三大页面迁移细则、买断与后端预留、分阶段路线图（M0–M7） |
| [docs/WORKSPACE-LAYOUT.md](docs/WORKSPACE-LAYOUT.md) | **目标仓库目录树与源文件映射表**：三个源项目每个模块迁入位置、图标资产绑定、重构替换项与废弃裁剪清单 |
