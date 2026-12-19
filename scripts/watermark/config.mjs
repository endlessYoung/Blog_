import { resolve } from 'node:path'

/**
 * 站点图片构建期水印配置。
 * 修改此文件后，构建缓存键会自动变化，无需手动清理 cache。
 */
export const WATERMARK_CONFIG = {
  /** 渲染算法版本号：调整绘制逻辑时递增以刷新缓存 */
  version: '2.1',

  /** 站点官方图标路径（与 EyLogo.vue 一致：浅底用 logo-light，深底用 logo-dark） */
  logoLightPath: resolve(process.cwd(), 'docs/public/logo-light.png'),
  logoDarkPath: resolve(process.cwd(), 'docs/public/logo-dark.png'),

  /** 水印主文案（纯 ASCII，使用内嵌 JetBrains Mono 转为矢量路径） */
  text: 'endlessyoung.top',

  /**
   * 布局模式：
   * - 'corner' : 仅右下角铭牌
   * - 'tile'   : 仅全图斜向暗纹
   * - 'both'   : 右下角铭牌 + 全图极淡斜向暗纹（防裁剪）
   */
  mode: 'both',

  /** 小图豁免阈值（px）：宽或高小于此值的图片跳过（如单行公式、命令行截条） */
  minWidth: 320,
  minHeight: 160,

  /** 相对于 docs/ 的排除目录 */
  excludeDirs: ['public', '.vitepress'],

  /** 额外排除规则（相对 docs/ 的 POSIX 路径，支持正则） */
  excludePatterns: [],

  /** 右下角主标识样式 */
  corner: {
    /** 字号占图片短边的比例 */
    fontSizeRatio: 0.024,
    minFontSize: 11,
    maxFontSize: 26,
    /** 角标总宽度不超过图片宽度的比例（窄长图防溢出） */
    maxWidthRatio: 0.42,
    /** 亮底 / 暗底不透明度 */
    opacityLightBg: 0.52,
    opacityDarkBg: 0.56,
  },

  /** 全图斜向极淡暗纹样式（防裁剪兜底） */
  tile: {
    angle: -28,
    fontSizeRatio: 0.02,
    minFontSize: 11,
    maxFontSize: 22,
    /** 亮底 / 暗底极低不透明度，保证正文读图无干扰 */
    opacityLightBg: 0.045,
    opacityDarkBg: 0.055,
    /** 网格步长下限比例（足够稀疏，避免糊掉架构图文字） */
    stepXRatio: 0.44,
    stepYRatio: 0.36,
  },

  /** 明暗自适应颜色（与 Manual 主题墨色一致） */
  colors: {
    lightBg: {
      ink: '#18191c',
      halo: '#ffffff',
      haloOpacity: 0.42,
    },
    darkBg: {
      ink: '#f2f2ee',
      halo: '#0a0b0e',
      haloOpacity: 0.48,
    },
  },

  /** ITU-R BT.709 相对亮度判定阈值（0-255，>= 阈值视为亮底） */
  lumaThreshold: 140,

  /** 位图重编码参数（兼顾清晰度与产物体积） */
  encode: {
    jpegQuality: 90,
    webpQuality: 88,
    pngCompressionLevel: 9,
  },

  /** 缓存目录（已被 .gitignore 忽略） */
  cacheDir: resolve(process.cwd(), 'docs/.vitepress/cache/watermark'),
}
