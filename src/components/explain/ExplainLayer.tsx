/**
 * 当前层正文：根层 = 原消息（助手 Markdown / 用户 pre-wrap）+ 划选提示；
 * 节点层 = term 头（档位/时间/重讲/停止）+ 语境引文 + 解释正文 + 追问列表 + 追问输入。
 * 每层字号恒定，只有预览段缩小。解释正文与每条追问答案各自独立 scope，可继续下钻。
 */
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import clsx from 'clsx'
import { useTranslate } from '../../i18n/index.js'
import { IconRefreshOutline16, IconSendOutline16, IconStopFill16 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { Markdown } from '../markdown/Markdown.js'
import { buildReplyView } from '../../services/chat/view.js'
import type { Message } from '../../services/chat/types.js'
import { describeExplainError } from '../../services/explain/describe.js'
import { followupDrafts, reExplain, sendFollowup, stopExplanation } from './explainPanelState.js'
import type { ExplainFollowup, ExplainNode, ExplainTree } from '../../services/explain/tree.js'
import styles from './ExplainPanel.module.css'

const STYLE_KEY = {
  casual: 'explainStyleCasual',
  standard: 'explainStyleStandard',
  rigorous: 'explainStyleRigorous',
} as const

const FollowupItem = ({
  messageId,
  node,
  followup,
}: {
  messageId: string
  node: ExplainNode
  followup: ExplainFollowup
}) => {
  const t = useTranslate()
  const streaming = followup.status === 'pending' || followup.status === 'streaming'
  return (
    <div className={styles.followupItem}>
      <div className={styles.followupQuestion}>
        <span className={styles.followupTag}>{t('explainFollowupLabel')}</span>
        {followup.question}
      </div>
      <div
        className={styles.followupAnswer}
        data-explain-scope=""
        data-explain-message={messageId}
        data-explain-node={node.id}
      >
        {followup.answer ? (
          <Markdown
            content={followup.answer}
            loading={streaming}
            cacheKey={followup.id}
            disableLink={false}
          />
        ) : streaming ? (
          <span className={styles.loadingHint}>{t('explainLoading')}</span>
        ) : null}
        {followup.status === 'error' && followup.error ? (
          <div className={styles.errorText}>{describeExplainError(followup.error)}</div>
        ) : null}
      </div>
    </div>
  )
}

const NodeLayer = ({ tree, node }: { tree: ExplainTree; node: ExplainNode }) => {
  const t = useTranslate()
  const streaming = node.status === 'pending' || node.status === 'streaming'
  const [draft, setDraft] = useState(() => followupDrafts.get(node.id) ?? '')
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const textarea = inputRef.current
    if (textarea) {
      textarea.style.height = 'auto'
      textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`
    }
  }, [draft])

  const updateDraft = (value: string) => {
    setDraft(value)
    followupDrafts.set(node.id, value)
  }
  const submit = () => {
    const trimmed = draft.trim()
    if (!trimmed || streaming) {
      return
    }
    sendFollowup(node.id, trimmed)
    updateDraft('')
  }
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) {
      return
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      submit()
    }
  }

  return (
    <div className={styles.nodeLayer}>
      <div className={styles.nodeHeader}>
        <span className={styles.nodeTerm}>{node.term}</span>
        <span className={clsx(styles.styleBadge, styles[`style_${node.style}`])}>
          {t(STYLE_KEY[node.style])}
        </span>
        <span className={styles.nodeActions}>
          {streaming ? (
            <IconButton
              icon={<IconStopFill16 />}
              tooltip={t('explainStop')}
              onClick={() => stopExplanation(node.id)}
            />
          ) : (
            <IconButton
              icon={<IconRefreshOutline16 />}
              tooltip={t('explainReExplain')}
              onClick={() => reExplain(node.id)}
            />
          )}
        </span>
      </div>
      {node.context ? (
        <blockquote className={styles.contextQuote}>{node.context}</blockquote>
      ) : null}
      <div
        className={styles.nodeBody}
        data-explain-scope=""
        data-explain-message={tree.messageId}
        data-explain-node={node.id}
      >
        {node.text ? (
          <Markdown
            content={node.text}
            loading={streaming}
            cacheKey={node.id}
            disableLink={false}
          />
        ) : streaming ? (
          <span className={styles.loadingHint}>{t('explainLoading')}</span>
        ) : null}
        {node.status === 'stopped' ? (
          <div className={styles.stoppedHint}>{t('explainStopped')}</div>
        ) : null}
        {node.status === 'error' && node.error ? (
          <div className={styles.errorText}>{describeExplainError(node.error)}</div>
        ) : null}
      </div>
      {node.followups.length > 0 ? (
        <div className={styles.followups}>
          {node.followups.map((followup) => (
            <FollowupItem
              key={followup.id}
              messageId={tree.messageId}
              node={node}
              followup={followup}
            />
          ))}
        </div>
      ) : null}
      <div className={styles.followupInput}>
        <textarea
          ref={inputRef}
          className={styles.followupTextarea}
          rows={1}
          value={draft}
          placeholder={t('explainFollowupPlaceholder')}
          aria-label={t('explainFollowupLabel')}
          onChange={(event) => updateDraft(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <IconButton
          icon={<IconSendOutline16 />}
          tone="primary"
          tooltip={t('send')}
          disabled={!draft.trim() || streaming}
          onClick={submit}
        />
      </div>
    </div>
  )
}

const RootLayer = ({ message }: { message: Message }) => {
  const t = useTranslate()
  const assistantMarkdown = useMemo(
    () =>
      message.role === 'assistant' ? (buildReplyView(message, false).answer?.markdown ?? '') : '',
    [message]
  )
  return (
    <div className={styles.rootLayer}>
      {message.role === 'user' ? (
        <div className={styles.rootUserText}>{message.content}</div>
      ) : (
        <Markdown
          content={assistantMarkdown}
          loading={false}
          cacheKey={`root-${message.id}`}
          disableLink={false}
        />
      )}
      <div className={styles.rootHint}>{t('explainRootHint')}</div>
    </div>
  )
}

export const ExplainLayer = ({
  tree,
  node,
  message,
}: {
  tree: ExplainTree
  node: ExplainNode | null
  message: Message | undefined
}) => {
  if (node) {
    return <NodeLayer tree={tree} node={node} />
  }
  if (!message) {
    return null
  }
  // 根层原消息也标 scope，划选即在本树长出 L1
  return (
    <div
      data-explain-scope=""
      data-explain-message={tree.messageId}
      data-explain-session={tree.sessionId}
    >
      <RootLayer message={message} />
    </div>
  )
}
