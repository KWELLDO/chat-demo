import { useTheme } from '../../app/theme.js'
import { memo } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { useSkin } from '../base/useSkin.js'
import official from './HtmlPreview.module.css'
import obsidian from './HtmlPreview.ob.module.css'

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
  const styles = useSkin(official, obsidian)
  const t = useTranslate()
  const dark = useTheme() === 'dark'
  // SVG 独立文档的画布默认白色且外部 CSS 不可覆盖；包一层 HTML 画布使其跟随主题，
  // 内容仍按 viewBox 等比居中（preserveAspectRatio 默认 meet），如同设计工具画板。
  const srcDoc =
    kind === 'svg'
      ? '<!doctype html><html><head><style>html,body{margin:0;height:100%;background:' +
        (dark ? '#1e1e1e' : '#ffffff') +
        '}svg{display:block;width:100%;height:100%}</style></head><body>' +
        code +
        '</body></html>'
      : code
  return (
    <div className={styles.frame} aria-busy={loading}>
      {loading ? null : (
        <iframe
          className={styles.iframe}
          srcDoc={srcDoc}
          sandbox={kind === 'html' ? 'allow-scripts' : ''}
          loading="lazy"
          title={t('previewFrameTitle')}
        />
      )}
    </div>
  )
})
