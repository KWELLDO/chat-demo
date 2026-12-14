import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { BinaryFiles } from '@excalidraw/excalidraw/types'
import type { WhiteboardExportFormat } from './scene.js'

const DB_NAME = 'chat-demo-whiteboard'
const DB_VERSION = 1
const STORE = 'drafts'

export type StoredWhiteboardDraft = {
  key: string
  elements: readonly ExcalidrawElement[]
  files: BinaryFiles
  format: WhiteboardExportFormat
  mermaidSource: string
  sourceRevision: number
  revision: number
  attachmentId: string | null
  thumbnail: string
  updatedAt: number
}

interface WhiteboardDB extends DBSchema {
  drafts: { key: string; value: StoredWhiteboardDraft }
}

let dbPromise: Promise<IDBPDatabase<WhiteboardDB>> | null = null

const getDB = () =>
  (dbPromise ??= openDB<WhiteboardDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'key' })
      }
    },
  }).catch((error: unknown) => {
    dbPromise = null
    throw error
  }))

export const loadStoredWhiteboard = async (key: string) => {
  try {
    return await (await getDB()).get(STORE, key)
  } catch {
    return undefined
  }
}

export const saveStoredWhiteboard = async (draft: StoredWhiteboardDraft) => {
  try {
    await (await getDB()).put(STORE, draft)
  } catch {
    // 本地存储不可用时仍保留内存中的画板，不阻断编辑。
  }
}

export const deleteStoredWhiteboard = async (key: string) => {
  try {
    await (await getDB()).delete(STORE, key)
  } catch {
    // 数据库不可用时没有可清理的持久化数据。
  }
}

export const clearStoredWhiteboards = async () => {
  try {
    await (await getDB()).clear(STORE)
  } catch {
    // 数据库不可用时无需清理。
  }
}
