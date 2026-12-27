import clsx from 'clsx'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { Source } from '../../services/chat/view.js'
import { toMdAst } from '../../services/markdown/parse.js'
import { completedPrefixEnd } from '../../services/markdown/streamPrefix.js'
import { useScrollToBottom } from '../messages/scrollContext.js'
import { MarkdownAstRenderer } from './MarkdownAstRenderer.js'
import './markdown.css'
import './markdown.ob.css'
import './highlight.css'
import './highlight.ob.css'

/**
 * 渲染链路：流式中按固定间隔解析已完成的块并渲染 Markdown，尾部未完成的块
 * （未闭合围栏、半行表格等）仍以纯文本预览；流结束后立即做一次完整解析。
 *
 * 整段每帧重新解析是 O(n²)，单次解析在手机上能占满 50–90 ms 主线程，
 * 因此流式期间不做逐帧解析，而是节流到固定间隔；块级 AST 渲染按块 memo，
 * 已完成块的节点引用不变时不会重渲染，代价集中在尾部增量。
 */
const STREAM_PARSE_INTERVAL = 300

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
  const [streamSnapshot, setStreamSnapshot] = useState('')
  const lastParseRef = useRef(0)
  useEffect(() => {
    if (!loading) {
      return
    }
    const now = Date.now()
    const delay = Math.max(0, STREAM_PARSE_INTERVAL - (now - lastParseRef.current))
    const timer = setTimeout(() => {
      lastParseRef.current = Date.now()
      setStreamSnapshot(content)
    }, delay)
    return () => clearTimeout(timer)
  }, [content, loading])
  const parsed = loading ? streamSnapshot : content
  const stableEnd = useMemo(() => completedPrefixEnd(parsed), [parsed])
  const ast = useMemo(
    () =>
      parsed && (loading ? stableEnd > 0 : true)
        ? toMdAst(loading ? parsed.slice(0, stableEnd) : parsed, { sources, disableLink })
        : null,
    [parsed, loading, stableEnd, sources, disableLink]
  )
  const tail = loading ? content.slice(stableEnd) : ''
  if (!loading && !ast) {
    return null
  }
  return (
    <>
      {ast ? (
        <MarkdownAstRenderer
          key={cacheKey}
          className={className}
          ast={ast}
          loading={loading}
          onUpdate={scrollToBottom}
        />
      ) : null}
      {tail ? (
        <div className={clsx('ds-markdown', 'ds-markdown-streaming', className)}>{tail}</div>
      ) : null}
    </>
  )
})
