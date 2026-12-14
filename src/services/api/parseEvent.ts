import type {
  ContentBlockDelta,
  MessageStreamEvent,
  OutputBlockStart,
  TextCitation,
  WebSearchResult,
  WebSearchToolResultError,
} from './types.js'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const isString = (value: unknown): value is string => typeof value === 'string'
const isOptionalString = (value: unknown) => value === undefined || isString(value)
const isNullableString = (value: unknown) => value == null || isString(value)
const isIndex = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0

const isCitation = (value: unknown): value is TextCitation =>
  isRecord(value) &&
  value.type === 'web_search_result_location' &&
  isString(value.url) &&
  isNullableString(value.title)

/** 标准 Anthropic web_search 的参数结构；DeepSeek 的扩展结构已带 action/queries。 */
const readStandardSearchInput = (input: Record<string, unknown>) => {
  const queries = Array.isArray(input.queries) ? input.queries.filter(isString) : []
  const query = isString(input.query) ? input.query : ''
  if (query && !queries.includes(query)) {
    queries.unshift(query)
  }
  return { action: 'search' as const, query: query || queries[0] || '', queries }
}

/** 把 magpie 等兼容端的标准工具块转换为现有的 DeepSeek 扩展结构，UI 和会话存储无需分支。 */
const readStandardToolUse = (value: Record<string, unknown>): OutputBlockStart | null => {
  if (value.name !== 'web_search' && value.name !== 'web_fetch') {
    return null
  }
  if (!isString(value.id)) {
    return null
  }
  const input = isRecord(value.input) ? value.input : {}
  if (value.name === 'web_search') {
    return {
      ...value,
      type: 'server_tool_use',
      id: value.id,
      name: 'deepseek_web_search',
      input: readStandardSearchInput(input),
      caller: { type: 'direct' },
      kind: 'search',
    } as OutputBlockStart
  }
  return {
    ...value,
    type: 'server_tool_use',
    id: value.id,
    name: 'deepseek_read_url',
    input: { action: 'read_link', url: isString(input.url) ? input.url : '' },
    caller: { type: 'direct' },
    kind: 'read_link',
  } as OutputBlockStart
}

/** 只检查消费内容所需的字段，签名及服务端附带的信息保持原样。 */
const readBlock = (value: unknown): OutputBlockStart | null => {
  if (!isRecord(value)) {
    return null
  }
  switch (value.type) {
    case 'text':
      if (!isString(value.text)) {
        return null
      }
      return {
        ...value,
        type: 'text',
        text: value.text,
        ...(value.citations === undefined
          ? {}
          : {
              citations: Array.isArray(value.citations) ? value.citations.filter(isCitation) : [],
            }),
      }
    case 'thinking':
      if (!isString(value.thinking)) {
        return null
      }
      return {
        ...value,
        signature: isOptionalString(value.signature) ? value.signature : undefined,
      } as OutputBlockStart
    case 'server_tool_use': {
      const standard = readStandardToolUse(value)
      if (standard) {
        return standard
      }
      const input = value.input
      if (
        !isString(value.id) ||
        !['search', 'deep_search', 'read_link', 'image_search', 'deep_image_search'].includes(
          value.kind as string
        ) ||
        !['deepseek_web_search', 'deepseek_read_url'].includes(value.name as string) ||
        !isRecord(input)
      ) {
        return null
      }
      switch (input.action) {
        case 'search':
          if (!Array.isArray(input.queries) || !input.queries.every(isString)) {
            return null
          }
          break
        case 'open_page':
        case 'read_link':
          if (!isString(input.url)) {
            return null
          }
          break
        case 'find_in_page':
          if (!isString(input.url) || !isString(input.pattern)) {
            return null
          }
          break
        default:
          return null
      }
      break
    }
    case 'web_search_tool_result': {
      const kind = isString(value.kind) ? value.kind : 'search'
      if (
        !isString(value.tool_use_id) ||
        !['search', 'deep_search', 'image_search', 'deep_image_search'].includes(kind) ||
        !Array.isArray(value.content)
      ) {
        return null
      }
      return {
        ...value,
        kind,
        content: value.content.flatMap((item): (WebSearchResult | WebSearchToolResultError)[] => {
          if (!isRecord(item)) {
            return []
          }
          if (item.type === 'web_search_tool_result_error') {
            return [
              {
                type: 'web_search_tool_result_error' as const,
                error_code: 'unavailable' as const,
              },
            ]
          }
          if (item.type !== 'web_search_result' || !isString(item.url)) {
            return []
          }
          return [
            {
              type: 'web_search_result' as const,
              url: item.url,
              title: isString(item.title) ? item.title : item.url,
              snippet: isString(item.snippet) ? item.snippet : '',
              site_icon: isString(item.site_icon) ? item.site_icon : null,
              site_name: isString(item.site_name) ? item.site_name : null,
              encrypted_content: isString(item.encrypted_content) ? item.encrypted_content : '',
              page_age: isNullableString(item.page_age) ? (item.page_age as string | null) : null,
            },
          ]
        }),
      } as OutputBlockStart
    }
    case 'web_fetch_tool_result': {
      const content = value.content
      const kind = isString(value.kind) ? value.kind : 'read_link'
      if (
        !isString(value.tool_use_id) ||
        !['read_link', 'deep_search'].includes(kind) ||
        !isRecord(content)
      ) {
        return null
      }
      if (content.type === 'web_fetch_tool_result_error') {
        if (!isString(content.error_code)) {
          return null
        }
      } else if (
        content.type !== 'web_fetch_result' ||
        !isString(content.url) ||
        !isRecord(content.content) ||
        !isNullableString(content.content.title) ||
        !isNullableString(content.published_at)
      ) {
        return null
      }
      return {
        ...value,
        kind,
        signature: isOptionalString(value.signature) ? value.signature : undefined,
      } as OutputBlockStart
    }
    case 'tool_use':
      // 不展示客户端工具内容；交给回复归并层关闭这条回复的续写能力。
      break
    default:
      return null
  }
  return value as OutputBlockStart
}

