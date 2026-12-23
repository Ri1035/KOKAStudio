# KOKAStudio 目标目录树与源项目映射清单

本文档定义 `KOKAStudio` 正式动工时的标准目录结构，以及三个源项目各模块的具体归宿（**迁入 / 重构下沉 / 废弃不迁**），作为 M0–M5 阶段实施的对照契约。

---

## 1. 目标仓库标准目录结构

```text
KOKAStudio/
├── AGENTS.md                        # 工程纪律、源仓保护、许可证红线
├── README.md                        # 项目总览与快速入口
├── LICENSE                          # 项目许可证（商业化前可保持私有或双许可，附第三方 MIT 声明）
├── LICENSE-THIRD-PARTY.md           # 上游 OC Studio (Pokanshuu, MIT) 等第三方开源署名清单
├── Cargo.toml                       # Rust Cargo Workspace 根清单
├── package.json                     # Vite 6 + React 19 + Tauri v2 前端单一清单
├── vite.config.ts                   # 代码分割 + 忽略 **/src-tauri/** 防 Windows 文件锁
├── vitest.config.ts                 # 统一单测配置（含 Node 26 localStorage 兼容 setup）
│
├── assets/
│   └── icons/                       # 【已归档品牌与三工作台矢量图标源】
│       ├── koka-studio.svg          # 三合一软件主图标（源：3in 1035.svg，用于生成 Tauri/NSIS/托盘图标）
│       ├── woc-novel.svg            # 「小说创作」页面图标（沿用 WOC-Studio-Ri 原图标）
│       ├── game-canvas.svg          # 「游戏构建」页面图标（沿用 game-canvas 原图标）
│       └── mkeditor-doc.svg         # 「文档批注」页面新图标（源：1035emk.svg）
│
├── crates/                          # 【Rust 核心引擎层】
│   ├── studio-protocol/             # 共享结构体、IPC 错误码、License 载荷、跨工作台引用协议
│   ├── studio-license/              # Ed25519 离线买断验签、设备指纹、权益门控
│   ├── studio-core/                 # AuthorizedDirs、原子写+.bak、notify 目录监听、内容寻址图片、
│   │                                # AutoGit 定时快照、AI SSE 流式连接池(CancelSignal+no_proxy)、
│   │                                # 系统钥匙串(keyring)、统一本机 Agent HTTP/MCP 网关
│   ├── novel-engine/                # 小说 Vault 高速扫描、SQLite(FTS5)索引、年表连续性校验、导出打包
│   ├── game-engine/                 # project.json 读写与校验、外部引擎 JSON/CSV 表、图体检、.agent_bridge
│   └── doc-engine/                  # 批注引用块解析/原子回写、mtime 冲突检测、带批注 HTML/MD、Typst 编译
│
├── src-tauri/                       # 【Tauri v2 桌面薄壳】
│   ├── tauri.conf.json              # 窗口配置、严格生产 CSP、简体中文 NSIS 打包设置
│   ├── capabilities/                # 最小权限声明
│   ├── resources/                   # 统一 MCP stdio 桥脚本 (koka-studio-mcp.mjs)
│   └── src/
│       ├── main.rs
│       ├── lib.rs                   # 插件初始化、单实例、窗口事件、退出落盘屏障、命令注册
│       ├── tray.rs                  # 系统托盘菜单（快速切页 / 显示隐藏 / 关闭驻留开关 / 完全退出）
│       └── window_fx.rs             # Windows 11 Mica / 窗口模糊与浏览器冗余快捷键拦截
│
├── src/                             # 【前端展示与交互层】
│   ├── main.tsx
│   ├── App.tsx                      # 顶层外壳：三工作台切换栏 + 保活挂载 + 全局设置/AI/授权弹窗
│   ├── styles/
│   │   ├── tokens.css               # --koka-* 顶层外壳令牌 + 亮/暗双主题基础变量
│   │   └── scopes.css               # .ws-novel / .ws-game / .ws-doc 样式作用域隔离
│   ├── shared/                      # 三工作台共用前端基建
│   │   ├── ipc/                     # 强类型 Tauri invoke 封装（core_* / license_* / novel_* / game_* / doc_*）
│   │   ├── ai/                      # 统一 AI 模型配置面板与流式订阅客户端
│   │   ├── license/                 # 授权状态 Hook 与买断激活弹窗
│   │   ├── workspace-link/          # 顶栏目录绑定胶囊、最近项目列表、同 IP 项目包跨页跳转总线
│   │   └── editor/                  # 共享 Tiptap v3 基础扩展集（中文排版、斜杠框架、气泡定位、粘贴清洗）
│   │
│   └── workspaces/                  # 【三大独立一级工作台】
│       ├── game/                    # 工作台 A：游戏构建（源自 game-canvas）
│       ├── doc/                     # 工作台 B：文档批注（洁净室重构自 KOKA-MKEditor）
│       └── novel/                   # 工作台 C：小说创作（源自 WOC-Studio-Ri）
│
├── scripts/                         # 构建辅助、设计令牌与许可证审计脚本
├── tests/                           # 全工作台纯函数与集成回归测试
└── docs/                            # 架构方案、阶段计划（M0-PLAN..M7-PLAN）、执行日志（WORKLOG.md）
```

---

## 2. 三个源项目模块映射对照表

### 2.1 `game-canvas`（`v2.9` + 审查加固）映射表

