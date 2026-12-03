import clsx from 'clsx'
import { useMemo, useState } from 'react'
import { IconDownloadOutline16 } from '../base/icons.js'
import { useTranslate } from '../../i18n/index.js'
import { exportSessions, exportSessionsAs } from '../../services/chat/backup.js'
import type { ExportFormat } from '../../services/chat/exportFormats.js'
import { useChatStore } from '../../services/chat/store.js'
import { groupSessions } from '../../services/chat/sessionGroups.js'
import { formatDate } from '../../utils/format.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import { showToast } from '../base/toastState.js'
import styles from './ExportDialog.module.css'

/** 主界面右上角的导出入口：打开会话选择弹窗 */
export const ExportButton = ({ className }: { className?: string }) => {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const hasSessions = useChatStore((state) => state.sessions.length > 0)
  if (!hasSessions) {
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

/** 选择会话导出：默认全选，可筛选、单选；ZIP 与历史导出同格式，可再次导入 */
const ExportDialog = ({ onClose }: { onClose: () => void }) => {
  const t = useTranslate()
  const sessions = useChatStore((state) => state.sessions)
  const activeId = useChatStore((state) => state.activeId)
  const importingHistory = useChatStore((state) => state.importingHistory)
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(sessions.map((session) => session.id))
  )
  const [query, setQuery] = useState('')
  const [format, setFormat] = useState<ExportFormat>('zip')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return keyword
      ? sessions.filter((session) =>
          (session.title || t('untitledChat')).toLowerCase().includes(keyword)
        )
      : sessions
  }, [sessions, query, t])
  const groups = useMemo(
    () => groupSessions(filtered, Date.now(), t),
    [filtered, t]
  )
  const allSelected = sessions.length > 0 && selected.size === sessions.length

  const toggle = (id: string) => {
    setSelected((previous) => {
      const next = new Set(previous)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const download = async () => {
    if (busy || selected.size === 0) {
      return
    }
    setBusy(true)
    setFailed(false)
    try {
      const ids = [...selected]
      const { name, blob } = format === 'zip'
        ? await exportSessions(ids)
        : await exportSessionsAs(format, ids)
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
            disabled={busy || selected.size === 0 || importingHistory}
            onClick={() => void download()}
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
            setSelected(allSelected ? new Set() : new Set(sessions.map((s) => s.id)))
          }
        >
          {t(allSelected ? 'exportSelectionClearAll' : 'exportSelectionSelectAll')}
        </button>
      </div>
      <div className={styles.formatRow}>
        <span className={styles.formatLabel}>{t('exportFormatLabel')}</span>
        <div className={styles.formatSeg} role="radiogroup" aria-label={t('exportFormatLabel')}>
          {(['zip', 'md', 'json', 'html'] as const).map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={format === f}
              className={clsx(styles.formatBtn, format === f && styles.formatBtnActive)}
              onClick={() => setFormat(f)}
            >
              {f === 'zip' ? 'ZIP' : f === 'md' ? 'MD' : f.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      {failed ? <div className={styles.error}>{t('exportSelectionFailed')}</div> : null}
      <div className={styles.list} role="group" aria-label={t('exportDialogTitle')}>
        {groups.length === 0 ? (
          <div className={styles.empty}>{t('exportSelectionEmpty')}</div>
        ) : (
          groups.map((group) => (
            <div key={group.key}>
              <div className={styles.groupLabel}>{group.label}</div>
              {group.sessions.map((session) => (
                <label
                  key={session.id}
                  className={clsx(styles.item, session.id === activeId && styles.itemActive)}
                >
                  <input
                    type="checkbox"
                    checked={selected.has(session.id)}
                    onChange={() => toggle(session.id)}
                  />
                  <span className={styles.itemTitle}>{session.title || t('untitledChat')}</span>
                  <span className={styles.itemDate}>{formatDate(session.updatedAt)}</span>
                </label>
              ))}
            </div>
          ))
        )}
      </div>
    </Modal>
  )
}
