import clsx from 'clsx'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { fetchModels, isLocalUrl, type GatewayModel } from '../../services/api/client.js'
import { classifyApiError, type ApiErrorCondition } from '../../services/api/errors.js'
import {
  normalizeApiEndpoint,
  setApiEndpoint,
  setDirectApiKey,
  setMediaChannel,
  setModel,
  setNativeProvider,
  setSearchSource,
  setSearchToolMode,
  useSettings,
  type MediaChannel,
  type SearchSource,
  type SearchToolMode,
} from '../../services/settings.js'
import { useIsMobile } from '../../app/viewport.js'
import { useTranslate } from '../../i18n/index.js'
import { useAnchoredPosition, useDismiss } from '../base/anchored.js'
import { Button } from '../base/Button.js'
import { IconCheckOutline16, IconChevronDownOutline14, IconCloseOutline16 } from '../base/icons.js'
import { useSkin } from '../base/useSkin.js'
import { McpSettings } from '../mcp/McpSettings.js'
import { ApiKeyConfirm, ApiKeyField, type ApiKeyEditor } from './ApiKeyField.js'
import { SettingCell } from './SettingCell.js'
import official from './Settings.module.css'
import obsidian from './Settings.ob.module.css'

/**
 * 模型设置：服务来源（默认 / 自定义）→ 服务连接（地址、Key、连接状态）→ 模型 → 附件与语音。
 * 自定义服务接受任意 Anthropic 兼容端点：提供商官方端点或中转网关（magpie 等）均可；
 * Key 属于连接配置，与地址同屏，不再放在数据管理。
 */
export const ModelSettings = ({ editor }: { editor: ApiKeyEditor }) => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const isMobile = useIsMobile()
  const apiEndpoint = useSettings((state) => state.apiEndpoint)
  const [source, setSource] = useState<'default' | 'custom'>(apiEndpoint ? 'custom' : 'default')
  // 切回默认再切回自定义时恢复上次的地址，来源切换不丢配置
  const lastEndpoint = useRef(apiEndpoint)
  useEffect(() => {
    if (apiEndpoint) {
      lastEndpoint.current = apiEndpoint
    }
  }, [apiEndpoint])
  const custom = source === 'custom'
  const ready = custom ? Boolean(apiEndpoint && editor.apiKey) : Boolean(editor.apiKey)
  const catalog = useCatalog(ready)

  const switchSource = (next: 'default' | 'custom') => {
    if (next === source) {
      return
    }
    setSource(next)
    if (next === 'default') {
      setApiEndpoint(null)
    } else if (!useSettings.getState().apiEndpoint && lastEndpoint.current) {
      setApiEndpoint(lastEndpoint.current)
    }
  }

  return (
    <>
      <SettingCell
        label={t('settingsServiceSource')}
        description={custom ? t('settingsSourceCustomDesc') : t('settingsSourceDefaultDesc')}
        status={null}
        action={
          <div className={styles.sourceSeg} role="group" aria-label={t('settingsServiceSource')}>
            <button
              type="button"
              aria-pressed={!custom}
              className={clsx(styles.sourceSegBtn, !custom && styles.sourceSegBtnActive)}
              onClick={() => switchSource('default')}
            >
              {t('settingsSourceDefault')}
            </button>
            <button
              type="button"
              aria-pressed={custom}
              className={clsx(styles.sourceSegBtn, custom && styles.sourceSegBtnActive)}
              onClick={() => switchSource('custom')}
            >
              {t('settingsSourceCustom')}
            </button>
          </div>
        }
      />
      {custom ? (
        <div className={styles.group}>
          <div className={styles.groupLabel}>{t('settingsConnectionGroup')}</div>
          <EndpointRow />
          <ApiKeyField
            editor={editor}
            labelKey="settingsServiceKey"
            tip={t('settingsServiceKeyTip')}
          />
          {isMobile ? <ApiKeyConfirm editor={editor} /> : null}
          <ConnectionRow catalog={catalog} />
        </div>
      ) : (
        <>
          <ApiKeyField editor={editor} />
          {isMobile ? <ApiKeyConfirm editor={editor} /> : null}
        </>
      )}
      <ModelRow models={catalog.models} />
      <McpSettings />
      {custom ? (
        <>
          <MediaGroup />
          <SearchGroup />
        </>
      ) : (
        <SettingCell
          label={t('settingsMediaGroup')}
          description={t('settingsMediaDefaultNote')}
          status={null}
          action={null}
        />
      )}
    </>
  )
}

