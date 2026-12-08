/**
 * 打开会话后要定位到哪条消息。
 *
 * 搜索结果点击时消息可能还没从 IndexedDB 读出来，所以只记一个待办，
 * MessageList 在目标会话渲染出来后再取走并滚动。
 */
let pending: { sessionId: string; messageId: string } | null = null

export const requestScrollToMessage = (sessionId: string, messageId: string) => {
  pending = { sessionId, messageId }
}

/** 取走属于该会话的定位请求；别的会话不会消费它 */
export const takeScrollTarget = (sessionId: string) => {
  if (!pending || pending.sessionId !== sessionId) {
    return null
  }
  const target = pending
  pending = null
  return target
}
