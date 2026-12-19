import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import opentype from 'opentype.js'
import sharp from 'sharp'
import { WATERMARK_CONFIG } from './config.mjs'

const require = createRequire(import.meta.url)

let cachedFont = null
let cachedFontHash = null
const logoAssetCache = new Map()

function loadMonoFont() {
  if (cachedFont) return cachedFont
  const fontPath = require.resolve('@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff')
  const buf = readFileSync(fontPath)
  cachedFontHash = createHash('sha256').update(buf).digest('hex').slice(0, 12)
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  cachedFont = opentype.parse(ab)
  return cachedFont
}

/**
 * 计算字体与官方图标文件的组合签名；任意资源更新都会自动使磁盘缓存失效。
 */
export function getAssetSignature(config = WATERMARK_CONFIG) {
  loadMonoFont()
  const hash = createHash('sha256').update(cachedFontHash)
  hash.update(readFileSync(config.logoLightPath))
  hash.update(readFileSync(config.logoDarkPath))
  return hash.digest('hex').slice(0, 12)
}

/**
 * 加载并裁切站点官方图标（logo-light.png / logo-dark.png），生成 128px 高清晰 PNG Data URI。
 * 这样无论是位图合成还是 SVG 注入，图标都与站点顶栏 EyLogo 保持 100% 一致。
 */
export async function loadLogoAssets(config = WATERMARK_CONFIG) {
  const key = `${config.logoLightPath}|${config.logoDarkPath}`
  if (logoAssetCache.has(key)) return logoAssetCache.get(key)

  const task = (async () => {
    const prepare = async (filePath) => {
      const trimmed = await sharp(filePath).trim().toBuffer({ resolveWithObject: true })
      const resized = await sharp(trimmed.data)
        .resize({ height: 96, fit: 'inside', withoutEnlargement: true })
        .png({ compressionLevel: 9, palette: true, effort: 10 })
        .toBuffer({ resolveWithObject: true })
      return {
        dataUri: `data:image/png;base64,${resized.data.toString('base64')}`,
        width: resized.info.width,
        height: resized.info.height,
        aspect: resized.info.width / resized.info.height,
      }
    }

    const [lightBgLogo, darkBgLogo] = await Promise.all([
      prepare(config.logoLightPath),
      prepare(config.logoDarkPath),
    ])

    return { lightBgLogo, darkBgLogo }
  })()

  logoAssetCache.set(key, task)
  return task
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v))
}

function round(v, digits = 2) {
  const f = 10 ** digits
  return Math.round(v * f) / f
}

/**
 * 将文案转为精确 SVG path 数据，完全不依赖操作系统字体（Windows / Ubuntu CI 像素级一致）。
 */
function textToPath(text, fontSize, letterSpacing = 0.045) {
  const font = loadMonoFont()
  const path = font.getPath(text, 0, 0, fontSize, { letterSpacing })
  const bb = path.getBoundingBox()
  return {
    d: path.toPathData(2),
    x1: bb.x1,
    y1: bb.y1,
    x2: bb.x2,
    y2: bb.y2,
    width: bb.x2 - bb.x1,
    height: bb.y2 - bb.y1,
  }
}

/**
 * 复用单个标准尺寸单元构建 `[官方 ey 标] endlessyoung.top` 组合。
 * 浅底使用 logo-light.png，深底使用 logo-dark.png，保证和顶栏图标形态与层次完全一致。
 */
function buildUnitLockup(text, logoAspect) {
  const unitSize = 20
  const txt = textToPath(text, unitSize, 0.045)
  // 让连笔 e 的主体高度与等宽体 x-height 协调，y 的上下笔锋自然舒展
  const eyHeight = unitSize * 1.68
  const eyWidth = eyHeight * logoAspect
  const gap = unitSize * 0.36
  const totalWidth = eyWidth + gap + txt.width
  const totalHeight = Math.max(eyHeight, txt.height)

  const centerY = totalHeight / 2
  const eyY = centerY - eyHeight / 2 + unitSize * 0.05
  const txtTx = eyWidth + gap - txt.x1
  const txtTy = centerY - (txt.y1 + txt.y2) / 2

  return {
    unitSize,
    txtD: txt.d,
    eyWidth,
    eyHeight,
    eyY,
    txtTransform: `translate(${round(txtTx)},${round(txtTy)})`,
    width: totalWidth,
    height: totalHeight,
  }
}

