import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { WATERMARK_CONFIG } from './config.mjs'
import { isSupportedImage, processImage, shouldExcludePath } from './process-image.mjs'

const NOWM_RE = /(?:^|&)nowm(?:=|&|$)/

function splitId(id) {
  const hashIdx = id.indexOf('#')
  const noHash = hashIdx >= 0 ? id.slice(0, hashIdx) : id
  const queryIdx = noHash.indexOf('?')
  if (queryIdx < 0) return { path: noHash, query: '' }
  return { path: noHash.slice(0, queryIdx), query: noHash.slice(queryIdx + 1) }
}

/**
 * Vite 构建期图片水印插件（仅在 build 生效，dev 模式不运行）。
 * 通过 resolveId 将正文静态图片透明重定向至内容寻址缓存目录，
 * 下游由 Vite 原生 vite:asset 统一负责哈希、内联与产物输出。
 */
export function watermarkPlugin(userConfig = {}) {
  const config = { ...WATERMARK_CONFIG, ...userConfig }
  const cacheDirNorm = resolve(config.cacheDir).replace(/\\/g, '/')
  let docsDir = resolve(process.cwd(), 'docs')
  let isSsrBuild = false

  const seen = new Set()
  const stats = {
    watermarked: 0,
    cached: 0,
    skippedSmall: 0,
    skippedAnimated: 0,
    skippedOptOut: 0,
    errors: 0,
  }

  return {
    name: 'ey-image-watermark',
    apply: 'build',
    enforce: 'pre',

    configResolved(resolvedConfig) {
      if (resolvedConfig.root) {
        docsDir = resolve(resolvedConfig.root)
      }
      isSsrBuild = Boolean(resolvedConfig.build?.ssr)
    },

    async resolveId(source, importer, options) {
      if (!importer || !source) return null
      if (
        source.startsWith('\0') ||
        source.startsWith('/@') ||
        source.startsWith('http://') ||
        source.startsWith('https://') ||
        source.startsWith('data:') ||
        source.startsWith('//')
      ) {
        return null
      }

      const { path: bareSource, query } = splitId(source)
      if (!isSupportedImage(bareSource)) return null

      // 显式豁免（来自 Markdown #no-watermark 或 frontmatter watermark: false）
      if (query && NOWM_RE.test(query)) {
        const cleanQuery = query
          .split('&')
          .filter((part) => part && !/^nowm(?:=|$)/.test(part))
          .join('&')
        const cleanSource = cleanQuery ? `${bareSource}?${cleanQuery}` : bareSource
        const resolved = await this.resolve(cleanSource, importer, { ...options, skipSelf: true })
        if (resolved && !seen.has(`optout:${resolved.id}`)) {
          seen.add(`optout:${resolved.id}`)
          stats.skippedOptOut++
        }
        return resolved
      }

      // 跳过带特殊 Vite query（如 ?raw / ?inline）的导入
      if (query && /(?:^|&)(?:raw|inline|worker|sharedworker)(?:=|&|$)/.test(query)) {
        return null
      }

      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true })
      if (!resolved || resolved.external) return null

      const { path: resolvedPath } = splitId(resolved.id)
      const normalized = resolve(resolvedPath).replace(/\\/g, '/')

      // 防止对已缓存的水印文件递归处理
      if (normalized.startsWith(cacheDirNorm + '/')) return null
      if (!isSupportedImage(resolvedPath)) return null
      if (!existsSync(resolvedPath)) return null
      if (shouldExcludePath(resolvedPath, docsDir, config)) return null

      try {
        const result = await processImage(resolvedPath, config)
        if (!seen.has(resolvedPath)) {
          seen.add(resolvedPath)
          if (result.status === 'watermarked') stats.watermarked++
          else if (result.status === 'cached') stats.cached++
          else if (result.reason === 'animated') stats.skippedAnimated++
          else stats.skippedSmall++
        }

        if (result.status === 'skipped') {
          return resolved
        }

        const outId = result.outputPath.replace(/\\/g, '/')
        return query ? `${outId}?${query}` : outId
      } catch (err) {
        stats.errors++
        console.warn(`[watermark] failed on ${resolvedPath}: ${err?.message || err}`)
        return resolved
      }
    },

    closeBundle() {
      // 仅在客户端打包结束时打印汇总（避免 SSR + Client 重复刷屏）
      if (isSsrBuild) return
      const total =
        stats.watermarked +
        stats.cached +
        stats.skippedSmall +
        stats.skippedAnimated +
        stats.skippedOptOut
      if (total === 0) return
      console.log(
        `[watermark] total=${total} generated=${stats.watermarked} cached=${stats.cached} ` +
          `skippedSmall=${stats.skippedSmall} optOut=${stats.skippedOptOut}` +
          (stats.skippedAnimated ? ` animated=${stats.skippedAnimated}` : '') +
          (stats.errors ? ` errors=${stats.errors}` : ''),
      )
    },
  }
}
