/**
 * 问底侧边面板：纵向三段式（正文+追问 / 子解释列表 / 下一层预览）。
 * 头部：返回 + 面包屑 + 档位 + 导出 + 关闭。层切换 zin/zout 动画，滚动位置按层记忆。
 * 键盘：Esc 返回、Enter 进入选中子卡、↑↓ 切换兄弟（输入框/气泡/弹窗内让位）。
 */
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import clsx from 'clsx'
import { useTranslate } from '../../i18n/index.js'
import {
  IconChevronRightOutline14,
  IconCloseOutline16,
  IconDataOutline16,
  IconDownloadOutline16,
} from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { Menu } from '../base/Menu.js'
import { Select } from '../base/Select.js'
import { showToast } from '../base/toastState.js'
import { ScrollToBottomContext } from '../messages/scrollContext.js'
import { useChatStore } from '../../services/chat/store.js'
import { downloadExplainFile, type ExplainExportFormat } from '../../services/explain/export.js'
import { explainSourceMessage } from '../../services/explain/source.js'
import { focusedNode, selectedChild } from '../../services/explain/tree.js'
import {
  closeExplainPanel,
  enterNode,
  goBack,
  scrollPositions,
  selectChild,
  setExplainStyle,
  useExplainPanel,
} from './explainPanelState.js'
import { ExplainCrumbs } from './ExplainCrumbs.js'
import { ExplainLayer } from './ExplainLayer.js'
import { ExplainChildList } from './ExplainChildList.js'
import { ExplainPreview } from './ExplainPreview.js'
import styles from './ExplainPanel.module.css'

