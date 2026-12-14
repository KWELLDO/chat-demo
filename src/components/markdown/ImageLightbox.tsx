import { memo } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { Modal } from '../base/Modal.js'
import { useSkin } from '../base/useSkin.js'
import official from './ImageLightbox.module.css'
import obsidian from './ImageLightbox.ob.module.css'

/** 图片灯箱，关闭交互由基础 Modal 统一处理。 */
export const ImageLightbox = memo(function ImageLightbox({
  url,
  alt,
  title,
  onClose,
}: {
  url: string
  alt: string
  title?: string | null
  onClose: () => void
}) {
  const styles = useSkin(official, obsidian)
  const t = useTranslate()

  return (
    <Modal
      title={alt || t('imageExpand')}
      closable
      className={styles.modal}
      mainClassName={styles.main}
      onClose={onClose}
    >
      <img
        className={styles.image}
        src={url}
        alt={alt}
        title={title || undefined}
      />
    </Modal>
  )
})
