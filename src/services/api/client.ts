import { translate, type TranslationMessage } from '../../i18n/index.js'
import { resizeUploadImage } from '../../utils/resizeUploadImage.js'
import { useSettings } from '../settings.js'
import { readMessageEvent } from './parseEvent.js'
import { readServerSentEvents } from './sse.js'
import type {
  ApiErrorBody,
  CreateMessageRequest,
  FileObject,
  FilePurpose,
  MessageStreamEvent,
} from './types.js'

/** 构建期默认 API 地址，默认 https://api.deepseek.com；本地开发支持开发服务器代理 */
export const DEFAULT_API_ORIGIN = __API_ORIGIN__
/** 聊天基址：自定义服务优先（Messages 在 /v1/messages），否则官方 /anthropic/v1 */
const anthropicBase = (custom = useSettings.getState().apiEndpoint): string => {
  return custom ? `${custom}/v1` : `${DEFAULT_API_ORIGIN}/anthropic/v1`
}
/**
 * Files API 基址：gateway 通道经网关 native 透传（网关用其供应商 Key 签名），
 * 否则直连官方。file_id 由实际上传的服务端签发，聊天需路由到同一后端才有效。
 */
const filesBase = (): string => {
  const { apiEndpoint, mediaChannel, nativeProvider } = useSettings.getState()
  return apiEndpoint && mediaChannel === 'gateway'
    ? `${apiEndpoint}/v1/magpie/native/${nativeProvider}/anthropic/v1`
    : `${DEFAULT_API_ORIGIN}/anthropic/v1`
}
/** 附件使用的 Key：gateway 通道用网关 Key，official 通道用直连 Key（回退聊天 Key） */
export const mediaApiKey = (): string => {
  const { apiKey, directApiKey, mediaChannel } = useSettings.getState()
  return (mediaChannel === 'gateway' ? apiKey : (directApiKey ?? apiKey)) ?? ''
}
/** 官方语音使用的 Key：自定义服务必须单独填写，默认服务回退聊天 Key */
export const officialApiKey = (): string => {
  const { apiKey, directApiKey, apiEndpoint } = useSettings.getState()
  return directApiKey ?? (apiEndpoint ? '' : apiKey) ?? ''
}
/** 引用 Files API 上传的图片、调用 Anthropic 兼容 Files API 时必须携带 */
const FILES_BETA = 'files-api-2025-04-14'

export type ApiErrorKind =
  /** 非 2xx 响应 */
  | 'http'
  /** 流中返回的错误帧（如等待生成超时），随后连接关闭 */
  | 'stream'
  /** 请求没有到达服务端（断网、跨域被拦截等） */
  | 'network'
  /** 流在 message_stop 之前结束 */
  | 'interrupted'
  /** 响应不符合协议（如非 SSE 响应） */
  | 'protocol'

export class ApiError extends Error {
  readonly localMessage?: TranslationMessage
  readonly kind: ApiErrorKind
  readonly status?: number

  constructor(kind: ApiErrorKind, message: string | TranslationMessage, status?: number) {
    super(typeof message === 'string' ? message : translate(message.key, message.params))
    this.kind = kind
    this.status = status
    this.name = 'ApiError'
    this.localMessage = typeof message === 'string' ? undefined : message
  }
}

const isErrorBody = (value: unknown): value is ApiErrorBody =>
  typeof value === 'object' &&
  value !== null &&
  'error' in value &&
  typeof (value as ApiErrorBody).error?.message === 'string'

const readErrorResponse = async (
  response: Response,
  kind: 'http' | 'protocol' = 'http',
  fallback = response.statusText
): Promise<ApiError> => {
  const text = await response.text().catch(() => '')
  let message = text || fallback
  try {
    const body: unknown = JSON.parse(text)
    if (isErrorBody(body)) {
      message = body.error.message
    }
  } catch {
    // 非 JSON 响应体直接展示原文
  }
  return new ApiError(kind, message, response.status)
}

/** 判断 URL 是否指向本地/内网地址（开发代理仅转发这些） */
export const isLocalUrl = (url: string): boolean => {
  try {
    const { hostname } = new URL(url)
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1' ||
      hostname === '[::1]' ||
      hostname.startsWith('192.168.') ||
      hostname.startsWith('10.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(hostname)
    )
  } catch {
    return false
  }
}

export const request = async (url: string, init: RequestInit): Promise<Response> => {
  // 开发模式下，本地/内网地址通过同源代理转发，绕过 CORS 限制（用户无感）
  if (__DEV__ && isLocalUrl(url)) {
    const parsed = new URL(url)
    const headers = new Headers(init.headers)
    headers.set('X-Proxy-Target', parsed.origin)
    init = { ...init, headers }
    url = `/gateway${parsed.pathname}${parsed.search}`
  }
  let response: Response
  try {
    response = await fetch(url, init)
  } catch (error) {
    if (init.signal?.aborted) {
      throw error
    }
    throw new ApiError('network', error instanceof Error ? error.message : String(error))
  }
  if (!response.ok) {
    throw await readErrorResponse(response)
  }
  return response
}

