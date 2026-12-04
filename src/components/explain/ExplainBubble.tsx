/**
 * 常驻划选监听 + 浮动「解释」按钮。锚定选区 Range（getAnchorRect），
 * pointerup（鼠标+触摸）与 selectionchange 双通道读取选区；
 * 点按钮走 explainSelection（用的是冻结的选区信息，不依赖点击时的活选区）。
 */
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useTranslate } from '../../i18n/index.js'
import { readSelection } from '../../services/explain/selection.js'
import { useAnchoredPosition, useDismiss } from '../base/anchored.js'
import {
  explainSelection,
  getBubbleRange,
  hideBubble,
  setBubble,
  useExplainPanel,
} from './explainPanelState.js'
import styles from './ExplainBubble.module.css'

const anchorRect = (): DOMRect | null => {
  const range = getBubbleRange()
  if (!range) {
    return null
  }
  const rect = range.getBoundingClientRect()
  return rect.width === 0 && rect.height === 0 ? null : rect
}

export const ExplainBubble = () => {
  const t = useTranslate()
  const bubble = useExplainPanel((state) => state.bubble)
  const open = bubble !== null
  const { floatingRef, position } = useAnchoredPosition<HTMLSpanElement, HTMLButtonElement>(open, {
    side: 'bottom',
    align: 'center',
    offset: 8,
    getAnchorRect: anchorRect,
    measureKey: bubble,
  })
  useDismiss(open, [floatingRef], hideBubble)

  useEffect(() => {
    let timer = 0
    const refresh = () => {
      const result = readSelection()
      if (result) {
        setBubble(
          { term: result.term, context: result.context, target: result.target },
          result.range
        )
      } else {
        hideBubble()
      }
    }
    const onPointerUp = (event: PointerEvent) => {
      // 点气泡本身不重读选区，交给 onClick → explainSelection
      if (floatingRef.current?.contains(event.target as Node)) {
        return
      }
      window.clearTimeout(timer)
      timer = window.setTimeout(refresh, 10)
    }
    const onSelectionChange = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(refresh, 150)
    }
    document.addEventListener('pointerup', onPointerUp)
    document.addEventListener('selectionchange', onSelectionChange)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('pointerup', onPointerUp)
      document.removeEventListener('selectionchange', onSelectionChange)
    }
  }, [floatingRef])

  // 选区滚出视口或节点被移除（零矩形）时收起气泡
  useEffect(() => {
    if (!open) {
      return
    }
    const check = () => {
      const rect = anchorRect()
      if (!rect || rect.bottom < 0 || rect.top > window.innerHeight) {
        hideBubble()
      }
    }
    window.addEventListener('scroll', check, { capture: true, passive: true })
    return () => window.removeEventListener('scroll', check, { capture: true })
  }, [open])

  if (!open) {
    return null
  }
  return createPortal(
    <button
      ref={floatingRef}
      type="button"
      className={styles.bubble}
      style={position ?? { visibility: 'hidden' }}
      onClick={() => void explainSelection(bubble)}
    >
      {t('explain')}
    </button>,
    document.body
  )
}
