import clsx from 'clsx'
import { useMemo, useState } from 'react'
import { IconDownloadOutline16 } from '../base/icons.js'
import { useTranslate } from '../../i18n/index.js'
import { getVisibleMessages } from '../../services/chat/branches.js'
import { renderHtml, renderJson, renderMarkdown } from '../../services/chat/exportFormats.js'
import { useChatStore } from '../../services/chat/store.js'
import type { AssistantMessage, Session, UserMessage } from '../../services/chat/types.js'
import { formatDate } from '../../utils/format.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import { showToast } from '../base/toastState.js'
import styles from './ExportDialog.module.css'

type Round = { user: UserMessage; assistant?: AssistantMessage }

/** 将可见消息配对为轮次（用户问 + 助手答） */
const toRounds = (session: Session): Round[] => {
  const messages = getVisibleMessages(session)
  const rounds: Round[] = []
  for (const msg of messages) {
    if (msg.role === 'user') {
      rounds.push({ user: msg as UserMessage })
    } else if (rounds.length > 0 && !rounds[rounds.length - 1].assistant) {
      rounds[rounds.length - 1].assistant = msg as AssistantMessage
    }
  }
  return rounds
}

const roundPreview = (round: Round): string => {
  const text = round.user.content.trim()
  if (text) {
    return text.length > 60 ? `${text.slice(0, 60)}…` : text
  }
  if (round.user.files.length > 0) {
    return `[附件: ${round.user.files.map((f) => f.name).join(', ')}]`
  }
  return '(空)'
}

const assistantPreview = (round: Round): string => {
  if (!round.assistant) {
    return ''
  }
  const text = round.assistant.blocks
    .filter((b): b is Extract<typeof b, { type: 'text' }> => b.type === 'text' && !b.isTemplate)
    .map((b) => b.text)
    .join(' ')
    .trim()
  if (!text) {
    return ''
  }
  return text.length > 60 ? `${text.slice(0, 60)}…` : text
}

/** 主界面右上角的导出入口：导出当前会话的对话内容 */
export const ExportButton = ({ className }: { className?: string }) => {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const hasMessages = useChatStore((state) => {
    const session = state.activeId ? state.sessionCache[state.activeId] : undefined
    return Boolean(session && session.messages.length > 0)
  })
  if (!hasMessages) {
    return null
  }
  return (
    <>
      <IconButton
        size="m"
        tone="primary"
        className={className}
        icon={<IconDownloadOutline16 />}
        tooltip={t('exportDialogTitle')}
        onClick={() => setOpen(true)}
      />
      {open ? <ExportDialog onClose={() => setOpen(false)} /> : null}
    </>
  )
}

