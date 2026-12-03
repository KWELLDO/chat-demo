/** 面包屑：原文 › term › term…，点击跳任意祖先，当前层高亮 */
import { useTranslate } from '../../i18n/index.js'
import { findNode, type ExplainTree } from '../../services/explain/tree.js'
import { jumpToCrumb } from './explainPanelState.js'
import styles from './ExplainPanel.module.css'

export const ExplainCrumbs = ({ tree }: { tree: ExplainTree }) => {
  const t = useTranslate()
  return (
    <nav className={styles.crumbs} aria-label={t('explainPanelTitle')}>
      {tree.focusPath.map((id, index) => {
        const isLast = index === tree.focusPath.length - 1
        const label = index === 0 ? t('explainRootCrumb') : findNode(tree, id)?.term ?? ''
        return (
          <span key={id} className={styles.crumbItem}>
            {index > 0 ? <span className={styles.crumbSep}>›</span> : null}
            {isLast ? (
              <span className={styles.crumbCurrent} aria-current="location">
                {label}
              </span>
            ) : (
              <button
                type="button"
                className={styles.crumbLink}
                onClick={() => jumpToCrumb(index)}
              >
                {label}
              </button>
            )}
          </span>
        )
      })}
    </nav>
  )
}