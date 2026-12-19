import { withBase } from 'vitepress'
import type { InkflowSpec, InkflowTheme } from './types'

/**
 * 与构建期 scripts/watermark/config.mjs + render-overlay.mjs 保持一致的水印参数，
 * 确保交互式 Inkflow 图表右键导出 PNG 时与全站静态图片的水印视觉完全统一。
 */
const WM = {
  text: 'endlessyoung.top',
  logoCrop: { sx: 20, sy: 91, sw: 670, sh: 528 },
  corner: {
    fontSizeRatio: 0.024,
    minFontSize: 11,
    maxFontSize: 26,
    maxWidthRatio: 0.42,
    opacityLightBg: 0.52,
    opacityDarkBg: 0.56,
  },
  tile: {
    angleDeg: -28,
    fontSizeRatio: 0.02,
    minFontSize: 11,
    maxFontSize: 22,
    opacityLightBg: 0.045,
    opacityDarkBg: 0.055,
    stepXRatio: 0.44,
    stepYRatio: 0.36,
  },
  colors: {
    lightBg: { ink: '#18191c', halo: '#ffffff', haloOpacity: 0.42 },
    darkBg: { ink: '#f2f2ee', halo: '#0a0b0e', haloOpacity: 0.48 },
  },
} as const

const THEME_TOKENS: Record<InkflowTheme, Record<string, string>> = {
  paper: {
    bg: '#f2efe7',
    plate: '#fbf9f4',
    node: '#fffdf9',
    ink1: '#1f1d18',
    ink2: '#4a463d',
    ink3: '#6c675b',
    inkInv: '#fbf9f4',
    line: 'rgba(35, 33, 28, 0.18)',
    lineStrong: 'rgba(35, 33, 28, 0.42)',
    gridDot: 'rgba(35, 33, 28, 0.1)',
    clay: '#c4674a',
    olive: '#6e7d4f',
    slate: '#5b7595',
    plum: '#8e6584',
    clayTint: 'rgba(196, 103, 74, 0.1)',
    oliveTint: 'rgba(110, 125, 79, 0.1)',
    slateTint: 'rgba(91, 117, 149, 0.1)',
    plumTint: 'rgba(142, 101, 132, 0.1)',
  },
  night: {
    bg: '#121211',
    plate: '#1a1917',
    node: '#201f1c',
    ink1: '#f2efe7',
    ink2: '#cfc9bd',
    ink3: '#b0aa9e',
    inkInv: '#1a1917',
    line: 'rgba(234, 231, 223, 0.16)',
    lineStrong: 'rgba(234, 231, 223, 0.38)',
    gridDot: 'rgba(234, 231, 223, 0.08)',
    clay: '#d98a6c',
    olive: '#9daf7e',
    slate: '#8fa8c8',
    plum: '#b98cae',
    clayTint: 'rgba(217, 138, 108, 0.12)',
    oliveTint: 'rgba(157, 175, 126, 0.12)',
    slateTint: 'rgba(143, 168, 200, 0.12)',
    plumTint: 'rgba(185, 140, 174, 0.12)',
  },
}

const logoCache = new Map<InkflowTheme, Promise<HTMLImageElement>>()