const readDelta = (value: unknown): ContentBlockDelta | null => {
  if (!isRecord(value)) {
    return null
  }
  switch (value.type) {
    case 'text_delta':
      return isString(value.text) ? (value as ContentBlockDelta) : null
    case 'thinking_delta':
      return isString(value.thinking) ? (value as ContentBlockDelta) : null
    case 'signature_delta':
      return isString(value.signature) ? (value as ContentBlockDelta) : null
    case 'citations_delta':
      return isCitation(value.citation) ? (value as ContentBlockDelta) : null
    case 'input_json_delta':
      return isString(value.partial_json) ? (value as ContentBlockDelta) : null
    default:
      return null
  }
}

const isUsage = (value: unknown) =>
  isRecord(value) &&
  ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens'].every(
    (key) => typeof value[key] === 'number' && Number.isFinite(value[key])
  )

/** 未识别或无法安全消费的事件静默丢弃，不影响后续有效内容与正常结束。 */
export const readMessageEvent = (value: unknown): MessageStreamEvent | null => {
  if (!isRecord(value)) {
    return null
  }
  switch (value.type) {
    case 'message_start':
      if (!isRecord(value.message)) {
        return null
      }
      return {
        ...value,
        message: {
          ...value.message,
          usage: isUsage(value.message.usage) ? value.message.usage : undefined,
        },
      } as MessageStreamEvent
    case 'content_block_start': {
      const block = readBlock(value.content_block)
      return isIndex(value.index) && block
        ? { type: 'content_block_start', index: value.index as number, content_block: block }
        : null
    }
    case 'content_block_delta': {
      const delta = readDelta(value.delta)
      return isIndex(value.index) && delta
        ? { type: 'content_block_delta', index: value.index as number, delta }
        : null
    }
    case 'content_block_stop':
      if (!isIndex(value.index)) {
        return null
      }
      break
    case 'message_delta':
      if (
        !isRecord(value.delta) ||
        !['end_turn', 'max_tokens', 'tool_use', 'refusal'].includes(
          value.delta.stop_reason as string
        )
      ) {
        return null
      }
      return {
        ...value,
        delta: {
          ...value.delta,
          title: isOptionalString(value.delta.title) ? value.delta.title : undefined,
        },
        usage: isUsage(value.usage) ? value.usage : undefined,
      } as MessageStreamEvent
    case 'message_stop':
      break
    default:
      return null
  }
  return value as MessageStreamEvent
}