/** 「已保存」闪烁：flash 后显示约 1.7s 自动消失 */
const useSavedFlash = () => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const [token, setToken] = useState(0)
  useEffect(() => {
    if (!token) {
      return
    }
    const timer = window.setTimeout(() => setToken(0), 1700)
    return () => window.clearTimeout(timer)
  }, [token])
  return {
    flash: () => setToken((n) => n + 1),
    node: token ? (
      <span key={token} className={styles.savedFlash}>
        <IconCheckOutline16 />
        {t('settingsSaved')}
      </span>
    ) : null,
  }
}

type CatalogState = {
  status: 'idle' | 'loading' | 'ok' | 'error'
  models: GatewayModel[]
  condition?: ApiErrorCondition
  message?: string
}

/**
 * 模型目录兼连接测试：地址与 Key 就绪后自动拉取 GET /models，
 * 成功得到目录，失败按鉴权 / 网络 / 其他归类供状态行展示。retest 手动重试。
 */
const useCatalog = (ready: boolean) => {
  const apiEndpoint = useSettings((state) => state.apiEndpoint)
  const apiKey = useSettings((state) => state.apiKey)
  const [nonce, setNonce] = useState(0)
  const [state, setState] = useState<CatalogState>({ status: 'idle', models: [] })

  useEffect(() => {
    if (!ready) {
      setState({ status: 'idle', models: [] })
      return
    }
    const controller = new AbortController()
    setState({ status: 'loading', models: [] })
    fetchModels(apiKey ?? '', controller.signal)
      .then((models) => setState({ status: 'ok', models }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return
        }
        setState({
          status: 'error',
          models: [],
          condition: classifyApiError(error),
          message: error instanceof Error ? error.message : String(error),
        })
      })
    return () => controller.abort()
  }, [ready, apiEndpoint, apiKey, nonce])

  return { ...state, retest: () => setNonce((n) => n + 1) }
}

/** 自定义 API 地址：失焦 / Enter 自动保存；只接受 http(s)，保存时去掉末尾斜杠 */
const EndpointRow = () => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const apiEndpoint = useSettings((state) => state.apiEndpoint)
  const [value, setValue] = useState(apiEndpoint ?? '')
  const { flash, node } = useSavedFlash()
  //  store 变化（保存、来源切换）时同步输入框，避免显示过期值
  useEffect(() => {
    setValue(apiEndpoint ?? '')
  }, [apiEndpoint])
  const trimmed = value.trim()
  const invalid = trimmed !== '' && normalizeApiEndpoint(trimmed) === null

  const save = () => {
    if (invalid) {
      return
    }
    const next = normalizeApiEndpoint(trimmed)
    if (next !== apiEndpoint) {
      setApiEndpoint(next)
      flash()
    } else {
      setValue(apiEndpoint ?? '')
    }
  }

  return (
    <SettingCell
      label={t('settingsApiEndpoint')}
      labelExtra={node}
      tip={t('settingsApiEndpointTip')}
      description={t('settingsApiEndpointDescription')}
      status={invalid ? { key: 'settingsApiEndpointInvalid', error: true } : null}
      action={
        <div className={styles.endpointField}>
          <div className={styles.endpointInput}>
            <input
              type="text"
              inputMode="url"
              placeholder={t('settingsApiEndpointPlaceholder')}
              autoComplete="off"
              spellCheck={false}
              aria-label={t('settingsApiEndpoint')}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              onBlur={save}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  save()
                }
              }}
            />
          </div>
        </div>
      }
    />
  )
}