function loadOfficialLogo(theme: InkflowTheme): Promise<HTMLImageElement> {
  const existing = logoCache.get(theme)
  if (existing) return existing
  const src = withBase(theme === 'night' ? '/logo-dark.png' : '/logo-light.png')
  const p = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Failed to load watermark logo: ${src}`))
    img.src = src
  })
  logoCache.set(theme, p)
  return p
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/**
 * 构建完全自包含的 SVG 字符串（所有颜色变量展开、移除动效与悬浮状态、带纸纹底板与标题栏），
 * 供浏览器的 <img> -> <canvas> 管线零污染、高保真栅格化。
 */
function buildStandaloneExportSvg(spec: InkflowSpec, theme: InkflowTheme): { svg: string; outW: number; outH: number } {
  const t = THEME_TOKENS[theme]
  const padX = 36
  const padTop = 64
  const padBottom = 38
  const outW = spec.width + padX * 2
  const outH = spec.height + padTop + padBottom

  const sans = "'Inter', 'PingFang SC', 'Microsoft YaHei UI', 'Microsoft YaHei', 'Segoe UI', system-ui, sans-serif"
  const mono = "'JetBrains Mono', 'Cascadia Code', 'PingFang SC', 'Microsoft YaHei UI', 'Microsoft YaHei', Consolas, ui-monospace, monospace"

  const styleBlock = `
    text { font-family: ${sans}; }
    .ik-exp-cap { font: 600 11.5px ${mono}; letter-spacing: 0.08em; fill: ${t.ink3}; }
    .ik-exp-rule { stroke: ${t.line}; stroke-width: 1; }
    .nk-node rect, .nk-node polygon, .nk-node circle { fill: ${t.node}; stroke: ${t.lineStrong}; stroke-width: 1.25; }
    .nk-node--solid rect, .nk-node--solid circle { fill: ${t.ink1}; stroke: ${t.ink1}; }
    .nk-node--accent rect, .nk-node--accent circle { fill: ${t.clay}; stroke: ${t.clay}; }
    .nk-node--olive rect, .nk-node--olive polygon { fill: ${t.oliveTint}; stroke: ${t.olive}; }
    .nk-node--slate rect, .nk-node--slate polygon { fill: ${t.slateTint}; stroke: ${t.slate}; }
    .nk-node--plum rect, .nk-node--plum polygon { fill: ${t.plumTint}; stroke: ${t.plum}; }
    .nk-node--ghost rect, .nk-node--ghost polygon, .nk-node--ghost circle { fill: transparent; stroke: ${t.lineStrong}; stroke-dasharray: 4 4; }
    .nk-tag { font: 600 11px ${mono}; letter-spacing: 0.06em; fill: ${t.ink3}; text-transform: uppercase; }
    .nk-node--solid .nk-tag, .nk-node--accent .nk-tag { fill: ${t.inkInv}; opacity: 0.86; }
    .nk-label { font: 600 14.5px ${sans}; fill: ${t.ink1}; }
    .nk-node--solid .nk-label, .nk-node--accent .nk-label { fill: ${t.inkInv}; }
    .nk-sub { font: 400 13px ${sans}; fill: ${t.ink2}; }
    .nk-node--solid .nk-sub, .nk-node--accent .nk-sub { fill: ${t.inkInv}; opacity: 0.9; }
    .nk-pill { font: 600 12px ${mono}; letter-spacing: 0.08em; fill: ${t.inkInv}; text-transform: uppercase; }
    .nk-pill--outline { fill: ${t.ink2}; }
    .nk-edge { fill: none; stroke: ${t.lineStrong}; stroke-width: 1.25; }
    .nk-edge--accent { stroke: ${t.clay}; stroke-width: 1.5; }
    .nk-edge--dashed { stroke-dasharray: 4 4; }
    .nk-edge--thick { stroke-width: 2; }
    .nk-note-wire { fill: none; stroke: ${t.line}; stroke-width: 1.25; stroke-dasharray: 4 4; }
    .nk-note { font: 500 12.5px ${mono}; letter-spacing: 0.02em; fill: ${t.ink2}; }
    .nk-cap { font: 500 11.5px ${mono}; letter-spacing: 0.02em; fill: ${t.ink2}; }
    .nk-cap--clay { fill: ${t.clay}; }
    .nk-cap--olive { fill: ${t.olive}; }
    .nk-chip { fill: ${t.plate}; }
    .nk-cluster rect { fill: transparent; stroke: ${t.line}; stroke-width: 1.25; stroke-dasharray: 5 5; }
    .nk-cluster-label { font: 600 12px ${mono}; letter-spacing: 0.06em; fill: ${t.ink2}; text-transform: uppercase; }
    .nk-rule { stroke: ${t.line}; stroke-width: 1; }
  `

  const xmlBody = spec.body
    .replace(/\bdata-edge(?=\s|>|\/)/g, 'data-edge="1"')
    .replace(/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-f]+;)/gi, '&amp;')

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${outH}" viewBox="0 0 ${outW} ${outH}">` +
    `<style>${styleBlock}</style>` +
    `<defs>` +
    `<pattern id="ik-exp-dots" width="18" height="18" patternUnits="userSpaceOnUse">` +
    `<circle cx="1" cy="1" r="1" fill="${t.gridDot}"/>` +
    `</pattern>` +
    `<marker id="ar-ink" viewBox="0 0 8 8" refX="6.2" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto">` +
    `<path d="M1.2 1 L6.4 4 L1.2 7" fill="none" stroke="${t.lineStrong}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>` +
    `</marker>` +
    `<marker id="ar-clay" viewBox="0 0 8 8" refX="6.2" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto">` +
    `<path d="M1.2 1 L6.4 4 L1.2 7" fill="none" stroke="${t.clay}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>` +
    `</marker>` +
    `</defs>` +
    `<rect x="0" y="0" width="${outW}" height="${outH}" fill="${t.plate}"/>` +
    `<rect x="0" y="0" width="${outW}" height="${outH}" fill="url(#ik-exp-dots)"/>` +
    `<text class="ik-exp-cap" x="${padX}" y="34">${escapeXml(spec.fig.toUpperCase())} — ${escapeXml(spec.title)}</text>` +
    `<text class="ik-exp-cap" x="${outW - padX}" y="34" text-anchor="end">${escapeXml(spec.meta.toUpperCase())}</text>` +
    `<line class="ik-exp-rule" x1="${padX}" y1="48" x2="${outW - padX}" y2="48"/>` +
    `<g transform="translate(${padX}, ${padTop})">${xmlBody}</g>` +
    `</svg>`

  return { svg, outW, outH }
}

