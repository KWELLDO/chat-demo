import { create } from 'zustand'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { BinaryFiles } from '@excalidraw/excalidraw/types'
import { exportSceneToDataUrl } from './exportImage.js'
import { sceneToMermaid } from './mermaid.js'
import {
  deleteStoredWhiteboard,
  clearStoredWhiteboards,
  loadStoredWhiteboard,
  saveStoredWhiteboard,
} from './persist.js'
import {
  extractSemanticGraph,
  getSceneStats,
  hasSceneContent,
  sceneSignature,
  type WhiteboardExportFormat,
  type WhiteboardScene,
  type WhiteboardSceneStats,
} from './scene.js'

type WhiteboardStatus = 'idle' | 'loading' | 'ready'

export type WhiteboardEntry = {
  status: WhiteboardStatus
  scene: WhiteboardScene
  format: WhiteboardExportFormat
  mermaidSource: string
  sourceRevision: number
  revision: number
  appliedRevision: number | null
  attachmentId: string | null
  stats: WhiteboardSceneStats
  hasContent: boolean
  thumbnail: string
  signature: string
}

const EMPTY_SCENE: WhiteboardScene = { elements: [], files: {} }

const EMPTY_STATS: WhiteboardSceneStats = {
  shapes: 0,
  labels: 0,
  edges: 0,
  freehand: 0,
  unboundArrows: 0,
}

const EMPTY_ENTRY: WhiteboardEntry = {
  status: 'idle',
  scene: EMPTY_SCENE,
  format: 'both',
  mermaidSource: '',
  sourceRevision: -1,
  revision: 0,
  appliedRevision: null,
  attachmentId: null,
  stats: EMPTY_STATS,
  hasContent: false,
  thumbnail: '',
  signature: '',
}

const FORMATS = new Set<WhiteboardExportFormat>(['image', 'mermaid', 'both'])
const SAVE_DELAY = 420
const THUMBNAIL_DELAY = 900

const saveTimers = new Map<string, ReturnType<typeof setTimeout>>()
const thumbnailTimers = new Map<string, ReturnType<typeof setTimeout>>()
const generations = new Map<string, number>()
const loadPromises = new Map<string, Promise<void>>()

const generationOf = (key: string) => generations.get(key) ?? 0

const bumpGeneration = (key: string) => {
  const next = generationOf(key) + 1
  generations.set(key, next)
  return next
}

const clearTimer = (timers: Map<string, ReturnType<typeof setTimeout>>, key: string) => {
  const timer = timers.get(key)
  if (timer !== undefined) {
    clearTimeout(timer)
    timers.delete(key)
  }
}

const sameStats = (a: WhiteboardSceneStats, b: WhiteboardSceneStats) =>
  a.shapes === b.shapes &&
  a.labels === b.labels &&
  a.edges === b.edges &&
  a.freehand === b.freehand &&
  a.unboundArrows === b.unboundArrows

type WhiteboardState = { drafts: Map<string, WhiteboardEntry> }

export const useWhiteboardStore = create<WhiteboardState>(() => ({ drafts: new Map() }))

export const whiteboardKey = (sessionId: string | null) => sessionId ?? 'new'

export const getWhiteboardEntry = (sessionId: string | null): WhiteboardEntry =>
  useWhiteboardStore.getState().drafts.get(whiteboardKey(sessionId)) ?? EMPTY_ENTRY

export const getWhiteboardScene = (sessionId: string | null): WhiteboardScene =>
  getWhiteboardEntry(sessionId).scene

const setEntry = (
  key: string,
  update: (entry: WhiteboardEntry) => WhiteboardEntry
): WhiteboardEntry => {
  let next = EMPTY_ENTRY
  useWhiteboardStore.setState((state) => {
    next = update(state.drafts.get(key) ?? EMPTY_ENTRY)
    const drafts = new Map(state.drafts)
    drafts.set(key, next)
    return { drafts }
  })
  return next
}

const flushSave = async (key: string, generation: number) => {
  const entry = useWhiteboardStore.getState().drafts.get(key)
  if (!entry || entry.status !== 'ready') {
    return
  }
  const snapshot = entry
  if (!snapshot.hasContent) {
    await deleteStoredWhiteboard(key)
    return
  }
  await saveStoredWhiteboard({
    key,
    elements: snapshot.scene.elements,
    files: snapshot.scene.files,
    format: snapshot.format,
    mermaidSource: snapshot.mermaidSource,
    sourceRevision: snapshot.sourceRevision,
    revision: snapshot.revision,
    attachmentId: snapshot.attachmentId,
    thumbnail: snapshot.thumbnail,
    updatedAt: Date.now(),
  })
  if (generationOf(key) !== generation) {
    await deleteStoredWhiteboard(key)
  }
}

