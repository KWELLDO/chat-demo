import clsx from 'clsx'
import { memo, useMemo } from 'react'
import { parseCard, type CardData } from '../../services/markdown/cardProtocol.js'
import { useSkin } from '../base/useSkin.js'
import { CodeBlock } from './CodeBlock.js'
import official from './InfoCard.module.css'
import obsidian from './InfoCard.ob.module.css'

/** 结构化信息卡：合法卡片协议渲染为卡片，其余情况回退代码块 */
export const InfoCard = memo(function InfoCard({
  code,
  loading = false,
}: {
  code: string
  loading?: boolean
}) {
  const styles = useSkin(official, obsidian)
  const toneClass: Record<NonNullable<CardData['badge']>['tone'], string> = {
    info: styles.toneInfo,
    success: styles.toneSuccess,
    warning: styles.toneWarning,
    error: styles.toneError,
  }
  const data = useMemo(() => parseCard(code), [code])
  if (!data || loading) {
    return <CodeBlock code={code} infostring="card" loading={loading} />
  }

  const tone = data.badge?.tone ?? 'info'
  const variant = data.variant ?? 'panel'
  return (
    <section
      className={clsx(styles.card, toneClass[tone], variant !== 'panel' && styles[variant])}
    >
      <div className={styles.header}>
        {data.icon ? (
          <span className={styles.icon} aria-hidden>
            {data.icon}
          </span>
        ) : null}
        <div className={styles.heading}>
          <div className={styles.title}>{data.title}</div>
          {data.subtitle ? <div className={styles.subtitle}>{data.subtitle}</div> : null}
        </div>
        {data.badge ? (
          <span className={styles.badge}>
            {data.badge.text}
          </span>
        ) : null}
      </div>
      {data.fields && data.fields.length > 0 ? (
        <dl className={styles.fields}>
          {data.fields.map((field, index) => (
            <div className={styles.field} key={`${field.label}-${index}`}>
              <dt className={styles.label}>{field.label}</dt>
              <dd className={styles.value}>{field.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {data.footer ? <div className={styles.footer}>{data.footer}</div> : null}
    </section>
  )
})
