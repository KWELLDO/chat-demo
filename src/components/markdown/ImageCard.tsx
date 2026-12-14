import type { Image } from 'mdast'
import clsx from 'clsx'
import { memo, useState, type KeyboardEvent } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { useSkin } from '../base/useSkin.js'
import { ImageLightbox } from './ImageLightbox.js'
import { ImageAsLink } from './Link.js'
import official from './ImageCard.module.css'
import obsidian from './ImageCard.ob.module.css'

/** 仅允许 http、https 与 data:image 地址。 */
const sanitizeImageUrl = (url: string) => {
  const trimmedUrl = url.trim()
  if (!trimmedUrl) {
    return undefined
  }

  if (/^data:/i.test(trimmedUrl)) {
    return /^data:image\/[a-z0-9.+-]+(?:;[^,]*)?,/i.test(trimmedUrl) ? trimmedUrl : undefined
  }

  // 没有协议的地址默认补 https://，协议相对地址复用当前页面的 https 协议。
  const normalizedUrl = /^[a-z][a-z\d+.-]*:/i.test(trimmedUrl)
    ? trimmedUrl
    : trimmedUrl.startsWith('//')
      ? `https:${trimmedUrl}`
      : `https://${trimmedUrl}`

  try {
    const parsedUrl = new URL(normalizedUrl)
    return parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:'
      ? parsedUrl.toString()
      : undefined
  } catch {
    return undefined
  }
}

/** Markdown 图片卡片，支持自动加载、失败回退与灯箱预览。 */
export const ImageCard = memo(function ImageCard({ node }: { node: Image }) {
  const styles = useSkin(official, obsidian)
  const t = useTranslate()
  const [isLightboxOpen, setIsLightboxOpen] = useState(false)
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const imageUrl = sanitizeImageUrl(node.url)
  const alt = node.alt ?? ''

  if (!imageUrl) {
    return <ImageAsLink node={node} />
  }

  const loadState =
    loadedUrl === imageUrl ? 'loaded' : failedUrl === imageUrl ? 'error' : 'loading'

  if (loadState === 'error') {
    return (
      <span className={styles.fallback}>
        <ImageAsLink node={node} />
        <span className={styles.errorText}>{t('imageLoadFailed')}</span>
      </span>
    )
  }

  const openLightbox = () => setIsLightboxOpen(true)
  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openLightbox()
    }
  }

  return (
    <>
      {/* 图片属于 phrasing 内容，卡片外层必须保持为 span。 */}
      <span
        className={styles.card}
        role="button"
        tabIndex={0}
        aria-label={t('imageExpand')}
        aria-haspopup="dialog"
        aria-busy={loadState === 'loading'}
        onClick={openLightbox}
        onKeyDown={onKeyDown}
      >
        <span
          className={clsx(styles.frame, loadState === 'loading' && styles.frameLoading)}
        >
          {loadState === 'loading' ? (
            <span className={styles.skeleton} aria-hidden="true" />
          ) : null}
          <img
            className={clsx(
              styles.image,
              loadState === 'loading' ? styles.imageLoading : styles.imageLoaded
            )}
            src={imageUrl}
            alt={alt}
            title={node.title || undefined}
            onLoad={() => setLoadedUrl(imageUrl)}
            onError={() => setFailedUrl(imageUrl)}
          />
        </span>
      </span>
      {isLightboxOpen ? (
        <ImageLightbox
          url={imageUrl}
          alt={alt}
          title={node.title}
          onClose={() => setIsLightboxOpen(false)}
        />
      ) : null}
    </>
  )
})
