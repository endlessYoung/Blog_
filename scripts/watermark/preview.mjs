/**
 * 本地快速抽样预览脚本：挑出 6 种典型图（手绘白板 JPG、黑底终端 PNG、白底框图 PNG、
 * inkflow SVG、Glide 竖长 SVG、超小公式 PNG）执行水印合成并输出到 .vitepress/cache/watermark-preview/
 * 供人工视觉验收，无需触发 500+ 页全量构建。
 */
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import sharp from 'sharp'
import { WATERMARK_CONFIG } from './config.mjs'
import { processImage } from './process-image.mjs'

const SAMPLES = [
  { label: '01-whiteboard-jpg', file: 'docs/Ai/assets/kv-cache-paged-attention/paged-attention-block-table.jpg' },
  { label: '02-dark-console-png', file: 'docs/Ai/image-1.png' },
  { label: '03-light-diagram-png', file: 'docs/Android/image-18.png' },
  { label: '04-inkflow-svg', file: 'docs/Agent/assets/coding-agent-localization/code-retrieval-funnel.svg' },
  { label: '05-tall-glide-svg', file: 'docs/Android/Glide缓存检索决策流程图.svg' },
  { label: '06-tiny-formula-png', file: 'docs/Ai/image-11.png' },
]

const outDir = resolve(process.cwd(), 'docs/.vitepress/cache/watermark-preview')
mkdirSync(outDir, { recursive: true })

for (const sample of SAMPLES) {
  const abs = resolve(process.cwd(), sample.file)
  const res = await processImage(abs, WATERMARK_CONFIG)
  console.log(`${sample.label}: status=${res.status}${res.reason ? ` (${res.reason})` : ''} -> ${basename(res.outputPath)}`)

  const outFile = join(outDir, `${sample.label}-${basename(abs)}`)
  copyFileSync(res.outputPath, outFile)

  // 对 SVG 同时栅格化一份 PNG 方便快速检查渲染效果
  if (abs.endsWith('.svg') && res.status !== 'skipped') {
    const svgBuf = readFileSync(res.outputPath)
    await sharp(svgBuf, { density: 144 }).png().toFile(`${outFile}.png`)
  }
}

console.log(`Preview outputs written to: ${outDir}`)
