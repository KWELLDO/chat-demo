/**
 * 问底导出：MD（DFS 层级标题 + 追问引用块 + 已移除清单）与 JSON（版本化信封）。
 * 标签走 translate() 跟随界面语言；下载沿用 ExportDialog 的 Blob/objectURL 惯例。
 */
import { translate, type TranslationKey } from '../../i18n/index.js'
import { formatDate } from '../../utils/format.js'
import { describeExplainError } from './describe.js'
import type { ExplainNode, ExplainStyle, ExplainTree } from './tree.js'

export type ExplainSourceMessage = { role: 'user' | 'assistant'; content: string }

export type ExplainExportFormat = 'md' | 'json'

const STYLE_KEYS: Record<ExplainStyle, TranslationKey> = {
  casual: 'explainStyleCasual',
  standard: 'explainStyleStandard',
  rigorous: 'explainStyleRigorous',
}

const pad = (value: number) => String(value).padStart(2, '0')

const formatStamp = (timestamp: number): string => {
  const date = new Date(timestamp)
  return `${formatDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const quote = (text: string): string =>
  text
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n')

export const renderExplainMarkdown = (
  tree: ExplainTree,
  message: ExplainSourceMessage
): string => {
  const lines: string[] = [
    `# ${translate('explainPanelTitle')}`,
    '',
    `**${translate('explainRootCrumb')}（${message.role}）**`,
    '',
    quote(message.content),
    '',
  ]
  const walk = (nodes: ExplainNode[], depth: number) => {
    for (const node of nodes) {
      const heading = '#'.repeat(Math.min(3 + depth, 6))
      lines.push(
        `${heading} L${depth} ${node.term}（${translate(STYLE_KEYS[node.style])} · ${formatStamp(node.createdAt)}）`,
        ''
      )
      if (node.context) {
        lines.push(quote(node.context), '')
      }
      if (node.text) {
        lines.push(node.text, '')
      }
      if (node.status === 'stopped') {
        lines.push(`_${translate('explainStopped')}_`, '')
      }
      if (node.status === 'error' && node.error) {
        lines.push(`_${describeExplainError(node.error)}_`, '')
      }
      for (const followup of node.followups) {
        lines.push(
          quote(`${translate('explainFollowupLabel')}：${followup.question}`),
          quote(`${translate('explainAnswerLabel')}：${followup.answer}`),
          ''
        )
      }
      walk(node.children, depth + 1)
    }
  }
  walk(tree.children, 1)
  if (tree.removed.length > 0) {
    lines.push(`## ${translate('explainRemoved')}`, '')
    for (const entry of tree.removed) {
      lines.push(`- ${entry.node.term}（${formatStamp(entry.removedAt)}）`)
    }
    lines.push('')
  }
  return lines.join('\n')
}

export const renderExplainJson = (tree: ExplainTree, message: ExplainSourceMessage): string =>
  JSON.stringify(
    {
      schema: 'wendi.chat-demo.v1',
      exportedAt: new Date().toISOString(),
      app: 'chat-demo',
      data: { tree, message },
    },
    null,
    2
  )

export const downloadExplainFile = (
  tree: ExplainTree,
  message: ExplainSourceMessage,
  format: ExplainExportFormat,
  title: string
) => {
  const content =
    format === 'md' ? renderExplainMarkdown(tree, message) : renderExplainJson(tree, message)
  const mime = format === 'md' ? 'text/markdown' : 'application/json'
  const blob = new Blob([content], { type: `${mime};charset=utf-8` })
  const name = `wendi-${title || 'chat'}-${formatDate(new Date())}.${format}`
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}