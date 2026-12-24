import { convertFileSrc, isTauri } from '@tauri-apps/api/core';

const BUILTIN_DOC_WORKFLOW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="420" viewBox="0 0 960 420">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f172a"/><stop offset="100%" stop-color="#1e293b"/></linearGradient>
  </defs>
  <rect width="960" height="420" rx="18" fill="url(#bg)"/>
  <rect x="20" y="20" width="920" height="380" rx="14" fill="none" stroke="#334155" stroke-width="1.5"/>
  <text x="48" y="66" fill="#f8fafc" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="24" font-weight="700">KOKAStudio 文档批注工作台 · 四栏协同与纯文本批注闭环</text>
  <text x="48" y="94" fill="#94a3b8" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="14">Markdown / Typst 本地优先 · 内嵌引用块批注 · 五色 SVG 原文连线 · 无感自动保存与崩溃草稿保护</text>
  <g transform="translate(48, 128)"><rect width="190" height="225" rx="12" fill="#1e293b" stroke="#38bdf8" stroke-width="1.6"/><text x="18" y="34" fill="#38bdf8" font-family="Microsoft YaHei, sans-serif" font-size="15" font-weight="700">① 左侧文档列表</text><text x="18" y="68" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">• 多级目录折叠检索</text><text x="18" y="96" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">• 星标收藏与重命名</text><text x="18" y="124" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">• 实时外部写盘监听</text><text x="18" y="152" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">• 拖拽调宽 &amp; Ctrl+B</text></g>
  <g transform="translate(264, 128)"><rect width="156" height="225" rx="12" fill="#1e293b" stroke="#a78bfa" stroke-width="1.6"/><text x="16" y="34" fill="#c4b5fd" font-family="Microsoft YaHei, sans-serif" font-size="15" font-weight="700">② 大纲导航</text><text x="16" y="68" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">• H1 / H2 / H3 联动</text><text x="16" y="96" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">• 当前位置实时高亮</text><text x="16" y="124" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">• 点击平滑脉冲定位</text><text x="16" y="152" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">• 拖拽调宽双击复位</text></g>
  <g transform="translate(446, 128)"><rect width="232" height="225" rx="12" fill="#1e293b" stroke="#34d399" stroke-width="1.6"/><text x="18" y="34" fill="#6ee7b7" font-family="Microsoft YaHei, sans-serif" font-size="15" font-weight="700">③ 中央三态正文区</text><text x="18" y="68" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">• 批注阅读：划词浮条 + 复选框</text><text x="18" y="96" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">• 富文本编辑：贴图 + 制表符转表</text><text x="18" y="124" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">• 源码 / Typst：精确排版预览</text><text x="18" y="152" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">• Ctrl+E 互切保持滚动进度</text></g>
  <g transform="translate(704, 128)"><rect width="208" height="225" rx="12" fill="#1e293b" stroke="#f59e0b" stroke-width="1.6"/><text x="18" y="34" fill="#fcd34d" font-family="Microsoft YaHei, sans-serif" font-size="15" font-weight="700">④ 右侧批注协作栏</text><text x="18" y="68" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">• 五色批注 + ✅ 采纳标记</text><text x="18" y="96" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">• 回复并一键替换正文 (⇄)</text><text x="18" y="124" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">• 连线三态 &amp; 分块筛选排序</text><text x="18" y="152" fill="#cbd5e1" font-family="Microsoft YaHei, sans-serif" font-size="12">• 流式审稿 &amp; Ctrl+\\ 折叠</text></g>
