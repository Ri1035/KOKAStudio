import { isTauri } from '@/lib/env'
import { saveBlobToDisk } from '@/lib/image-service'

export const DEMO_PNG_PREFIX = 'data:image/png;base64,'

export interface DemoArtSpec {
  key: string
  title: string
  subtitle: string
  width: number
  height: number
  palette: readonly [string, string, string, string]
  motif: 'portrait' | 'harbor' | 'paper' | 'lighthouse' | 'shipyard' | 'calendar' | 'post' | 'flag' | 'fog' | 'storm' | 'dawn' | 'map'
}

function art(
  key: string,
  title: string,
  subtitle: string,
  motif: DemoArtSpec['motif'],
  palette: DemoArtSpec['palette'],
  portrait = false,
): DemoArtSpec {
  return { key, title, subtitle, motif, palette, width: portrait ? 640 : 960, height: portrait ? 800 : 540 }
}

export const DEMO_ART_SPECS: readonly DemoArtSpec[] = [
  art('portrait-shen', '沈砚', '把岸线留给明天', 'portrait', ['#142a3a', '#d3a968', '#e9dfc9', '#315d6d'], true), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('portrait-gu', '顾潮生', '记得每艘沉船', 'portrait', ['#1b2830', '#8da4a5', '#d8c7a7', '#5e7377'], true), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('portrait-lu', '陆葵', '先补能补的', 'portrait', ['#29322e', '#d78858', '#ead8b8', '#647e66'], true), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('portrait-qin', '秦渺', '秩序先保护谁', 'portrait', ['#1d2638', '#a7b8d2', '#e5e7df', '#52647f'], true), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('portrait-mo', '莫铃', '尚未寄到', 'portrait', ['#30243a', '#c79ac5', '#eee1d3', '#735f86'], true), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('header-shen', '测绘房', '七截铅笔与空白船籍', 'harbor', ['#163344', '#b78c56', '#e3d7b9', '#316475']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('header-gu', '迟鸥号', '烟盒背面的航线', 'fog', ['#1b2a30', '#849a9a', '#d7c8ad', '#4c6569']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('header-lu', '纸上船坞', '七座浮台同时开门', 'shipyard', ['#253730', '#ce8458', '#e4d4b7', '#5a7c68']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('header-qin', '船籍司', '一枚裂开的蓝鲸铜印', 'harbor', ['#1b2940', '#9eabc5', '#e1e3dc', '#4f6484']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('header-mo', '白鸦邮局', '二十七格信柜', 'post', ['#33273d', '#c499bf', '#eddfd0', '#786386']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('gallery-dock', '浮动船台', '修补不等于复原', 'shipyard', ['#183440', '#d49b66', '#e9dcc1', '#3d7580']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('gallery-archive', '潮下档案库', '书架也是街道', 'paper', ['#172634', '#7892a5', '#ded8c6', '#344d63']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('gallery-lighthouse', '北堤夜守', '七分钟黑夜', 'lighthouse', ['#111c31', '#e0b66b', '#e7dbc4', '#354768']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('gallery-post', '白鸦分拣台', '查无此人，尚未寄到', 'post', ['#34283d', '#b78bb4', '#e6d7c6', '#6e5c7a']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('gallery-rain', '东埠雨市', '一段记忆一次出价', 'fog', ['#20303d', '#91a3b4', '#e4d8c7', '#486478']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('country-flag', '澜屿联邦', '十二主岛 · 各自书写', 'flag', ['#143448', '#d1a05f', '#efe3c9', '#2b6e78']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('entry-harbor', '港务公所', '慢半刻的钟', 'harbor', ['#173142', '#b78b57', '#e1d6bf', '#426576']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('entry-paper', '潮汐纸', '曾经写下，曾被否认', 'paper', ['#233342', '#c8ad7a', '#f0e5ce', '#5a7781']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('entry-lighthouse', '北堤灯塔', '灯光与记忆的旧约', 'lighthouse', ['#172238', '#e0b56d', '#ece0c8', '#3f536f']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('entry-shipyard', '纸上船坞', '先救人，再补手续', 'shipyard', ['#26362f', '#cc8b5a', '#e8d7b9', '#5b7d67']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('entry-calendar', '雨潮历', '一年十三潮', 'calendar', ['#243044', '#9eb2c4', '#e8ddc7', '#526e86']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('entry-post', '白鸦邮局', '跨线只寄一封', 'post', ['#32273a', '#c39abc', '#eadccc', '#76627f']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('event-fog', '雾中来信', '地址是明天', 'fog', ['#1b3544', '#9bb7b7', '#e8ddc6', '#497480']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('event-storm', '逆潮之夜', '所有版本同时成立', 'storm', ['#171e32', '#8d83b4', '#ded9df', '#424c76']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  art('event-dawn', '纸上黎明', '允许彼此修改', 'dawn', ['#284354', '#e2ab67', '#f3e3c4', '#d27866']), // design-audit-allow raw-hex 原创示例插图的内容色板，不随 UI 主题改写
  { key: 'world-map', title: '纸上港海湾全图', subtitle: '澜屿联邦 · 北汐盟港', motif: 'map', palette: ['#c3dced', '#8c7350', '#ede2c8', '#5b7265'], width: 1200, height: 780 }, // design-audit-allow raw-hex 原创示例地图的内容色板，不随 UI 主题改写
]

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char] ?? char)
}

function motifMarkup(spec: DemoArtSpec): string {
  const [dark, light, paper, accent] = spec.palette
  const common = `
    <g fill="none" stroke="${paper}" stroke-opacity=".28" stroke-width="2">
      <path d="M0 405 Q120 375 240 405 T480 405 T720 405 T960 405"/>
      <path d="M0 438 Q120 408 240 438 T480 438 T720 438 T960 438"/>
      <path d="M0 471 Q120 441 240 471 T480 471 T720 471 T960 471"/>
    </g>`
  if (spec.motif === 'portrait') {
    return `<g transform="translate(320 90)">
      <circle cx="0" cy="150" r="138" fill="${accent}" opacity=".7"/>
      <path d="M-145 520 Q-140 345 0 328 Q140 345 145 520Z" fill="${dark}" stroke="${light}" stroke-width="5"/>
      <ellipse cx="0" cy="164" rx="93" ry="118" fill="${paper}"/>
      <path d="M-94 153 Q-96 20 4 31 Q107 38 91 166 L65 103 Q-5 130-80 89Z" fill="${dark}"/>
      <path d="M-48 173h29m38 0h29M-9 218q20 13 40 0" fill="none" stroke="${dark}" stroke-width="7" stroke-linecap="round"/>
      <path d="M-135 465L135 365M-110 520L140 425" stroke="${light}" stroke-width="9" opacity=".65"/>
      <circle cx="92" cy="292" r="22" fill="${light}"/>
    </g>`
  }
  if (spec.motif === 'lighthouse') {
    return `${common}<g><path d="M630 400L665 105h70l38 295Z" fill="${paper}"/><path d="M653 105h94v-58h-94Z" fill="${accent}"/><path d="M640 47L500 5v90Z" fill="${light}" opacity=".38"/><path d="M749 47L900 5v90Z" fill="${light}" opacity=".38"/><path d="M657 180h83M647 260h102" stroke="${dark}" stroke-width="17"/></g>`
  }
  if (spec.motif === 'post') {
    return `${common}<g transform="translate(580 105)" fill="${paper}" stroke="${dark}" stroke-width="4"><rect width="270" height="265" rx="8"/><path d="M90 0v265M180 0v265M0 88h270M0 176h270"/><path d="M12 14h65v58H12ZM102 102h65v58h-65ZM192 190h65v58h-65Z" fill="${accent}"/><path d="M-155 38q48-55 96 0-48-22-96 0m48 0q48-55 96 0-48-22-96 0" fill="${light}"/></g>`
  }
  if (spec.motif === 'calendar') {
    return `${common}<g transform="translate(580 90)"><rect width="280" height="280" rx="14" fill="${paper}"/><path d="M0 70h280M70 0v280M140 0v280M210 0v280M0 140h280M0 210h280" stroke="${dark}" stroke-width="5"/><path d="M18 95q28-28 56 0t56 0 56 0 56 0" fill="none" stroke="${accent}" stroke-width="12"/></g>`
  }
  if (spec.motif === 'shipyard') {
    return `${common}<g stroke="${paper}" stroke-width="5"><path d="M510 370l110-88 180 88-55 45H560Z" fill="${accent}"/><path d="M620 282V75l135 105" fill="none"/><path d="M620 95l120 100H640Z" fill="${light}"/><path d="M480 420h350M510 450h280"/></g>`
  }
  if (spec.motif === 'paper') {
    return `${common}<g transform="translate(580 60) rotate(-5 140 170)"><path d="M0 0h270l45 45v310H0Z" fill="${paper}"/><path d="M270 0v45h45" fill="${light}"/><path d="M45 95h210M45 145h180M45 195h220M45 245h130" stroke="${accent}" stroke-width="10" opacity=".8"/><path d="M30 310q80-55 150 0t120 0" fill="none" stroke="${light}" stroke-width="8"/></g>`
  }
  if (spec.motif === 'flag') {
    return `<g><path d="M185 70v365" stroke="${paper}" stroke-width="14"/><path d="M195 80h510L590 235l115 115H195Z" fill="${accent}"/><path d="M250 245q75-85 150 0t150 0" fill="none" stroke="${paper}" stroke-width="20"/><circle cx="505" cy="150" r="48" fill="${light}"/></g>${common}`
  }
  if (spec.motif === 'storm') {
    return `${common}<path d="M0 120Q220 20 430 130T960 95V0H0Z" fill="${accent}" opacity=".55"/><path d="M520 40l-95 170h85l-50 165 175-225h-95l70-110Z" fill="${paper}"/><path d="M110 360q140-90 280 0t280 0 280 0" fill="none" stroke="${light}" stroke-width="14"/>`
  }
  if (spec.motif === 'dawn') {
    return `${common}<circle cx="700" cy="225" r="118" fill="${light}"/><path d="M0 350Q210 230 410 345T960 320V540H0Z" fill="${accent}" opacity=".65"/><path d="M590 390l105-70 145 70-60 35H635Z" fill="${paper}"/>`
  }
  if (spec.motif === 'map') {
    return `<g>
      <path d="M 180 370 C 210 265, 340 215, 470 245 C 580 270, 650 340, 635 450 C 620 555, 510 620, 380 610 C 250 595, 160 485, 180 370 Z" fill="${paper}" stroke="${light}" stroke-width="4"/>
      <path d="M 365 375 C 415 348, 510 360, 535 415 C 555 465, 498 518, 430 508 C 362 496, 330 415, 365 375 Z" fill="${dark}" stroke="${light}" stroke-width="2"/>
      <path d="M 755 155 C 835 105, 980 115, 1065 180 C 1115 225, 1100 325, 1015 365 C 930 400, 800 368, 745 300 C 702 245, 712 185, 755 155 Z" fill="${paper}" opacity=".88" stroke="${accent}" stroke-width="4"/>
      <path d="M 675 480 C 725 438, 820 448, 855 508 C 880 556, 828 620, 755 615 C 690 610, 646 530, 675 480 Z" fill="${paper}" stroke="${light}" stroke-width="3"/>
    </g>`
  }
  if (spec.motif === 'fog') {
    return `${common}<path d="M0 180Q180 80 360 180T720 180T1080 180" fill="none" stroke="${paper}" stroke-width="70" opacity=".16"/><path d="M510 390l100-75 170 75-70 40H560Z" fill="${accent}"/><rect x="610" y="155" width="150" height="205" rx="8" fill="${paper}" transform="rotate(8 685 260)"/><path d="M630 210h95m-95 40h80m-80 40h95" stroke="${light}" stroke-width="8"/>`
  }
  return `${common}<g fill="${accent}" stroke="${paper}" stroke-width="4"><path d="M480 390V180h90v210M590 390V100h130v290M740 390V220h100v170"/><path d="M455 390h420" stroke-width="14"/></g><path d="M560 140h190" stroke="${light}" stroke-width="12"/>`
}

/** 纯 SVG 场景：只作为 Canvas 栅格化输入，绝不直接写入图片字段。 */
export function createDemoSvg(spec: DemoArtSpec): string {
  const [dark, light, paper, accent] = spec.palette
  const title = escapeXml(spec.title)
  const subtitle = escapeXml(spec.subtitle)
  const titleX = spec.motif === 'portrait' ? 42 : 54
  const titleY = spec.motif === 'portrait' ? 82 : 105
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${spec.width}" height="${spec.height}" viewBox="0 0 ${spec.width} ${spec.height}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${dark}"/><stop offset="1" stop-color="${accent}"/></linearGradient>
      <pattern id="grain" width="34" height="34" patternUnits="userSpaceOnUse"><path d="M0 33L33 0M18 34L34 18" stroke="${paper}" stroke-opacity=".045"/></pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>
    <rect width="100%" height="100%" fill="url(#grain)"/>
    <circle cx="${spec.width - 80}" cy="65" r="180" fill="${light}" opacity=".08"/>
    <path d="M28 28H${spec.width - 28}V${spec.height - 28}H28Z" fill="none" stroke="${paper}" stroke-opacity=".32" stroke-width="2"/>
    ${motifMarkup(spec)}
    <text x="${titleX}" y="${titleY}" fill="${paper}" font-family="system-ui, sans-serif" font-size="${spec.motif === 'portrait' ? 44 : 48}" font-weight="700" letter-spacing="4">${title}</text>
    <text x="${titleX}" y="${titleY + 42}" fill="${light}" font-family="system-ui, sans-serif" font-size="20" letter-spacing="2">${subtitle}</text>
    <text x="${spec.width - 175}" y="${spec.height - 46}" fill="${paper}" opacity=".72" font-family="system-ui, sans-serif" font-size="17">纸上港 / 可改写示例</text>
  </svg>`
}

function imageFromSvg(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const imageElement = new Image()
    imageElement.onload = () => resolve(imageElement)
    imageElement.onerror = () => reject(new Error('示例 SVG 无法载入 Canvas 栅格化管线。'))
    imageElement.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  })
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Canvas 未能生成示例 PNG。'))
    }, 'image/png')
  })
}

/** Mock 返回 PNG data URL；Tauri 返回 image-service 的 vault 相对路径。 */
export async function rasterizeDemoSvg(spec: DemoArtSpec): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('示例 PNG 生成需要支持 Canvas 的 DOM；纯 SVG 可用 createDemoSvg 单独测试。')
  }
  const imageElement = await imageFromSvg(createDemoSvg(spec))
  const canvas = document.createElement('canvas')
  canvas.width = spec.width
  canvas.height = spec.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('示例 PNG 生成失败：当前环境没有 Canvas 2D 上下文。')
  context.drawImage(imageElement, 0, 0, spec.width, spec.height)
  if (!isTauri()) {
    const dataUrl = canvas.toDataURL('image/png')
    if (!dataUrl.startsWith(DEMO_PNG_PREFIX)) throw new Error('示例图片没有转换成 PNG data URL。')
    return dataUrl
  }
  const blob = await canvasToBlob(canvas)
  const stored = await saveBlobToDisk(blob, `demo-paper-${spec.key}`)
  if (stored.startsWith('blob:') || stored.startsWith('data:')) {
    throw new Error(`示例 PNG 未获得 vault 相对路径：${stored.slice(0, 40)}`)
  }
  return stored
}

export async function createDemoArtwork(): Promise<Record<string, string>> {
  const entries: [string, string][] = []
  for (const spec of DEMO_ART_SPECS) {
    entries.push([spec.key, await rasterizeDemoSvg(spec)])
  }
  return Object.fromEntries(entries)
}
