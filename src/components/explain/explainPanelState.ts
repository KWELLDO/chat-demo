/**
 * 问底面板编排：树状态 + 流式解释 + 持久化调度。
 * 约定参照 chat/store.ts：plain create + 导出命令函数 + 模块级 Map 记账；
 * 流式 rAF 批量刷新，updateNode 结构共享保证只有流式卡重渲染。
 * 关面板流继续后台跑；会话切换全部中止并落定保存。
 */
import { create } from 'zustand'
import { ApiError } from '../../services/api/client.js'
import type { StopReason } from '../../services/api/types.js'
import * as db from '../../services/chat/db.js'
import { streamExplanation, streamFollowup } from '../../services/explain/api.js'
import type { ExplainTarget } from '../../services/explain/selection.js'
import {
  addChild,
  createNode,
  createTree,
  findNode,
  focusedNode,
  normalizeTree,
  purgeRemoved,
  removeChild,
  restoreRemoved,
  updateFollowup,
  updateNode,
  type ExplainNode,
  type ExplainStyle,
  type ExplainTree,
} from '../../services/explain/tree.js'
import { createId } from '../../utils/id.js'
import { ensureApiKey } from '../settings/settingsDialogState.js'
import { closeSearchPanel } from '../search/searchPanelState.js'
import { showToast } from '../base/toastState.js'

type BubbleInfo = { term: string; context: string; target: ExplainTarget }

type ExplainPanelState = {
  sessionId: string | null
  /** 非 null = 面板打开在这条消息的树上 */
  messageId: string | null
  tree: ExplainTree | null
  loading: boolean
  loadError: boolean
  /** 层切换动画方向 */
  nav: 'enter' | 'back' | null
  navSeq: number
  bubble: BubbleInfo | null
}

export const useExplainPanel = create<ExplainPanelState>(() => ({
  sessionId: null,
  messageId: null,
  tree: null,
  loading: false,
  loadError: false,
  nav: null,
  navSeq: 0,
  bubble: null,
}))

const { getState: get, setState: set } = useExplainPanel

// ---------- 模块级记账（非响应式） ----------

const controllers = new Map<string, AbortController>()
/** streamId -> messageId，用于判断树是否还有活跃流 */
const streamOwners = new Map<string, string>()
const liveTrees = new Map<string, ExplainTree>()
const treeLoads = new Map<string, Promise<ExplainTree>>()
const saveTimers = new Map<string, number>()
const dirtyTrees = new Set<string>()
/** layer:{nodeId} / list:{nodeId} → scrollTop，跨层切换保持滚动位置 */
export const scrollPositions = new Map<string, number>()
export const followupDrafts = new Map<string, string>()
let bubbleRange: Range | null = null

export const getBubbleRange = () => bubbleRange

// ---------- 持久化 ----------

const mirror = (tree: ExplainTree) => {
  if (get().messageId === tree.messageId) {
    set({ tree })
  }
}

const saveTreeNow = (messageId: string) => {
  const timer = saveTimers.get(messageId)
  if (timer !== undefined) {
    clearTimeout(timer)
    saveTimers.delete(messageId)
  }
  dirtyTrees.delete(messageId)
  const tree = liveTrees.get(messageId)
  if (!tree) {
    return
  }
  db.saveExplainTree(tree).catch(db.reportStorageError('saveExplainTree'))
}

const markDirty = (messageId: string) => {
  dirtyTrees.add(messageId)
  if (saveTimers.has(messageId)) {
    return
  }
  saveTimers.set(
    messageId,
    window.setTimeout(() => saveTreeNow(messageId), 300)
  )
}

const patchTree = (messageId: string, updater: (tree: ExplainTree) => ExplainTree) => {
  const tree = liveTrees.get(messageId)
  if (!tree) {
    return
  }
  const next = updater(tree)
  if (next === tree) {
    return
  }
  liveTrees.set(messageId, next)
  mirror(next)
  markDirty(messageId)
}

