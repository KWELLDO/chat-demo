/**
 * 问底解释请求：无状态两消息调用（term + 所在句；追问 = term + 已有解释 + 问题），
 * 复用聊天的 streamMessage 与当前模型/端点/Key，不传树与祖先路径。
 * 参数移植 wendi：temperature 0.4、max_tokens 1600。
 */
import { useSettings } from '../settings.js'
import { streamMessage } from '../api/client.js'
import type { CreateMessageRequest, StopReason } from '../api/types.js'
import {
  buildExplainSystem,
  buildExplainUser,
  buildFollowupSystem,
  buildFollowupUser,
} from './prompts.js'
import type { ExplainStyle } from './tree.js'

const EXPLAIN_OVERRIDES = { maxTokens: 1600, temperature: 0.4 }

const baseBody = (system: string, userContent: string): CreateMessageRequest => ({
  model: useSettings.getState().model ?? 'deepseek-flash',
  system,
  messages: [{ role: 'user', content: userContent }],
  thinking: { type: 'disabled' },
  tools: [],
  safety_check: { level: 'high' },
})

const consume = async (
  body: CreateMessageRequest,
  signal: AbortSignal,
  onDelta: (text: string) => void
): Promise<{ stopReason?: StopReason }> => {
  let stopReason: StopReason | undefined
  const { apiKey } = useSettings.getState()
  for await (const event of streamMessage(apiKey ?? '', body, signal, EXPLAIN_OVERRIDES)) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      onDelta(event.delta.text)
    }
    if (event.type === 'message_delta') {
      stopReason = event.delta.stop_reason
    }
  }
  return { stopReason }
}

export const streamExplanation = (options: {
  term: string
  context: string
  style: ExplainStyle
  signal: AbortSignal
  onDelta: (text: string) => void
}): Promise<{ stopReason?: StopReason }> => {
  const { locale } = useSettings.getState()
  return consume(
    baseBody(
      buildExplainSystem(options.style, locale),
      buildExplainUser(options.term, options.context)
    ),
    options.signal,
    options.onDelta
  )
}

export const streamFollowup = (options: {
  term: string
  previous: string
  question: string
  signal: AbortSignal
  onDelta: (text: string) => void
}): Promise<{ stopReason?: StopReason }> => {
  const { locale } = useSettings.getState()
  return consume(
    baseBody(
      buildFollowupSystem(locale),
      buildFollowupUser(options.term, options.previous, options.question)
    ),
    options.signal,
    options.onDelta
  )
}