function renderLockupGroup({ unit, fontSize, logoRefId, logoDataUri, palette, opacity, withHalo, useRefs }) {
  const scale = fontSize / unit.unitSize
  const width = unit.width * scale
  const height = unit.height * scale
  const txtHaloStroke = round(Math.max(1.2, unit.unitSize * 0.14), 2)

  // 注意：SVG 1.1 (librsvg) 与 SVG 2 (浏览器) 同时支持 href 时，
  // 栅格化 SVG 根节点会声明 xmlns:xlink 并写 xlink:href，静态 SVG 则使用标准 SVG2 href。
  const logoNode = useRefs
    ? `<use href="#${logoRefId}" x="0" y="${round(unit.eyY)}" width="${round(unit.eyWidth)}" height="${round(unit.eyHeight)}"/>`
    : `<image href="${logoDataUri}" xlink:href="${logoDataUri}" x="0" y="${round(unit.eyY)}" width="${round(unit.eyWidth)}" height="${round(unit.eyHeight)}" preserveAspectRatio="xMidYMid meet"/>`

  const txtNode = (attrs) =>
    useRefs
      ? `<use href="#ey-wm-text" ${attrs} transform="${unit.txtTransform}"/>`
      : `<path d="${unit.txtD}" ${attrs} transform="${unit.txtTransform}"/>`

  const parts = []
  if (withHalo) {
    // 文字部分保留极细外描边护眼，图标本身自带层次，叠加极轻柔和光晕保证压线可读
    parts.push(
      `<g opacity="${round(palette.haloOpacity, 3)}">` +
        txtNode(`fill="none" stroke="${palette.halo}" stroke-width="${txtHaloStroke}" stroke-linecap="round" stroke-linejoin="round"`) +
        `</g>`,
    )
  }

  parts.push(
    `<g opacity="${round(opacity, 3)}"${withHalo ? ' filter="url(#ey-wm-halo)"' : ''}>` +
      logoNode +
      txtNode(`fill="${palette.ink}"`) +
      `</g>`,
  )

  return {
    content: `<g transform="scale(${round(scale, 5)})">${parts.join('')}</g>`,
    width,
    height,
  }
}

/**
 * 构建完整水印图层（右下角官方图标铭牌 + 全图极淡斜向暗纹），适配位图与 SVG 双管线。
 */