/**
 * 在 Canvas 上按字符间距测量与绘制文本（兼容不支持 ctx.letterSpacing 的浏览器）。
 */
function measureSpacedText(ctx: CanvasRenderingContext2D, text: string, tracking: number): number {
  let w = 0
  for (let i = 0; i < text.length; i++) {
    w += ctx.measureText(text[i]).width
    if (i < text.length - 1) w += tracking
  }
  return w
}

function drawSpacedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number,
  mode: 'fill' | 'stroke',
): void {
  let cur = x
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (mode === 'stroke') ctx.strokeText(ch, cur, y)
    else ctx.fillText(ch, cur, y)
    cur += ctx.measureText(ch).width + tracking
  }
}

/**
 * 与构建期水印（scripts/watermark/render-overlay.mjs）完全同构的双层水印绘制：
 * 1. 全图 -28° 稀疏斜向暗纹（防裁剪）
 * 2. 右下角官方 [ey 标] endlessyoung.top 铭牌（按浅/深底色自适应）
 */
function drawWatermarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  logicalW: number,
  logicalH: number,
  dpr: number,
  theme: InkflowTheme,
  logo: HTMLImageElement,
): void {
  const isDark = theme === 'night'
  const palette = isDark ? WM.colors.darkBg : WM.colors.lightBg
  const shortSide = Math.min(logicalW, logicalH)
  const logoAspect = WM.logoCrop.sw / WM.logoCrop.sh
  const fontFamily = "'JetBrains Mono', 'Cascadia Code', Consolas, ui-monospace, monospace"

  const measureLockup = (fontSize: number) => {
    const fs = fontSize * dpr
    const tracking = fs * 0.045
    ctx.font = `500 ${fs}px ${fontFamily}`
    const txtW = measureSpacedText(ctx, WM.text, tracking)
    const eyH = fs * 1.68
    const eyW = eyH * logoAspect
    const gap = fs * 0.36
    return {
      fs,
      tracking,
      eyW,
      eyH,
      gap,
      totalW: eyW + gap + txtW,
      totalH: Math.max(eyH, fs),
    }
  }

  const drawLockupAt = (
    x: number,
    y: number,
    m: ReturnType<typeof measureLockup>,
    opacity: number,
    withHalo: boolean,
  ) => {
    ctx.save()
    ctx.font = `500 ${m.fs}px ${fontFamily}`
    ctx.textBaseline = 'middle'
    const centerY = y + m.totalH / 2
    const eyY = centerY - m.eyH / 2 + m.fs * 0.05
    const txtX = x + m.eyW + m.gap

    if (withHalo) {
      ctx.save()
      ctx.globalAlpha = palette.haloOpacity
      ctx.strokeStyle = palette.halo
      ctx.lineWidth = Math.max(1.2 * dpr, m.fs * 0.14)
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      drawSpacedText(ctx, WM.text, txtX, centerY, m.tracking, 'stroke')
      ctx.restore()

      ctx.shadowColor = palette.halo
      ctx.shadowBlur = 2.2 * dpr
      ctx.shadowOffsetX = 0
      ctx.shadowOffsetY = 0
    }

    ctx.globalAlpha = opacity
    ctx.drawImage(
      logo,
      WM.logoCrop.sx,
      WM.logoCrop.sy,
      WM.logoCrop.sw,
      WM.logoCrop.sh,
      x,
      eyY,
      m.eyW,
      m.eyH,
    )
    ctx.fillStyle = palette.ink
    drawSpacedText(ctx, WM.text, txtX, centerY, m.tracking, 'fill')
    ctx.restore()
  }

  const canvasW = logicalW * dpr
  const canvasH = logicalH * dpr

  // 1) 全图极淡斜向暗纹
  const tileFontSize = clamp(
    Math.round(shortSide * WM.tile.fontSizeRatio),
    WM.tile.minFontSize,
    WM.tile.maxFontSize,
  )
  const tileM = measureLockup(tileFontSize)
  const tileOpacity = isDark ? WM.tile.opacityDarkBg : WM.tile.opacityLightBg
  const stepX = Math.max(tileM.totalW * 2.05, canvasW * WM.tile.stepXRatio)
  const stepY = Math.max(tileM.totalH * 5.6, canvasH * WM.tile.stepYRatio)
  const cols = Math.max(2, Math.ceil(canvasW / stepX) + 1)
  const rows = Math.max(2, Math.ceil(canvasH / stepY) + 1)
  const offsetX = (canvasW - (cols - 1) * stepX) / 2
  const offsetY = (canvasH - (rows - 1) * stepY) / 2
  const rad = (WM.tile.angleDeg * Math.PI) / 180

  for (let r = -1; r <= rows; r++) {
    const cy = offsetY + r * stepY
    if (cy < -stepY * 0.4 || cy > canvasH + stepY * 0.4) continue
    const stagger = ((r % 2) + 2) % 2 === 1 ? stepX * 0.5 : 0
    for (let c = -1; c <= cols; c++) {
      const cx = offsetX + c * stepX + stagger
      if (cx < -stepX * 0.35 || cx > canvasW + stepX * 0.35) continue
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(rad)
      drawLockupAt(-tileM.totalW / 2, -tileM.totalH / 2, tileM, tileOpacity, false)
      ctx.restore()
    }
  }

  // 2) 右下角主标识铭牌
  let cornerFontSize = clamp(
    Math.round(shortSide * WM.corner.fontSizeRatio),
    WM.corner.minFontSize,
    WM.corner.maxFontSize,
  )
  let cornerM = measureLockup(cornerFontSize)
  const maxAllowedW = canvasW * WM.corner.maxWidthRatio
  if (cornerM.totalW > maxAllowedW && maxAllowedW > 60 * dpr) {
    cornerFontSize = Math.max(9, cornerFontSize * (maxAllowedW / cornerM.totalW))
    cornerM = measureLockup(cornerFontSize)
  }

  const padX = Math.max(10, Math.round(cornerFontSize * 1.1)) * dpr
  const padY = Math.max(8, Math.round(cornerFontSize * 0.78)) * dpr
  const cornerX = canvasW - padX - cornerM.totalW
  const cornerY = canvasH - padY - cornerM.totalH
  const cornerOpacity = isDark ? WM.corner.opacityDarkBg : WM.corner.opacityLightBg
  drawLockupAt(cornerX, cornerY, cornerM, cornerOpacity, true)
}

