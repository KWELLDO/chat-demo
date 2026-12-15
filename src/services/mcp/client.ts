import { throwIfAborted } from '../../utils/abort.js'
import { ServerSentEventDecoder } from '../api/sse.js'
import { isRecord, normalizeMcpUrl, validToken, type McpServer } from './config.js'

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26']
const MAX_BYTES = 1024 * 1024
const MAX_TOOLS = 8
const MAX_PAGES = 3
const MAX_RESULT = 12000
export const MAX_INPUT = 16384
export type McpTool = { name: string; description: string; inputSchema: Record<string, unknown> }
export type McpResult = { content: string; is_error: boolean }
export type McpFailure =
  | 'address'
  | 'token'
  | 'auth'
  | 'network'
  | 'timeout'
  | 'protocol'
  | 'large'
  | 'rpc'

/** 不向 UI、模型或历史传递服务器的错误正文、请求头或浏览器异常原文。 */
export class McpError extends Error {
  readonly code: McpFailure
  constructor(code: McpFailure) {
    super(code)
    this.code = code
  }
}

export const failureCode = (error: unknown): McpFailure =>
  error instanceof McpError ? error.code : 'network'

const parseJson = (data: string): unknown => {
  try {
    return JSON.parse(data)
  } catch {
    throw new McpError('protocol')
  }
}

/** 在解码前计量，包括无换行的 SSE 和保活帧；拿到对应 id 后立刻释放长连接。 */
const readResult = async (response: Response, id: number, signal: AbortSignal) => {
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  const sse = mime === 'text/event-stream' ? new ServerSentEventDecoder() : null
  if (!response.body || (!sse && mime !== 'application/json')) {
    void response.body?.cancel().catch(() => {})
    throw new McpError('protocol')
  }
  const reader = response.body.getReader()
  const cancel = () => {
    void reader.cancel().catch(() => {})
  }
  signal.addEventListener('abort', cancel, { once: true })
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  try {
    for (;;) {
      throwIfAborted(signal)
      const { value, done } = await reader.read()
      throwIfAborted(signal)
      size += value?.byteLength ?? 0
      if (size > MAX_BYTES) {
        throw new McpError('large')
      }
      const chunk = decoder.decode(value, { stream: !done })
      if (!sse) {
        text += chunk
      }
      const frames = sse
        ? sse.push(chunk).concat(done ? sse.end() : [])
        : done
          ? [{ data: text }]
          : []
      for (const { data } of frames) {
        if (!data.trim()) {
          continue
        }
        const message = parseJson(data)
        if (
          !isRecord(message) ||
          message.jsonrpc !== '2.0' ||
          message.id !== id ||
          'method' in message
        ) {
          continue
        }
        if ('error' in message) {
          throw new McpError('rpc')
        }
        if (!isRecord(message.result)) {
          throw new McpError('protocol')
        }
        return message.result
      }
      if (done) {
        throw new McpError('protocol')
      }
    }
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
    reader.releaseLock()
  }
}

