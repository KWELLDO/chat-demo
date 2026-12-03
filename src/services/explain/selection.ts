/**
 * 划选 → 解释目标：DOM Range 直接定位词与所在句（修复 wendi 用 indexOf
 * 导致重复词取错句的 bug）。scope 由 data-explain-scope 标记：
 * 聊天消息、面板根层、解释正文、追问答案、下一层预览。
 */

export type ExplainTarget =
  | { kind: 'message'; sessionId: string; messageId: string }
  | { kind: 'node'; messageId: string; nodeId: string }
  | { kind: 'preview'; messageId: string; childId: string }

export const resolveScope = (
  node: Node
): { el: HTMLElement; target: ExplainTarget } | null => {
  const element = node instanceof Element ? node : node.parentElement
  const el = element?.closest<HTMLElement>('[data-explain-scope]')
  if (!el) {
    return null
  }
  const messageId = el.dataset.explainMessage
  if (!messageId) {
    return null
  }
  const nodeId = el.dataset.explainNode
  if (nodeId) {
    return { el, target: { kind: 'node', messageId, nodeId } }
  }
  const previewId = el.dataset.explainPreview
  if (previewId) {
    return { el, target: { kind: 'preview', messageId, childId: previewId } }
  }
  const sessionId = el.dataset.explainSession
  if (sessionId) {
    return { el, target: { kind: 'message', sessionId, messageId } }
  }
  return null
}

const BLOCK_TAGS = new Set([
  'P', 'DIV', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'BLOCKQUOTE', 'PRE', 'TABLE', 'TR', 'TD', 'TH', 'SECTION', 'ARTICLE',
])

/**
 * scope 的平文本 + 每个节点的起止偏移：<br> 与块级边界插 '\n'（不重复）。
 * Range 偏移经 offsetOf 换算成平文本位置，重复词也能取对所在句。
 */
export const buildScopeText = (scope: HTMLElement) => {
  let text = ''
  const starts = new Map<Node, number>()
  const ends = new Map<Node, number>()
  const appendBreak = () => {
    if (text && !text.endsWith('\n')) {
      text += '\n'
    }
  }
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      starts.set(node, text.length)
      text += node.nodeValue ?? ''
      ends.set(node, text.length)
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return
    }
    const el = node as HTMLElement
    if (el.tagName === 'BR') {
      text += '\n'
      return
    }
    const isBlock = BLOCK_TAGS.has(el.tagName)
    if (isBlock) {
      appendBreak()
    }
    starts.set(node, text.length)
    for (const child of el.childNodes) {
      walk(child)
    }
    ends.set(node, text.length)
    if (isBlock) {
      appendBreak()
    }
  }
  walk(scope)
  const offsetOf = (container: Node, offset: number): number | null => {
    const start = starts.get(container)
    if (container.nodeType === Node.TEXT_NODE) {
      return start === undefined ? null : start + offset
    }
    if (start === undefined) {
      return null
    }
    if (offset <= 0) {
      return start
    }
    const children = container.childNodes
    if (offset >= children.length) {
      return ends.get(container) ?? start
    }
    return starts.get(children[offset]) ?? start
  }
  return { text, offsetOf }
}

const DELIMITERS = '。！？!?；;\n'

/** 划选所在句：向两侧扫到最近断句符；超 600 字符取选区 ±300 窗口 */
export const extractSentence = (text: string, start: number, end: number): string => {
  let a = start
  while (a > 0 && !DELIMITERS.includes(text[a - 1])) {
    a--
  }
  let b = end
  while (b < text.length && !DELIMITERS.includes(text[b])) {
    b++
  }
  if (b < text.length) {
    b++
  }
  const sentence = text.slice(a, b).trim()
  return sentence.length > 600
    ? text.slice(Math.max(a, start - 300), Math.min(b, end + 300)).trim()
    : sentence
}

const inFormula = (node: Node): boolean => {
  const el = node instanceof Element ? node : node.parentElement
  return Boolean(el?.closest('.katex, svg'))
}

/** 读取当前划选；守卫：非折叠、≤80 字符、同一 scope、非公式、矩形非零 */
export const readSelection = (): {
  term: string
  context: string
  target: ExplainTarget
  range: Range
} | null => {
  const selection = document.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    return null
  }
  const range = selection.getRangeAt(0)
  const term = selection.toString().trim()
  if (!term || term.length > 80) {
    return null
  }
  const startScope = resolveScope(range.startContainer)
  const endScope = resolveScope(range.endContainer)
  if (!startScope || !endScope || startScope.el !== endScope.el) {
    return null
  }
  if (inFormula(range.startContainer) || inFormula(range.endContainer)) {
    return null
  }
  const rect = range.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) {
    return null
  }
  const { text, offsetOf } = buildScopeText(startScope.el)
  const start = offsetOf(range.startContainer, range.startOffset)
  const end = offsetOf(range.endContainer, range.endOffset)
  if (start === null || end === null || end <= start) {
    return null
  }
  return {
    term,
    context: extractSentence(text, start, end),
    target: startScope.target,
    range: range.cloneRange(),
  }
}