const anthropicHeaders = (apiKey: string, beta: boolean): Record<string, string> => ({
  // DeepSeek 兼容接口的鉴权方式，也可使用 Authorization: Bearer。
  'x-api-key': apiKey,
  // Files API 和通过 file_id 引用图片时必传；纯文本聊天无需携带。
  ...(beta ? { 'anthropic-beta': FILES_BETA } : {}),
})

/** 用 GET /models（自定义地址为 /v1/models）校验 API Key（不产生费用） */
export const verifyApiKey = async (apiKey: string, signal?: AbortSignal): Promise<void> => {
  const custom = useSettings.getState().apiEndpoint
  await request(`${custom ? `${custom}/v1` : DEFAULT_API_ORIGIN}/models`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
    signal,
  })
}

/** 模型目录的一项：id 为请求用的模型 id，name 为展示名 */
export type GatewayModel = { id: string; name: string }

/**
 * 拉取模型目录（GET /models，OpenAI 格式）：自定义服务用 <地址>/v1/models，
 * 默认服务用官方 /models。失败由调用方降级为手动输入。
 */
export const fetchModels = async (
  apiKey: string,
  signal?: AbortSignal
): Promise<GatewayModel[]> => {
  const custom = useSettings.getState().apiEndpoint
  const base = custom ? `${custom}/v1` : DEFAULT_API_ORIGIN
  const response = await request(`${base}/models`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
    signal,
  })
  const body: unknown = await response.json()
  if (typeof body !== 'object' || body === null || !('data' in body) || !Array.isArray(body.data)) {
    return []
  }
  return body.data.flatMap((item): GatewayModel[] => {
    if (
      typeof item !== 'object' ||
      item === null ||
      !('id' in item) ||
      typeof item.id !== 'string' ||
      !item.id
    ) {
      return []
    }
    const name =
      'display_name' in item && typeof item.display_name === 'string' ? item.display_name : ''
    return [{ id: item.id, name: name || item.id }]
  })
}

/**
 * POST /anthropic/v1/files 上传附件（不设过期时间，会话里的历史附件一直可用）。
 * purpose 为 null 时不传该字段（图片）；purpose 必须排在 file 之前。
 */
export const uploadFile = async (
  apiKey: string,
  file: File,
  purpose: FilePurpose | null,
  signal?: AbortSignal
): Promise<FileObject> => {
  const form = new FormData()
  if (purpose) {
    form.append('purpose', purpose)
  }
  form.append('file', purpose === null ? await resizeUploadImage(file, signal) : file)
  const response = await request(`${filesBase()}/files`, {
    method: 'POST',
    headers: anthropicHeaders(apiKey, true),
    body: form,
    signal,
  })
  return (await response.json()) as FileObject
}

/** DELETE /anthropic/v1/files/{file_id} */
export const deleteFile = async (apiKey: string, fileId: string): Promise<void> => {
  await request(`${filesBase()}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: anthropicHeaders(apiKey, true),
  })
}

const hasFile = (body: CreateMessageRequest) =>
  body.messages.some(
    (message) =>
      typeof message.content !== 'string' &&
      message.content.some((block) => block.type === 'image' || block.type === 'document')
  )

/**
 * POST /anthropic/v1/messages（stream: true），逐个产出流式事件，收到 message_stop 时结束。
 * ping、保活注释与无法解析的内容不产出；中止请求时抛出 signal 的 AbortError。
 */
export async function* streamMessage(
  apiKey: string,
  body: CreateMessageRequest,
  signal: AbortSignal,
  // 工具往返固定原端点，不能跟随设置变化或重定向把本轮上下文转交其他服务。
  turn?: {
    endpoint: string | null
    capture: (event: MessageStreamEvent | null, raw: unknown) => void
  }
): AsyncGenerator<MessageStreamEvent> {
  const response = await request(`${anthropicBase(turn?.endpoint)}/messages`, {
    method: 'POST',
    ...(turn ? { redirect: 'error' } : {}),
    headers: {
      ...anthropicHeaders(apiKey, hasFile(body)),
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({ ...body, stream: true, max_tokens: 8192 }),
    signal,
  })
  const contentType = response.headers.get('Content-Type') ?? ''
  if (!response.body || !contentType.includes('text/event-stream')) {
    throw await readErrorResponse(response, 'protocol', '')
  }
  for await (const { event: eventName, data } of readServerSentEvents(response.body, signal)) {
    let payload: unknown
    try {
      payload = JSON.parse(data)
    } catch {
      if (eventName !== 'error') {
        turn?.capture(null, null)
        continue
      }
    }
    if (isErrorBody(payload)) {
      throw new ApiError('stream', payload.error.message)
    }
    if (eventName === 'error') {
      throw new ApiError('stream', data)
    }
    const event = readMessageEvent(payload)
    // UI 的搜索块有格式转换；同一轮工具回传仍需供应商原始块和签名。
    turn?.capture(event, payload)
    if (!event) {
      continue
    }
    yield event
    if (event.type === 'message_stop') {
      return
    }
  }
  // 服务端没有提供错误内容时保持为空，不推测断流原因。
  throw new ApiError('interrupted', '')
}