const patchNode = (
  messageId: string,
  nodeId: string,
  updater: (node: ExplainNode) => ExplainNode
) => patchTree(messageId, (tree) => updateNode(tree, nodeId, updater))

/** 流全部结束且面板没开在这棵树上时释放内存记录 */
const cleanupLiveTree = (messageId: string) => {
  if (get().messageId === messageId) {
    return
  }
  for (const owner of streamOwners.values()) {
    if (owner === messageId) {
      return
    }
  }
  liveTrees.delete(messageId)
}

const flushAll = () => {
  for (const messageId of [...dirtyTrees]) {
    saveTreeNow(messageId)
  }
}

/** pagehide / 页面隐藏时落盘；返回清理函数（App effect 用） */
export const bindExplainPersistence = () => {
  const flush = () => flushAll()
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      flush()
    }
  }
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', flush)
  return () => {
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('pagehide', flush)
  }
}

// ---------- 打开 / 关闭 ----------

const loadTree = (sessionId: string, messageId: string): Promise<ExplainTree> => {
  const existing = liveTrees.get(messageId)
  if (existing) {
    return Promise.resolve(existing)
  }
  let pending = treeLoads.get(messageId)
  if (!pending) {
    pending = db
      .loadExplainTree(messageId)
      .then((record) => normalizeTree(record) ?? createTree(sessionId, messageId))
      .catch((error: unknown) => {
        db.reportStorageError('loadExplainTree')(error)
        return createTree(sessionId, messageId)
      })
      .then((tree) => {
        liveTrees.set(messageId, tree)
        treeLoads.delete(messageId)
        return tree
      })
    treeLoads.set(messageId, pending)
  }
  return pending
}

export const openExplainPanel = async (sessionId: string, messageId: string) => {
  closeSearchPanel()
  const current = get()
  if (current.messageId === messageId && current.tree) {
    return
  }
  set({ sessionId, messageId, loading: true, loadError: false, nav: null })
  const tree = await loadTree(sessionId, messageId)
  // 加载期间可能已关闭或切换
  if (get().messageId !== messageId) {
    return
  }
  set({ tree, loading: false })
}

export const closeExplainPanel = () => {
  const { messageId } = get()
  if (messageId) {
    saveTreeNow(messageId)
  }
  set({ sessionId: null, messageId: null, tree: null, loading: false, loadError: false, nav: null })
  hideBubble()
}

/** 会话切换：中止全部流（各自的 finally 落定保存），重置视图 */
export const abortAllExplanations = () => {
  for (const controller of controllers.values()) {
    controller.abort()
  }
  flushAll()
  set({ sessionId: null, messageId: null, tree: null, loading: false, loadError: false, nav: null })
  hideBubble()
}

// ---------- 划选入口 ----------

export const setBubble = (info: BubbleInfo, range: Range) => {
  bubbleRange = range
  set({ bubble: info })
}

export const hideBubble = () => {
  bubbleRange = null
  if (get().bubble) {
    set({ bubble: null })
  }
}

/** 气泡点击：门槛 → 清选区 → 解析目标 → 建卡流式。预览目标先进入该层再解释 */
export const explainSelection = async (info: BubbleInfo) => {
  if (!ensureApiKey()) {
    return
  }
  hideBubble()
  document.getSelection()?.removeAllRanges()
  const { target, term, context } = info
  if (target.kind === 'message') {
    await openExplainPanel(target.sessionId, target.messageId)
    addExplanation(target.messageId, null, term, context)
    return
  }
  const { messageId } = target
  if (get().messageId !== messageId) {
    return
  }
  if (target.kind === 'preview') {
    enterNode(target.childId)
    addExplanation(messageId, target.childId, term, context)
    return
  }
  addExplanation(messageId, target.nodeId, term, context)
}

