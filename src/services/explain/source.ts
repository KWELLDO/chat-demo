/** 面板根层与导出用的原消息正文：用户取 content，助手取回复视图的 markdown */
import { buildReplyView } from '../chat/view.js'
import type { Message } from '../chat/types.js'
import type { ExplainSourceMessage } from './export.js'

export const explainSourceMessage = (message: Message): ExplainSourceMessage =>
  message.role === 'user'
    ? { role: 'user', content: message.content }
    : { role: 'assistant', content: buildReplyView(message, false).answer?.markdown ?? '' }