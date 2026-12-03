import { create } from 'zustand'
import { ApiError, verifyApiKey } from '../../services/api/client.js'
import { classifyApiError } from '../../services/api/errors.js'
import { setApiKey, useSettings } from '../../services/settings.js'
import { useTranslate, type TranslationKey, type TranslationParams } from '../../i18n/index.js'

/**
 * API Key 输入状态放在模块级 store 里，而不是设置弹窗顶层。
 *
 * 之前 `useApiKeyForm` 在 `SettingsContent` 中调用，每敲一个字符都会重绘整个弹窗
 * （分组标签、主题、语言、朗读音色、位置选择），实测单键 64–136 ms。现在只有
 * 输入框和移动端「确定」按钮订阅这个 store，弹窗其余部分保持不动。
 *
 * 输入框未保存就关闭弹窗时，下次打开回到已保存状态（由 `resetApiKeyForm` 负责）。
 */
type ApiKeyFormState = {
  value: string
  verifying: boolean
  /** 正在编辑已保存的 Key（保存后回到掩码展示） */
  editing: boolean
  failure: { cause: unknown } | null
}

const useApiKeyFormState = create<ApiKeyFormState>(() => ({
  value: '',
  verifying: false,
  editing: false,
  failure: null,
}))

/** 每次打开设置弹窗都从干净的输入状态开始 */
export const resetApiKeyForm = () =>
  useApiKeyFormState.setState({ value: '', verifying: false, editing: false, failure: null })

export const setApiKeyEditing = (editing: boolean) => useApiKeyFormState.setState({ editing })

export const useApiKeyEditing = () => useApiKeyFormState((state) => state.editing)

/** 校验并保存：成功后回到掩码状态，失败保留输入内容与原因 */
const submit = async () => {
  const { value, verifying } = useApiKeyFormState.getState()
  const apiKey = value.trim()
  if (!apiKey || verifying) {
    return
  }
  // 自定义服务的 Key 由服务方鉴权（如 magpie 等网关的 gateway key），本地不预检，直接保存
  if (useSettings.getState().apiEndpoint) {
    setApiKey(apiKey)
    useApiKeyFormState.setState({ value: '', editing: false, failure: null })
    return
  }
  useApiKeyFormState.setState({ verifying: true, failure: null })
  try {
    await verifyApiKey(apiKey)
    setApiKey(apiKey)
    useApiKeyFormState.setState({ value: '', editing: false })
  } catch (error) {
    useApiKeyFormState.setState({ failure: { cause: error } })
  } finally {
    useApiKeyFormState.setState({ verifying: false })
  }
}

/** 只订阅自己渲染的字段：输入不再触发整个设置弹窗重绘 */
export const useApiKeyForm = () => {
  const t = useTranslate()
  const value = useApiKeyFormState((state) => state.value)
  const verifying = useApiKeyFormState((state) => state.verifying)
  const failure = useApiKeyFormState((state) => state.failure)
  return {
    value,
    verifying,
    error: failure === null ? null : describeFailure(failure.cause, t),
    setValue: (next: string) => useApiKeyFormState.setState({ value: next }),
    submit,
  }
}

type Translate = (key: TranslationKey, params?: TranslationParams) => string

const describeFailure = (cause: unknown, t: Translate): string => {
  switch (classifyApiError(cause)) {
    case 'unauthorized':
      return t('apiKeyInvalid')
    case 'network':
      return t('commonNetworkErrorToast')
    default:
      return t('apiKeyVerificationFailed', {
        message:
          cause instanceof ApiError && cause.localMessage
            ? t(cause.localMessage.key, cause.localMessage.params)
            : cause instanceof Error
              ? cause.message
              : String(cause),
      })
  }
}