import { showToast } from '../../components/base/toastState.js'
import { translate } from '../../i18n/index.js'
import { normalizeSession } from './branches.js'
import * as db from './db.js'
import {
  buildConversationMarkdown,
  MARKDOWN_EXPORT_MAX_BYTES,
  MARKDOWN_EXPORT_MIME,
  type MarkdownExport,
} from './markdownExport.js'
import { useChatStore } from './store.js'
import type { Session } from './types.js'

/** Android WebView 外壳注入的桥；返回 JSON 字符串：{ok:true,path} 或 {ok:false,error} */
type NativeFileBridge = {
  saveTextFile?: (name: string, mime: string, content: string) => string
}

export type MarkdownSaveResult = { path: string; via: 'native' | 'download' }

export class MarkdownExportError extends Error {
  readonly code: 'too-large' | 'native'
  readonly limitMb?: number

  constructor(code: 'too-large' | 'native', message: string, limitMb?: number) {
    super(message)
    this.name = 'MarkdownExportError'
    this.code = code
    this.limitMb = limitMb
  }
}

const nativeBridge = () => (window as Window & { ChatDemoNative?: NativeFileBridge }).ChatDemoNative

type BridgeResult = { ok?: boolean; path?: string; error?: string }

const parseBridgeResult = (raw: string): BridgeResult => {
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed !== null && typeof parsed === 'object' ? (parsed as BridgeResult) : {}
  } catch {
    return {}
  }
}

/**
 * 保存 Markdown：APK 内优先走原生桥（写入共享 Downloads），浏览器用 Blob + <a download>。
 * 原生桥接收整段字符串，超大内容直接报错说明上限，而不是静默截断。
 */
export const saveMarkdownExport = (exported: MarkdownExport): MarkdownSaveResult => {
  const bridge = nativeBridge()
  const saveTextFile = bridge?.saveTextFile
  if (typeof saveTextFile === 'function') {
    const size = new Blob([exported.content]).size
    if (size > MARKDOWN_EXPORT_MAX_BYTES) {
      throw new MarkdownExportError(
        'too-large',
        `Markdown export is ${size} bytes; native bridge limit is ${MARKDOWN_EXPORT_MAX_BYTES} bytes`,
        Math.round(MARKDOWN_EXPORT_MAX_BYTES / (1024 * 1024))
      )
    }
    const result = parseBridgeResult(
      saveTextFile(exported.fileName, MARKDOWN_EXPORT_MIME, exported.content)
    )
    if (result.ok !== true) {
      throw new MarkdownExportError(
        'native',
        result.error || translate('exportMarkdownNativeFailed')
      )
    }
    return { path: result.path || exported.fileName, via: 'native' }
  }

  const blob = new Blob([exported.content], { type: MARKDOWN_EXPORT_MIME })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = exported.fileName
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return { path: exported.fileName, via: 'download' }
}

const loadSession = async (id: string): Promise<Session | null> => {
  const { sessionCache } = useChatStore.getState()
  if (Object.hasOwn(sessionCache, id)) {
    return sessionCache[id]
  }
  const stored = await db.loadSession(id)
  return stored ? normalizeSession(stored) : null
}

const showExportError = (error: unknown) => {
  if (error instanceof MarkdownExportError && error.code === 'too-large') {
    showToast({
      type: 'error',
      key: 'exportMarkdownTooLarge',
      params: { limit: error.limitMb ?? Math.round(MARKDOWN_EXPORT_MAX_BYTES / (1024 * 1024)) },
    })
    return
  }
  showToast({
    type: 'error',
    key: 'exportMarkdownFailed',
    params: { message: error instanceof Error ? error.message : String(error) },
  })
}

/**
 * 导出当前会话（传入 id 时从缓存或 IndexedDB 读取，未打开的会话也能从侧边栏直接导出）。
 * 成功/失败都用当前语言的 toast 说明；原生保存时附上真实路径。
 */
export const exportConversationMarkdown = async (target: Session | string): Promise<boolean> => {
  try {
    const session = typeof target === 'string' ? await loadSession(target) : target
    if (!session) {
      throw new Error(translate('sessionLoadFailed'))
    }
    const exported = buildConversationMarkdown(session)
    const result = saveMarkdownExport(exported)
    showToast({ key: 'exportMarkdownSaved', params: { path: result.path } })
    return true
  } catch (error) {
    showExportError(error)
    return false
  }
}
