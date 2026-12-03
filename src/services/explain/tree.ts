/**
 * 问底解释树：纯类型与操作，无 React、无 IO。
 * 每条聊天消息是一棵树的虚拟根（rootId = messageId），划选产生 L1 子节点，
 * 解释里再划选产生更深层。导航状态（focusPath/selected）随树持久化。
 * 移植自 wendi web/index.html 的树模型，schema 带版本号。
 */
import type { TranslationMessage } from '../../i18n/index.js'
import { createId } from '../../utils/id.js'
import type { ApiErrorKind } from '../api/client.js'
import type { StopReason } from '../api/types.js'

export type ExplainStyle = 'casual' | 'standard' | 'rigorous'

export type ExplainStatus = 'pending' | 'streaming' | 'done' | 'stopped' | 'error'

export type ExplainError = {
  kind: ApiErrorKind
  message: string
  status?: number
  localMessage?: TranslationMessage
}

export type ExplainFollowup = {
  id: string
  question: string
  answer: string
  status: ExplainStatus
  stopReason?: StopReason
  error?: ExplainError
  createdAt: number
}

export type ExplainNode = {
  id: string
  term: string
  /** 划选所在句，创建时冻结；重讲沿用 */
  context: string
  parentTerm: string | null
  style: ExplainStyle
  text: string
  status: ExplainStatus
  stopReason?: StopReason
  error?: ExplainError
  followups: ExplainFollowup[]
  createdAt: number
  children: ExplainNode[]
}

export type RemovedEntry = { node: ExplainNode; parentId: string; removedAt: number }

export type ExplainTree = {
  schema: 'wendi.tree.v1'
  /** === messageId，IndexedDB keyPath */
  id: string
  sessionId: string
  messageId: string
  /** 虚拟根 = 聊天消息本身 */
  rootId: string
  children: ExplainNode[]
  /** [rootId, ...nodeIds]，摄像机位置 */
  focusPath: string[]
  /** parentId -> childId；缺省回退最后一个子节点 */
  selected: Record<string, string>
  removed: RemovedEntry[]
  /** 新卡默认档位 */
  style: ExplainStyle
  createdAt: number
  updatedAt: number
}

export const createTree = (sessionId: string, messageId: string): ExplainTree => {
  const now = Date.now()
  return {
    schema: 'wendi.tree.v1',
    id: messageId,
    sessionId,
    messageId,
    rootId: messageId,
    children: [],
    focusPath: [messageId],
    selected: {},
    removed: [],
    style: 'standard',
    createdAt: now,
    updatedAt: now,
  }
}

export const createNode = (
  term: string,
  context: string,
  parentTerm: string | null,
  style: ExplainStyle
): ExplainNode => ({
  id: createId(),
  term,
  context,
  parentTerm,
  style,
  text: '',
  status: 'pending',
  followups: [],
  createdAt: Date.now(),
  children: [],
})

/** 按 id 深度优先查找；null/未找到返回 null（根层） */
export const findNode = (tree: ExplainTree, id: string | null): ExplainNode | null => {
  if (id === null || id === tree.rootId) {
    return null
  }
  const walk = (nodes: ExplainNode[]): ExplainNode | null => {
    for (const node of nodes) {
      if (node.id === id) {
        return node
      }
      const found = walk(node.children)
      if (found) {
        return found
      }
    }
    return null
  }
  return walk(tree.children)
}

/** focusPath 末端节点；路径失效时回退根层 */
export const focusedNode = (tree: ExplainTree): ExplainNode | null =>
  findNode(tree, tree.focusPath[tree.focusPath.length - 1] ?? null)

export const depthOf = (path: readonly string[]): number => Math.max(0, path.length - 1)

/**
 * 沿根→目标路径结构共享克隆：未触及的节点保持原引用，
 * memo 化的卡片不会因兄弟节点流式更新而重渲染。
 */
export const updateNode = (
  tree: ExplainTree,
  nodeId: string,
  updater: (node: ExplainNode) => ExplainNode
): ExplainTree => {
  const walk = (nodes: ExplainNode[]): ExplainNode[] => {
    let changed = false
    const next = nodes.map((node) => {
      if (node.id === nodeId) {
        changed = true
        return updater(node)
      }
      const children = walk(node.children)
      if (children !== node.children) {
        changed = true
        return { ...node, children }
      }
      return node
    })
    return changed ? next : nodes
  }
  const children = walk(tree.children)
  return children === tree.children ? tree : { ...tree, children, updatedAt: Date.now() }
}