const scheduleSave = (key: string) => {
  clearTimer(saveTimers, key)
  const generation = generationOf(key)
  saveTimers.set(
    key,
    setTimeout(() => {
      saveTimers.delete(key)
      void flushSave(key, generation)
    }, SAVE_DELAY)
  )
}

const generateThumbnail = async (key: string, revision: number, generation: number) => {
  const entry = useWhiteboardStore.getState().drafts.get(key)
  if (!entry || entry.revision !== revision || entry.status !== 'ready') {
    return
  }
  let thumbnail = ''
  try {
    thumbnail = entry.hasContent ? await exportSceneToDataUrl(entry.scene) : ''
  } catch {
    return
  }
  if (generationOf(key) !== generation) {
    return
  }
  const current = useWhiteboardStore.getState().drafts.get(key)
  if (!current || current.revision !== revision) {
    return
  }
  setEntry(key, (value) => ({ ...value, thumbnail }))
  scheduleSave(key)
}

const scheduleThumbnail = (key: string) => {
  clearTimer(thumbnailTimers, key)
  const generation = generationOf(key)
  thumbnailTimers.set(
    key,
    setTimeout(() => {
      thumbnailTimers.delete(key)
      const entry = useWhiteboardStore.getState().drafts.get(key)
      if (entry) {
        void generateThumbnail(key, entry.revision, generation)
      }
    }, THUMBNAIL_DELAY)
  )
}

export const refreshWhiteboardThumbnail = (sessionId: string | null) => {
  const key = whiteboardKey(sessionId)
  const entry = useWhiteboardStore.getState().drafts.get(key)
  if (!entry || entry.status !== 'ready') {
    return
  }
  void generateThumbnail(key, entry.revision, generationOf(key))
}

/** 页面离开或切到后台时立即落盘，避免防抖窗口内的最后一笔丢失。 */
export const flushWhiteboardSave = (sessionId: string | null) => {
  const key = whiteboardKey(sessionId)
  const entry = useWhiteboardStore.getState().drafts.get(key)
  if (!entry || entry.status !== 'ready') {
    return
  }
  clearTimer(saveTimers, key)
  void flushSave(key, generationOf(key))
}

const normalizeStored = (stored: Awaited<ReturnType<typeof loadStoredWhiteboard>>) => {
  if (!stored) {
    return null
  }
  const elements = Array.isArray(stored.elements) ? stored.elements : []
  const files =
    stored.files && typeof stored.files === 'object'
      ? (stored.files as BinaryFiles)
      : ({} as BinaryFiles)
  const scene: WhiteboardScene = { elements, files }
  return {
    scene,
    format: FORMATS.has(stored.format) ? stored.format : 'both',
    mermaidSource: typeof stored.mermaidSource === 'string' ? stored.mermaidSource : '',
    sourceRevision: Number.isFinite(stored.sourceRevision) ? stored.sourceRevision : -1,
    revision: Number.isFinite(stored.revision) ? stored.revision : 0,
    attachmentId: typeof stored.attachmentId === 'string' ? stored.attachmentId : null,
    thumbnail: typeof stored.thumbnail === 'string' ? stored.thumbnail : '',
  }
}

export const ensureWhiteboardLoaded = (sessionId: string | null): Promise<void> => {
  const key = whiteboardKey(sessionId)
  const current = useWhiteboardStore.getState().drafts.get(key)
  if (current && current.status !== 'idle') {
    return Promise.resolve()
  }
  const existing = loadPromises.get(key)
  if (existing) {
    return existing
  }
  const generation = generationOf(key)
  setEntry(key, (entry) => ({ ...entry, status: 'loading' }))
  const promise = (async () => {
    const stored = normalizeStored(await loadStoredWhiteboard(key))
    if (generationOf(key) !== generation) {
      return
    }
    const scene = stored?.scene ?? EMPTY_SCENE
    const stats = getSceneStats(scene)
    setEntry(key, () => ({
      status: 'ready',
      scene,
      format: stored?.format ?? 'both',
      mermaidSource: stored?.mermaidSource ?? '',
      sourceRevision: stored?.sourceRevision ?? -1,
      revision: stored?.revision ?? 0,
      appliedRevision: null,
      attachmentId: stored?.attachmentId ?? null,
      stats,
      hasContent: hasSceneContent(scene),
      thumbnail: stored?.thumbnail ?? '',
      signature: sceneSignature(scene),
    }))
    if (hasSceneContent(scene) && !stored?.thumbnail) {
      scheduleThumbnail(key)
    }
  })()
  loadPromises.set(key, promise)
  void promise.finally(() => {
    if (loadPromises.get(key) === promise) {
      loadPromises.delete(key)
    }
  })
  return promise
}

