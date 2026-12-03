import { formatDate } from '../../utils/format.js'
import * as db from './db.js'
import type { ExportFormat } from './exportFormats.js'
import type { ImportProgressCallback } from './history/importArchive.js'
import { replaceHistory, useChatStore } from './store.js'
import type { Session } from './types.js'

export { BackupError } from './history/errors.js'

// 导入、导出与全部删除串行处理，避免读取归档时数据被清空或两个替换事务交错。
let backupQueue: Promise<unknown> = Promise.resolve()

const enqueueBackup = <T>(run: () => Promise<T>): Promise<T> => {
  const task = backupQueue.then(run)
  backupQueue = task.catch(() => {})
  return task
}

const backupFileName = (date: Date, ext = 'zip') => `deepseek_data-${formatDate(date)}.${ext}`

/** 读取选中会话的完整内容（列表快照 + 逐条加载） */
const readChosenSessions = async (ids?: readonly string[]): Promise<Session[]> => {
  const { sessions, sessionCache } = useChatStore.getState()
  const chosen = ids ? sessions.filter((summary) => ids.includes(summary.id)) : sessions
  if (chosen.length === 0) {
    throw new Error('No sessions selected for export')
  }
  const result: Session[] = []
  for (const summary of chosen) {
    const session = Object.hasOwn(sessionCache, summary.id)
      ? sessionCache[summary.id]
      : await db.loadSession(summary.id)
    if (!session) {
      throw new Error(`History session disappeared during export: ${summary.id}`)
    }
    result.push({ ...session, ...summary })
  }
  return result
}

/** 导出为历史会话导出格式的 ZIP，可再次导入；ids 为空导出全部，否则只导出选中的会话。 */
export const exportSessions = (ids?: readonly string[]): Promise<{ name: string; blob: Blob }> =>
  enqueueBackup(async () => {
    const sessions = await readChosenSessions(ids)
    async function* iterate(): AsyncGenerator<Session> {
      yield* sessions
    }
    const { exportArchive } = await import('./history/exportArchive.js')
    const now = new Date()
    const blob = await exportArchive(iterate())
    return { name: backupFileName(now), blob }
  })

/** 按指定格式导出选中会话（md / json / html） */
export const exportSessionsAs = (
  format: Exclude<ExportFormat, 'zip'>,
  ids?: readonly string[]
): Promise<{ name: string; blob: Blob }> =>
  enqueueBackup(async () => {
    const sessions = await readChosenSessions(ids)
    const { renderMarkdown, renderJson, renderHtml } = await import('./exportFormats.js')
    const render = format === 'md' ? renderMarkdown : format === 'json' ? renderJson : renderHtml
    const content = render(sessions)
    const mime = format === 'md' ? 'text/markdown' : format === 'json' ? 'application/json' : 'text/html'
    const blob = new Blob([content], { type: `${mime};charset=utf-8` })
    return { name: backupFileName(new Date(), format), blob }
  })

/** 导出全部历史对话。 */
export const exportHistory = (): Promise<{ name: string; blob: Blob }> => exportSessions()

/**
 * 确认覆盖后调用：先检查 ZIP 格式与版本，校验失败时保留正在生成的回答；
 * 通过后从 ZIP 流式写入暂存，成功才替换原有会话与图片原件。返回导入的会话数。
 */
export const importHistory = (file: File, onProgress?: ImportProgressCallback): Promise<number> =>
  enqueueBackup(async () => {
    const { checkArchiveFormat, importArchive } = await import('./history/importArchive.js')
    await checkArchiveFormat(file)
    return replaceHistory(() => importArchive(file, onProgress))
  })

/** 确认删除后调用：以空历史原子替换全部本地会话与附件，保留 API Key 和其他设置。 */
export const clearHistory = (): Promise<void> =>
  enqueueBackup(async () => {
    await replaceHistory(async () => {})
  })
