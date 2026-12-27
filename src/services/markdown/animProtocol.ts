/**
 * ```anim 动画卡片协议：纯 SVG + CSS keyframes，无脚本。
 * 非法输入返回 null，由调用方回退为代码块（与 card 协议一致）。
 * 动画时长约定：CSS 里用 var(--anim-duration) 作为 animation 时长，
 * 播放器把协议的 duration 写入该变量；暂停用 animation-play-state 控制。
 */
export interface AnimData {
  title: string
  subtitle?: string
  width: number
  height: number
  duration: number
  loop: boolean
  svg: string
}

const SVG_MAX_LENGTH = 40000
const DEFAULT_WIDTH = 640
const DEFAULT_HEIGHT = 360
const DEFAULT_DURATION = 4

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const parseRequiredText = (value: unknown, maxLength: number): string | null => {
  if (typeof value !== 'string') {
    return null
  }
  const text = value.trim()
  return text.length > 0 && text.length <= maxLength ? text : null
}

const parseOptionalText = (value: unknown, maxLength: number): string | null | undefined => {
  if (value === undefined) {
    return undefined
  }
  return typeof value === 'string' && value.length <= maxLength ? value : null
}

/** 数值缺省时用默认值，类型或范围非法时返回 null */
const parseOptionalNumber = (
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number | null => {
  if (value === undefined) {
    return fallback
  }
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    ? value
    : null
}

/**
 * 安全约束：只允许 SVG 图形与内联 CSS 动画。
 * 脚本、事件属性、外链引用、SMIL、foreignObject 等一律拒绝整卡（不做静默剥离，
 * 避免剥离后残留的样式/动画引用指向不存在的元素产生错乱画面）。
 */
const FORBIDDEN_SVG_PATTERN =
  /<\s*(script|foreignobject|iframe|embed|object|image|use|animate|animatetransform|animatemotion|set)\b|\son[a-z]+\s*=|(?:href|src)\s*=|javascript:|@import|expression\s*\(|behavior\s*:|-moz-binding/i

const extractSvg = (raw: string): string | null => {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > SVG_MAX_LENGTH || FORBIDDEN_SVG_PATTERN.test(trimmed)) {
    return null
  }
  const match = /^<svg\b[\s\S]*<\/svg\s*>$/i.exec(trimmed)
  if (!match) {
    return null
  }
  let svg = match[0]
  // 只允许单一根元素（嵌套 <svg> 一并拒绝）：多于一个闭合标签说明有多余内容
  if ((svg.match(/<\/svg\s*>/gi) ?? []).length !== 1) {
    return null
  }
  const openTag = /^<svg\b[^>]*>/i.exec(svg)?.[0] ?? ''
  if (typeof DOMParser === 'function') {
    // 根元素必须能作为 XML 解析（属性引号、标签闭合等），浏览器里才不会静默吞掉半张图
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
    if (
      doc.querySelector('parsererror') !== null ||
      doc.documentElement.localName.toLowerCase() !== 'svg'
    ) {
      return null
    }
  }
  // viewBox 决定等比缩放，缺失时按声明尺寸补一个，避免内容被拉伸裁切
  if (!/\bviewBox\s*=/i.test(openTag)) {
    const width = Number(/\bwidth\s*=\s*["']([\d.]+)/i.exec(openTag)?.[1]) || DEFAULT_WIDTH
    const height = Number(/\bheight\s*=\s*["']([\d.]+)/i.exec(openTag)?.[1]) || DEFAULT_HEIGHT
    svg = svg.replace(/^<svg\b/i, `<svg viewBox="0 0 ${width} ${height}"`)
  }
  return svg
}

/** 解析动画协议；任何非法输入都返回 null，由调用方回退为代码块 */
export const parseAnim = (raw: string): AnimData | null => {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) {
      return null
    }
    const title = parseRequiredText(parsed.title, 120)
    const subtitle = parseOptionalText(parsed.subtitle, 200)
    if (title === null || subtitle === null) {
      return null
    }
    if (parsed.loop !== undefined && typeof parsed.loop !== 'boolean') {
      return null
    }
    const width = parseOptionalNumber(parsed.width, 160, 1600, DEFAULT_WIDTH)
    const height = parseOptionalNumber(parsed.height, 120, 1200, DEFAULT_HEIGHT)
    const duration = parseOptionalNumber(parsed.duration, 0.2, 60, DEFAULT_DURATION)
    if (width === null || height === null || duration === null) {
      return null
    }
    const svg = extractSvg(typeof parsed.svg === 'string' ? parsed.svg : '')
    if (svg === null) {
      return null
    }
    return {
      title,
      ...(subtitle === undefined ? {} : { subtitle }),
      width,
      height,
      duration,
      loop: parsed.loop ?? true,
      svg,
    }
  } catch {
    return null
  }
}
