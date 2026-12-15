import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { useChatStore } from '../../services/chat/store.js'
import { useApprovals, useMcpNotice, type Approval } from '../../services/mcp/approval.js'
import { reloadServers, STORAGE_KEY } from '../../services/mcp/config.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { showToast } from '../base/toastState.js'
import { useMcpStrings } from './strings.js'
import styles from './Mcp.module.css'

export const McpApproval = () => {
  const t = useMcpStrings()
  const pending = useApprovals((state) => state.queue[0])
  useEffect(
    () =>
      useMcpNotice.subscribe(({ last }) => {
        if (last) {
          showToast(
            [t.notices[last.code], last.reason && t.errors[last.reason]].filter(Boolean).join(' ')
          )
        }
      }),
    [t]
  )
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === null || event.key === STORAGE_KEY) {
        reloadServers()
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  return pending ? <Prompt key={pending.id} request={pending} /> : null
}

const Prompt = ({ request }: { request: Approval }) => {
  const t = useMcpStrings()
  const translate = useTranslate()
  const background = useChatStore((s) => s.activeId !== request.sessionId)
  const title = useChatStore((s) => s.sessionCache[request.sessionId]?.title)
  const actions = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const deny = () => request.decide(false)
  useLayoutEffect(() => {
    const previous = document.activeElement
    actions.current?.querySelector<HTMLButtonElement>('[data-deny]')?.focus({ preventScroll: true })
    // 连续审批必须逐项确认，不能让双击或长按回车穿透到下一项。
    const timer = window.setTimeout(() => setReady(true), 400)
    return () => {
      window.clearTimeout(timer)
      if (previous instanceof HTMLElement) {
        previous.focus({ preventScroll: true })
      }
    }
  }, [])
  return (
    <Modal
      title={t.confirm}
      className={styles.dialog}
      mainClassName={styles.main}
      onClose={deny}
      footer={
        <div className={styles.actions} ref={actions}>
          <Button variant="outlined" size="s" onClick={request.stop}>
            {t.stop}
          </Button>
          <Button variant="outlined" size="s" data-deny="" onClick={deny}>
            {t.deny}
          </Button>
          <Button size="s" disabled={!ready} onClick={() => request.decide(true)}>
            {t.allow}
          </Button>
        </div>
      }
    >
      {background ? (
        <div className={styles.error}>
          {t.background}
          {title || translate('untitledChat')}
        </div>
      ) : null}
      <div className={styles.fields}>
        <div>
          {t.server}: <strong>{request.server}</strong>
          <div dir="ltr">{request.url}</div>
        </div>
        <div>
          {t.tool}: <strong dir="ltr">{request.tool}</strong>
        </div>
        <div>{t.warning}</div>
        <div>
          {t.parameters}
          <pre className={styles.arguments} dir="ltr" tabIndex={0}>
            {request.parameters}
          </pre>
        </div>
      </div>
    </Modal>
  )
}
