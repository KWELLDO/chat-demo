/** 版式：panel 默认网格 / stats 大数字指标 / rows 左名右值清单 / hero 渐变头图 */
export type CardVariant = 'panel' | 'stats' | 'rows' | 'hero'

export interface CardData {
  variant?: CardVariant
  title: string
  subtitle?: string
  icon?: string
  badge?: {
    text: string
    tone: 'info' | 'success' | 'warning' | 'error'
  }
  fields?: {
    label: string
    value: string
  }[]
  footer?: string
}

type BadgeTone = NonNullable<CardData['badge']>['tone']

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isBadgeTone = (value: unknown): value is BadgeTone =>
  value === 'info' || value === 'success' || value === 'warning' || value === 'error'

const isCardVariant = (value: unknown): value is CardVariant =>
  value === 'panel' || value === 'stats' || value === 'rows' || value === 'hero'

/** 校验必填短文本，返回去掉首尾空白后的值 */
const parseRequiredText = (value: unknown, maxLength: number): string | null => {
  if (typeof value !== 'string') {
    return null
  }
  const text = value.trim()
  return text.length > 0 && text.length <= maxLength ? text : null
}

/** 可选文本缺失时为 undefined，类型或长度非法时为 null */
const parseOptionalText = (value: unknown, maxLength: number): string | null | undefined => {
  if (value === undefined) {
    return undefined
  }
  return typeof value === 'string' && value.length <= maxLength ? value : null
}

/** 解析卡片协议；任何非法输入都返回 null，由调用方回退为代码块 */
export const parseCard = (raw: string): CardData | null => {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) {
      return null
    }

    const title = parseRequiredText(parsed.title, 120)
    const subtitle = parseOptionalText(parsed.subtitle, 200)
    const icon = parseOptionalText(parsed.icon, 8)
    const footer = parseOptionalText(parsed.footer, 200)
    if (title === null || subtitle === null || icon === null || footer === null) {
      return null
    }

    let badge: CardData['badge']
    if (parsed.badge !== undefined) {
      if (!isRecord(parsed.badge)) {
        return null
      }
      const text = parseRequiredText(parsed.badge.text, 24)
      const tone = parsed.badge.tone === undefined ? 'info' : parsed.badge.tone
      if (text === null || !isBadgeTone(tone)) {
        return null
      }
      badge = { text, tone }
    }

    let fields: CardData['fields']
    if (parsed.fields !== undefined) {
      if (!Array.isArray(parsed.fields) || parsed.fields.length > 8) {
        return null
      }
      const parsedFields: NonNullable<CardData['fields']> = []
      for (const field of parsed.fields) {
        if (!isRecord(field)) {
          return null
        }
        const label = parseRequiredText(field.label, 40)
        if (label === null || typeof field.value !== 'string' || field.value.length > 200) {
          return null
        }
        parsedFields.push({ label, value: field.value })
      }
      fields = parsedFields
    }

    // 版式非法时回退默认版式，而非让整张卡降级为代码块
    const variant: CardVariant = isCardVariant(parsed.variant) ? parsed.variant : 'panel'

    return {
      title,
      variant,
      ...(subtitle === undefined ? {} : { subtitle }),
      ...(icon === undefined ? {} : { icon }),
      ...(badge === undefined ? {} : { badge }),
      ...(fields === undefined ? {} : { fields }),
      ...(footer === undefined ? {} : { footer }),
    }
  } catch {
    return null
  }
}
