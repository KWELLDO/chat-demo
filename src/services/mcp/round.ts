import type { AssistantBlockParam, MessageStreamEvent, ToolUseBlock } from '../api/types.js'
import { MAX_INPUT } from './client.js'
import { isRecord } from './config.js'

type Block = {
  wire: Record<string, unknown>
  json: string
  closed: boolean
  invalid: boolean
}
export type Call = { block: ToolUseBlock; input: Record<string, unknown> | null }

const withinDepth = (value: unknown, depth: number): boolean => {
  if (typeof value === 'number') {
    return Number.isFinite(value)
  }
  if (Array.isArray(value) || isRecord(value)) {
    return depth > 0 && Object.values(value).every((item) => withinDepth(item, depth - 1))
  }
  return true
}

/** 严格解析，不能拿截断的前缀、数组或损坏的数据去执行默认参数调用。 */
const parseInput = ({ wire, json, closed, invalid }: Block): Record<string, unknown> | null => {
  if (!closed || invalid) {
    return null
  }
  try {
    if (json && wire.input != null && (!isRecord(wire.input) || Object.keys(wire.input).length)) {
      return null
    }
    const input: unknown = json ? JSON.parse(json) : wire.input
    // 深层嵌套经缩进会膨胀；审批必须显示完整 JSON，不能截断后仍允许执行。
    if (isRecord(input) && JSON.stringify(input).length <= MAX_INPUT && withinDepth(input, 32)) {
      return input
    }
  } catch {
    // 非法 JSON 或嵌套过深，按参数错误返回给模型。
  }
  return null
}

/** 只在本轮内重建供应商原始块，避免用 UI 归一化后的搜索结果覆盖原签名等字段。 */
export const collectRound = () => {
  const blocks = new Map<number, Block>()
  let invalid = false
  let reason: string | undefined
  let stopped = false
  const capture = (event: MessageStreamEvent | null, raw: unknown) => {
    if (!event) {
      // ping 和未识别的附加事件可忽略，但不能悄悄漏掉一段调用参数。
      if (!isRecord(raw) || raw.type === 'content_block_delta' || raw.type === 'message_delta') {
        invalid = true
      }
      return
    }
    if (event.type === 'message_delta') {
      invalid ||= reason !== undefined
      reason = event.delta.stop_reason
      return
    }
    if (event.type === 'message_stop') {
      stopped = true
      return
    }
    if (!('index' in event)) {
      return
    }
    if (reason !== undefined) {
      invalid = true
    }
    const prior = blocks.get(event.index)
    if (event.type === 'content_block_start') {
      if (prior || blocks.size >= 128 || !isRecord(raw) || !isRecord(raw.content_block)) {
        invalid = true
        return
      }
      blocks.set(event.index, {
        wire: { ...raw.content_block },
        json: '',
        closed: false,
        invalid: false,
      })
      return
    }
    if (!prior) {
      return
    }
    const { wire } = prior
    if (prior.closed) {
      prior.invalid = true
      return
    }
    if (event.type === 'content_block_stop') {
      prior.closed = true
      if (wire.type === 'server_tool_use' && prior.json) {
        wire.input = parseInput(prior) ?? wire.input
      }
      return
    }
    const { delta } = event
    if (delta.type === 'input_json_delta') {
      if (prior.json.length + delta.partial_json.length > MAX_INPUT) {
        prior.invalid = true
      } else if (!prior.invalid) {
        prior.json += delta.partial_json
      }
    } else if (wire.type === 'tool_use') {
      prior.invalid = true
    } else if (delta.type === 'text_delta') {
      wire.text = String(wire.text ?? '') + delta.text
    } else if (delta.type === 'thinking_delta') {
      wire.thinking = String(wire.thinking ?? '') + delta.thinking
    } else if (delta.type === 'signature_delta') {
      wire.signature = String(wire.signature ?? '') + delta.signature
    } else if (delta.type === 'citations_delta') {
      wire.citations = [...(Array.isArray(wire.citations) ? wire.citations : []), delta.citation]
    }
  }

  const finish = (seenIds: Set<string>) => {
    const content: AssistantBlockParam[] = []
    const calls: Call[] = []
    for (const entry of blocks.values()) {
      const { wire } = entry
      if (wire.type !== 'tool_use') {
        content.push(wire as AssistantBlockParam)
        continue
      }
      const { id, name } = wire
      if (
        typeof id !== 'string' ||
        !id ||
        id.length > 256 ||
        seenIds.has(id) ||
        typeof name !== 'string' ||
        !/^[\w-]{1,128}$/.test(name) ||
        calls.length >= 8
      ) {
        invalid = true
        continue
      }
      seenIds.add(id)
      const input = parseInput(entry)
      const block: ToolUseBlock = { type: 'tool_use', id, name, input: input ?? {} }
      content.push(block)
      calls.push({ block, input })
    }
    return {
      content,
      calls,
      reason,
      valid: stopped && !invalid && reason === 'tool_use' && calls.length > 0,
    }
  }
  return { capture, finish }
}
