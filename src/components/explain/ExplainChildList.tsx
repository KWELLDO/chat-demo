/**
 * 子解释列表：当前层的直接子节点。深度徽章 L1-L4 + term + 状态 + 时间 + 移除/进入。
 * 单击选中（驱动预览），双击进入。「已移除(n)」内联展开恢复/彻底删除。
 */
import { useState } from 'react'
import clsx from 'clsx'
import { useTranslate } from '../../i18n/index.js'
import {
  IconChevronRightOutline14,
  IconCloseFill14,
  IconLoadingOutline16,
} from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { formatDate } from '../../utils/format.js'
import {
  depthOf,
  selectedChild,
  type ExplainNode,
  type ExplainTree,
} from '../../services/explain/tree.js'
import {
  enterNode,
  purgeExplanation,
  removeExplanation,
  restoreExplanation,
  selectChild,
} from './explainPanelState.js'
import styles from './ExplainPanel.module.css'

const depthClass = (depth: number) =>
  styles[`depth${Math.min(depth, 4)}`] ?? styles.depth4

const StatusIcon = ({ node }: { node: ExplainNode }) => {
  const t = useTranslate()
  if (node.status === 'pending' || node.status === 'streaming') {
    return <IconLoadingOutline16 />
  }
  if (node.status === 'error') {
    return <span className={styles.statusErrDot} title={t('explainStopped')} />
  }
  if (node.status === 'stopped') {
    return <span className={styles.statusStoppedDot} title={t('explainStopped')} />
  }
  return null
}

export const ExplainChildList = ({
  tree,
  node,
}: {
  tree: ExplainTree
  node: ExplainNode | null
}) => {
  const t = useTranslate()
  const [showRemoved, setShowRemoved] = useState(false)
  const parentId = node ? node.id : tree.rootId
  const children = node ? node.children : tree.children
  const selected = selectedChild(tree, node)
  const depth = depthOf(tree.focusPath) + 1
  const removed = tree.removed
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => entry.parentId === parentId)

  return (
    <section className={styles.childList}>
      <div className={styles.sectionTitle}>{t('explainChildListTitle')}</div>
      {children.length === 0 && removed.length === 0 ? (
        <div className={styles.emptyHint}>{t('explainChildListEmpty')}</div>
      ) : null}
      <div className={styles.childRows}>
        {children.map((child) => (
          <div
            key={child.id}
            className={clsx(styles.childRow, selected?.id === child.id && styles.childRowSelected)}
            onClick={() => selectChild(parentId, child.id)}
            onDoubleClick={() => enterNode(child.id)}
          >
            <span className={clsx(styles.depthBadge, depthClass(depth))}>L{depth}</span>
            <span className={styles.childTerm}>{child.term}</span>
            <StatusIcon node={child} />
            <span className={styles.childTime}>{formatDate(child.createdAt)}</span>
            <span className={styles.childRowActions}>
              <IconButton
                icon={<IconCloseFill14 />}
                tooltip={t('explainRemove')}
                onClick={(event) => {
                  event.stopPropagation()
                  removeExplanation(parentId, child.id)
                }}
              />
              <IconButton
                icon={<IconChevronRightOutline14 />}
                tooltip={t('explainEnter')}
                onClick={(event) => {
                  event.stopPropagation()
                  enterNode(child.id)
                }}
              />
            </span>
          </div>
        ))}
      </div>
      {removed.length > 0 ? (
        <div className={styles.removedBlock}>
          <button
            type="button"
            className={styles.removedToggle}
            onClick={() => setShowRemoved((value) => !value)}
          >
            {t('explainRemoved')}（{removed.length}）
          </button>
          {showRemoved
            ? removed.map(({ entry, index }) => (
                <div key={entry.node.id} className={styles.removedRow}>
                  <span className={styles.childTerm}>{entry.node.term}</span>
                  <button
                    type="button"
                    className={styles.removedAction}
                    onClick={() => restoreExplanation(index)}
                  >
                    {t('explainRestore')}
                  </button>
                  <button
                    type="button"
                    className={clsx(styles.removedAction, styles.removedDanger)}
                    onClick={() => purgeExplanation(index)}
                  >
                    {t('explainPurge')}
                  </button>
                </div>
              ))
            : null}
        </div>
      ) : null}
    </section>
  )
}