/** 连接状态：目录请求的结果徽章 + 重试，错误区分 Key 无效 / 无法访问 / 其他 */
const ConnectionRow = ({ catalog }: { catalog: ReturnType<typeof useCatalog> }) => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const { status } = catalog
  let pillClass = styles.statusPill
  let icon: ReactNode = null
  let text = ''
  let hint = ''
  let hintError = false
  if (status === 'idle') {
    text = t('settingsConnIdle')
    hint = t('settingsConnIdleHint')
  } else if (status === 'loading') {
    icon = <span className={styles.spinner} />
    text = t('settingsConnLoading')
  } else if (status === 'ok') {
    pillClass = clsx(styles.statusPill, styles.statusOk)
    icon = <IconCheckOutline16 />
    text = t('settingsConnOk', { count: catalog.models.length })
  } else {
    pillClass = clsx(styles.statusPill, styles.statusErr)
    icon = <IconCloseOutline16 />
    hintError = true
    if (catalog.condition === 'unauthorized') {
      text = t('settingsConnAuth')
      hint = t('settingsConnAuthHint')
    } else if (catalog.condition === 'network') {
      text = t('settingsConnNetwork')
      hint =
        !__DEV__ && isLocalUrl(useSettings.getState().apiEndpoint ?? '')
          ? t('settingsConnLocalProd')
          : t('settingsConnNetworkHint')
    } else {
      text = t('settingsConnError')
      hint = catalog.message ?? ''
    }
  }
  return (
    <SettingCell
      label={t('settingsConnection')}
      status={null}
      action={
        <div className={styles.statusField}>
          <div className={styles.statusLine}>
            <span className={pillClass}>
              {icon}
              {text}
            </span>
            <Button
              variant="outlined"
              size="s"
              disabled={status === 'loading' || status === 'idle'}
              onClick={catalog.retest}
            >
              {t(status === 'ok' ? 'settingsConnRetry' : 'settingsConnTest')}
            </Button>
          </div>
          {hint ? (
            <div className={clsx(styles.statusHint, hintError && styles.error)}>{hint}</div>
          ) : null}
        </div>
      }
    />
  )
}

/** 模型：单一可搜索下拉，「手动输入模型 id」是菜单里的一项，选与输不再互相打架 */
const ModelRow = ({ models }: { models: GatewayModel[] }) => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const model = useSettings((state) => state.model)
  const { flash, node } = useSavedFlash()
  const [manual, setManual] = useState(false)
  const [manualValue, setManualValue] = useState(model ?? '')

  const startManual = () => {
    setManualValue(model ?? '')
    setManual(true)
  }
  const commitManual = () => {
    const next = manualValue.trim() || null
    setModel(next)
    setManual(false)
    if (next !== model) {
      flash()
    }
  }

  return (
    <SettingCell
      label={t('settingsModel')}
      labelExtra={node}
      tip={t('settingsModelTip')}
      description={t('settingsModelDescription')}
      status={null}
      action={
        <div className={styles.endpointField}>
          {manual ? (
            <div className={styles.endpointInput}>
              <input
                type="text"
                autoFocus
                placeholder={t('settingsModelPlaceholder')}
                autoComplete="off"
                spellCheck={false}
                aria-label={t('settingsModelCustom')}
                value={manualValue}
                onChange={(event) => setManualValue(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    commitManual()
                  }
                }}
              />
              <span className={styles.divider} />
              <button
                type="button"
                className={styles.confirm}
                onMouseDown={(event) => event.preventDefault()}
                onClick={commitManual}
              >
                {t('confirm')}
              </button>
              <button
                type="button"
                className={clsx(styles.confirm, styles.confirmMuted)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setManual(false)}
              >
                {t('cancel')}
              </button>
            </div>
          ) : (
            <ModelCombobox
              value={model}
              models={models}
              onPick={(id) => {
                setModel(id)
                flash()
              }}
              onManual={startManual}
            />
          )}
        </div>
      }
    />
  )
}

