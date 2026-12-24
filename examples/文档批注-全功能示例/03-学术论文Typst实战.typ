#set page(
  paper: "a4",
  margin: (x: 2.2cm, y: 2.4cm),
  numbering: "1 / 1",
)
#set text(
  font: ("Microsoft YaHei", "SimSun", "Segoe UI"),
  size: 11pt,
  lang: "zh",
)
#set heading(numbering: "1.1 ")

#align(center)[
  #text(size: 18pt, weight: "bold")[本地优先文档协作与纯文本批注锚定方法研究]
  #v(0.6em)
  #text(size: 10.5pt, fill: luma(90))[KOKAStudio Typst 学术排版全功能示例 · v2.3]
]

#v(1em)

= 摘要

本文示范 KOKAStudio 文档批注工作台对 `.typ` 源码的原生编辑与诊断支持。本机安装 Typst CLI 后，点击「编译 PDF 预览」即可直接离线生成高保真矢量 PDF；若源码存在语法或函数错误，右侧诊断栏支持点击任意报错行直接高亮选中出错源码。

= 核心锚定模型

设正文第 $i$ 条批注所引用的原文片段为 $q_i$，其在批注序列中的同文本出现次序为 $k_i in NN$。通过归一空白后的跨节点 DOM 扫描函数：

$
  "Anchor"(q_i, k_i) = "Range"("flatten"(D), q_i, k_i)
$

在阅读态实时计算锚点边界框，并通过三次贝塞尔曲线连接正文与右侧协作卡片。

= 方案对比

#table(
  columns: (auto, 1fr, 1fr),
  inset: 8pt,
  align: horizon,
  [*维度*], [*传统私有批注库*], [*纯文本内嵌引用块批注*],
  [Git 友好度], [需维护独立映射表，易错位], [纯文本同文件随行演进],
  [外部工具协同], [需专用插件或私有 SDK], [直接读写标准 Markdown],
  [长期归档成本], [高度绑定单一软件], [零锁定，纯文本永久可读],
)