export function buildWatermarkFragments({
  width,
  height,
  minX = 0,
  minY = 0,
  cornerIsDark = false,
  tileIsDark = false,
  inlineTiles = true,
  logos,
  config = WATERMARK_CONFIG,
}) {
  const shortSide = Math.min(width, height)
  const mode = config.mode || 'both'
  const useRefs = !inlineTiles
  const cornerLogo = cornerIsDark ? logos.darkBgLogo : logos.lightBgLogo
  const tileLogo = tileIsDark ? logos.darkBgLogo : logos.lightBgLogo
  const unit = buildUnitLockup(config.text, cornerLogo.aspect)
  const defs = []
  const layers = []

  // 右下角极轻柔和对比度光晕（兼容位图与浅/深底压线场景）
  const cornerPalette = cornerIsDark ? config.colors.darkBg : config.colors.lightBg
  defs.push(
    `<filter id="ey-wm-halo" x="-15%" y="-25%" width="130%" height="150%">` +
      `<feDropShadow dx="0" dy="0" stdDeviation="1.1" flood-color="${cornerPalette.halo}" flood-opacity="${round(cornerPalette.haloOpacity * 0.85, 3)}"/>` +
      `</filter>`,
  )

  const cornerLogoId = cornerIsDark ? 'ey-wm-logo-dark' : 'ey-wm-logo-light'
  const tileLogoId = tileIsDark ? 'ey-wm-logo-dark' : 'ey-wm-logo-light'

  if (useRefs) {
    defs.push(`<path id="ey-wm-text" d="${unit.txtD}"/>`)
    const addedLogoIds = new Set()
    const pushLogoSymbol = (id, logo) => {
      if (addedLogoIds.has(id)) return
      addedLogoIds.add(id)
      defs.push(
        `<symbol id="${id}" viewBox="0 0 ${logo.width} ${logo.height}">` +
          `<image href="${logo.dataUri}" width="${logo.width}" height="${logo.height}"/>` +
          `</symbol>`,
      )
    }
    if (mode === 'tile' || mode === 'both') pushLogoSymbol(tileLogoId, tileLogo)
    if (mode === 'corner' || mode === 'both') pushLogoSymbol(cornerLogoId, cornerLogo)
  }

  // 1) 全图极淡斜向暗纹（防裁剪兜底）
  if (mode === 'tile' || mode === 'both') {
    const tCfg = config.tile
    const tilePalette = tileIsDark ? config.colors.darkBg : config.colors.lightBg
    const tileOpacity = tileIsDark ? tCfg.opacityDarkBg : tCfg.opacityLightBg
    const tileFontSize = clamp(Math.round(shortSide * tCfg.fontSizeRatio), tCfg.minFontSize, tCfg.maxFontSize)

    const stamp = renderLockupGroup({
      unit,
      fontSize: tileFontSize,
      logoRefId: tileLogoId,
      logoDataUri: tileLogo.dataUri,
      palette: tilePalette,
      opacity: tileOpacity,
      withHalo: false,
      useRefs,
    })

    const stepX = Math.max(stamp.width * 2.05, width * tCfg.stepXRatio)
    const stepY = Math.max(stamp.height * 5.6, height * tCfg.stepYRatio)

    const cols = Math.max(2, Math.ceil(width / stepX) + 1)
    const rows = Math.max(2, Math.ceil(height / stepY) + 1)
    const offsetX = minX + (width - (cols - 1) * stepX) / 2
    const offsetY = minY + (height - (rows - 1) * stepY) / 2
    const halfW = stamp.width / 2
    const halfH = stamp.height / 2

    if (useRefs) {
      defs.push(
        `<g id="ey-wm-tile" transform="translate(${round(-halfW)},${round(-halfH)})">${stamp.content}</g>`,
      )
    }

    const tileNodes = []
    for (let r = -1; r <= rows; r++) {
      const cy = offsetY + r * stepY
      if (cy < minY - stepY * 0.4 || cy > minY + height + stepY * 0.4) continue
      const stagger = ((r % 2) + 2) % 2 === 1 ? stepX * 0.5 : 0
      for (let c = -1; c <= cols; c++) {
        const cx = offsetX + c * stepX + stagger
        if (cx < minX - stepX * 0.35 || cx > minX + width + stepX * 0.35) continue
        if (inlineTiles) {
          tileNodes.push(
            `<g transform="translate(${round(cx)},${round(cy)}) rotate(${tCfg.angle}) translate(${round(-halfW)},${round(-halfH)})">${stamp.content}</g>`,
          )
        } else {
          tileNodes.push(
            `<use href="#ey-wm-tile" transform="translate(${round(cx)},${round(cy)}) rotate(${tCfg.angle})"/>`,
          )
        }
      }
    }

    if (tileNodes.length) {
      layers.push(`<g data-ey-wm-layer="tile">${tileNodes.join('')}</g>`)
    }
  }

  // 2) 右下角主标识铭牌
  if (mode === 'corner' || mode === 'both') {
    const cCfg = config.corner
    const cornerOpacity = cornerIsDark ? cCfg.opacityDarkBg : cCfg.opacityLightBg

    let fontSize = clamp(Math.round(shortSide * cCfg.fontSizeRatio), cCfg.minFontSize, cCfg.maxFontSize)
    let corner = renderLockupGroup({
      unit,
      fontSize,
      logoRefId: cornerLogoId,
      logoDataUri: cornerLogo.dataUri,
      palette: cornerPalette,
      opacity: cornerOpacity,
      withHalo: true,
      useRefs,
    })

    // 窄长图保护：保证角标总宽不超过画幅上限
    const maxAllowedW = width * cCfg.maxWidthRatio
    if (corner.width > maxAllowedW && maxAllowedW > 60) {
      const shrink = maxAllowedW / corner.width
      fontSize = Math.max(9, round(fontSize * shrink, 2))
      corner = renderLockupGroup({
        unit,
        fontSize,
        logoRefId: cornerLogoId,
        logoDataUri: cornerLogo.dataUri,
        palette: cornerPalette,
        opacity: cornerOpacity,
        withHalo: true,
        useRefs,
      })
    }

    const padX = Math.max(10, Math.round(fontSize * 1.1))
    const padY = Math.max(8, Math.round(fontSize * 0.78))
    const x = minX + width - padX - corner.width
    const y = minY + height - padY - corner.height

    layers.push(
      `<g data-ey-wm-layer="corner" transform="translate(${round(x)},${round(y)})">${corner.content}</g>`,
    )
  }

  return {
    defs: defs.join(''),
    body: layers.join(''),
  }
}

/**
 * 生成用于位图（sharp composite）的独立全尺寸 SVG 叠层。
 */
