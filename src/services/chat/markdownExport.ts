import { getVisibleMessages } from './branches.js'
import type { TextCitation } from '../api/types.js'
import type { AssistantMessage, Session } from './types.js'

/**
 * 会话导出为 Markdown（纯函数，不碰 DOM）。
 *
 * - 只导出当前选中的分支：getVisibleMessages 沿 selectedChildId 走，切换版本后导出的是屏幕上看到的版本。
 * - 标题、消息正文原样输出，不转义 Markdown：代码围栏、正文里的标题、表格都保持可读；
 *   结构标题（`## User` / `## Assistant`）与正文之间始终有空行，正文里的标题只会成为更深层的标题。
 * - 结构标题固定用英文，导出的文件不依赖界面语言；附件名、引用标题保留原文。
 * - 思考内容放在 <details> 里，不打断正文；附件名以列表列出；正文引用汇总为链接。
 */

export const MARKDOWN_EXPORT_MIME = 'text/markdown;charset=utf-8'

/** JS → Android 桥的单次字符串上限；超过时明确报错，不截断 */
export const MARKDOWN_EXPORT_MAX_BYTES = 16 * 1024 * 1024

export type MarkdownExport = { content: string; fileName: string }
export type MarkdownExportOptions = { now?: Date; fallbackTitle?: string }

const pad = (value: number, length = 2) => String(value).padStart(length, '0')

/** 文件名里的本地时间戳：YYYYMMDD-HHmm */
export const fileStamp = (date: Date) =>
  `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`

/** 标题转文件名片段；空白/文件系统保留字符合并为 "-"，保留中文与字母数字 */
export const slugifyTitle = (title: string): string => {
  // 控制字符（含 NUL）先换成空格，再按文件系统保留字符处理；不用正则字面量，
  // 避免旧 WebView 因 \p{Cc} 之类的新语法整包解析失败。
  const cleaned = Array.from(title.normalize('NFKC'), (char) => {
    const code = char.codePointAt(0) ?? 0
    return code < 0x20 || code === 0x7f ? ' ' : char
  })
    .join('')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .toLowerCase()
  return Array.from(cleaned)
    .slice(0, 60)
    .join('')
    .replace(/[-.]+$/g, '')
}

/** 文件名：<标题片段或 chat>-YYYYMMDD-HHmm.md */
export const markdownExportFileName = (title: string, date: Date): string => {
  const base = slugifyTitle(title) || 'chat'
  return `${base}-${fileStamp(date)}.md`
}

/** 只去掉首尾的空行，正文内部（含行尾空格、代码围栏）保持原样 */
const stripOuterNewlines = (text: string) => text.replace(/^\n+/, '').replace(/\n+$/, '')

const inlineText = (text: string) => text.replace(/\s+/g, ' ').trim()

const formatBytes = (size: number) => {
  if (size < 1024) {
    return `${size} B`
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`
  }
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

/** 引用去重后按出现顺序输出为链接；标题里的方括号转义，URL 用尖括号包裹 */
const collectSources = (citations: TextCitation[]) => {
  const seen = new Set<string>()
  const sources: { url: string; title: string }[] = []
  for (const citation of citations) {
    if (!citation.url || seen.has(citation.url)) {
      continue
    }
    seen.add(citation.url)
    sources.push({ url: citation.url, title: inlineText(citation.title || citation.url) })
  }
  return sources
}

const serializeAssistant = (message: AssistantMessage): string => {
  const parts: string[] = []
  const citations: TextCitation[] = []
  let text = ''
  const flushText = () => {
    const body = stripOuterNewlines(text)
    if (body) {
      parts.push(body)
    }
    text = ''
  }
  for (const block of message.blocks) {
    if (block.type === 'thinking') {
      flushText()
      const thinking = stripOuterNewlines(block.thinking)
      if (thinking) {
        parts.push(`<details>\n<summary>Thinking</summary>\n\n${thinking}\n\n</details>`)
      }
    } else if (block.type === 'text') {
      // 同一段正文可能被服务端拆成多个块，直接拼接才能保持原文（包括代码围栏）。
      text += block.text
      if (block.citations) {
        citations.push(...block.citations)
      }
    }
  }
  flushText()

  const sources = collectSources(citations)
  if (sources.length > 0) {
    parts.push(
      [
        '### Sources',
        ...sources.map(
          (source, index) =>
            `${index + 1}. [${source.title.replace(/[[\]]/g, '\\$&')}](<${source.url}>)`
        ),
      ].join('\n')
    )
  }
  return parts.join('\n\n')
}

export const buildConversationMarkdown = (
  session: Session,
  options: MarkdownExportOptions = {}
): MarkdownExport => {
  const now = options.now ?? new Date()
  const title = inlineText(session.title) || options.fallbackTitle || 'Chat'
  const messages = getVisibleMessages(session)
  const models = [
    ...new Set(
      messages.flatMap((message) =>
        message.role === 'assistant' && message.model ? [message.model] : []
      )
    ),
  ]
  const metadata = [`- Exported: ${now.toISOString()}`, `- Messages: ${messages.length}`]
  if (models.length > 0) {
    metadata.push(`- Model: ${models.join(', ')}`)
  }
  const sections = [`# ${title}\n\n${metadata.join('\n')}`]
  for (const message of messages) {
    if (message.role === 'user') {
      const parts: string[] = []
      const content = stripOuterNewlines(message.content)
      if (content) {
        parts.push(content)
      }
      if (message.files.length > 0) {
        parts.push(
          [
            'Attachments:',
            ...message.files.map(
              (file) => `- ${inlineText(file.name)} (${formatBytes(file.size)})`
            ),
          ].join('\n')
        )
      }
      sections.push(parts.length > 0 ? `## User\n\n${parts.join('\n\n')}` : '## User')
    } else {
      const body = serializeAssistant(message)
      sections.push(body ? `## Assistant\n\n${body}` : '## Assistant')
    }
  }
  return {
    content: `${sections.join('\n\n')}\n`,
    fileName: markdownExportFileName(session.title, now),
  }
}