export const updateFollowup = (
  tree: ExplainTree,
  nodeId: string,
  followupId: string,
  updater: (followup: ExplainFollowup) => ExplainFollowup
): ExplainTree =>
  updateNode(tree, nodeId, (node) => ({
    ...node,
    followups: node.followups.map((f) => (f.id === followupId ? updater(f) : f)),
  }))

/** 追加子节点并选中它（不自动进入——focusPath 由调用方决定） */
export const addChild = (
  tree: ExplainTree,
  parentId: string | null,
  node: ExplainNode
): ExplainTree => {
  const key = parentId ?? tree.rootId
  const selected = { ...tree.selected, [key]: node.id }
  if (parentId === null || parentId === tree.rootId) {
    return { ...tree, children: [...tree.children, node], selected, updatedAt: Date.now() }
  }
  return {
    ...updateNode(tree, parentId, (parent) => ({ ...parent, children: [...parent.children, node] })),
    selected,
  }
}

/** 软删除：移入 removed[]，保留整棵子树供恢复 */
export const removeChild = (tree: ExplainTree, parentId: string, childId: string): ExplainTree => {
  const parent = findNode(tree, parentId)
  const node = parent
    ? parent.children.find((c) => c.id === childId)
    : tree.children.find((c) => c.id === childId)
  if (!node) {
    return tree
  }
  const without = (nodes: ExplainNode[]) => nodes.filter((c) => c.id !== childId)
  const next =
    parentId === tree.rootId
      ? { ...tree, children: without(tree.children) }
      : updateNode(tree, parentId, (p) => ({ ...p, children: without(p.children) }))
  const selected =
    next.selected[parentId] === childId
      ? Object.fromEntries(Object.entries(next.selected).filter(([key]) => key !== parentId))
      : next.selected
  return {
    ...next,
    selected,
    removed: [...next.removed, { node, parentId, removedAt: Date.now() }],
    updatedAt: Date.now(),
  }
}

/** 恢复软删除节点：原父节点还在就挂回去，否则挂到根 */
export const restoreRemoved = (tree: ExplainTree, index: number): ExplainTree => {
  const entry = tree.removed[index]
  if (!entry) {
    return tree
  }
  const removed = tree.removed.filter((_, i) => i !== index)
  const parentAlive = entry.parentId === tree.rootId || findNode(tree, entry.parentId) !== null
  const parentId = parentAlive ? entry.parentId : tree.rootId
  const next = { ...tree, removed }
  return addChild(next, parentId === tree.rootId ? null : parentId, entry.node)
}

export const purgeRemoved = (tree: ExplainTree, index: number): ExplainTree => ({
  ...tree,
  removed: tree.removed.filter((_, i) => i !== index),
  updatedAt: Date.now(),
})

/** 每房间记住选中的子卡；缺省回退最后一个（wendi 语义） */
export const selectedChild = (tree: ExplainTree, node: ExplainNode | null): ExplainNode | null => {
  const children = node ? node.children : tree.children
  if (children.length === 0) {
    return null
  }
  const key = node ? node.id : tree.rootId
  const id = tree.selected[key]
  return children.find((c) => c.id === id) ?? children[children.length - 1]
}

const settleNode = (node: ExplainNode): ExplainNode => {
  const status = node.status === 'pending' || node.status === 'streaming' ? 'stopped' : node.status
  const followups = node.followups.map((f) =>
    f.status === 'pending' || f.status === 'streaming' ? { ...f, status: 'stopped' as const } : f
  )
  const children = node.children.map(settleNode)
  return status === node.status && followups === node.followups && children === node.children
    ? node
    : { ...node, status, followups, children }
}

/**
 * 加载校验：schema 不符返回 null（调用方重建）；
 * 中断的流落定为 stopped（保留部分文本）；focusPath 失效回退根。
 */
export const normalizeTree = (record: unknown): ExplainTree | null => {
  if (typeof record !== 'object' || record === null) {
    return null
  }
  const tree = record as ExplainTree
  if (tree.schema !== 'wendi.tree.v1' || typeof tree.messageId !== 'string') {
    return null
  }
  const children = tree.children.map(settleNode)
  const validPath = [tree.rootId]
  let nodes = children
  for (const id of tree.focusPath.slice(1)) {
    const node = nodes.find((c) => c.id === id)
    if (!node) {
      break
    }
    validPath.push(id)
    nodes = node.children
  }
  return { ...tree, children, focusPath: validPath }
}