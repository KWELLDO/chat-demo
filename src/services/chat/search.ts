import type { Session } from './types.js'

/**
 * 全局搜索：在会话标题与消息正文里找关键词。
 *
 * 纯函数，只吃内存里的会话；调用方负责把 IndexedDB 里的会话读出来。
 * 时间倒序排列，同一会话的命中保持「标题 → 消息出现顺序」，方便从上往下看。
 */

export type SearchHit = {
  sessionId: string
  sessionTitle: string
  updatedAt: number
  /** 命中的消息 id；标题命中时为 null */
  messageId: string | null
  role: 'title' | 'user' | 'assistant'
  /** 命中片段，已把换行压成空格 */
  snippet: string
  /** snippet 里第一个命中的起点与长度 */
  matchStart: number
  matchLength: number
}

/** 片段在命中词前后各取多少字 */
const BEFORE = 24
const AFTER = 60
/** 单个会话最多返回几条消息命中，避免一场长对话刷屏 */
const PER_SESSION = 3
const MAX_HITS = 60

const collapse = (text: string) => text.replace(/\s+/g, ' ').trim()

type Candidate = { messageId: string; role: 'user' | 'assistant'; text: string }

/** 参与搜索的正文：用户输入 + 助手正文（跳过思考过程与模板提示） */
const candidatesOf = (session: Session): Candidate[] =>
  session.messages.flatMap((message): Candidate[] => {
    if (message.role === 'user') {
      return message.content.trim()
        ? [{ messageId: message.id, role: 'user' as const, text: message.content }]
        : []
    }
    const text = message.blocks
      .filter(
        (block): block is Extract<typeof block, { type: 'text' }> =>
          block.type === 'text' && !block.isTemplate
      )
      .map((block) => block.text)
      .join('\n')
    return text.trim() ? [{ messageId: message.id, role: 'assistant' as const, text }] : []
  })

const sliceAround = (text: string, index: number, length: number) => {
  const start = Math.max(0, index - BEFORE)
  const end = Math.min(text.length, index + length + AFTER)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < text.length ? '…' : ''
  return {
    snippet: prefix + text.slice(start, end) + suffix,
    matchStart: prefix.length + index - start,
    matchLength: length,
  }
}

export const searchSessions = (sessions: Session[], rawQuery: string): SearchHit[] => {
  const needle = collapse(rawQuery).toLowerCase()
  if (!needle) {
    return []
  }
  const hits: SearchHit[] = []
  for (const session of sessions) {
    const title = collapse(session.title)
    const titleIndex = title.toLowerCase().indexOf(needle)
    if (titleIndex >= 0) {
      const { snippet, matchStart, matchLength } = sliceAround(title, titleIndex, needle.length)
      hits.push({
        sessionId: session.id,
        sessionTitle: session.title,
        updatedAt: session.updatedAt,
        messageId: null,
        role: 'title',
        snippet,
        matchStart,
        matchLength,
      })
    }
    let inSession = titleIndex >= 0 ? 1 : 0
    for (const candidate of candidatesOf(session)) {
      if (inSession >= PER_SESSION) {
        break
      }
      const text = collapse(candidate.text)
      const index = text.toLowerCase().indexOf(needle)
      if (index < 0) {
        continue
      }
      const { snippet, matchStart, matchLength } = sliceAround(text, index, needle.length)
      hits.push({
        sessionId: session.id,
        sessionTitle: session.title,
        updatedAt: session.updatedAt,
        messageId: candidate.messageId,
        role: candidate.role,
        snippet,
        matchStart,
        matchLength,
      })
      inSession += 1
    }
    if (hits.length >= MAX_HITS) {
      break
    }
  }
  // 稳定排序：同一会话的命中保持原顺序
  return hits.sort((a, b) => b.updatedAt - a.updatedAt)
}

/** 把片段按关键词切成「普通 / 命中」交替的数组，供渲染时加高亮 */
export const splitHighlight = (snippet: string, rawQuery: string): { text: string; hit: boolean }[] => {
  const needle = collapse(rawQuery)
  if (!needle) {
    return [{ text: snippet, hit: false }]
  }
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return snippet
    .split(new RegExp(`(${escaped})`, 'gi'))
    .filter((part) => part !== '')
    .map((part, index) => ({ text: part, hit: index % 2 === 1 }))
}
