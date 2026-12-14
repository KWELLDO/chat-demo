import { lazy, Suspense, useId } from 'react'
import { useIsMobile } from '../../app/viewport.js'
import { useTranslate } from '../../i18n/index.js'
import {
  useWhiteboardStore,
  whiteboardKey,
  type WhiteboardEntry,
} from '../../services/whiteboard/store.js'
import { IconChevronDownOutline14, IconFlowOutline16 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { useSkin } from '../base/useSkin.js'
import official from './Whiteboard.module.css'
import obsidian from './Whiteboard.ob.module.css'

const WhiteboardEditor = lazy(() =>
  import('./WhiteboardEditor.js').then((module) => ({ default: module.WhiteboardEditor }))
)

const selectEntry = (
  state: { drafts: Map<string, WhiteboardEntry> },
  key: string
): WhiteboardEntry | undefined => state.drafts.get(key)

const formatKey = {
  image: 'whiteboardFormatImage',
  mermaid: 'whiteboardFormatMermaid',
  both: 'whiteboardFormatBoth',
} as const

const emptyStats = { shapes: 0, labels: 0, edges: 0 }

export const WhiteboardComposer = ({
  sessionId,
  open,
  onOpen,
  onCollapse,
  onOpenExport,
  onClearArtifacts,
}: {
  sessionId: string | null
  open: boolean
  onOpen: () => void
  onCollapse: () => void
  onOpenExport: () => void
  onClearArtifacts: () => void
}) => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const isMobile = useIsMobile()
  const key = whiteboardKey(sessionId)
  const status = useWhiteboardStore((state) => selectEntry(state, key)?.status ?? 'idle')
  const hasContent = useWhiteboardStore(
    (state) => selectEntry(state, key)?.hasContent ?? false
  )
  const thumbnail = useWhiteboardStore((state) => selectEntry(state, key)?.thumbnail ?? '')
  const format = useWhiteboardStore((state) => selectEntry(state, key)?.format ?? 'both')
  const stats = useWhiteboardStore(
    (state) => selectEntry(state, key)?.stats ?? emptyStats
  )
  const effectiveFormat =
    format === 'both' && stats.shapes + stats.labels === 0 ? 'image' : format
  const needsConfirm = useWhiteboardStore((state) => {
    const entry = selectEntry(state, key)
    return Boolean(entry?.hasContent && entry.appliedRevision !== entry.revision)
  })
  const panelId = useId()

  if (!open && !hasContent) {
    return null
  }

  if (!open) {
    return (
      <div className={styles.strip}>
        <button
          type="button"
          className={styles.stripMain}
          aria-label={t('whiteboardExpand')}
          aria-expanded={false}
          onClick={onOpen}
        >
          <span className={styles.stripThumb} aria-hidden>
            {thumbnail ? <img src={thumbnail} alt="" /> : null}
          </span>
          <span className={styles.stripCopy}>
            <span className={styles.stripTitle}>
              {t(needsConfirm ? 'whiteboardNeedsConfirm' : 'whiteboardAttached')}
            </span>
            <span className={styles.stripMeta}>
              {t('whiteboardCollapsedMeta', {
                format: t(formatKey[effectiveFormat]),
                shapes: stats.shapes,
                edges: stats.edges,
              })}
            </span>
          </span>
          <span className={styles.stripChevron} aria-hidden>
            <IconChevronDownOutline14 size={15} />
          </span>
        </button>
        <IconButton
          size={isMobile ? 'xl' : 'm'}
          tone="tertiary"
          icon={<IconFlowOutline16 />}
          tooltip={t('whiteboardChooseFormat')}
          aria-haspopup="dialog"
          onClick={onOpenExport}
        />
      </div>
    )
  }

  if (status !== 'ready') {
    return (
      <section className={styles.panel} id={panelId} aria-label={t('whiteboardTitle')}>
        <div className={styles.header}>
          <div className={styles.identity}>
            <span className={styles.identityMark} aria-hidden>
              <IconFlowOutline16 />
            </span>
            <div className={styles.identityCopy}>
              <span className={styles.identityTitle}>{t('whiteboardTitle')}</span>
              <span className={styles.identityMeta}>{t('whiteboardNotReady')}</span>
            </div>
          </div>
          <IconButton
            size={isMobile ? 'xl' : 'm'}
            icon={<IconChevronDownOutline14 />}
            tooltip={t('whiteboardCollapse')}
            onClick={onCollapse}
          />
        </div>
        <div className={styles.loadingStage} role="status">
          <span className={styles.loadingBar} />
          <span>{t('whiteboardNotReady')}</span>
        </div>
      </section>
    )
  }

  return (
    <Suspense
      fallback={
        <section
          className={styles.panel}
          id={panelId}
          aria-label={t('whiteboardTitle')}
        >
          <div className={styles.header}>
            <div className={styles.identity}>
              <span className={styles.identityMark} aria-hidden>
                <IconFlowOutline16 />
              </span>
              <div className={styles.identityCopy}>
                <span className={styles.identityTitle}>{t('whiteboardTitle')}</span>
                <span className={styles.identityMeta}>{t('whiteboardNotReady')}</span>
              </div>
            </div>
            <IconButton
              size={isMobile ? 'xl' : 'm'}
              icon={<IconChevronDownOutline14 />}
              tooltip={t('whiteboardCollapse')}
              onClick={onCollapse}
            />
          </div>
          <div className={styles.loadingStage} role="status">
            <span className={styles.loadingBar} />
            <span>{t('whiteboardNotReady')}</span>
          </div>
        </section>
      }
    >
      <WhiteboardEditor
        panelId={panelId}
        sessionId={sessionId}
        onCollapse={onCollapse}
        onOpenExport={onOpenExport}
        onClearArtifacts={onClearArtifacts}
      />
    </Suspense>
  )
}
