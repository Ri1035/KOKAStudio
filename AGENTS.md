# AGENTS.md — KOKAStudio 工程规范与合并纪律

本文件定义 `KOKAStudio` 合并与 Rust 重构工程的硬性约束。任何接手本项目的开发者或 Agent 必须先阅读本文件与 `docs/MERGE-MASTER-PLAN.md`。

---

## 1. 源仓库保护红线（最高优先级）

同级目录下的三个源项目仓库均为**只读参考基线**，在 `KOKAStudio` 开发全周期内：

- `C:\Users\29969\Desktop\KOKA\game-canvas`：**严格只读，禁止写入、构建或执行会触碰 `.git/index.lock` 的写操作**（该项目仍在做小幅收尾迭代）。
- `C:\Users\29969\Desktop\KOKA\WOC-Studio-Ri`：**只读基线**（已完成并固定于 `v6.2`）。
- `C:\Users\29969\Desktop\KOKA\KOKA-MKEditor`：**只读基线**（已完成并固定于 `v6.8`）。

所有新代码、构建产物、测试夹具一律仅在 `C:\Users\29969\Desktop\KOKA\KOKAStudio` 内创建与运行。

---

## 2. 许可证洁净室红线（商业化买断前提）

`KOKAStudio` 目标支持闭源分发与商业买断制，必须严格执行以下许可证边界：

1. **禁止引入任何 `mdhouse` 源码**：`KOKA-MKEditor` 的上游底座 `mdhouse 2.3.0` 为 `GPL-2.0-only`。迁移「文档批注」页面时：
   - **严禁**复制 `KOKA-MKEditor/tools/mdhouse-overlay/`、`i18n_patch.py`、`v2_patch.py` 中涉及 `mdhouse` 原有文件树、服务端或样式的任何代码；
   - **仅允许**迁移 `KOKA-MKEditor` 中完全原创自研的业务协议与纯逻辑（如 `koka-notes.ts` 批注语法解析、`block-edit.ts` 引用块编辑规则、`koka-agent.ts` 批注操作协议、`koka-export-md.ts` 导出占位规则、`word-count.ts` 字数统计），其余文件树、目录监听、编辑器宿主与 UI 均在 `KOKAStudio` 内基于 Tauri v2 + React + Tiptap v3 全新实现。
2. **保留 MIT 署名**：`WOC-Studio-Ri` 源自上游 `OC Studio`（作者 Pokanshuu，MIT 协议），必须在 `LICENSE-THIRD-PARTY.md` 与软件「关于」面板中完整保留上游版权与 MIT 许可声明。
3. **依赖准入检查**：新增 npm 包或 Rust crate 前必须确认其许可证属于宽松商业友好协议（`MIT` / `Apache-2.0` / `BSD-2-Clause` / `BSD-3-Clause` / `ISC` / `MPL-2.0`），严禁引入 `GPL` / `AGPL` 依赖。

---

## 3. `game-canvas` 持续迭代期的增量同步纪律

由于 `game-canvas` 当前已接近完成但仍有少量迭代，在迁入「游戏构建」页面时遵守以下隔离原则：

1. **保持内部模块相对结构稳定**：迁入 `src/workspaces/game/` 时，尽量保持 `game-canvas/src/{components,hooks,services,store,types,utils}` 的文件边界与命名不变，只把底层适配层 `adapters/fsAdapter.ts` 对接到 `KOKAStudio` 的统一 Tauri 命令前缀（`game_*` 与 `core_*`）。
2. **记录同步基线**：在 `docs/MERGE-MASTER-PLAN.md`（及后续 `docs/WORKLOG.md`）中记录每次从 `game-canvas` 同步时的版本/时间戳快照；后续若 `game-canvas` 有新增提交，只按文件 diff 增量合入 `src/workspaces/game/` 与 `crates/game-engine/`，不做盲目整目录覆盖。

---

## 4. 数据安全与架构不变量

1. **三个工作台数据互不污染**：
   - 「小说创作」读写 Markdown Vault + `.ocstudio/`；
   - 「游戏构建」读写 `project.json` + `assets/` + `exports/` + `.snapshots/`；
   - 「文档批注」读写目标文件夹下的纯 `.md` / `.typ` + `assets/`；
   - 任何跨工作台联动在第一阶段均为**只读引用 / 显式导出导入**，严禁一个工作台静默改写另一个工作台的磁盘真源。
2. **强制路径白名单与原子写**：所有磁盘写操作必须经过 `studio-core` 的 `AuthorizedDirs` 规范化路径校验与原子写（先写同目录临时文件再 `rename` + 关键索引文件保留 `.bak`），退出窗口或托盘完全退出时必须触发前端 `app-quit-requested` 落盘屏障。
3. **用户项目目录与私密凭证物理隔离**：API Key、账号令牌、买断 License 仅允许存入操作系统钥匙串或 `%APPDATA%\com.koka.studio\` 应用配置目录，严禁写入用户项目目录。
4. **单步原子撤销**：画布批量修改（自动排版、AI 补丁、批量导入、分组进出）必须在执行前仅压入一次历史栈，确保一次 `Ctrl+Z` 完整撤回。

---

## 5. 性能与 UX 优先及代码版本规范

- **性能与 UX 绝对优先**：不为了压缩安装包体积而牺牲运行速度、交互流畅度、字体排版或核心功能（Rust 正式构建固定采用 `opt-level = 3` 性能优先，保留本地可变衬线字体、实时文件监听、SVG 批注连线与完整动画反馈）。
- **语言**：面向用户的界面文案、说明文档、提交说明、注释默认使用自然清晰的简体中文。
- **无水印**：界面、源码、注释、导出物与提交信息中不留 AI 生成标记或 Agent 署名。
- **版本号**：对外版本严格采用**两段式（逢 10 进 1）**：`v1.0` → `v1.1` → … → `v1.9` → `v2.0`；仅 `package.json`、`Cargo.toml`、`tauri.conf.json` 因工具链要求内部写 `MAJOR.MINOR.0`，展示层统一归一为两段。
- **测试兼容（Node 25/26+）**：Vitest 配置统一关闭或隔离 Node 实验性全局 `WebStorage`（`--no-experimental-webstorage`），确保 `happy-dom` / `localStorage` 单测在 Node 26 下零报错。
