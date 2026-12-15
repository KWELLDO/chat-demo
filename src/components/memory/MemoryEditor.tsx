import { useId, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { RECALL_LIMIT } from '../../services/memory/recall.js'
import {
  MEMORY_LIMIT,
  PIN_LIMIT,
  TEXT_LIMIT,
  memoryLength,
  readMemory,
  saveMemory,
  type MemoryError,
  type MemoryItem,
} from '../../services/memory/storage.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { showToast } from '../base/toastState.js'
import styles from './Memory.module.css'

/** 设置和消息快捷入口都只在点「保存」时写入，原消息不随草稿修改。 */
export const MemoryEditor = ({
  item,
  message,
  onClose,
}: {
  item?: MemoryItem
  message?: string
  onClose: () => void
}) => {
  const t = useTranslate()
  const hintId = useId()
  const [text, setText] = useState(item?.text ?? message ?? '')
  const [pinned, setPinned] = useState(item?.pinned ?? false)
  const [error, setError] = useState<MemoryError | null>(null)
  const length = memoryLength(text)
  const issue = length > TEXT_LIMIT ? 'memoryTooLong' : error
  const save = () => {
    const failure = saveMemory(text, pinned, item)
    if (failure) {
      setError(failure)
      return
    }
    showToast({ key: readMemory().enabled ? 'memorySaved' : 'memorySavedOff' })
    onClose()
  }

  return (
    <Modal
      title={t(item ? 'memoryEdit' : message ? 'memorySaveFromMessage' : 'memoryAdd')}
      className={styles.dialog}
      mainClassName={styles.body}
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button disabled={!length || length > TEXT_LIMIT} onClick={save}>
            {t('memorySave')}
          </Button>
        </>
      }
    >
      <div className={styles.editor}>
        <textarea
          autoFocus
          rows={4}
          aria-label={t('memoryContent')}
          aria-describedby={hintId}
          aria-invalid={Boolean(issue)}
          placeholder={t('memoryPlaceholder')}
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            setError(null)
          }}
        />
        <div className={styles.options}>
          <label>
            <input
              type="checkbox"
              checked={pinned}
              onChange={(event) => {
                setPinned(event.target.checked)
                setError(null)
              }}
            />
            {t('memoryPin', { count: PIN_LIMIT })}
          </label>
          <span className={styles.count}>
            {length} / {TEXT_LIMIT}
          </span>
        </div>
        <div id={hintId} className={styles.hint}>
          {issue ? (
            <div role="alert" className={styles.error}>
              {t(issue, { count: MEMORY_LIMIT, chars: TEXT_LIMIT, pins: PIN_LIMIT })}
            </div>
          ) : null}
          {t('memoryPrivacy', { count: RECALL_LIMIT })}
        </div>
      </div>
    </Modal>
  )
}
