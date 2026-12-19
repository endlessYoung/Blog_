import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, extname, join, relative, resolve } from 'node:path'
import os from 'node:os'
import sharp from 'sharp'
import { WATERMARK_CONFIG } from './config.mjs'
import { getAssetSignature, injectSvgWatermark, renderOverlaySvg } from './render-overlay.mjs'

export const SUPPORTED_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg'])

const inFlight = new Map()
const MAX_CONCURRENCY = Math.max(2, Math.min(os.cpus().length, 8))
let activeWorkers = 0
const waitQueue = []

function withConcurrency(fn) {
  return new Promise((resolvePromise, rejectPromise) => {
    const run = async () => {
      activeWorkers++
      try {
        resolvePromise(await fn())
      } catch (err) {
        rejectPromise(err)
      } finally {
        activeWorkers--
        const next = waitQueue.shift()
        if (next) next()
      }
    }
    if (activeWorkers < MAX_CONCURRENCY) run()
    else waitQueue.push(run)
  })
}

let cachedConfigHash = null
function getConfigHash(config) {
  if (cachedConfigHash && config === WATERMARK_CONFIG) return cachedConfigHash
  const payload = JSON.stringify({
    version: config.version,
    text: config.text,
    mode: config.mode,
    minWidth: config.minWidth,
    minHeight: config.minHeight,
    corner: config.corner,
    tile: config.tile,
    colors: config.colors,
    lumaThreshold: config.lumaThreshold,
    encode: config.encode,
    assets: getAssetSignature(config),
  })
  const h = createHash('sha256').update(payload).digest('hex').slice(0, 12)
  if (config === WATERMARK_CONFIG) cachedConfigHash = h
  return h
}

export function isSupportedImage(filePath) {
  return SUPPORTED_EXTS.has(extname(filePath).toLowerCase())
}

export function shouldExcludePath(absPath, docsDir, config = WATERMARK_CONFIG) {
  const rel = relative(docsDir, absPath).replace(/\\/g, '/')
  if (!rel || rel.startsWith('..')) return true
  const firstSegment = rel.split('/')[0]
  if (config.excludeDirs.includes(firstSegment)) return true
  for (const pat of config.excludePatterns || []) {
    if (pat instanceof RegExp && pat.test(rel)) return true
    if (typeof pat === 'string' && rel.includes(pat)) return true
  }
  return false
}

function lumaFromStats(stats) {
  const channels = stats.channels || []
  if (channels.length >= 3) {
    return 0.2126 * channels[0].mean + 0.7152 * channels[1].mean + 0.0722 * channels[2].mean
  }
  return channels[0]?.mean ?? 255
}

async function sampleLuminance(inputBuf, width, height, hasAlpha, lumaThreshold) {
  // 对透明 PNG 仅在亮度采样副本上铺浅底，避免 (0,0,0,0) 透明像素被误判为纯黑底
  const makeSampler = () => {
    const inst = sharp(inputBuf)
    return hasAlpha ? inst.flatten({ background: { r: 248, g: 248, b: 246 } }) : inst
  }

  const patchW = Math.max(16, Math.min(Math.round(width * 0.36), 420))
  const patchH = Math.max(16, Math.min(Math.round(height * 0.16), 140))
  const left = Math.max(0, width - patchW)
  const top = Math.max(0, height - patchH)

  const [globalStats, cornerStats] = await Promise.all([
    makeSampler().stats(),
    makeSampler().extract({ left, top, width: patchW, height: patchH }).stats(),
  ])

  const globalLuma = lumaFromStats(globalStats)
  const cornerLuma = lumaFromStats(cornerStats)
  return {
    tileIsDark: globalLuma < lumaThreshold,
    cornerIsDark: cornerLuma < lumaThreshold,
  }
}

function atomicWrite(targetPath, data) {
  mkdirSync(resolve(targetPath, '..'), { recursive: true })
  const tmpPath = `${targetPath}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`
  writeFileSync(tmpPath, data)
  try {
    renameSync(tmpPath, targetPath)
  } catch {
    // 并发写同一内容寻址文件时，目标已存在即可直接复用
    if (existsSync(targetPath)) {
      try { unlinkSync(tmpPath) } catch {}
      return
    }
    writeFileSync(targetPath, data)
    try { unlinkSync(tmpPath) } catch {}
  }
}

