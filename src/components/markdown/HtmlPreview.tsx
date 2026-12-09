import { memo } from 'react'
import { useTranslate } from '../../i18n/index.js'
import styles from './HtmlPreview.module.css'

export type HtmlPreviewKind = 'html' | 'svg'

/** 在无同源权限的沙箱中渲染 HTML/SVG，代码始终留在 iframe 内。 */
export const HtmlPreview = memo(function HtmlPreview({
  code,
  kind,
  loading = false,
}: {
  code: string
  kind: HtmlPreviewKind
  loading?: boolean
}) {
  const t = useTranslate()
  return (
    <div className={styles.frame} aria-busy={loading}>
      {loading ? null : (
        <iframe
          className={styles.iframe}
          srcDoc={code}
          sandbox={kind === 'html' ? 'allow-scripts' : ''}
          loading="lazy"
          title={t('previewFrameTitle')}
        />
      )}
    </div>
  )
})
