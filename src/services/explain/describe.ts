/** 解释错误的本地化描述，映射与 chat/describe.ts 相同的现有 i18n key */
import { isTranslationKey, translate } from '../../i18n/index.js'
import { classifyStatus } from '../api/errors.js'
import type { ExplainError } from './tree.js'

export const describeExplainError = (error: ExplainError): string => {
  const message =
    error.localMessage && isTranslationKey(error.localMessage.key)
      ? translate(error.localMessage.key, error.localMessage.params)
      : error.message
  if (error.kind === 'network') {
    return translate('commonNetworkErrorToast')
  }
  switch (classifyStatus(error.status)) {
    case 'unauthorized':
      return translate('replyInvalidApiKey')
    case 'insufficientBalance':
      return translate('replyInsufficientBalance')
    case 'rateLimited':
      return translate('replyRateLimited')
    case 'serverBusy':
      return translate('completionServerBusyToast')
    default:
      return message || translate('unknownError')
  }
}