/** 一次测试或一条回复独占一个会话。不要复用聊天的 request、代理、Key 或 Cookie。 */
export const connectMcp = async (server: McpServer, parent: AbortSignal, timeout = 8000) => {
  const url = normalizeMcpUrl(server.url)
  if (!url) {
    throw new McpError('address')
  }
  if (!validToken(server.token)) {
    throw new McpError('token')
  }
  let sequence = 0
  let session = ''
  let version = ''
  const post = async (signal: AbortSignal, method: string, params?: Record<string, unknown>) => {
    throwIfAborted(signal)
    const id = method === 'notifications/initialized' ? undefined : ++sequence
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal,
      headers: {
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
        ...(server.token ? { Authorization: `Bearer ${server.token}` } : {}),
        ...(session ? { 'Mcp-Session-Id': session } : {}),
        ...(version ? { 'MCP-Protocol-Version': version } : {}),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    })
    if (!response.ok || response.redirected || id === undefined) {
      void response.body?.cancel().catch(() => {})
      if (!response.ok || response.redirected) {
        throw new McpError([401, 403].includes(response.status) ? 'auth' : 'network')
      }
      return {}
    }
    if (method === 'initialize') {
      session = response.headers.get('Mcp-Session-Id') ?? ''
      if (session && !/^[!-~]{1,1024}$/.test(session)) {
        throw new McpError('protocol')
      }
    }
    return readResult(response, id, signal)
  }

  // 发现的总超时覆盖整个握手和分页；单次调用另计，不占用人的审批时间。
  const timed = async <T>(ms: number, task: (signal: AbortSignal) => Promise<T>): Promise<T> => {
    throwIfAborted(parent)
    const controller = new AbortController()
    const abort = () => controller.abort()
    parent.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(abort, ms)
    try {
      const result = await task(controller.signal)
      throwIfAborted(controller.signal)
      return result
    } catch (error) {
      throwIfAborted(parent)
      throw new McpError(controller.signal.aborted ? 'timeout' : failureCode(error))
    } finally {
      clearTimeout(timer)
      parent.removeEventListener('abort', abort)
    }
  }

  const tools: McpTool[] = []
  let limited = false
  const containsSecret = (text: string) =>
    [server.token, session].some((key) => key && text.includes(key))
  await timed(timeout, async (signal) => {
    const init = await post(signal, 'initialize', {
      protocolVersion: VERSIONS[0],
      capabilities: {},
      clientInfo: { name: 'web-chat', version: '1.0' },
    })
    if (typeof init.protocolVersion !== 'string' || !VERSIONS.includes(init.protocolVersion)) {
      throw new McpError('protocol')
    }
    version = init.protocolVersion
    await post(signal, 'notifications/initialized')
    let cursor: string | undefined
    for (let page = 0; page < MAX_PAGES; page++) {
      const list = await post(signal, 'tools/list', cursor ? { cursor } : {})
      if (!Array.isArray(list.tools)) {
        throw new McpError('protocol')
      }
      for (const item of list.tools) {
        if (tools.length === MAX_TOOLS) {
          limited = true
          return
        }
        if (
          !isRecord(item) ||
          typeof item.name !== 'string' ||
          !/^[\w.-]{1,128}$/.test(item.name) ||
          !isRecord(item.inputSchema) ||
          item.inputSchema.type !== 'object' ||
          tools.some((tool) => tool.name === item.name)
        ) {
          limited = true
          continue
        }
        const tool = {
          name: item.name,
          inputSchema: item.inputSchema,
          description: typeof item.description === 'string' ? item.description.slice(0, 768) : '',
        }
        const encoded = JSON.stringify(tool)
        if (encoded.length > 8192 || containsSecret(encoded)) {
          limited = true
          continue
        }
        tools.push(tool)
      }
      if (typeof list.nextCursor !== 'string' || !list.nextCursor) {
        return
      }
      cursor = list.nextCursor
    }
    limited = true
  })

  const call = async (name: string, input: Record<string, unknown>): Promise<McpResult> => {
    if (!tools.some((tool) => tool.name === name) || JSON.stringify(input).length > MAX_INPUT) {
      throw new McpError('protocol')
    }
    const result = await timed(30000, (signal) =>
      post(signal, 'tools/call', { name, arguments: input })
    )
    const parts: string[] = []
    if (Array.isArray(result.content)) {
      for (const part of result.content) {
        if (isRecord(part) && part.type === 'text' && typeof part.text === 'string') {
          parts.push(part.text)
        }
      }
    }
    if (isRecord(result.structuredContent)) {
      parts.push(JSON.stringify(result.structuredContent))
    }
    if (!parts.length && (!Array.isArray(result.content) || result.content.length)) {
      throw new McpError('protocol')
    }
    let content = parts.join('\n') || (result.isError ? 'Tool failed.' : 'No output.')
    for (const key of [server.token, session]) {
      if (key) {
        content = content.replaceAll(key, '[redacted]')
      }
    }
    if (content.length > MAX_RESULT) {
      content = `${content.slice(0, MAX_RESULT - 16)}\n[truncated]`
    }
    return { content, is_error: result.isError === true }
  }
  return { tools, limited, call }
}