/** 新卡自动选中但不自动进入（wendi 语义） */
const addExplanation = (
  messageId: string,
  parentId: string | null,
  term: string,
  context: string
) => {
  const tree = liveTrees.get(messageId)
  if (!tree) {
    return
  }
  const parent = parentId ? findNode(tree, parentId) : null
  const node = createNode(term, context, parent?.term ?? null, tree.style)
  patchTree(messageId, (t) => addChild(t, parentId, node))
  startNodeStream(messageId, node.id)
}

// ---------- 导航 ----------

const navigate = (messageId: string, focusPath: string[], nav: 'enter' | 'back') => {
  patchTree(messageId, (tree) => ({ ...tree, focusPath }))
  set((state) => ({ nav, navSeq: state.navSeq + 1 }))
}

export const enterNode = (childId: string) => {
  const { messageId, tree } = get()
  if (!messageId || !tree) {
    return
  }
  const parent = focusedNode(tree)
  const children = parent ? parent.children : tree.children
  if (!children.some((c) => c.id === childId)) {
    return
  }
  navigate(messageId, [...tree.focusPath, childId], 'enter')
}

export const goBack = () => {
  const { messageId, tree } = get()
  if (!messageId || !tree) {
    return
  }
  if (tree.focusPath.length <= 1) {
    closeExplainPanel()
    return
  }
  navigate(messageId, tree.focusPath.slice(0, -1), 'back')
}

export const jumpToCrumb = (index: number) => {
  const { messageId, tree } = get()
  if (!messageId || !tree || index >= tree.focusPath.length - 1) {
    return
  }
  navigate(messageId, tree.focusPath.slice(0, index + 1), 'back')
}

export const selectChild = (parentId: string, childId: string) => {
  const { messageId } = get()
  if (messageId) {
    patchTree(messageId, (tree) => ({ ...tree, selected: { ...tree.selected, [parentId]: childId } }))
  }
}

export const setExplainStyle = (style: ExplainStyle) => {
  const { messageId } = get()
  if (messageId) {
    patchTree(messageId, (tree) => ({ ...tree, style }))
  }
}

// ---------- 软删除 / 恢复 ----------

const abortSubtree = (node: ExplainNode) => {
  controllers.get(node.id)?.abort()
  for (const followup of node.followups) {
    controllers.get(followup.id)?.abort()
  }
  for (const child of node.children) {
    abortSubtree(child)
  }
}

export const removeExplanation = (parentId: string, childId: string) => {
  const { messageId, tree } = get()
  if (!messageId || !tree) {
    return
  }
  const parent = findNode(tree, parentId)
  const node = (parent ? parent.children : tree.children).find((c) => c.id === childId)
  if (node) {
    abortSubtree(node)
  }
  patchTree(messageId, (t) => removeChild(t, parentId, childId))
}

export const restoreExplanation = (index: number) => {
  const { messageId } = get()
  if (messageId) {
    patchTree(messageId, (tree) => restoreRemoved(tree, index))
  }
}

export const purgeExplanation = (index: number) => {
  const { messageId } = get()
  if (messageId) {
    patchTree(messageId, (tree) => purgeRemoved(tree, index))
  }
}

// ---------- 流式编排 ----------

const toExplainError = (error: unknown) => {
  const apiError = error instanceof ApiError ? error : null
  return {
    kind: apiError?.kind ?? ('network' as const),
    message: apiError?.message ?? String(error),
    status: apiError?.status,
    localMessage: apiError?.localMessage,
  }
}

type StreamResult = {
  text: string
  stopReason?: StopReason
  aborted: boolean
  error?: unknown
  /** rAF 批量刷新中的中间态 */
  streaming?: boolean
}

