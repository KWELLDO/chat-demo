import { createId } from '../../utils/id.js'

/** 记忆独立于聊天记录和备份。开关与内容一次落盘，不从会话自动提取。 */
export const MEMORY_KEY = 'chat-demo:long-term-memory:v1'
export const MEMORY_LIMIT = 50
export const TEXT_LIMIT = 300
export const PIN_LIMIT = 3

export type MemoryItem = { id: string; text: string; pinned: boolean }
export type MemoryState = {
  enabled: boolean
  /** 最近保存的在前，同一优先级下按此顺序召回。 */
  items: MemoryItem[]
  error?: 'memoryUnavailable' | 'memoryInvalid'
}

export type MemoryError =
  | NonNullable<MemoryState['error']>
  | 'memoryWriteFailed'
  | 'memoryChanged'
  | 'memoryEmpty'
  | 'memoryTooLong'
  | 'memoryDuplicate'
  | 'memoryFull'
  | 'memoryPinFull'

/** 按 Unicode 码点计数，不把一个辅助平面字符算成两个。 */
export const memoryLength = (text: string) => Array.from(text.trim()).length

const comparisonKey = (text: string) =>
  text.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase()

const isMemoryItem = (value: unknown): value is MemoryItem => {
  if (!value || typeof value !== 'object') {
    return false
  }
  const { id, text, pinned } = value as Record<string, unknown>
  return (
    typeof id === 'string' &&
    id.length > 0 &&
    typeof text === 'string' &&
    text !== '' &&
    text === text.trim() &&
    memoryLength(text) <= TEXT_LIMIT &&
    typeof pinned === 'boolean'
  )
}

/** 发送前和修改前都读本机最新值；存储受限或数据异常时，不发送、不覆盖。 */
export const readMemory = (): MemoryState => {
  let raw: string | null
  try {
    raw = localStorage.getItem(MEMORY_KEY)
  } catch {
    return { enabled: false, items: [], error: 'memoryUnavailable' }
  }
  if (raw === null) {
    return { enabled: false, items: [] }
  }
  try {
    const { enabled, items } = JSON.parse(raw) as Record<string, unknown>
    if (
      typeof enabled === 'boolean' &&
      Array.isArray(items) &&
      items.length <= MEMORY_LIMIT &&
      items.every(isMemoryItem) &&
      new Set(items.map((item) => item.id)).size === items.length &&
      items.filter((item) => item.pinned).length <= PIN_LIMIT
    ) {
      return { enabled, items }
    }
  } catch {
    // 保留原数据，只有用户确认清空后才重置。
  }
  return { enabled: false, items: [], error: 'memoryInvalid' }
}

const write = (enabled: boolean, items: MemoryItem[]): MemoryError | null => {
  try {
    localStorage.setItem(MEMORY_KEY, JSON.stringify({ enabled, items }))
    return null
  } catch {
    return 'memoryWriteFailed'
  }
}

export const setMemoryEnabled = (enabled: boolean): MemoryError | null => {
  const state = readMemory()
  return state.error ?? write(enabled, state.items)
}

/** 不让过期的编辑窗口恢复已删除的记忆，或覆盖其他标签页的改动。 */
const unchanged = (items: MemoryItem[], original: MemoryItem) =>
  items.some(
    ({ id, text, pinned }) =>
      id === original.id && text === original.text && pinned === original.pinned
  )

export const saveMemory = (
  draft: string,
  pinned: boolean,
  original?: MemoryItem
): MemoryError | null => {
  const text = draft.trim()
  if (!text) {
    return 'memoryEmpty'
  }
  if (memoryLength(text) > TEXT_LIMIT) {
    return 'memoryTooLong'
  }
  const { enabled, items, error } = readMemory()
  if (error) {
    return error
  }
  if (original && !unchanged(items, original)) {
    return 'memoryChanged'
  }
  const rest = items.filter((item) => item.id !== original?.id)
  const key = comparisonKey(text)
  if (rest.some((item) => comparisonKey(item.text) === key)) {
    return 'memoryDuplicate'
  }
  if (rest.length >= MEMORY_LIMIT) {
    return 'memoryFull'
  }
  if (pinned && rest.filter((item) => item.pinned).length >= PIN_LIMIT) {
    return 'memoryPinFull'
  }
  return write(enabled, [{ id: original?.id ?? createId(), text, pinned }, ...rest])
}

export const deleteMemory = (original: MemoryItem): MemoryError | null => {
  const { enabled, items, error } = readMemory()
  if (error) {
    return error
  }
  if (!unchanged(items, original)) {
    return 'memoryChanged'
  }
  return write(
    enabled,
    items.filter((item) => item.id !== original.id)
  )
}

/** 清空不改变开关；损坏的记录经明确确认后可重置为默认关闭。 */
export const clearMemories = (): MemoryError | null => {
  const { enabled, error } = readMemory()
  return error === 'memoryUnavailable' ? error : write(enabled, [])
}
