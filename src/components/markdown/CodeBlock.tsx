import { useTranslate } from '../../i18n/index.js'
import { memo, useEffect, useMemo, useReducer, useState } from 'react'
import Prism from 'prismjs'
import {
  getHighlightLang,
  isHighlightLoaded,
  loadHighlight,
} from '../../services/markdown/highlight.js'
import {
  IconCheckOutline16,
  IconCopyOutline16,
  IconDownloadOutline16,
  IconExpandOutline16,
} from '../base/icons.js'
import { showToast } from '../base/toastState.js'
import { copyText } from '../../utils/clipboard.js'
import { MermaidDiagram } from './MermaidDiagram.js'
import { Modal } from '../base/Modal.js'
import { useSkin } from '../base/useSkin.js'
import { HtmlPreview, type HtmlPreviewKind } from './HtmlPreview.js'
import official from './CodeBlock.module.css'
import obsidian from './CodeBlock.ob.module.css'

/** 可预览代码块下载原始 HTML/SVG，不解析也不注入父页面。 */
const downloadPreview = (code: string, kind: HtmlPreviewKind) => {
  const blob = new Blob([code], {
    type: kind === 'html' ? 'text/html' : 'image/svg+xml',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = kind === 'html' ? 'preview.html' : 'preview.svg'
  link.style.display = 'none'
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

/** 代码块标题栏：左侧切换或语言名，右侧预览操作与复制。 */
const CodeInfoRow = ({
  code,
  infostring,
  showDiagram,
  onToggleDiagram,
  showPreview,
  onTogglePreview,
  onFullscreen,
  onDownload,
}: {
  code: string
  infostring: string
  showDiagram: boolean
  onToggleDiagram?: () => void
  showPreview: boolean
  onTogglePreview?: () => void
  onFullscreen?: () => void
  onDownload?: () => void
}) => {
  const styles = useSkin(official, obsidian)
  const t = useTranslate()
  const [copied, setCopied] = useState(false)
  return (
    <div className={styles.container}>
      <div className={styles.leading}>
        {onToggleDiagram ? (
          <div className="md-code-block-switch" aria-label={t('mermaidSwitchLabel')}>
            <button
              type="button"
              className={styles.button}
              aria-pressed={showDiagram}
              onClick={() => !showDiagram && onToggleDiagram()}
            >
              {t('mermaidDiagram')}
            </button>
            <button
              type="button"
              className={styles.button}
              aria-pressed={!showDiagram}
              onClick={() => showDiagram && onToggleDiagram()}
            >
              {t('mermaidCode')}
            </button>
          </div>
        ) : onTogglePreview ? (
          <div className="md-code-block-switch" aria-label={t('previewSwitchLabel')}>
            <button
              type="button"
              className={styles.button}
              aria-pressed={showPreview}
              onClick={() => !showPreview && onTogglePreview()}
            >
              {t('previewTab')}
            </button>
            <button
              type="button"
              className={styles.button}
              aria-pressed={!showPreview}
              onClick={() => showPreview && onTogglePreview()}
            >
              {t('previewCodeTab')}
            </button>
          </div>
        ) : (
          <span className={styles.name}>{infostring}</span>
        )}
      </div>
      <div className={styles.actions}>
        {onFullscreen ? (
          <button
            type="button"
            className={styles.iconButton}
            aria-label={t('previewFullscreen')}
            title={t('previewFullscreen')}
            onClick={onFullscreen}
          >
            <IconExpandOutline16 />
          </button>
        ) : null}
        {onDownload ? (
          <button
            type="button"
            className={styles.iconButton}
            aria-label={t('previewDownload')}
            title={t('previewDownload')}
            onClick={onDownload}
          >
            <IconDownloadOutline16 />
          </button>
        ) : null}
        <button
          type="button"
          className={styles.button}
          aria-label={t(copied ? 'copied' : 'copy')}
          onClick={async () => {
            if (!(await copyText(code))) {
              showToast({ key: 'copyFailed' })
              return
            }
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
        >
          {copied ? <IconCheckOutline16 /> : <IconCopyOutline16 />}
          <span>{t(copied ? 'copied' : 'copy')}</span>
        </button>
      </div>
    </div>
  )
}

/** 代码块：语言包按需加载，不支持或尚未加载的语言按纯文本显示 */
export const CodeBlock = memo(function CodeBlock({
  code,
  infostring,
  loading = false,
}: {
  code: string
  infostring: string
  loading?: boolean
}) {
  const styles = useSkin(official, obsidian)
  const t = useTranslate()
  const normalizedInfo = infostring.toLowerCase()
  const isMermaid = normalizedInfo === 'mermaid'
  const previewKind: HtmlPreviewKind | null =
    normalizedInfo === 'html' ? 'html' : normalizedInfo === 'svg' ? 'svg' : null
  const [showDiagram, setShowDiagram] = useState(true)
  const [showPreview, setShowPreview] = useState(true)
  const [fullscreenOpen, setFullscreenOpen] = useState(false)
  // 语言包注册在全局 Prism 上，每次渲染直接判断；加载完成后触发一次重渲染
  const rerender = useReducer((n: number) => n + 1, 0)[1]
  const lang = getHighlightLang(infostring)
  const loaded = lang !== null && isHighlightLoaded(lang)
  useEffect(() => {
    if (lang === null || loaded) {
      return
    }
    let unmounted = false
    loadHighlight(lang).then(() => {
      if (!unmounted) {
        rerender()
      }
    })
    return () => {
      unmounted = true
    }
  }, [lang, loaded, rerender])
  const renderedHtml = useMemo(() => {
    const name = lang !== null && loaded ? lang : 'plaintext'
    return Prism.highlight(code, Prism.languages[name], name)
  }, [code, lang, loaded])
  return (
    <div className={`md-code-block${previewKind ? ' md-code-block-preview' : ''}`}>
      <div className="md-code-block-banner">
        <CodeInfoRow
          code={code}
          infostring={infostring}
          showDiagram={showDiagram}
          onToggleDiagram={isMermaid ? () => setShowDiagram((show) => !show) : undefined}
          showPreview={showPreview}
          onTogglePreview={
            previewKind ? () => setShowPreview((show) => !show) : undefined
          }
          onFullscreen={previewKind ? () => setFullscreenOpen(true) : undefined}
          onDownload={previewKind ? () => downloadPreview(code, previewKind) : undefined}
        />
      </div>
      {isMermaid && showDiagram ? (
        <MermaidDiagram code={code} loading={loading} />
      ) : previewKind && showPreview ? (
        <HtmlPreview code={code} kind={previewKind} loading={loading} />
      ) : (
        <pre dangerouslySetInnerHTML={{ __html: renderedHtml }}></pre>
      )}
      {previewKind && fullscreenOpen ? (
        <Modal
          title={t('previewFrameTitle')}
          closable
          className={styles.fullscreenModal}
          mainClassName={styles.fullscreenMain}
          onClose={() => setFullscreenOpen(false)}
        >
          <div className={styles.fullscreenPreview}>
            <HtmlPreview code={code} kind={previewKind} loading={loading} />
          </div>
        </Modal>
      ) : null}
    </div>
  )
})