</svg>`;

const BUILTIN_STUDIO_ARCH_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="920" height="360" viewBox="0 0 920 360">
  <rect width="920" height="360" rx="16" fill="#0f172a"/>
  <text x="40" y="52" fill="#f8fafc" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="22" font-weight="700">本地优先数据真源与零锁定安全边界</text>
  <text x="40" y="78" fill="#94a3b8" font-family="Microsoft YaHei, system-ui, sans-serif" font-size="13">标准 Markdown / Typst / JSON / CSV 纯文本落盘 · 毫秒级 mtime 并发校验 · 600ms 崩溃草稿保护</text>
  <g transform="translate(40, 110)"><rect width="256" height="196" rx="12" fill="#1e293b" stroke="#60a5fa" stroke-width="1.5"/><text x="20" y="38" fill="#93c5fd" font-family="Microsoft YaHei, sans-serif" font-size="15" font-weight="700">1. 文件系统真源</text><text x="20" y="74" fill="#e2e8f0" font-family="Microsoft YaHei, sans-serif" font-size="12.5">• 原子临时文件写入</text><text x="20" y="104" fill="#e2e8f0" font-family="Microsoft YaHei, sans-serif" font-size="12.5">• 乐观并发冲突横幅</text><text x="20" y="134" fill="#e2e8f0" font-family="Microsoft YaHei, sans-serif" font-size="12.5">• 内容寻址 assets/ 归档</text></g>
  <g transform="translate(332, 110)"><rect width="256" height="196" rx="12" fill="#1e293b" stroke="#34d399" stroke-width="1.5"/><text x="20" y="38" fill="#6ee7b7" font-family="Microsoft YaHei, sans-serif" font-size="15" font-weight="700">2. 崩溃与退出保护</text><text x="20" y="74" fill="#e2e8f0" font-family="Microsoft YaHei, sans-serif" font-size="12.5">• 600ms 节流恢复草稿</text><text x="20" y="104" fill="#e2e8f0" font-family="Microsoft YaHei, sans-serif" font-size="12.5">• 2 秒防抖自动保存</text><text x="20" y="134" fill="#e2e8f0" font-family="Microsoft YaHei, sans-serif" font-size="12.5">• 独立错误边界与落盘屏障</text></g>
  <g transform="translate(624, 110)"><rect width="256" height="196" rx="12" fill="#1e293b" stroke="#f59e0b" stroke-width="1.5"/><text x="20" y="38" fill="#fcd34d" font-family="Microsoft YaHei, sans-serif" font-size="15" font-weight="700">3. 多格式开放交付</text><text x="20" y="74" fill="#e2e8f0" font-family="Microsoft YaHei, sans-serif" font-size="12.5">• 图片占位 Markdown 往返</text><text x="20" y="104" fill="#e2e8f0" font-family="Microsoft YaHei, sans-serif" font-size="12.5">• 自包含单文件 HTML 审稿</text><text x="20" y="134" fill="#e2e8f0" font-family="Microsoft YaHei, sans-serif" font-size="12.5">• ZIP 图文包与 Typst PDF</text></g>
</svg>`;

function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const DEMO_ASSET_DATA_URLS: Record<string, string> = {
  'assets/doc-workflow.svg': svgDataUrl(BUILTIN_DOC_WORKFLOW_SVG),
  'assets/studio-arch.svg': svgDataUrl(BUILTIN_STUDIO_ARCH_SVG)
};

/**
 * 规范化文档内相对路径（相对于 `activeRelPath` 所在目录），阻止越出工作区根目录。
 */
export function resolveRelativeDocAssetPath(
  rawSrc: string,
  activeRelPath: string | null
): string | null {
  let cleaned = rawSrc.trim().replace(/^<|>$/g, '').split(/[?#]/)[0] ?? '';
  if (!cleaned) return null;
  try {
    cleaned = decodeURIComponent(cleaned);
  } catch {
    // 非法百分比编码保持原样
  }
  const normalizedSrc = cleaned.replace(/\\/g, '/');
  if (normalizedSrc.startsWith('/')) {
    return normalizedSrc.replace(/^\/+/, '');
  }

  const baseSegments = activeRelPath
    ? activeRelPath.replace(/\\/g, '/').split('/').slice(0, -1).filter(Boolean)
    : [];

  const out = [...baseSegments];
  for (const part of normalizedSrc.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (out.length === 0) return null;
      out.pop();
    } else {
      out.push(part);
    }
  }
  return out.length > 0 ? out.join('/') : null;
}

/**
 * 将 Markdown 正文中的图片路径解析为当前运行环境可渲染的 URL：
 * - 外链 / data / blob / asset URL 原样放行；
 * - 桌面端绑定了 `rootDir` 时按文档相对路径拼出绝对路径并经 `convertFileSrc` 转换；
 * - 浏览器/示范模式命中内置矢量配图映射时返回内联 SVG data URL。
 */
export function resolveDocImageSrc(
  rawSrc: string,
  rootDir: string | null,
  activeRelPath: string | null
): string {
  const trimmed = rawSrc.trim();
  if (!trimmed) return '';
  if (/^(https?:|data:|blob:|asset:|tauri:)/i.test(trimmed)) {
    return trimmed;
  }

  const rel = resolveRelativeDocAssetPath(trimmed, activeRelPath);
  if (!rel) return trimmed;

  if (rootDir && isTauri()) {
    const sep = rootDir.includes('\\') ? '\\' : '/';
    const cleanRoot = rootDir.replace(/[\\/]+$/, '');
    const fullPath = `${cleanRoot}${sep}${rel.replace(/\//g, sep)}`;
    try {
      return convertFileSrc(fullPath);
    } catch {
      return trimmed;
    }
  }

  const normalizedKey = rel.toLowerCase();
  for (const [key, dataUrl] of Object.entries(DEMO_ASSET_DATA_URLS)) {
    if (key.toLowerCase() === normalizedKey) {
      return dataUrl;
    }
  }
  return trimmed;
}
