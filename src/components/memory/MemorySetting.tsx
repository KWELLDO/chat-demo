import { useEffect, useId, useRef, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { RECALL_LIMIT } from '../../services/memory/recall.js'
import {
  MEMORY_KEY,
  MEMORY_LIMIT,
  clearMemories,
  deleteMemory,
  readMemory,
  setMemoryEnabled,
  type MemoryItem,
} from '../../services/memory/storage.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import {
  IconAddOutline20,
  IconChevronDownOutline14,
  IconEditOutline16,
  IconTrashOutline16,
} from '../base/icons.js'
import { Modal } from '../base/Modal.js'
import { showToast } from '../base/toastState.js'
import { SettingCell } from '../settings/SettingCell.js'
import { MemoryEditor } from './MemoryEditor.js'
import styles from './Memory.module.css'

type Dialog =
  | { mode: 'edit'; item?: MemoryItem }
  | { mode: 'delete'; item: MemoryItem }
  | { mode: 'clear' }

/** 默认只露出数量，不在打开通用设置时展示私人内容。 */
export const MemorySetting = () => {
  const t = useTranslate()
  const panelId = useId()
  const [state, setState] = useState(readMemory)
  const [expanded, setExpanded] = useState(false)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const toggle = useRef<HTMLInputElement>(null)
  const { items, enabled, error } = state
  const full = items.length >= MEMORY_LIMIT

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === MEMORY_KEY || event.key === null) {
        setState(readMemory())
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  const open = (button: HTMLButtonElement, next: Dialog) => {
    trigger.current = button
    setDialog(next)
  }
  const close = () => {
    setDialog(null)
    setState(readMemory())
    requestAnimationFrame(() => {
      const button = trigger.current
      const target = button?.isConnected && !button.disabled ? button : toggle.current
      target?.focus({ preventScroll: true })
    })
  }
  const remove = () => {
    if (dialog?.mode !== 'clear' && dialog?.mode !== 'delete') {
      return
    }
    const failure = dialog.mode === 'clear' ? clearMemories() : deleteMemory(dialog.item)
    if (failure) {
      showToast({ key: failure, type: 'error' })
      return
    }
    close()
  }

  return (
    <>
      <SettingCell
        className={styles.cell}
        label={t('memoryTitle')}
        labelExtra={
          <span className={styles.count}>
            {items.length} / {MEMORY_LIMIT}
          </span>
        }
        description={t('memoryPrivacy', { count: RECALL_LIMIT })}
        status={error ? { key: error, error: true } : null}
        action={
          <div className={styles.controls}>
            <label className={styles.toggle}>
              <input
                ref={toggle}
                type="checkbox"
                role="switch"
                aria-label={t('memoryTitle')}
                checked={enabled}
                disabled={Boolean(error)}
                onChange={(event) => {
                  const failure = setMemoryEnabled(event.target.checked)
                  if (failure) {
                    showToast({ key: failure, type: 'error' })
                  }
                  setState(readMemory())
                }}
              />
              {t(enabled ? 'memoryOn' : 'memoryOff')}
            </label>
            <Button
              variant="outlined"
              size="m"
              aria-expanded={expanded}
              aria-controls={expanded ? panelId : undefined}
              onClick={() => setExpanded(!expanded)}
            >
              {t('memoryManage')}
              <IconChevronDownOutline14 />
            </Button>
          </div>
        }
      />
      {expanded ? (
        <div id={panelId} className={styles.panel}>
          <div className={styles.controls}>
            <Button
              size="m"
              disabled={Boolean(error) || full}
              onClick={(event) => open(event.currentTarget, { mode: 'edit' })}
            >
              <IconAddOutline20 size={16} />
              {t('memoryAdd')}
            </Button>
            {items.length || error === 'memoryInvalid' ? (
              <Button
                size="m"
                variant="dangerOutlined"
                onClick={(event) => open(event.currentTarget, { mode: 'clear' })}
              >
                {t('memoryClear')}
              </Button>
            ) : null}
          </div>
          {!items.length && !error ? (
            <div className={styles.hint}>{t('memoryListEmpty')}</div>
          ) : null}
          {full ? (
            <div className={styles.hint}>{t('memoryFull', { count: MEMORY_LIMIT })}</div>
          ) : null}
          {items.length ? (
            <ul className={styles.list}>
              {[...items]
                .sort((a, b) => Number(b.pinned) - Number(a.pinned))
                .map((item) => (
                  <li key={item.id}>
                    <div className={styles.text}>
                      {item.pinned ? (
                        <span className={styles.pin}>{t('memoryPinned')} </span>
                      ) : null}
                      <span>{item.text}</span>
                    </div>
                    <IconButton
                      icon={<IconEditOutline16 />}
                      tooltip={t('memoryEdit')}
                      onClick={(event) => open(event.currentTarget, { mode: 'edit', item })}
                    />
                    <IconButton
                      icon={<IconTrashOutline16 />}
                      tooltip={t('memoryDelete')}
                      onClick={(event) => open(event.currentTarget, { mode: 'delete', item })}
                    />
                  </li>
                ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {dialog?.mode === 'edit' ? (
        <MemoryEditor item={dialog.item} onClose={close} />
      ) : dialog ? (
        <Modal
          title={t(dialog.mode === 'clear' ? 'memoryClearTitle' : 'memoryDeleteTitle')}
          className={styles.dialog}
          mainClassName={styles.body}
          onClose={close}
          footer={
            <>
              <Button variant="outlined" autoFocus onClick={close}>
                {t('cancel')}
              </Button>
              <Button variant="danger" onClick={remove}>
                {t(dialog.mode === 'clear' ? 'memoryClearConfirm' : 'delete')}
              </Button>
            </>
          }
        >
          {dialog.mode === 'clear' ? (
            t('memoryClearDescription')
          ) : (
            <div className={styles.text}>{dialog.item.text}</div>
          )}
        </Modal>
      ) : null}
    </>
  )
}
