import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { useTranslate } from '../../i18n/index.js'
import { exportSceneToBlob } from '../../services/whiteboard/exportImage.js'
import { extractSemanticGraph, type WhiteboardExportFormat } from '../../services/whiteboard/scene.js'
import {
  getWhiteboardEntry,
  getWhiteboardMermaidSource,
} from '../../services/whiteboard/store.js'
import { MermaidDiagram } from '../markdown/MermaidDiagram.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { useSkin } from '../base/useSkin.js'
import official from './Whiteboard.module.css'
import obsidian from './Whiteboard.ob.module.css'

export type WhiteboardConfirmation = {
  format: WhiteboardExportFormat
  mermaidSource: string
  imageBlob: Blob | null
}

const FORMATS: {
  value: WhiteboardExportFormat
  label:
    | 'whiteboardFormatImage'
    | 'whiteboardFormatMermaid'
    | 'whiteboardFormatBoth'
}[] = [
  { value: 'image', label: 'whiteboardFormatImage' },
  { value: 'mermaid', label: 'whiteboardFormatMermaid' },
  { value: 'both', label: 'whiteboardFormatBoth' },
]

export const WhiteboardExportDialog = ({
  sessionId,
  onClose,
  onConfirm,
}: {
  sessionId: string | null
  onClose: () => void
  onConfirm: (confirmation: WhiteboardConfirmation) => Promise<boolean>
}) => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const entry = useMemo(() => getWhiteboardEntry(sessionId), [sessionId])
  const graph = useMemo(() => extractSemanticGraph(entry.scene), [entry.scene])
  const hasSemantic = graph.nodes.length > 0
  const [format, setFormat] = useState<WhiteboardExportFormat>(
    hasSemantic ? entry.format : 'image'
  )
  const [source, setSource] = useState(() => getWhiteboardMermaidSource(sessionId))
  const [mermaidStatus, setMermaidStatus] = useState<
    'empty' | 'loading' | 'ready' | 'error'
  >('loading')
  const [imageStatus, setImageStatus] = useState<
    'loading' | 'ready' | 'error' | 'empty'
  >('loading')
  const [imageBlob, setImageBlob] = useState<Blob | null>(null)
  const [imageUrl, setImageUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const imageUrlRef = useRef('')
  const restoreFocusRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    return () => {
      const target = restoreFocusRef.current
      requestAnimationFrame(() => {
        if (target?.isConnected) {
          target.focus({ preventScroll: true })
        }
      })
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void exportSceneToBlob(entry.scene, 2000)
      .then((blob) => {
        if (cancelled) {
          return
        }
        if (!blob) {
          setImageStatus('empty')
          return
        }
        const url = URL.createObjectURL(blob)
        imageUrlRef.current = url
        setImageBlob(blob)
        setImageUrl(url)
        setImageStatus('ready')
      })
      .catch(() => {
        if (!cancelled) {
          setImageStatus('error')
        }
      })
    return () => {
      cancelled = true
      if (imageUrlRef.current) {
        URL.revokeObjectURL(imageUrlRef.current)
        imageUrlRef.current = ''
      }
    }
  }, [entry.scene])

  const handleMermaidStatus = useCallback(
    (status: 'empty' | 'loading' | 'ready' | 'error') => setMermaidStatus(status),
    []
  )

  const mermaidRequired =
    format === 'mermaid' || (format === 'both' && hasSemantic)
  const imageRequired = format !== 'mermaid'
  const imageReady = !imageRequired || imageStatus === 'ready'
  const mermaidReady =
    !mermaidRequired ||
    (hasSemantic &&
      source.trim().length > 0 &&
      mermaidStatus === 'ready')
  const canConfirm = !busy && imageReady && mermaidReady
  const mermaidStatusText = !hasSemantic
    ? t('whiteboardMermaidNeedsSemantic')
    : mermaidStatus === 'ready'
      ? `${t('whiteboardMermaidReady')} · ${t('whiteboardNodesEdges', {
          nodes: graph.nodes.length,
          edges: graph.edges.length,
        })}`
      : mermaidStatus === 'error'
        ? t('whiteboardMermaidInvalid')
        : mermaidStatus === 'empty'
          ? t('whiteboardMermaidEmpty')
          : t('mermaidLoading')

  const close = () => {
    if (!busy) {
      onClose()
    }
  }

  const confirm = async () => {
    if (!canConfirm) {
      return
    }
    setBusy(true)
    const ok = await onConfirm({
      format,
      mermaidSource: mermaidRequired ? source.trim() : '',
      imageBlob: imageRequired ? imageBlob : null,
    })
    if (ok) {
      onClose()
      return
    }
    setBusy(false)
  }

  return (
    <Modal
      title={t('whiteboardExportTitle')}
      className={styles.exportModal}
      mainClassName={styles.exportMain}
      closable
      onClose={close}
      footer={
        <div className={styles.exportFooter}>
          <span className={styles.exportFooterHint}>{t('whiteboardExportNote')}</span>
          <div className={styles.exportFooterActions}>
            <Button variant="outlined" size="m" onClick={close} disabled={busy}>
              {t('cancel')}
            </Button>
            <Button size="m" onClick={() => void confirm()} disabled={!canConfirm}>
              {busy ? t('whiteboardConfirming') : t('whiteboardConfirmShape')}
            </Button>
          </div>
        </div>
      }
    >
      <p className={styles.exportDesc}>{t('whiteboardExportDesc')}</p>
      <div className={styles.formatRow}>
        <div>
          <p className={styles.fieldLabel}>{t('whiteboardExportVisual')}</p>
          <p className={styles.fieldHint}>{t('whiteboardExportHint')}</p>
        </div>
        <div
          className={styles.formatGroup}
          role="radiogroup"
          aria-label={t('whiteboardChooseFormat')}
        >
          {FORMATS.map((option) => {
            const disabled = option.value !== 'image' && !hasSemantic
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={format === option.value}
                className={styles.formatOption}
                disabled={disabled}
                onClick={() => setFormat(option.value)}
              >
                {t(option.label)}
              </button>
            )
          })}
        </div>
      </div>

      <div className={styles.exportPreview} data-format={format}>
        {format !== 'mermaid' ? (
          <section className={styles.imagePane} aria-labelledby="whiteboard-image-title">
            <div className={styles.previewCap}>
              <span id="whiteboard-image-title">{t('whiteboardImageAttachment')}</span>
              <span>PNG</span>
            </div>
            <div className={styles.imageFrame}>
              {imageStatus === 'loading' ? (
                <div className={styles.previewStatus} role="status">
                  {t('whiteboardImageGenerating')}
                </div>
              ) : imageStatus === 'ready' && imageUrl ? (
                <img src={imageUrl} alt={t('whiteboardImageAttachment')} />
              ) : (
                <div className={styles.previewStatus} role="status">
                  {imageStatus === 'empty'
                    ? t('whiteboardExportFailed')
                    : t('whiteboardImageUnavailable')}
                </div>
              )}
              <span className={styles.imageBadge}>
                {t('whiteboardImageHanddrawIncluded')}
              </span>
            </div>
          </section>
        ) : null}

        {format !== 'image' ? (
          <section className={styles.mermaidPane} aria-labelledby="whiteboard-mermaid-title">
            <div className={styles.previewCap}>
              <span id="whiteboard-mermaid-title">{t('whiteboardMermaidBlock')}</span>
              <span
                className={clsx(
                  styles.mermaidStatus,
                  mermaidStatus === 'error' && styles.mermaidStatusError
                )}
              >
                {mermaidStatusText}
              </span>
            </div>
            {hasSemantic ? (
              <div className={styles.mermaidWorkspace}>
                <div className={styles.codePane}>
                  <div className={styles.paneHead}>
                    <label htmlFor="whiteboard-mermaid-source">
                      {t('whiteboardMermaidSource')}
                    </label>
                  </div>
                  <textarea
                    id="whiteboard-mermaid-source"
                    className={styles.mermaidSource}
                    value={source}
                    spellCheck={false}
                    autoCapitalize="off"
                    aria-invalid={mermaidStatus === 'error'}
                    onChange={(event) => setSource(event.target.value)}
                  />
                </div>
                <div className={styles.renderPane}>
                  <div className={styles.paneHead}>
                    <span>{t('whiteboardRendered')}</span>
                    <span className={styles.liveFlag}>{t('whiteboardLive')}</span>
                  </div>
                  <div className={styles.mermaidRender}>
                    <MermaidDiagram
                      code={source}
                      loading={false}
                      onStatus={handleMermaidStatus}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className={styles.mermaidUnavailable}>
                <span>{t('whiteboardMermaidNeedsSemantic')}</span>
                <span>{t('whiteboardFreehandOnlyImage')}</span>
              </div>
            )}
          </section>
        ) : null}
      </div>
    </Modal>
  )
}