/** 可搜索模型下拉：目录项 + 手动输入项；菜单挂 body 上按视口定位 */
const ModelCombobox = ({
  value,
  models,
  onPick,
  onManual,
}: {
  value: string | null
  models: GatewayModel[]
  onPick: (id: string) => void
  onManual: () => void
}) => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  useEffect(() => {
    if (open) {
      setQuery('')
    }
  }, [open])
  const { anchorRef, floatingRef, position } = useAnchoredPosition<
    HTMLButtonElement,
    HTMLDivElement
  >(open, { align: 'start', maxHeight: 320, minSpace: 160, measureKey: query })
  // Esc 只关菜单，不让外层弹窗一起关闭
  useDismiss(open, [anchorRef, floatingRef], () => setOpen(false), { captureEscape: true })

  const current = models.find((item) => item.id === value)
  const q = query.trim().toLowerCase()
  const filtered = q
    ? models.filter(
        (item) => item.name.toLowerCase().includes(q) || item.id.toLowerCase().includes(q)
      )
    : models

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        className={styles.comboTrigger}
        aria-label={t('settingsModel')}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={clsx(styles.comboText, !current && !value && styles.comboPlaceholder)}>
          {current ? current.name : (value ?? t('settingsModelPlaceholder'))}
        </span>
        <span className={styles.comboArrow}>
          <IconChevronDownOutline14 />
        </span>
      </button>
      {open
        ? createPortal(
            <div
              ref={floatingRef}
              className={styles.comboMenu}
              style={position ?? undefined}
              role="listbox"
              aria-label={t('settingsModel')}
            >
              {models.length > 0 ? (
                <div className={styles.comboSearch}>
                  <input
                    type="text"
                    autoFocus
                    value={query}
                    placeholder={t('settingsModelSearch')}
                    aria-label={t('settingsModelSearch')}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </div>
              ) : (
                <div className={styles.comboNote}>{t('settingsModelNoCatalog')}</div>
              )}
              {filtered.map((item) => (
                <div
                  key={item.id}
                  role="option"
                  aria-selected={item.id === value}
                  className={clsx(
                    styles.comboOption,
                    item.id === value && styles.comboOptionSelected
                  )}
                  onClick={() => {
                    setOpen(false)
                    onPick(item.id)
                  }}
                >
                  <span>{item.name}</span>
                  <span className={styles.comboOid}>{item.id}</span>
                </div>
              ))}
              {models.length > 0 && filtered.length === 0 ? (
                <div className={styles.comboNote}>{t('settingsModelEmpty')}</div>
              ) : null}
              <div className={styles.comboSep} />
              <div
                role="option"
                aria-selected={false}
                className={styles.comboOption}
                onClick={() => {
                  setOpen(false)
                  onManual()
                }}
              >
                <span>{t('settingsModelManualItem')}</span>
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  )
}

/** 附件与语音：语音固定官方直连，附件可单独选择通道 */
const MediaGroup = () => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const mediaChannel = useSettings((state) => state.mediaChannel)
  const options: [MediaChannel, string, string][] = [
    ['official', t('settingsMediaChannelOfficial'), t('settingsMediaOfficialSub')],
    ['gateway', t('settingsMediaChannelGateway'), t('settingsMediaGatewaySub')],
  ]
  return (
    <div className={styles.group}>
      <div className={styles.groupLabel}>{t('settingsMediaGroup')}</div>
      <div className={styles.groupNote}>{t('settingsSpeechOfficialNote')}</div>
      <DirectKeyRow />
      <SettingCell
        label={t('settingsMediaChannel')}
        status={null}
        action={
          <div
            className={styles.radioCards}
            role="radiogroup"
            aria-label={t('settingsMediaChannel')}
          >
            {options.map(([channel, title, sub]) => (
              <button
                key={channel}
                type="button"
                role="radio"
                aria-checked={mediaChannel === channel}
                className={clsx(
                  styles.radioCard,
                  mediaChannel === channel && styles.radioCardSelected
                )}
                onClick={() => setMediaChannel(channel)}
              >
                <span className={styles.radioTitle}>{title}</span>
                <span className={styles.radioSub}>{sub}</span>
              </button>
            ))}
          </div>
        }
      />
      {mediaChannel === 'gateway' ? (
        <div className={styles.groupNote}>{t('settingsMediaGatewayNote')}</div>
      ) : null}
      {mediaChannel === 'gateway' ? <ProviderRow /> : null}
    </div>
  )
}