| 原路径 (`game-canvas/`) | 目标路径 (`KOKAStudio/`) | 处置方式 |
| --- | --- | --- |
| `src-tauri/src/fs_ops.rs`（`AuthorizedDirs`、`atomic_write_*`、`resolve_safe_relative`） | `crates/studio-core/src/fs_guard.rs` | **提炼共享**：升级为三个工作台共用的磁盘安全底座 |
| `src-tauri/src/ai_proxy.rs`（`CancelSignal`、`is_loopback_url`、`no_proxy` 流式池） | `crates/studio-core/src/ai_stream.rs` | **提炼共享**：与 WOC `keyring` 融合为全软件唯一 AI 流式通道 |
| `src-tauri/src/lib.rs`（系统托盘 + 单实例 + `app-quit-requested`） | `src-tauri/src/tray.rs` & `lib.rs` | **提炼共享**：扩展托盘菜单支持一键切到三个工作台 |
| `src-tauri/src/fs_ops.rs`（`project.json` + `.bak`、快照、外部引擎表、`.agent_bridge`） | `crates/game-engine/src/` | **迁入专属引擎**：命令统一改为 `game_*` 前缀 |
| `src/{components,hooks,services,store,types,utils,templates}` | `src/workspaces/game/` | **结构 1:1 迁入**：保持内部文件拆分一致，方便同步后续微调 |
| `src/adapters/fsAdapter.ts` | `src/workspaces/game/adapters/fsAdapter.ts` | **适配换绑**：对接 `game_*` / `core_*` IPC 与共享 AI 设置 |
| `src/__tests__/*.test.ts`（10 个测试文件） | `tests/game/*.test.ts` | **完整迁入**：作为 M1 阶段必过门禁 |

### 2.2 `KOKA-MKEditor`（`v6.8`）映射表

| 原路径 (`KOKA-MKEditor/`) | 目标路径 (`KOKAStudio/`) | 处置方式 |
| --- | --- | --- |
| `tools/blocks/koka-notes.ts`（批注解析/行号锚点/编号） | `src/workspaces/doc/core/notes.ts` + `crates/doc-engine/src/notes.rs` | **迁入自研算法**：前端用于实时连线测量，Rust 用于 Agent 接口解析 |
| `tools/page-editor/block-edit.ts` & `tools/agent/koka-agent.ts` | `crates/doc-engine/src/patch.rs` | **下沉 Rust**：带 `baseMtime` 严格整数毫秒冲突校验与串行原子回写 |
| `tools/blocks/koka-export-md.ts` & 图片内容寻址规则 | `crates/doc-engine/src/export.rs` & `crates/studio-core/src/assets.rs` | **下沉 Rust**：支持带批注自包含 HTML（40 MB 上限）与带图 ZIP / 占位 MD 导出 |
| `tools/header/word-count.ts` | `src/shared/editor/word-count.ts` | **提炼共享**：三个工作台编辑器共用中英文字数统计 |
| `tools/autogit.ts` | `crates/studio-core/src/autogit.rs` | **下沉 Rust 后台任务**：消灭外部 Bun 伴生进程与日志锁 |
| `tools/typst-preview.ts` | `crates/doc-engine/src/typst.rs` | **下沉 Rust 按需调用**：零端口，编译 PDF 字节通过 Tauri 协议直传预览 |
| `tools/{header,outline,blocks,find,git}/*.tsx` | `src/workspaces/doc/components/` | **React + Tiptap v3 重绘**：实现文件树 + 折叠大纲 + 原位编辑 + 右侧批注连线栏 |
| `tools/tests/*.test.ts`（批注/替换/Agent/字数/导出单测） | `tests/doc/*.test.ts` | **迁入纯逻辑断言**：验证对既有 `vault/*.md` 批注文档 100% 兼容 |
| `docs/logo.svg` & `docs/logo.ico`（旧绿色房屋图标） | `assets/icons/mkeditor-doc.svg` | **替换为新图标**：合并版内改用已归档的 `1035emk.svg`（原仓库保持不动） |
| `tools/mdhouse-overlay/`、`v2_patch.py`、`i18n_patch.py`、`start.ps1`、`launcher.cs` | — | **彻底废弃不迁**：剥离 `mdhouse`（GPL-2.0-only）、Bun、Python 与多进程脚本 |

### 2.3 `WOC-Studio-Ri`（`v6.2.0`）映射表

| 原路径 (`WOC-Studio-Ri/`) | 目标路径 (`KOKAStudio/`) | 处置方式 |
| --- | --- | --- |
| `src-tauri/src/{vault,journal,files}.rs` | `crates/novel-engine/src/` & `crates/studio-core/` | **迁入并渐进强化**：M3 保持原契约跑通，M5 升级 Rust YAML 分段与 SQLite 索引 |
| `src-tauri/src/agent/` & `agent_http.rs` | `crates/studio-core/src/agent_gateway/` & `crates/novel-engine/src/assistant/` | **融合升级**：免令牌防跨域本机 HTTP/MCP 网关扩展为覆盖三个工作台 |
| `src-tauri/src/lib.rs`（Mica 模糊、Windows 加速键拦截） | `src-tauri/src/window_fx.rs` | **提炼共享**：服务整个 `KOKAStudio` 主窗口 |
| `src/{features,components,lib,plugins,types}` | `src/workspaces/novel/` | **整体迁入**：替换 2 处 `next/dynamic`，顶栏融入统一外壳 |
| `scripts/*-check.ts`（31 项审计脚本） & `tests/*.test.ts`（113 文件） | `scripts/audits/` & `tests/novel/` | **完整迁入**：保持 860 用例 + 31 审计作为 M3 回归护栏 |
| `next.config.ts`、`capacitor.config.ts`、`android/`、`@capacitor/*` 适配分支 | — | **彻底废弃不迁**：转为纯桌面 Tauri v2 + Vite 6 架构 |
