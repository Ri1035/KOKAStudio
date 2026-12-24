# KOKAStudio v2.0 专项交付计划（随分发全功能示例包 · 三工作台内部联动修复 · 精品 README）

> 创建日期：2026-12-24 · 基线版本：`v1.9`（`f815dcd`） · 版本进位：`v1.9` → **`v2.0`**（严格遵循两段式逢 10 进 1）
> 核心指令：保留本机独立软件 `节点地图-KOKA 3.0.0`，删除旧遗留 `release/KOKAStudio 小说示例`；制作覆盖全部功能且随软件分发一起走的独立 `examples/` 示例目录；深度排查并修复三大工作台（特别是小说创作）内部联动 Bug；全面美化 `README.md`；制定并公布下一阶段演进计划。

---

## 一、确认事项处理

1. `节点地图-KOKA 3.0.0`：已保留，不做卸载或变更。
2. `release/KOKAStudio 小说示例`：已彻底删除清理。

---

## 二、随软件分发一起走的全功能示例目录（`examples/`）

通过 Tauri v2 `bundle.resources`（`"../examples/": "examples/"`）将仓库根目录 `examples/` 保留完整子目录层级原样打包进安装目录 `<安装目录>\examples\`，随安装包一起分发，并在软件内提供一键「克隆可写副本到本地存储目录打开」「重置全新示例」「在系统文件夹中打开随包示例目录」三项原生能力：

| 随包示例目录 | 覆盖工作台 | 核心展示的全部功能 |
| :--- | :--- | :--- |
| `examples/文档批注-全功能示例/` | **文档批注** | 5 篇多层级示例（全功能交互手册、策划案深度审稿实战、排版公式与图表压测、Typst 学术论文 `.typ`、子目录版本审校记录）+ `assets/` 2 张本地原创矢量配图；完整覆盖五色批注（`❓/⁉️/💬/[!TIP]/🖍️`）、同词多次锚定、无原文独立批注、`✅` 采纳、回复并替换原文、三态连线、三档分块、只看无原文、同节排序、任务清单交互、代码块防误解析、KaTeX 公式、GFM 表格、本地相对路径配图渲染、Typst 源码预览与子目录管理。 |
| `examples/小说创作-全功能示例/` | **小说创作** | 完整原生磁盘 Vault（`oc-studio.json` + `世界.md` + 5 角色 + 2 国家 + 11 时间线事件 + 6 分类设定词条 + 1 张交互世界地图含底图与国界/航线政治标注 + 10+ 实体地图锚点 + 10 章长篇小说分卷与 `linked_events` 显式事件关联 + 3 历史纪元 + 5 条世界线 + 6 彩色标签 + 2 块自由构思画布 `.ocstudio/canvases.json` + 灵感便签 + 14 天写作进度 + 25 张原创矢量配图 + 全功能互动演练说明），覆盖小说创作全部 13 大核心模块与内部联动。 |
| `examples/游戏构建-全功能示例/` | **游戏构建** | 标准 `project.json` + 外部联动 CSV 数值表 `tables/unit_stats.csv` + 本地矢量流程图 `assets/battle-loop.svg` + 策划导出稿 `exports/01_战斗系统策划导出示范.md`；覆盖多画布自由块节点、嵌套表格、图片块、跨画布 `@DATA-*` 引用胶囊、反向引用、分组框、多选编排、外部数据表同步与 Markdown 导出。 |

---

## 三、深度巡检定位的 6 大真实缺陷与内部联动修复

1. **【P0 · 小说桌面端本地图片/地图底图权限缺失】**
   - 在 `crates/novel-engine/src/vault.rs`（`vault_probe` / `vault_scan` / `vault_write_binary` / `vault_import_file` / `vault_list_assets`）与 `window_fx.rs`（`create_demo_vault`）中接入 `AppHandle` 自动放行 `asset_protocol_scope().allow_directory(..., true)`；并在 `src-tauri/src/lib.rs` 启动时放行 `app_data_dir` 与随包 `examples/` 目录。
2. **【P0 · 文档批注本地相对路径图片在阅读态与富文本编辑态裂图】**
   - 升级 `markdownRender.ts` 支持 `resolveImageSrc` 解析相对路径（含 `assets/...`、`./...`、`../assets/...`），桌面端自动转 `convertFileSrc`，浏览器态自动匹配内联示范 SVG；
   - 在 `DocRichEditor.tsx` 新增轻量原生 Tiptap `DocImage` 节点扩展，编辑态实时渲染预览图，序列化回写严格保持原始相对路径 `![alt](assets/...)` 零污染。
3. **【P1 · 小说「引用中心」遗漏结构化关系联动】**
   - 修复 `ReferenceCenter.tsx` 的 `rowsFromDatabase`，补齐角色 `countryId`、`relatedCharacters`、`relatedNotes` 与世界观词条 `relations`、`references` 的 `extraRefs`，使全部实体间正文引用与结构化关系均可在引用中心双向检索与一键跳转。
4. **【P1 · 小说章节「关联事件」不可点击直达】**
   - 升级 `ChapterEventLinks.tsx`，将章节顶部关联事件胶囊改为可点击按钮并接入 `useEntityNavigate()`，点击直达对应事件详情页；并在示例库全部 10 章补齐显式 `linked_events` 绑定。
5. **【P1 · 小说自由画布随库持久化 & 换库状态强制同步 & SVG 地图底图支持】**
   - 在 `canvas-index/storage.ts` 增加 `.ocstudio/canvases.json` 随库读写与实体名称→ID 动态解析，使随包/跨机打开 Vault 开箱即见完整双画布；
   - 在 `AppShell.tsx` 换库与重载时强制 `loadWorldlines(true)`、`loadInspirations(true)` 与刷新画布缓存，杜绝切库或重置示例后残留旧数据；
   - 在 `map/services.ts` 与 `image-service.ts` 放行 `.svg` 矢量地图底图，大幅提升清晰度与打包体积效率。
6. **【P1 · 小说工作台移除 Web 端分支全面整合至桌面端 & 随包 `examples/` 全链路接入】**
   - 彻底移除小说工作台残留的 Web/浏览器预览分支（`AppShell` 的 `DevMockBadge`、`VaultGate` 的 `browserSeedRef` 与脱离磁盘的 `demoBypass` 假演示模式、`CanvasIndexView` 的 `key === 'mock'` 自动播种、以及 `AgentTab` / `AnimationBlock` 中的浏览器预览提示），小说创作全面收敛为纯桌面端原生本地磁盘笔记库（Vault）体验。
   - 修复 `CanvasIndexView` 切换笔记库时未随 `vaultRoot` 重载目标库 `.ocstudio/canvases.json` 自由画布的联动缺陷，并修复 `MenuBarMenus`「文件 › 载入示例小说…」未直连随包全功能示例的问题。
   - Rust 新增 `core_get_bundled_examples_info`、`core_install_bundled_example`、`core_open_bundled_examples_dir`；三工作台引导弹窗、菜单与主设置「存储与崩溃保护」全接入随包示例一键打开、强制重置与资源管理器浏览。

---

## 四、精品 `README.md` 与后续演进路线

- 全面重构美化 `README.md`（视觉横幅、状态徽章、三工作台功能全景表、随包全功能示例目录说明、双层设置架构、Mermaid 架构图、快捷开发与分发说明）。
- 同步更新 `docs/ROADMAP.md`，明确 `v2.1` ~ `v2.3` 下一阶段路线（按需重启三工作台同 IP 联动、多视图导出/打印深化、桌面端云同步/增量备份扩展等）。
