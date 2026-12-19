export type InkflowTheme = 'paper' | 'night'

export interface InkflowSpec {
  /** 唯一标识，用于 <InkflowDiagram id="..." /> 与导出文件名 */
  id: string
  /** 图编号，如 "Fig. 01" */
  fig: string
  /** 图表中文主标题 */
  title: string
  /** 右侧元信息，如 "LR · 盲扫膨胀 VS 渐进收敛" */
  meta: string
  /** SVG viewBox 宽度 */
  width: number
  /** SVG viewBox 高度 */
  height: number
  /** 无障碍描述（写入 <title> 与 aria-label） */
  ariaLabel: string
  /** SVG 内部元素（cluster / edge / capgroup / node），使用 #ar-ink 与 #ar-clay marker */
  body: string
}
