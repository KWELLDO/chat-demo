import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslate } from '../../i18n/index.js'
import { MAX_COUNT, MAX_SIZE_MB } from '../../services/attachments.js'
import { useSkin } from '../base/useSkin.js'
import official from './DragMask.module.css'
import obsidian from './DragMask.ob.module.css'

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false

/**
 * 拖拽上传：页面任意位置拖入文件即显示全屏遮罩，松手后交给 onDrop。
 */
export const useFileDrop = (onDrop: (files: File[]) => void) => {
  const [dragging, setDragging] = useState(false)
  const onDropRef = useRef(onDrop)
  onDropRef.current = onDrop
  useEffect(() => {
    // dragenter / dragleave 会在子元素间反复触发，用计数判断是否真正离开页面
    let depth = 0
    const enter = (event: DragEvent) => {
      if (hasFiles(event)) {
        depth++
        setDragging(true)
      }
    }
    const leave = (event: DragEvent) => {
      if (hasFiles(event) && --depth <= 0) {
        depth = 0
        setDragging(false)
      }
    }
    const over = (event: DragEvent) => {
      if (hasFiles(event)) {
        event.preventDefault()
      }
    }
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) {
        return
      }
      event.preventDefault()
      depth = 0
      setDragging(false)
      onDropRef.current(Array.from(event.dataTransfer?.files ?? []))
    }
    document.addEventListener('dragenter', enter)
    document.addEventListener('dragleave', leave)
    document.addEventListener('dragover', over)
    document.addEventListener('drop', drop)
    return () => {
      document.removeEventListener('dragenter', enter)
      document.removeEventListener('dragleave', leave)
      document.removeEventListener('dragover', over)
      document.removeEventListener('drop', drop)
    }
  }, [])
  return dragging
}

/** 拖拽遮罩，挂到 body 上盖住整个页面 */
export const DragMask = () => createPortal(<DragMaskContent />, document.body)

const DragMaskContent = () => {
  const styles = useSkin(official, obsidian)
  const t = useTranslate()
  return (
    <div className={styles.mask}>
      <div className={styles.wrap}>
        <UploadIcon />
        <div className={styles.title}>{t('dragFileToUpload')}</div>
        <div className={styles.desc}>
          {t('dragFileDesc', { count: MAX_COUNT, size: MAX_SIZE_MB })}
        </div>
      </div>
    </div>
  )
}

/**
 * 插画：两片散开的黑曜石卡片托在后面，正面一张卡片里升起一枚深红箭头。
 * 全部颜色走 CSS 变量（见 DragMask.module.css），不写死色值。
 */
const UploadIcon = () => {
  const styles = useSkin(official, obsidian)
  return (
    <svg
      className={styles.art}
      width="120"
      height="88"
      viewBox="0 0 120 88"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse className={styles.glow} cx="60" cy="46" rx="48" ry="34" />
      <g transform="rotate(-18 26 44)">
        <rect className={styles.cardBack} x="8" y="22" width="36" height="44" rx="7" />
        <path className={styles.cardLine} d="M16 36h20M16 44h20M16 52h12" />
      </g>
      <g transform="rotate(14 92 38)">
        <rect className={styles.cardBack} x="74" y="16" width="36" height="44" rx="7" />
        <path className={styles.cardLine} d="M82 30h20M82 38h20M82 46h12" />
      </g>
      <rect className={styles.cardFront} x="38" y="32" width="44" height="50" rx="9" />
      <path className={styles.arrow} d="M60 72V46" />
      <path className={styles.arrow} d="M51 55 60 46l9 9" />
    </svg>
  )
}