export const ExplainPanel = () => {
  const t = useTranslate()
  const messageId = useExplainPanel((state) => state.messageId)
  const sessionId = useExplainPanel((state) => state.sessionId)
  const tree = useExplainPanel((state) => state.tree)
  const loading = useExplainPanel((state) => state.loading)
  const nav = useExplainPanel((state) => state.nav)
  const navSeq = useExplainPanel((state) => state.navSeq)

  const message = useChatStore((state) => {
    if (!sessionId || !messageId) {
      return undefined
    }
    return state.sessionCache[sessionId]?.messages.find((m) => m.id === messageId)
  })
  const sessionTitle = useChatStore((state) =>
    sessionId ? (state.sessionCache[sessionId]?.title ?? '') : ''
  )

  const layerRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const focused = tree ? focusedNode(tree) : null
  const focusedId = focused?.id ?? tree?.rootId ?? ''

  // 层切换时恢复该层滚动位置（onScroll 持续记录）
  useLayoutEffect(() => {
    const layer = layerRef.current
    if (layer) {
      layer.scrollTop = scrollPositions.get(`layer:${focusedId}`) ?? 0
    }
    const list = listRef.current
    if (list) {
      list.scrollTop = scrollPositions.get(`list:${focusedId}`) ?? 0
    }
  }, [focusedId])

  // 流式 sticky-bottom：仅近底时跟随，用户上滑不打断
  const scrollToBottom = useCallback(() => {
    const el = layerRef.current
    if (!el) {
      return
    }
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 40) {
      el.scrollTop = el.scrollHeight
    }
  }, [])

  // 键盘导航（气泡相）：输入框/气泡/弹窗/按钮上的 Enter 让位
  useEffect(() => {
    if (!messageId) {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || useExplainPanel.getState().bubble) {
        return
      }
      const target = event.target as HTMLElement
      if (target.closest('input, textarea, [contenteditable="true"], [role="dialog"]')) {
        return
      }
      const current = useExplainPanel.getState().tree
      if (!current) {
        return
      }
      const node = focusedNode(current)
      const children = node ? node.children : current.children
      const selected = selectedChild(current, node)
      if (event.key === 'Escape') {
        event.preventDefault()
        goBack()
      } else if (event.key === 'Enter') {
        if (target.closest('button')) {
          return
        }
        if (selected) {
          event.preventDefault()
          enterNode(selected.id)
        }
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (children.length === 0) {
          return
        }
        event.preventDefault()
        const parentId = node ? node.id : current.rootId
        const index = selected ? children.findIndex((c) => c.id === selected.id) : -1
        const delta = event.key === 'ArrowDown' ? 1 : -1
        const next = children[(index + delta + children.length) % children.length]
        if (next) {
          selectChild(parentId, next.id)
        }
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [messageId])

  if (!messageId) {
    return null
  }

  const doExport = (format: ExplainExportFormat) => {
    if (!tree || !message) {
      return
    }
    try {
      downloadExplainFile(tree, explainSourceMessage(message), format, sessionTitle)
    } catch {
      showToast({ key: 'explainExportFailed', type: 'error' })
    }
  }

  const layerKey = tree ? `${tree.focusPath.join('/')}:${navSeq}` : 'loading'
  const canGoBack = tree ? tree.focusPath.length > 1 : false

  return (
    <>
      <div className={styles.scrim} onClick={closeExplainPanel} aria-hidden="true" />
      <aside className={styles.panel} aria-label={t('explainPanelTitle')}>
        <div className={styles.header}>
          {canGoBack ? (
            <IconButton
              icon={<IconChevronRightOutline14 />}
              className={styles.backIcon}
              tooltip={t('explainBack')}
              onClick={goBack}
            />
          ) : null}
          {tree ? (
            <ExplainCrumbs tree={tree} />
          ) : (
            <span className={styles.title}>{t('explainPanelTitle')}</span>
          )}
          <div className={styles.headerActions}>
            {tree ? (
              <Select
                value={tree.style}
                ariaLabel={t('explainStyleLabel')}
                className={styles.styleSelect}
                options={[
                  { value: 'casual', label: t('explainStyleCasual') },
                  { value: 'standard', label: t('explainStyleStandard') },
                  { value: 'rigorous', label: t('explainStyleRigorous') },
                ]}
                onChange={setExplainStyle}
              />
            ) : null}
            <Menu
              options={[
                {
                  key: 'md',
                  label: t('explainExportMd'),
                  icon: <IconDownloadOutline16 />,
                  onSelect: () => doExport('md'),
                },
                {
                  key: 'json',
                  label: t('explainExportJson'),
                  icon: <IconDataOutline16 />,
                  onSelect: () => doExport('json'),
                },
              ]}
            >
              {({ toggle }) => (
                <IconButton
                  icon={<IconDownloadOutline16 />}
                  tooltip={t('exportSelectionDownload')}
                  disabled={!tree || !message}
                  onClick={toggle}
                />
              )}
            </Menu>
            <IconButton
              icon={<IconCloseOutline16 />}
              tooltip={t('close')}
              onClick={closeExplainPanel}
            />
          </div>
        </div>
        {loading || !tree ? (
          <div className={styles.loadingView} role="status">
            {t('sessionLoading')}
          </div>
        ) : (
          <>
            <div className={styles.contentSection}>
              <ScrollToBottomContext.Provider value={scrollToBottom}>
                <div
                  ref={layerRef}
                  className={styles.layerScroll}
                  onScroll={() => {
                    const el = layerRef.current
                    if (el) {
                      scrollPositions.set(`layer:${focusedId}`, el.scrollTop)
                    }
                  }}
                >
                  <div
                    key={layerKey}
                    className={clsx(
                      styles.layerAnim,
                      nav === 'enter' && styles.zin,
                      nav === 'back' && styles.zout
                    )}
                  >
                    <ExplainLayer tree={tree} node={focused} message={message} />
                  </div>
                </div>
              </ScrollToBottomContext.Provider>
            </div>
            <div
              ref={listRef}
              className={styles.childListScroll}
              onScroll={() => {
                const el = listRef.current
                if (el) {
                  scrollPositions.set(`list:${focusedId}`, el.scrollTop)
                }
              }}
            >
              <ExplainChildList tree={tree} node={focused} />
            </div>
            <ExplainPreview tree={tree} node={focused} />
          </>
        )}
      </aside>
    </>
  )
}