function loadSvgAsImage(svgText: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Failed to rasterize Inkflow SVG into image'))
    }
    img.src = url
  })
}

/**
 * 将交互式 Inkflow 图表栅格化为 2× 高清 PNG Blob，并融合全站同款官方双层水印。
 */
export async function renderInkflowToWatermarkedPng(
  spec: InkflowSpec,
  theme: InkflowTheme,
  dpr = 2,
): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch(() => {})
  }

  const { svg, outW, outH } = buildStandaloneExportSvg(spec, theme)
  const [diagramImg, logoImg] = await Promise.all([
    loadSvgAsImage(svg),
    loadOfficialLogo(theme),
  ])

  const canvas = document.createElement('canvas')
  canvas.width = Math.round(outW * dpr)
  canvas.height = Math.round(outH * dpr)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context unavailable')

  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(diagramImg, 0, 0, canvas.width, canvas.height)

  drawWatermarkOnCanvas(ctx, outW, outH, dpr, theme, logoImg)

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Failed to encode PNG blob'))
    }, 'image/png')
  })
}

export async function downloadInkflowPng(spec: InkflowSpec, theme: InkflowTheme): Promise<void> {
  const blob = await renderInkflowToWatermarkedPng(spec, theme)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${spec.id}-${theme}.png`
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function copyInkflowPng(spec: InkflowSpec, theme: InkflowTheme): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    return false
  }
  const blob = await renderInkflowToWatermarkedPng(spec, theme)
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
  return true
}
