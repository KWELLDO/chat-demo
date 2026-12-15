import { useEffect, useRef, useState } from 'react'
import { connectMcp, failureCode, type McpFailure } from '../../services/mcp/client.js'
import {
  changeServerUrl,
  newServer,
  normalizeMcpUrl,
  saveServers,
  SERVER_LIMIT,
  useMcpServers,
  validName,
  validToken,
  type McpServer,
} from '../../services/mcp/config.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { useSkin } from '../base/useSkin.js'
import official from '../settings/Settings.module.css'
import obsidian from '../settings/Settings.ob.module.css'
import { useMcpStrings } from './strings.js'
import styles from './Mcp.module.css'

export const McpSettings = () => {
  const t = useMcpStrings()
  const skin = useSkin(official, obsidian)
  const servers = useMcpServers((state) => state.servers)
  const [editing, setEditing] = useState<McpServer | null>(null)
  const [unsaved, setUnsaved] = useState(false)
  const commit = (next: McpServer[]) => {
    setUnsaved(!saveServers(next))
    setEditing(null)
  }
  useEffect(() => useMcpServers.subscribe(() => setEditing(null)), [])

  return (
    <section className={`${skin.group} ${styles.settings}`} aria-label={t.heading}>
      <div className={styles.row}>
        <strong>{t.heading}</strong>
        {servers.length < SERVER_LIMIT ? (
          <Button size="s" variant="outlined" onClick={() => setEditing(newServer())}>
            {t.add}
          </Button>
        ) : (
          <span className={styles.note}>{t.maxServers}</span>
        )}
      </div>
      <div className={styles.note}>{t.intro}</div>
      {unsaved ? (
        <div className={styles.error} role="alert">
          {t.storage}
        </div>
      ) : null}
      {servers.map((server) => (
        <div className={styles.server} key={server.id}>
          <div className={styles.row}>
            <div className={styles.identity}>
              <strong>{server.name}</strong>
              <div className={styles.note} dir="ltr">
                {server.url}
              </div>
            </div>
            <Button
              size="s"
              variant={server.enabled ? 'primary' : 'outlined'}
              role="switch"
              aria-label={server.name}
              aria-checked={server.enabled}
              onClick={() =>
                commit(
                  servers.map((item) =>
                    item === server ? { ...item, enabled: !item.enabled } : item
                  )
                )
              }
            >
              {server.enabled ? t.enabled : t.disabled}
            </Button>
          </div>
          <TestTools server={server}>
            <Button variant="outlined" size="s" onClick={() => setEditing(server)}>
              {t.edit}
            </Button>
          </TestTools>
        </div>
      ))}
      {editing ? (
        <ServerEditor
          initial={editing}
          existing={servers.includes(editing)}
          close={() => setEditing(null)}
          save={(draft) =>
            commit(
              servers.includes(editing)
                ? servers.map((item) => (item === editing ? draft : item))
                : [...servers, draft]
            )
          }
          remove={() => commit(servers.filter((item) => item !== editing))}
        />
      ) : null}
    </section>
  )
}

const ServerEditor = ({
  initial,
  existing,
  save,
  remove,
  close,
}: {
  initial: McpServer
  existing: boolean
  save: (server: McpServer) => void
  remove: () => void
  close: () => void
}) => {
  const t = useMcpStrings()
  const skin = useSkin(official, obsidian)
  const [draft, setDraft] = useState(initial)
  const [removing, setRemoving] = useState(false)
  const name = draft.name.trim()
  const url = normalizeMcpUrl(draft.url)
  const valid = validName(name) && url && validToken(draft.token)
  const submit = () => {
    if (valid && url) {
      save({ ...draft, name, url })
    }
  }
  return (
    <Modal
      title={existing ? t.editServer : t.add}
      className={styles.dialog}
      mainClassName={styles.main}
      onClose={close}
      footer={
        <div className={styles.actions}>
          {existing ? (
            <Button
              variant="dangerOutlined"
              size="s"
              onClick={removing ? remove : () => setRemoving(true)}
            >
              {removing ? t.confirmRemove : t.remove}
            </Button>
          ) : null}
          <Button variant="outlined" size="s" onClick={close}>
            {t.cancel}
          </Button>
          <Button size="s" disabled={!valid} onClick={submit}>
            {t.save}
          </Button>
        </div>
      }
    >
      <div className={styles.fields} onChange={() => setRemoving(false)}>
        <label>
          {t.name}
          <span className={skin.endpointInput}>
            <input
              autoFocus
              autoComplete="off"
              maxLength={64}
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
          </span>
        </label>
        <label>
          {t.address}
          <span className={skin.endpointInput}>
            <input
              type="url"
              inputMode="url"
              dir="ltr"
              placeholder="https://example.org/mcp"
              maxLength={2048}
              autoComplete="off"
              spellCheck={false}
              value={draft.url}
              onChange={(event) => setDraft(changeServerUrl(draft, event.target.value))}
            />
          </span>
        </label>
        <label>
          {t.token}
          <span className={skin.endpointInput}>
            <input
              type="password"
              maxLength={4096}
              autoComplete="new-password"
              spellCheck={false}
              value={draft.token}
              onChange={(event) => setDraft({ ...draft, token: event.target.value.trim() })}
            />
          </span>
        </label>
        <div className={styles.note}>
          {t.hint} {existing ? t.changedUrl : null}
        </div>
        {draft.name && !validName(name) ? (
          <div className={styles.error}>{t.invalidName}</div>
        ) : null}
        {draft.url && !url ? <div className={styles.error}>{t.errors.address}</div> : null}
        {!validToken(draft.token) ? <div className={styles.error}>{t.errors.token}</div> : null}
        <TestTools server={draft} />
      </div>
    </Modal>
  )
}

type TestResult = { names: string[]; limited: boolean } | { error: McpFailure }

/** 测试不打开开关。切换配置或关闭后立即中止，不能把旧地址的结果显示给新地址。 */
const TestTools = ({ server, children }: { server: McpServer; children?: React.ReactNode }) => {
  const t = useMcpStrings()
  const [result, setResult] = useState<TestResult | 'loading' | null>(null)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => {
    setResult(null)
    return () => controller.current?.abort()
  }, [server.url, server.token])
  const test = async () => {
    const current = new AbortController()
    controller.current = current
    setResult('loading')
    try {
      const { tools, limited } = await connectMcp(server, current.signal)
      if (!current.signal.aborted) {
        setResult({ names: tools.map((item) => item.name), limited })
      }
    } catch (error) {
      if (!current.signal.aborted) {
        setResult({ error: failureCode(error) })
      }
    }
  }
  const loading = result === 'loading'
  return (
    <div>
      <div className={styles.buttons}>
        <Button
          size="s"
          variant="outlined"
          disabled={loading || !normalizeMcpUrl(server.url) || !validToken(server.token)}
          onClick={test}
        >
          {loading ? t.testing : t.test}
        </Button>
        {children}
      </div>
      <div role="status" className={styles.note}>
        {result && result !== 'loading' ? (
          'error' in result ? (
            <span className={styles.error}>{t.errors[result.error]}</span>
          ) : (
            <>
              {result.names.length ? `${t.found} (${result.names.length}): ` : t.empty}
              <code>{result.names.join(', ')}</code> {result.limited ? t.partial : null}
            </>
          )
        ) : null}
      </div>
    </div>
  )
}
