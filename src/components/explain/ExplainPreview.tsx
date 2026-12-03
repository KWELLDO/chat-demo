/**
 * 下一层预览：选中子卡的迷你房间。小字渐隐（mask 72%）+ 进入按钮。
 * 缩略文本可划选——目标是 preview，explainSelection 会先进入该层再解释。
 * 子卡流式时实时更新。
 */
import { useTranslate } from '../../i18n/index.js'
import { IconChevronRightOutline14 } from '../base/icons.js'
import { Markdown } from '../markdown/Markdown.js'
import { selectedChild, type ExplainNode, type ExplainTree } from '../../services/explain/tree.js'
import { enterNode } from './explainPanelState.js'
import styles from './ExplainPanel.module.css'

export const ExplainPreview = ({
  tree,
  node,
}: {
  tree: ExplainTree
  node: ExplainNode | null
}) => {
  const t = useTranslate()
  const selected = selectedChild(tree, node)
  return (
    <section className={styles.preview}>
      <div className={styles.previewHeader}>
        <span className={styles.sectionTitle}>{t('explainPreviewTitle')}</span>
        {selected ? (
          <button
            type="button"
            className={styles.previewEnter}
            onClick={() => enterNode(selected.id)}
          >
            {t('explainEnter')}
            <IconChevronRightOutline14 />
          </button>
        ) : null}
      </div>
      {selected ? (
        <div
          className={styles.previewBody}
          data-explain-scope=""
          data-explain-message={tree.messageId}
          data-explain-preview={selected.id}
        >
          <div className={styles.previewTerm}>{selected.term}</div>
          <div className={styles.previewFade}>
            {selected.text ? (
              <Markdown
                content={selected.text}
                loading={selected.status === 'pending' || selected.status === 'streaming'}
                cacheKey={`preview-${selected.id}`}
                disableLink
              />
            ) : (
              <span className={styles.loadingHint}>{t('explainLoading')}</span>
            )}
          </div>
        </div>
      ) : (
        <div className={styles.emptyHint}>{t('explainPreviewEmpty')}</div>
      )}
    </section>
  )
}