/** 导出当前会话：按轮次选择，可筛选，支持 MD / JSON / HTML */
const ExportDialog = ({ onClose }: { onClose: () => void }) => {
  const t = useTranslate()
  const session = useChatStore((state) =>
    state.activeId ? state.sessionCache[state.activeId] : undefined
  )
  const sessionTitle = useChatStore((state) =>
    state.sessions.find((s) => s.id === state.activeId)?.title ?? ''
  )
  const rounds = useMemo(() => (session ? toRounds(session) : []), [session])
  const [selected, setSelected] = useState<ReadonlySet<number>>(
    () => new Set(rounds.map((_, i) => i))
  )
  const [query, setQuery] = useState('')
  const [format, setFormat] = useState<'md' | 'json' | 'html'>('md')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) {
      return rounds.map((round, index) => ({ round, index }))
    }
    return rounds
      .map((round, index) => ({ round, index }))
      .filter(({ round }) => {
        const userText = round.user.content.toLowerCase()
        const asstText = round.assistant
          ? round.assistant.blocks
              .filter((b) => b.type === 'text')
              .map((b) => (b as { text: string }).text)
              .join(' ')
              .toLowerCase()
          : ''
        return userText.includes(keyword) || asstText.includes(keyword)
      })
  }, [rounds, query])

  const allSelected = rounds.length > 0 && selected.size === rounds.length

  const toggle = (index: number) => {
    setSelected((previous) => {
      const next = new Set(previous)
      if (next.has(index)) {
        next.delete(index)
      } else {
        next.add(index)
      }
      return next
    })
  }

  const download = () => {
    if (busy || selected.size === 0 || !session) {
      return
    }
    setBusy(true)
    setFailed(false)
    try {
      // 构造仅含选中轮次的线性会话
      const messages = rounds
        .filter((_, i) => selected.has(i))
        .flatMap((r) => (r.assistant ? [r.user, r.assistant] : [r.user]))
      const partial: Session = {
        id: session.id,
        title: sessionTitle || session.title,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        messages,
      }
      const render = format === 'md' ? renderMarkdown : format === 'json' ? renderJson : renderHtml
      const content = render([partial])
      const mime = format === 'md' ? 'text/markdown' : format === 'json' ? 'application/json' : 'text/html'
      const blob = new Blob([content], { type: `${mime};charset=utf-8` })
      const name = `${sessionTitle || session.title || 'chat'}-${formatDate(new Date())}.${format}`
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = name
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      onClose()
    } catch {
      setFailed(true)
      showToast({ key: 'exportSelectionFailed', type: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={t('exportDialogTitle')}
      closable
      className={styles.dialog}
      mainClassName={styles.dialogMain}
      onClose={() => {
        if (!busy) {
          onClose()
        }
      }}
      footer={
        <div className={styles.footer} aria-busy={busy}>
          <span className={styles.count}>
            {t('exportSelectionCount', { count: selected.size })}
          </span>
          <Button variant="outlined" size="m" disabled={busy} onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            variant="primary"
            size="m"
            disabled={busy || selected.size === 0}
            onClick={download}
          >
            <IconDownloadOutline16 />
            {t(busy ? 'exportSelectionExporting' : 'exportSelectionDownload')}
          </Button>
        </div>
      }
    >
      <div className={styles.toolbar}>
        <input
          type="search"
          className={styles.search}
          placeholder={t('exportSelectionSearch')}
          aria-label={t('exportSelectionSearch')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button
          type="button"
          className={styles.selectAll}
          onClick={() =>
            setSelected(allSelected ? new Set() : new Set(rounds.map((_, i) => i)))
          }
        >
          {t(allSelected ? 'exportSelectionClearAll' : 'exportSelectionSelectAll')}
        </button>
      </div>
      <div className={styles.formatRow}>
        <span className={styles.formatLabel}>{t('exportFormatLabel')}</span>
        <div className={styles.formatSeg} role="radiogroup" aria-label={t('exportFormatLabel')}>
          {(['md', 'json', 'html'] as const).map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={format === f}
              className={clsx(styles.formatBtn, format === f && styles.formatBtnActive)}
              onClick={() => setFormat(f)}
            >
              {f === 'md' ? 'MD' : f.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      {failed ? <div className={styles.error}>{t('exportSelectionFailed')}</div> : null}
      <div className={styles.list} role="group" aria-label={t('exportDialogTitle')}>
        {filtered.length === 0 ? (
          <div className={styles.empty}>{t('exportSelectionEmpty')}</div>
        ) : (
          filtered.map(({ round, index }) => (
            <label key={round.user.id} className={styles.item}>
              <input
                type="checkbox"
                checked={selected.has(index)}
                onChange={() => toggle(index)}
              />
              <span className={styles.itemContent}>
                <span className={styles.itemTitle}>{roundPreview(round)}</span>
                {assistantPreview(round) ? (
                  <span className={styles.itemReply}>{assistantPreview(round)}</span>
                ) : null}
              </span>
              <span className={styles.itemDate}>{formatDate(round.user.createdAt)}</span>
            </label>
          ))
        )}
      </div>
    </Modal>
  )
}