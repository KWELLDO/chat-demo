import { create } from 'zustand'
import { getAbortReason, throwIfAborted } from '../../utils/abort.js'
import { createId } from '../../utils/id.js'
import type { McpFailure } from './client.js'

/** 仅保存本次授权要显示的内容，不把包含凭据的连接对象放进 UI 队列。 */
export type Approval = {
  id: string
  sessionId: string
  server: string
  url: string
  tool: string
  parameters: string
  decide: (allow: boolean) => void
  stop: () => void
}

export const useApprovals = create<{ queue: Approval[] }>(() => ({ queue: [] }))

export const requestApproval = (
  details: Omit<Approval, 'id' | 'decide' | 'stop'>,
  controller: AbortController
): Promise<boolean> => {
  const { signal } = controller
  throwIfAborted(signal)
  return new Promise((resolve, reject) => {
    const id = createId()
    const finish = () => {
      signal.removeEventListener('abort', abort)
      useApprovals.setState(({ queue }) => ({ queue: queue.filter((item) => item.id !== id) }))
    }
    const abort = () => {
      finish()
      reject(getAbortReason(signal))
    }
    const decide = (allow: boolean) => {
      if (useApprovals.getState().queue[0]?.id !== id) {
        return
      }
      finish()
      resolve(allow)
    }
    signal.addEventListener('abort', abort, { once: true })
    const item = { ...details, id, decide, stop: () => controller.abort() }
    useApprovals.setState(({ queue }) => ({ queue: [...queue, item] }))
  })
}

export type McpNotice = 'changed' | 'unavailable' | 'unsupported' | 'limit' | 'invalid' | 'failed'
export const useMcpNotice = create<{ last?: { code: McpNotice; reason?: McpFailure } }>(() => ({}))
export const notify = (code: McpNotice, reason?: McpFailure) =>
  useMcpNotice.setState({ last: { code, reason } })