async function processRaster(inputBuf, ext, config) {
  const probe = await sharp(inputBuf).metadata()
  if ((probe.pages ?? 1) > 1) {
    return { skipped: true, reason: 'animated' }
  }

  // 若图片携带 EXIF 旋转标记，先归一化方向以保证水印落在视觉右下角
  let workBuf = inputBuf
  let width = probe.width ?? 0
  let height = probe.height ?? 0
  if (probe.orientation && probe.orientation > 1) {
    const oriented = await sharp(inputBuf).rotate().toBuffer({ resolveWithObject: true })
    workBuf = oriented.data
    width = oriented.info.width
    height = oriented.info.height
  }

  if (width < config.minWidth || height < config.minHeight) {
    return { skipped: true, reason: 'too-small' }
  }

  const { cornerIsDark, tileIsDark } = await sampleLuminance(
    workBuf,
    width,
    height,
    Boolean(probe.hasAlpha),
    config.lumaThreshold,
  )

  const overlaySvg = await renderOverlaySvg({ width, height, cornerIsDark, tileIsDark, config })
  let pipeline = sharp(workBuf).composite([
    {
      input: Buffer.from(overlaySvg),
      top: 0,
      left: 0,
    },
  ])

  if (ext === '.jpg' || ext === '.jpeg') {
    pipeline = pipeline.jpeg({ quality: config.encode.jpegQuality, mozjpeg: true })
  } else if (ext === '.webp') {
    pipeline = pipeline.webp({ quality: config.encode.webpQuality })
  } else {
    pipeline = pipeline.png({
      compressionLevel: config.encode.pngCompressionLevel,
      adaptiveFiltering: true,
    })
  }

  const outputBuf = await pipeline.toBuffer()
  return { skipped: false, buffer: outputBuf }
}

/**
 * 处理单张本地图片并写入内容寻址磁盘缓存；源文件始终只读不修改。
 */
export async function processImage(absPath, config = WATERMARK_CONFIG) {
  const ext = extname(absPath).toLowerCase()
  if (!SUPPORTED_EXTS.has(ext)) {
    return { status: 'skipped', reason: 'unsupported', outputPath: absPath }
  }

  const inputBuf = readFileSync(absPath)
  const contentHash = createHash('sha256')
    .update(inputBuf)
    .update('|')
    .update(getConfigHash(config))
    .digest('hex')
    .slice(0, 16)

  // 保留原始文件名，让 Vite 构建输出到 dist/assets/<原名>.<hash>.<ext> 保持可读性与图片 SEO
  const cacheSubdir = join(config.cacheDir, contentHash)
  const cachePath = join(cacheSubdir, basename(absPath))
  const skipMarkerPath = join(cacheSubdir, '.skipped')

  if (existsSync(cachePath)) {
    return { status: 'cached', outputPath: cachePath }
  }
  if (existsSync(skipMarkerPath)) {
    const reason = readFileSync(skipMarkerPath, 'utf8').trim() || 'too-small'
    return { status: 'skipped', reason, outputPath: absPath }
  }

  if (inFlight.has(cachePath)) {
    return inFlight.get(cachePath)
  }

  const task = withConcurrency(async () => {
    if (existsSync(cachePath)) {
      return { status: 'cached', outputPath: cachePath }
    }

    if (ext === '.svg') {
      const svgText = inputBuf.toString('utf8')
      const res = await injectSvgWatermark(svgText, config)
      if (res.skipped) {
        atomicWrite(skipMarkerPath, res.reason || 'skipped')
        return { status: 'skipped', reason: res.reason, outputPath: absPath }
      }
      atomicWrite(cachePath, Buffer.from(res.content, 'utf8'))
      return { status: 'watermarked', outputPath: cachePath }
    }

    const res = await processRaster(inputBuf, ext, config)
    if (res.skipped) {
      atomicWrite(skipMarkerPath, res.reason || 'skipped')
      return { status: 'skipped', reason: res.reason, outputPath: absPath }
    }

    atomicWrite(cachePath, res.buffer)
    return { status: 'watermarked', outputPath: cachePath }
  }).finally(() => {
    inFlight.delete(cachePath)
  })

  inFlight.set(cachePath, task)
  return task
}
