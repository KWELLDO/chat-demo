import clsx from 'clsx'
import { useMemo, useState } from 'react'
import { IconDownloadOutline16 } from '../base/icons.js'
import { useTranslate } from '../../i18n/index.js'
import { getVisibleMessages } from '../../services/chat/branches.js'
import { renderHtml, renderJson, renderMarkdown } from '../../services/chat/exportFormats.js'
import { useChatStore } from '../../services/chat/store.js'
import type { AssistantMessage, Message, Session, UserMessage } from '../../services/chat/types.js'
import { formatDate } from '../../utils/format.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import { showToast } from '../base/toastState.js'
import { useSkin } from '../base/useSkin.js'
import official from './ExportDialog.module.css'
import obsidian from './ExportDialog.ob.module.css'

const messagePreview = (msg: Message): string => {
  if (msg.role === 'user') {
    const user = msg as UserMessage
    const text = user.content.trim()
    if (text) {
      return text.length > 50 ? `${text.slice(0, 50)}…` : text
    }
    if (user.files.length > 0) {
      return `[附件: ${user.files.map((f) => f.name).join(', ')}]`
    }
    return '(空)'
  }
  const assistant = msg as AssistantMessage
  const text = assistant.blocks
    .filter((b): b is Extract<typeof b, { type: 'text' }> => b.type === 'text' && !b.isTemplate)
    .map((b) => b.text)
    .join(' ')
    .trim()
  if (!text) {
    return assistant.status === 'error' ? '(错误)' : '(无内容)'
  }
  return text.length > 50 ? `${text.slice(0, 50)}…` : text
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

/** 导出当前会话：按单条消息选择，可筛选，支持 MD / JSON / HTML */
const ExportDialog = ({ onClose }: { onClose: () => void }) => {
  const styles = useSkin(official, obsidian)
  const t = useTranslate()
  const session = useChatStore((state) =>
    state.activeId ? state.sessionCache[state.activeId] : undefined
  )
  const sessionTitle = useChatStore(
    (state) => state.sessions.find((s) => s.id === state.activeId)?.title ?? ''
  )
  const messages = useMemo(() => (session ? getVisibleMessages(session) : []), [session])
  const [selected, setSelected] = useState<ReadonlySet<number>>(
    () => new Set(messages.map((_, i) => i))
  )
  const [query, setQuery] = useState('')
  const [format, setFormat] = useState<'md' | 'json' | 'html'>('md')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    const items = messages.map((msg, index) => ({ msg, index }))
    if (!keyword) {
      return items
    }
    return items.filter(({ msg }) => messagePreview(msg).toLowerCase().includes(keyword))
  }, [messages, query])

  const allSelected = messages.length > 0 && selected.size === messages.length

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
      const chosen = messages.filter((_, i) => selected.has(i))
      const partial: Session = {
        id: session.id,
        title: sessionTitle || session.title,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        messages: chosen,
      }
      const render = format === 'md' ? renderMarkdown : format === 'json' ? renderJson : renderHtml
      const content = render([partial])
      const mime =
        format === 'md' ? 'text/markdown' : format === 'json' ? 'application/json' : 'text/html'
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
          onClick={() => setSelected(allSelected ? new Set() : new Set(messages.map((_, i) => i)))}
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
          filtered.map(({ msg, index }) => (
            <label key={msg.id} className={styles.item}>
              <input type="checkbox" checked={selected.has(index)} onChange={() => toggle(index)} />
              <span
                className={clsx(
                  styles.roleTag,
                  msg.role === 'user' ? styles.roleUser : styles.roleAsst
                )}
              >
                {msg.role === 'user' ? 'user' : 'asst'}
              </span>
              <span className={styles.itemTitle}>{messagePreview(msg)}</span>
              <span className={styles.itemDate}>{formatDate(msg.createdAt)}</span>
            </label>
          ))
        )}
      </div>
    </Modal>
  )
}