const startStream = (
  messageId: string,
  streamId: string,
  run: (signal: AbortSignal, onDelta: (text: string) => void) => Promise<{ stopReason?: StopReason }>,
  settle: (result: StreamResult) => void
) => {
  controllers.get(streamId)?.abort()
  const controller = new AbortController()
  controllers.set(streamId, controller)
  streamOwners.set(streamId, messageId)
  let text = ''
  let frame = 0
  const flush = () => {
    frame = 0
    settle({ text, aborted: false, streaming: true })
  }
  void (async () => {
    try {
      const { stopReason } = await run(controller.signal, (delta) => {
        text += delta
        if (document.visibilityState === 'hidden') {
          flush()
        } else {
          frame ||= requestAnimationFrame(flush)
        }
      })
      if (frame) {
        cancelAnimationFrame(frame)
      }
      settle({ text, stopReason, aborted: false })
      if (stopReason === 'max_tokens') {
        showToast({ key: 'explainTruncated' })
      }
    } catch (error) {
      if (frame) {
        cancelAnimationFrame(frame)
      }
      settle({ text, aborted: controller.signal.aborted, error })
    } finally {
      controllers.delete(streamId)
      streamOwners.delete(streamId)
      saveTreeNow(messageId)
      cleanupLiveTree(messageId)
    }
  })()
}

const startNodeStream = (messageId: string, nodeId: string) => {
  const tree = liveTrees.get(messageId)
  const node = tree && findNode(tree, nodeId)
  if (!tree || !node) {
    return
  }
  const { term, context, style } = node
  patchNode(messageId, nodeId, (n) => ({
    ...n,
    status: 'pending',
    text: '',
    error: undefined,
    stopReason: undefined,
  }))
  startStream(
    messageId,
    nodeId,
    (signal, onDelta) => streamExplanation({ term, context, style, signal, onDelta }),
    ({ text, stopReason, aborted, error, streaming }) => {
      patchNode(messageId, nodeId, (n) => {
        if (streaming) {
          return { ...n, text, status: 'streaming' }
        }
        if (aborted) {
          return { ...n, text, status: 'stopped' }
        }
        if (error !== undefined) {
          return { ...n, text, status: 'error', error: toExplainError(error) }
        }
        const refused = stopReason === 'refusal'
        return {
          ...n,
          text: refused ? '' : text,
          status: 'done',
          stopReason,
        }
      })
    }
  )
}

export const reExplain = (nodeId: string) => {
  const { messageId, tree } = get()
  if (!messageId || !tree) {
    return
  }
  patchNode(messageId, nodeId, (n) => ({ ...n, style: tree.style }))
  startNodeStream(messageId, nodeId)
}

export const stopExplanation = (streamId: string) => {
  controllers.get(streamId)?.abort()
}

// ---------- 追问 ----------

export const sendFollowup = (nodeId: string, question: string) => {
  const trimmed = question.trim()
  const { messageId, tree } = get()
  if (!trimmed || !messageId || !tree) {
    return
  }
  const node = findNode(tree, nodeId)
  if (!node) {
    return
  }
  const followupId = createId()
  patchNode(messageId, nodeId, (n) => ({
    ...n,
    followups: [
      ...n.followups,
      { id: followupId, question: trimmed, answer: '', status: 'pending', createdAt: Date.now() },
    ],
  }))
  followupDrafts.delete(nodeId)
  const { term } = node
  const previous = node.text
  startStream(
    messageId,
    followupId,
    (signal, onDelta) => streamFollowup({ term, previous, question: trimmed, signal, onDelta }),
    ({ text, stopReason, aborted, error, streaming }) => {
      patchTree(messageId, (t) =>
        updateFollowup(t, nodeId, followupId, (f) => {
          if (streaming) {
            return { ...f, answer: text, status: 'streaming' }
          }
          if (aborted) {
            return { ...f, answer: text, status: 'stopped' }
          }
          if (error !== undefined) {
            return { ...f, answer: text, status: 'error', error: toExplainError(error) }
          }
          const refused = stopReason === 'refusal'
          return {
            ...f,
            answer: refused ? '' : text,
            status: 'done',
            stopReason,
          }
        })
      )
    }
  )
}