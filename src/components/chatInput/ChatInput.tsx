import clsx from 'clsx'
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  IconBrushOutline16,
  IconGlobeLanguageOutline14,
  IconPaperclipOutline16,
  IconSendOutline16,
  IconStopFill16,
  IconThinkOutline14,
} from '../base/icons.js'
import { setSearch, setThinking, useSettings } from '../../services/settings.js'
import { useIsMobile } from '../../app/viewport.js'
import { sendMessage, stopReply, useChatStore } from '../../services/chat/store.js'
import { mediaApiKey } from '../../services/api/client.js'
import {
  addDraftFiles,
  EMPTY_DRAFT,
  getDraft,
  prepareDraftMessage,
  removeDraftAttachment,
  retryDraftAttachment,
  setDraftExtraText,
  setDraftText,
  useDrafts,
} from '../../services/chat/drafts.js'
import { mermaidCodeBlock } from '../../services/whiteboard/mermaid.js'
import {
  clearWhiteboardDraft,
  ensureWhiteboardLoaded,
  flushWhiteboardSave,
  getWhiteboardEntry,
  markWhiteboardApplied,
  refreshWhiteboardThumbnail,
  setWhiteboardAttachment,
  useWhiteboardStore,
  whiteboardHasSemanticContent,
  whiteboardKey,
} from '../../services/whiteboard/store.js'
import { stopReadAloud } from '../../services/speech/readAloud.js'
import { stopAutoRead } from '../../services/speech/autoRead.js'
import { IconButton } from '../base/IconButton.js'
import { Tooltip } from '../base/Tooltip.js'
import { ensureApiKey } from '../settings/settingsDialogState.js'
import { DragMask, useFileDrop } from './DragMask.js'
import { showToast } from '../base/toastState.js'
import { ACCEPT, useUploads } from '../../services/attachments.js'
import { DraftAttachments } from './DraftAttachments.js'
import { useVoiceInput } from './useVoiceInput.js'
import { VoiceButton } from './VoiceButton.js'
import { Spectrum } from './Spectrum.js'
import { useTranslate } from '../../i18n/index.js'
import {
  WhiteboardComposer,
} from '../whiteboard/WhiteboardComposer.js'
import {
  WhiteboardExportDialog,
  type WhiteboardConfirmation,
} from '../whiteboard/WhiteboardExportDialog.js'
import { useSkin } from '../base/useSkin.js'
import official from './ChatInput.module.css'
import obsidian from './ChatInput.ob.module.css'

/** 输入框：自适应高度的文本框 + 文件 + 深度思考与智能搜索开关 + 语音输入 + 发送 / 停止 */
export const ChatInput = memo(function ChatInput({ sessionId }: { sessionId: string | null }) {
  // 切换目标时释放录音、转写和 DOM 状态；文字与附件由草稿服务保留。
  return <Input key={sessionId === null ? 'new' : `session:${sessionId}`} sessionId={sessionId} />
})