export const updateWhiteboardScene = (
  sessionId: string | null,
  elements: readonly ExcalidrawElement[],
  files: BinaryFiles
) => {
  const key = whiteboardKey(sessionId)
  const current = useWhiteboardStore.getState().drafts.get(key)
  if (!current || current.status !== 'ready') {
    return
  }
  const scene: WhiteboardScene = { elements, files }
  const signature = sceneSignature(scene)
  if (signature === current.signature) {
    return
  }
  const stats = getSceneStats(scene)
  const next: WhiteboardEntry = {
    ...current,
    scene,
    signature,
    stats: sameStats(stats, current.stats) ? current.stats : stats,
    hasContent: hasSceneContent(scene),
    revision: current.revision + 1,
    appliedRevision: null,
  }
  setEntry(key, () => next)
  scheduleSave(key)
  scheduleThumbnail(key)
}

export const setWhiteboardFormat = (
  sessionId: string | null,
  format: WhiteboardExportFormat
) => {
  const key = whiteboardKey(sessionId)
  setEntry(key, (entry) =>
    entry.format === format
      ? entry
      : { ...entry, format, appliedRevision: null }
  )
  scheduleSave(key)
}

export const setWhiteboardMermaidSource = (
  sessionId: string | null,
  source: string
) => {
  const key = whiteboardKey(sessionId)
  setEntry(key, (entry) => ({
    ...entry,
    mermaidSource: source,
    sourceRevision: entry.revision,
    appliedRevision: null,
  }))
  scheduleSave(key)
}

export const markWhiteboardApplied = (
  sessionId: string | null,
  revision: number,
  format: WhiteboardExportFormat,
  source: string,
  attachmentId: string | null
) => {
  const key = whiteboardKey(sessionId)
  setEntry(key, (entry) => ({
    ...entry,
    format,
    mermaidSource: source,
    sourceRevision: revision,
    appliedRevision: revision,
    attachmentId,
  }))
  scheduleSave(key)
}

export const setWhiteboardAttachment = (
  sessionId: string | null,
  attachmentId: string | null
) => {
  const key = whiteboardKey(sessionId)
  setEntry(key, (entry) =>
    entry.attachmentId === attachmentId ? entry : { ...entry, attachmentId }
  )
  scheduleSave(key)
}

export const getWhiteboardMermaidSource = (sessionId: string | null) => {
  const entry = getWhiteboardEntry(sessionId)
  if (entry.sourceRevision === entry.revision && entry.mermaidSource.trim()) {
    return entry.mermaidSource
  }
  return sceneToMermaid(entry.scene)
}

export const whiteboardHasSemanticContent = (sessionId: string | null) =>
  extractSemanticGraph(getWhiteboardScene(sessionId)).nodes.length > 0

export const clearWhiteboardDraft = (sessionId: string | null) => {
  const key = whiteboardKey(sessionId)
  bumpGeneration(key)
  clearTimer(saveTimers, key)
  clearTimer(thumbnailTimers, key)
  setEntry(key, () => ({ ...EMPTY_ENTRY, status: 'ready' }))
  void deleteStoredWhiteboard(key)
}

export const clearAllWhiteboardDrafts = () => {
  const keys = new Set([
    ...useWhiteboardStore.getState().drafts.keys(),
    ...saveTimers.keys(),
    ...thumbnailTimers.keys(),
  ])
  for (const key of keys) {
    bumpGeneration(key)
    clearTimer(saveTimers, key)
    clearTimer(thumbnailTimers, key)
  }
  loadPromises.clear()
  useWhiteboardStore.setState({ drafts: new Map() })
  void clearStoredWhiteboards()
}
