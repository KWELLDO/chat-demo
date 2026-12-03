import { formatDate } from '../../utils/format.js'
import { getVisibleMessages } from './branches.js'
import type { AssistantMessage, Session, UserMessage } from './types.js'

export type ExportFormat = 'zip' | 'md' | 'json' | 'html'

const formatTime = (ts: number) => {
  const d = new Date(ts)
  return `${formatDate(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 提取助手回复的正文（跳过思考块和工具块） */
const assistantText = (msg: AssistantMessage): string =>
  msg.blocks
    .filter((b): b is Extract<typeof b, { type: 'text' }> => b.type === 'text' && !b.isTemplate)
    .map((b) => b.text)
    .join('\n\n')

const assistantThinking = (msg: AssistantMessage): string =>
  msg.blocks
    .filter((b): b is Extract<typeof b, { type: 'thinking' }> => b.type === 'thinking')
    .map((b) => b.thinking)
    .join('\n\n')

// ---------- Markdown ----------

const sessionToMd = (session: Session): string => {
  const lines: string[] = [`# ${session.title || '未命名对话'}`, '', `*${formatTime(session.updatedAt)}*`, '']
  for (const msg of getVisibleMessages(session)) {
    if (msg.role === 'user') {
      const user = msg as UserMessage
      lines.push('**user:**', '', user.content || '*(空)*')
      if (user.files.length > 0) {
        lines.push('', `[附件: ${user.files.map((f) => f.name).join(', ')}]`)
      }
      lines.push('')
    } else {
      const assistant = msg as AssistantMessage
      const thinking = assistantThinking(assistant)
      if (thinking) {
        lines.push('<details><summary>思考过程</summary>', '', thinking, '', '</details>', '')
      }
      const text = assistantText(assistant)
      lines.push('**assistant:**', '', text || '*(无内容)*', '')
    }
  }
  return lines.join('\n')
}

export const renderMarkdown = (sessions: Session[]): string =>
  sessions.map(sessionToMd).join('\n---\n\n')

// ---------- JSON ----------

type JsonMessage = {
  role: 'user' | 'assistant'
  content: string
  thinking?: string
  files?: string[]
  model?: string | null
  createdAt: string
}

type JsonSession = {
  title: string
  createdAt: string
  updatedAt: string
  messages: JsonMessage[]
}

export const renderJson = (sessions: Session[]): string => {
  const data: JsonSession[] = sessions.map((session) => ({
    title: session.title || '未命名对话',
    createdAt: new Date(session.createdAt).toISOString(),
    updatedAt: new Date(session.updatedAt).toISOString(),
    messages: getVisibleMessages(session).map((msg): JsonMessage => {
      if (msg.role === 'user') {
        const user = msg as UserMessage
        return {
          role: 'user',
          content: user.content,
          ...(user.files.length > 0 ? { files: user.files.map((f) => f.name) } : {}),
          createdAt: new Date(user.createdAt).toISOString(),
        }
      }
      const assistant = msg as AssistantMessage
      const thinking = assistantThinking(assistant)
      return {
        role: 'assistant',
        content: assistantText(assistant),
        ...(thinking ? { thinking } : {}),
        model: assistant.model,
        createdAt: new Date(assistant.createdAt).toISOString(),
      }
    }),
  }))
  return JSON.stringify(data, null, 2)
}

// ---------- HTML ----------

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const sessionToHtml = (session: Session): string => {
  const parts: string[] = [
    `<section class="session"><h2>${escapeHtml(session.title || '未命名对话')}</h2>`,
    `<p class="meta">${formatTime(session.updatedAt)}</p>`,
  ]
  for (const msg of getVisibleMessages(session)) {
    if (msg.role === 'user') {
      const user = msg as UserMessage
      parts.push(`<div class="msg user"><div class="role">user:</div><div class="body">${escapeHtml(user.content).replace(/\n/g, '<br>')}</div>`)
      if (user.files.length > 0) {
        parts.push(`<div class="files">[附件: ${user.files.map((f) => escapeHtml(f.name)).join(', ')}]</div>`)
      }
      parts.push('</div>')
    } else {
      const assistant = msg as AssistantMessage
      const thinking = assistantThinking(assistant)
      parts.push('<div class="msg assistant"><div class="role">assistant:</div>')
      if (thinking) {
        parts.push(`<details><summary>思考过程</summary><pre>${escapeHtml(thinking)}</pre></details>`)
      }
      parts.push(`<div class="body">${escapeHtml(assistantText(assistant)).replace(/\n/g, '<br>')}</div></div>`)
    }
  }
  parts.push('</section>')
  return parts.join('\n')
}

export const renderHtml = (sessions: Session[]): string => `<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>对话导出</title>
<style>
:root{--bg:#fff;--fg:#1a1a1a;--muted:#666;--border:#e5e5e5;--user-bg:#f0f4ff;--asst-bg:#f9f9f9}
@media(prefers-color-scheme:dark){:root{--bg:#1a1a1a;--fg:#e5e5e5;--muted:#999;--border:#333;--user-bg:#1e2a3a;--asst-bg:#222}}
*{box-sizing:border-box;margin:0}
body{font-family:system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--fg);line-height:1.6;padding:2rem 1rem;max-width:800px;margin:0 auto}
h1{font-size:1.4rem;margin-bottom:1.5rem}
.session{margin-bottom:2.5rem;border-bottom:1px solid var(--border);padding-bottom:1.5rem}
.session:last-child{border-bottom:none}
h2{font-size:1.1rem;margin-bottom:.25rem}
.meta{font-size:.8rem;color:var(--muted);margin-bottom:1rem}
.msg{margin-bottom:1rem;padding:.75rem 1rem;border-radius:8px}
.msg.user{background:var(--user-bg)}
.msg.assistant{background:var(--asst-bg)}
.role{font-size:.75rem;font-weight:600;color:var(--muted);margin-bottom:.4rem;text-transform:uppercase;letter-spacing:.05em}
.body{white-space:pre-wrap;word-break:break-word}
.files{font-size:.8rem;color:var(--muted);margin-top:.4rem}
details{margin-bottom:.5rem}
summary{cursor:pointer;font-size:.85rem;color:var(--muted)}
pre{white-space:pre-wrap;word-break:break-word;font-size:.85rem;padding:.5rem;background:var(--bg);border-radius:4px;margin-top:.4rem}
</style>
</head>
<body>
<h1>对话导出 <small style="font-size:.8rem;color:var(--muted)">${formatDate(new Date())}</small></h1>
${sessions.map(sessionToHtml).join('\n')}
</body>
</html>`