const Input = ({ sessionId }: { sessionId: string | null }) => {
  const styles = useSkin(official, obsidian)
  const t = useTranslate()
  const draft = useDrafts((state) => state.drafts.get(sessionId) ?? EMPTY_DRAFT)
  const { text, extraText, attachments } = draft
  const setText = (value: string) => setDraftText(sessionId, value)
  const draftReady = useUploads((state) => prepareDraftMessage(draft, state.tasks) !== null)
  const streaming = useChatStore(
    (state) => sessionId !== null && Object.hasOwn(state.streaming, sessionId)
  )
  const thinking = useSettings((state) => state.thinking)
  const importingHistory = useChatStore((state) => state.importingHistory)
  const isMobile = useIsMobile()
  const search = useSettings((state) => state.search)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const brushRef = useRef<HTMLSpanElement>(null)
  const togglesRef = useRef<HTMLDivElement>(null)
  const boardKey = whiteboardKey(sessionId)
  const boardLoaded = useWhiteboardStore(
    (state) => state.drafts.get(boardKey)?.status === 'ready'
  )
  const boardEntry = useWhiteboardStore((state) => state.drafts.get(boardKey))
  const boardHasContent = boardEntry?.hasContent ?? false
  const boardNeedsConfirm = Boolean(
    boardEntry?.hasContent && boardEntry.appliedRevision !== boardEntry.revision
  )
  const boardAttachmentPresent = Boolean(
    boardEntry?.attachmentId &&
      attachments.some((attachment) => attachment.id === boardEntry.attachmentId)
  )
  const boardImageMissing =
    boardHasContent && boardEntry?.format !== 'mermaid' && !boardAttachmentPresent
  const boardMermaidMissing =
    boardHasContent &&
    boardEntry?.format !== 'image' &&
    whiteboardHasSemanticContent(sessionId) &&
    !extraText.trim()
  const boardNeedsPreview =
    boardHasContent && (boardNeedsConfirm || boardImageMissing || boardMermaidMissing)
  const [boardOpen, setBoardOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [boardBusy, setBoardBusy] = useState(false)

  useLayoutEffect(() => {
    const toggles = togglesRef.current
    if (!toggles) {
      return
    }

    const updateLabels = () => {
      toggles.classList.remove(styles.collapsedToggles)
      toggles.classList.toggle(styles.collapsedToggles, toggles.scrollWidth > toggles.clientWidth)
    }

    updateLabels()
    const observer = new ResizeObserver(updateLabels)
    observer.observe(toggles)
    return () => observer.disconnect()
  }, [t, styles.collapsedToggles])

  useEffect(() => {
    void ensureWhiteboardLoaded(sessionId)
  }, [sessionId])

  useEffect(() => {
    const flush = () => flushWhiteboardSave(sessionId)
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flush()
      }
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      flush()
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [sessionId])

  const acceptFiles = (files: File[]) => {
    if (files.length === 0 || useChatStore.getState().importingHistory || !ensureApiKey()) {
      return
    }
    const error = addDraftFiles(sessionId, files, mediaApiKey())
    if (error) {
      showToast(error)
    }
  }
  const retryFile = useCallback(
    (id: string) => {
      if (!useChatStore.getState().importingHistory && ensureApiKey()) {
        retryDraftAttachment(sessionId, id, mediaApiKey())
      }
    },
    [sessionId]
  )
  const removeFile = useCallback(
    (id: string) => {
      if (!useChatStore.getState().importingHistory) {
        removeDraftAttachment(sessionId, id)
      }
    },
    [sessionId]
  )
  const dragging = useFileDrop(acceptFiles)

  /** 转写结果插入到光标处，并把光标移到插入内容之后 */
  const voice = useVoiceInput((transcript) => {
    const textarea = textareaRef.current
    const current = getDraft(sessionId).text
    const start = textarea?.selectionStart ?? current.length
    const end = textarea?.selectionEnd ?? current.length
    setText(current.slice(0, start) + transcript + current.slice(end))
    requestAnimationFrame(() => {
      textarea?.focus({ preventScroll: true })
      textarea?.setSelectionRange(start + transcript.length, start + transcript.length)
    })
  })

  // 欢迎页导入后会话 ID 不变，不能依赖卸载取消语音；订阅开始事件也覆盖快速完成的导入。
  const cancelVoice = voice.cancel
  useEffect(
    () =>
      useChatStore.subscribe((state, previous) => {
        if (state.importingHistory && !previous.importingHistory) {
          cancelVoice()
        }
      }),
    [cancelVoice]
  )

  // 移动端录音时用频谱替代输入框内容
  const recording = voice.status === 'recording'

  // 排队、上传中或上传失败的附件都留在输入框，全部上传成功后才能发送
  const canSend =
    !importingHistory &&
    !streaming &&
    voice.status === 'idle' &&
    !boardBusy &&
    (draftReady || boardNeedsPreview)

  const closeBoard = useCallback(() => {
    refreshWhiteboardThumbnail(sessionId)
    setBoardOpen(false)
    requestAnimationFrame(() =>
      brushRef.current?.querySelector<HTMLButtonElement>('button')?.focus({
        preventScroll: true,
      })
    )
  }, [sessionId])

  const openExport = useCallback(() => {
    if (!getWhiteboardEntry(sessionId).hasContent) {
      showToast(t('whiteboardEmptyToast'))
      return
    }
    refreshWhiteboardThumbnail(sessionId)
    setExportOpen(true)
  }, [sessionId, t])

  const clearBoardArtifacts = useCallback(() => {
    const attachmentId = getWhiteboardEntry(sessionId).attachmentId
    if (attachmentId) {
      removeDraftAttachment(sessionId, attachmentId)
      setWhiteboardAttachment(sessionId, null)
    }
    setDraftExtraText(sessionId, '')
  }, [sessionId])

  const confirmWhiteboard = useCallback(
    async ({ format, mermaidSource, imageBlob }: WhiteboardConfirmation) => {
      if (useChatStore.getState().importingHistory) {
        return false
      }
      if (imageBlob && !ensureApiKey()) {
        return false
      }
      setBoardBusy(true)
      let nextAttachmentId: string | null = null
      let applied = false
      try {
        const currentBoard = getWhiteboardEntry(sessionId)
        const revision = currentBoard.revision
        const previousAttachmentId = currentBoard.attachmentId
        if (imageBlob) {
          const file = new File(
            [imageBlob],
            `whiteboard-${new Date()
              .toISOString()
              .replace(/[-:]/g, '')
              .replace(/\.\d{3}Z$/, 'Z')}.png`,
            { type: 'image/png' }
          )
          const before = new Set(
            getDraft(sessionId).attachments.map((attachment) => attachment.id)
          )
          const error = addDraftFiles(sessionId, [file], mediaApiKey())
          if (error) {
            showToast(error)
            return false
          }
          const added = getDraft(sessionId).attachments.find(
            (attachment) => !before.has(attachment.id)
          )
          if (!added) {
            showToast(t('whiteboardExportFailed'))
            return false
          }
          nextAttachmentId = added.id
          const uploaded = await waitForDraftUpload(added.id)
          if (!uploaded) {
            removeDraftAttachment(sessionId, added.id)
            showToast(t('whiteboardExportFailed'))
            return false
          }
        }
        if (previousAttachmentId && previousAttachmentId !== nextAttachmentId) {
          removeDraftAttachment(sessionId, previousAttachmentId)
        }
        setDraftExtraText(sessionId, mermaidCodeBlock(mermaidSource))
        markWhiteboardApplied(
          sessionId,
          revision,
          format,
          mermaidSource,
          nextAttachmentId
        )
        applied = true
        refreshWhiteboardThumbnail(sessionId)
        setBoardOpen(false)
        if (!isMobile) {
          requestAnimationFrame(() =>
            textareaRef.current?.focus({ preventScroll: true })
          )
        }
        showToast(t('whiteboardExportDone'))
        return true
      } catch {
        if (nextAttachmentId && !applied) {
          removeDraftAttachment(sessionId, nextAttachmentId)
        }
        showToast(t('whiteboardExportFailed'))
        return false
      } finally {
        setBoardBusy(false)
      }
    },
    [isMobile, sessionId, t]
  )

  const send = () => {
    if (
      useChatStore.getState().importingHistory ||
      voice.status !== 'idle'
    ) {
      return
    }
    const board = getWhiteboardEntry(sessionId)
    const currentDraft = getDraft(sessionId)
    const imageMissing =
      Boolean(board.hasContent) &&
      board.format !== 'mermaid' &&
      (!board.attachmentId ||
        !currentDraft.attachments.some(
          (attachment) => attachment.id === board.attachmentId
        ))
    const mermaidMissing =
      board.hasContent &&
      board.format !== 'image' &&
      whiteboardHasSemanticContent(sessionId) &&
      !currentDraft.extraText.trim()
    if (
      board.hasContent &&
      (board.appliedRevision !== board.revision || imageMissing || mermaidMissing)
    ) {
      openExport()
      return
    }
    if (!prepareDraftMessage(currentDraft, useUploads.getState().tasks)) {
      return
    }
    // 文本与上传完成态由提交动作读取最新快照，不使用上一次渲染的草稿。
    if (!ensureApiKey() || !sendMessage(sessionId)) {
      return
    }
    if (board.hasContent) {
      clearWhiteboardDraft(sessionId)
      setBoardOpen(false)
    }
    stopReadAloud()
    stopAutoRead()
    if (isMobile) {
      textareaRef.current?.blur()
    } else {
      textareaRef.current?.focus()
    }
  }

  return (
    <div
      className={clsx(styles.wrapper, sessionId === null ? styles.home : styles.session)}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          textareaRef.current?.focus({ preventScroll: true })
        }
      }}
    >
      <WhiteboardComposer
        sessionId={sessionId}
        open={boardOpen}
        onOpen={() => {
          setBoardOpen(true)
          refreshWhiteboardThumbnail(sessionId)
        }}
        onCollapse={closeBoard}
        onOpenExport={openExport}
        onClearArtifacts={clearBoardArtifacts}
      />
      <DraftAttachments items={attachments} onRetry={retryFile} onRemove={removeFile} />
      <div className={styles.textareaWrapper}>
        <textarea
          ref={textareaRef}
          className={clsx(styles.textarea, recording && isMobile && styles.textareaHidden)}
          placeholder={t('chatInputPlaceholderChat')}
          rows={2}
          // 移动端不自动聚焦，避免一打开就弹出键盘
          autoFocus={!isMobile}
          disabled={importingHistory}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onMouseDown={(event) => {
            // 首次点击时手动聚焦，避免 Safari 把整个页面滚到输入框位置。
            if (isMobile && event.button === 0 && document.activeElement !== event.currentTarget) {
              event.preventDefault()
              event.currentTarget.focus({ preventScroll: true })
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              send()
            }
          }}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData.files)
            if (files.length > 0) {
              event.preventDefault()
              acceptFiles(files)
            }
          }}
        />
        {recording && isMobile ? <Spectrum getAnalyser={voice.getAnalyser} /> : null}
        <div className={styles.mirror} aria-hidden>
          {`${text}\n`}
        </div>
      </div>
      <div className={styles.functionRow}>
        {/* 深度思考 / 智能搜索开关，tooltip 在按钮上方 */}
        {/* TODO: 模型选择也放到首页输入区（与设置页共用模型目录），无需进设置即可切换模型 */}
        <div ref={togglesRef} className={styles.toggles}>
          <Tooltip content={t('deactivatedThinkTooltip')}>
            <button
              type="button"
              className={clsx(styles.toggle, thinking && styles.selected)}
              aria-label={t('thinkingSwitch')}
              aria-pressed={thinking}
              onClick={() => setThinking(!thinking)}
            >
              <IconThinkOutline14 />
              <span className={styles.toggleLabel}>{t('thinkingSwitch')}</span>
            </button>
          </Tooltip>
          <Tooltip content={t('deactivatedSearchTooltip')}>
            <button
              type="button"
              className={clsx(styles.toggle, search && styles.selected)}
              aria-label={t('search')}
              aria-pressed={search}
              onClick={() => setSearch(!search)}
            >
              <IconGlobeLanguageOutline14 />
              <span className={styles.toggleLabel}>{t('search')}</span>
            </button>
          </Tooltip>
        </div>
        <div className={styles.right}>
          <span ref={brushRef} className={styles.boardEntryWrap}>
            <IconButton
              className={styles.boardEntry}
              size={isMobile ? 'xl' : 'm'}
              tone={boardHasContent ? 'brand' : 'primary'}
              icon={<IconBrushOutline16 />}
              tooltip={t(
                boardOpen
                  ? 'whiteboardCollapse'
                  : boardHasContent
                    ? 'whiteboardExpand'
                    : 'whiteboardOpen'
              )}
              aria-pressed={boardHasContent}
              aria-expanded={boardOpen}
              disabled={importingHistory || !boardLoaded}
              onClick={() => {
                if (boardOpen) {
                  closeBoard()
                } else {
                  setBoardOpen(true)
                }
              }}
            />
          </span>
          <VoiceButton
            status={voice.status}
            disabled={!voice.available}
            seconds={voice.seconds}
            onClick={() => {
              if (
                voice.status !== 'idle' ||
                (!useChatStore.getState().importingHistory && ensureApiKey())
              ) {
                void voice.toggle()
              }
            }}
          />
          <IconButton
            size="m"
            tone="primary"
            icon={<IconPaperclipOutline16 />}
            tooltip={t('uploadFile')}
            disabled={importingHistory}
            onClick={() => ensureApiKey() && fileInputRef.current?.click()}
          />
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            accept={ACCEPT}
            onChange={(event) => {
              acceptFiles(Array.from(event.target.files ?? []))
              event.target.value = ''
            }}
          />
          {streaming && sessionId ? (
            <button
              type="button"
              className={clsx(styles.sendButton, styles.stopButton)}
              aria-label={t('chatInputStopButtonTooltip')}
              onClick={() => {
                stopReadAloud()
                stopAutoRead()
                stopReply(sessionId)
              }}
            >
              <IconStopFill16 />
            </button>
          ) : (
            <button
              type="button"
              className={clsx(styles.sendButton, !canSend && styles.disabled)}
              aria-label={t('send')}
              aria-disabled={!canSend}
              onClick={send}
            >
              <IconSendOutline16 />
            </button>
          )}
        </div>
      </div>
      {exportOpen ? (
        <WhiteboardExportDialog
          sessionId={sessionId}
          onClose={() => setExportOpen(false)}
          onConfirm={confirmWhiteboard}
        />
      ) : null}
      {dragging ? <DragMask /> : null}
    </div>
  )
}

const waitForDraftUpload = (attachmentId: string) =>
  new Promise<boolean>((resolve) => {
    const check = () => {
      const task = useUploads.getState().tasks[attachmentId]
      if (task?.status === 'done') {
        resolve(true)
        return true
      }
      if (task?.status === 'error') {
        resolve(false)
        return true
      }
      return false
    }
    if (check()) {
      return
    }
    const unsubscribe = useUploads.subscribe(() => {
      if (check()) {
        unsubscribe()
      }
    })
  })