/** 联网搜索：选择网关搜索或官方搜索，网关搜索再选择工具协议 */
const SearchGroup = () => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const searchSource = useSettings((state) => state.searchSource)
  const searchToolMode = useSettings((state) => state.searchToolMode)
  const mediaChannel = useSettings((state) => state.mediaChannel)
  const sourceOptions: [SearchSource, string][] = [
    ['gateway', t('settingsSearchSourceGateway')],
    ['official', t('settingsSearchSourceOfficial')],
  ]
  const protocolOptions: [SearchToolMode, string][] = [
    ['auto', t('settingsSearchAuto')],
    ['deepseek', t('settingsSearchDeepseek')],
    ['anthropic', t('settingsSearchAnthropic')],
  ]
  const description =
    searchToolMode === 'deepseek'
      ? t('settingsSearchDeepseekDescription')
      : searchToolMode === 'anthropic'
        ? t('settingsSearchAnthropicDescription')
        : t('settingsSearchAutoDescription')
  return (
    <div className={styles.group}>
      <div className={styles.groupLabel}>{t('settingsSearchGroup')}</div>
      <SettingCell
        label={t('settingsSearchSource')}
        tip={t('settingsSearchSourceTip')}
        description={
          searchSource === 'official'
            ? t('settingsSearchOfficialDescription')
            : t('settingsSearchGatewayDescription')
        }
        status={null}
        action={
          <div className={styles.sourceSeg} role="group" aria-label={t('settingsSearchSource')}>
            {sourceOptions.map(([source, label]) => (
              <button
                key={source}
                type="button"
                aria-pressed={searchSource === source}
                className={clsx(
                  styles.sourceSegBtn,
                  searchSource === source && styles.sourceSegBtnActive
                )}
                onClick={() => setSearchSource(source)}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />
      {searchSource === 'gateway' ? (
        <SettingCell
          label={t('settingsSearchTool')}
          tip={t('settingsSearchToolTip')}
          description={description}
          status={null}
          action={
            <div className={styles.sourceSeg} role="group" aria-label={t('settingsSearchTool')}>
              {protocolOptions.map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={searchToolMode === mode}
                  className={clsx(
                    styles.sourceSegBtn,
                    searchToolMode === mode && styles.sourceSegBtnActive
                  )}
                  onClick={() => setSearchToolMode(mode)}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        />
      ) : (
        <>
          <div className={styles.groupNote}>{t('settingsSearchOfficialNote')}</div>
          {mediaChannel === 'gateway' ? null : <ProviderRow />}
        </>
      )}
    </div>
  )
}

/** 官方 Key：语音固定直连官方；附件选择官方通道时也会使用 */
const DirectKeyRow = () => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const directApiKey = useSettings((state) => state.directApiKey)
  const [value, setValue] = useState('')
  const [editing, setEditing] = useState(false)
  const { flash, node } = useSavedFlash()
  const save = () => {
    const trimmed = value.trim()
    setDirectApiKey(trimmed || null)
    setValue('')
    setEditing(false)
    flash()
  }
  return (
    <SettingCell
      label={t('settingsDirectKey')}
      labelExtra={node}
      tip={t('settingsDirectKeyTip')}
      description={t('settingsDirectKeyDescription')}
      status={null}
      action={
        <div className={styles.endpointField}>
          {directApiKey && !editing ? (
            <div className={styles.apiKeySaved}>
              <span className={styles.apiKeyMask}>{'*'.repeat(directApiKey.length)}</span>
              <Button variant="outlined" size="s" onClick={() => setEditing(true)}>
                {t('apiKeyEdit')}
              </Button>
            </div>
          ) : (
            <div className={styles.endpointInput}>
              <input
                type="password"
                placeholder={t('settingsDirectKeyPlaceholder')}
                autoComplete="off"
                spellCheck={false}
                aria-label={t('settingsDirectKey')}
                value={value}
                onChange={(event) => setValue(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    save()
                  }
                }}
                onBlur={() => {
                  if (directApiKey && !value.trim()) {
                    setEditing(false)
                  }
                }}
              />
              {value.trim() ? (
                <>
                  <span className={styles.divider} />
                  <button
                    type="button"
                    className={styles.confirm}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={save}
                  >
                    {t('confirm')}
                  </button>
                </>
              ) : null}
            </div>
          )}
        </div>
      }
    />
  )
}

/** 供应商 id：gateway 通道 magpie native 透传用；失焦 / Enter 自动保存 */
const ProviderRow = () => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const nativeProvider = useSettings((state) => state.nativeProvider)
  const [value, setValue] = useState(nativeProvider)
  const { flash, node } = useSavedFlash()
  useEffect(() => {
    setValue(nativeProvider)
  }, [nativeProvider])
  const save = () => {
    const next = value.trim() || 'deepseek'
    if (next !== nativeProvider) {
      setNativeProvider(next)
      flash()
    } else {
      setValue(nativeProvider)
    }
  }
  return (
    <SettingCell
      label={t('settingsNativeProvider')}
      labelExtra={node}
      tip={t('settingsNativeProviderTip')}
      status={null}
      action={
        <div className={styles.endpointField}>
          <div className={styles.endpointInput}>
            <input
              type="text"
              placeholder="deepseek"
              autoComplete="off"
              spellCheck={false}
              aria-label={t('settingsNativeProvider')}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              onBlur={save}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  save()
                }
              }}
            />
          </div>
        </div>
      }
    />
  )
}