export async function renderOverlaySvg({ width, height, cornerIsDark, tileIsDark, config = WATERMARK_CONFIG }) {
  const logos = await loadLogoAssets(config)
  const { defs, body } = buildWatermarkFragments({
    width,
    height,
    minX: 0,
    minY: 0,
    cornerIsDark,
    tileIsDark,
    inlineTiles: true,
    logos,
    config,
  })
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    (defs ? `<defs>${defs}</defs>` : '') +
    body +
    `</svg>`
  )
}

function parseHexColor(hex) {
  const clean = hex.trim().replace(/^#/, '')
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16)
    const g = parseInt(clean[1] + clean[1], 16)
    const b = parseInt(clean[2] + clean[2], 16)
    return [r, g, b]
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16)
    const g = parseInt(clean.slice(2, 4), 16)
    const b = parseInt(clean.slice(4, 6), 16)
    return [r, g, b]
  }
  return null
}

function detectSvgIsDark(svgSource, lumaThreshold) {
  const patterns = [
    /<svg\b[^>]*style=["'][^"']*background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,6})/i,
    /--(?:plate|bg|background)\s*:\s*(#[0-9a-fA-F]{3,6})/i,
    /<rect\b[^>]*fill=["'](#[0-9a-fA-F]{3,6})["']/i,
  ]
  for (const re of patterns) {
    const m = svgSource.match(re)
    if (!m) continue
    const rgb = parseHexColor(m[1])
    if (rgb) {
      const luma = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
      return luma < lumaThreshold
    }
  }
  return false
}

function parseSvgCanvas(svgSource) {
  const openTag = svgSource.match(/<svg\b[^>]*>/i)?.[0]
  if (!openTag) return null

  const vbMatch = openTag.match(/\bviewBox\s*=\s*["']\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([-\d.]+)[\s,]+([-\d.]+)\s*["']/i)
  if (vbMatch) {
    const minX = Number(vbMatch[1])
    const minY = Number(vbMatch[2])
    const width = Number(vbMatch[3])
    const height = Number(vbMatch[4])
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
      return { minX, minY, width, height }
    }
  }

  const wMatch = openTag.match(/\bwidth\s*=\s*["']\s*([\d.]+)(?:px)?\s*["']/i)
  const hMatch = openTag.match(/\bheight\s*=\s*["']\s*([\d.]+)(?:px)?\s*["']/i)
  if (wMatch && hMatch) {
    const width = Number(wMatch[1])
    const height = Number(hMatch[1])
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
      return { minX: 0, minY: 0, width, height }
    }
  }

  return null
}

/**
 * 直接向静态 SVG 注入水印图层（复用站点官方图标 + 矢量域名路径），保持清晰度与极小体积增量。
 */
export async function injectSvgWatermark(svgSource, config = WATERMARK_CONFIG) {
  if (svgSource.includes('data-ey-watermark=')) {
    return { skipped: true, reason: 'already-watermarked', content: svgSource }
  }

  const canvas = parseSvgCanvas(svgSource)
  if (!canvas) {
    return { skipped: true, reason: 'no-dimensions', content: svgSource }
  }
  if (canvas.width < config.minWidth || canvas.height < config.minHeight) {
    return { skipped: true, reason: 'too-small', content: svgSource }
  }

  const closeIdx = svgSource.lastIndexOf('</svg>')
  if (closeIdx < 0) {
    return { skipped: true, reason: 'malformed-svg', content: svgSource }
  }

  const isDark = detectSvgIsDark(svgSource, config.lumaThreshold)
  const logos = await loadLogoAssets(config)
  const { defs, body } = buildWatermarkFragments({
    width: canvas.width,
    height: canvas.height,
    minX: canvas.minX,
    minY: canvas.minY,
    cornerIsDark: isDark,
    tileIsDark: isDark,
    inlineTiles: false,
    logos,
    config,
  })

  const clipId = 'ey-wm-clip'
  const injection =
    `\n  <g data-ey-watermark="1" pointer-events="none" aria-hidden="true">` +
    `<defs>` +
    `<clipPath id="${clipId}"><rect x="${canvas.minX}" y="${canvas.minY}" width="${canvas.width}" height="${canvas.height}"/></clipPath>` +
    defs +
    `</defs>` +
    `<g clip-path="url(#${clipId})">${body}</g>` +
    `</g>\n`

  return {
    skipped: false,
    content: svgSource.slice(0, closeIdx) + injection + svgSource.slice(closeIdx),
  }
}
