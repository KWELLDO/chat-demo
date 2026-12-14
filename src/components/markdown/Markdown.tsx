import clsx from 'clsx'
import { memo, useMemo } from 'react'
import type { Source } from '../../services/chat/view.js'
import { toMdAst } from '../../services/markdown/parse.js'
import { useScrollToBottom } from '../messages/scrollContext.js'
import { MarkdownAstRenderer } from './MarkdownAstRenderer.js'
import './markdown.css'
import './markdown.ob.css'
import './highlight.css'
import './highlight.ob.css'

/**
 * 渲染链路：流式中显示纯文本预览，流结束后一次性解析 AST 再渲染。
 *
 * 流式正文每帧都在增长，整段重新解析是 O(n²)（每条回复会解析很多次），
 * 单次解析在手机上能占满 50–90 ms 主线程；预览只是文本节点更新，代价与解析无关，
 * 所以流式期间不做 Markdown 解析，结束后再渲染完整格式。
 */
export const Markdown = memo(function Markdown({
  content,
  loading,
  cacheKey,
  className,
  disableLink,
  sources,
}: {
  content: string
  loading: boolean
  cacheKey: string
  className?: string
  disableLink: boolean
  sources?: Source[]
}) {
  const scrollToBottom = useScrollToBottom()
  const ast = useMemo(
    () => (!loading && content ? toMdAst(content, { sources, disableLink }) : null),
    [content, loading, sources, disableLink]
  )
  if (loading) {
    return (
      <div className={clsx('ds-markdown', 'ds-markdown-streaming', className)}>{content}</div>
    )
  }
  return ast ? (
    <MarkdownAstRenderer
      key={cacheKey}
      className={className}
      ast={ast}
      loading={loading}
      onUpdate={scrollToBottom}
    />
  ) : null
})
