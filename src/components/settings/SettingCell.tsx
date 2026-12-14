import clsx from 'clsx'
import type { ReactNode } from 'react'
import { useTranslate, type TranslationKey, type TranslationMessage } from '../../i18n/index.js'
import { IconInfoOutline16 } from '../base/icons.js'
import { Tooltip } from '../base/Tooltip.js'
import { useSkin } from '../base/useSkin.js'
import official from './Settings.module.css'
import obsidian from './Settings.ob.module.css'

/** `reason` 为失败原因的文案 key，展示时按当前语言翻译后填入 `message` 参数。 */
export type Status = (TranslationMessage & { error?: boolean; reason?: TranslationKey }) | null

/** 标签旁的信息提示：协议细节等长说明放这里，行内只留一句必要说明 */
export const InfoTip = ({ text }: { text: string }) => {
  const styles = useSkin(official, obsidian)
  return (
    <Tooltip content={text}>
      <span className={styles.infoTip} role="img" aria-label={text}>
        <IconInfoOutline16 />
      </span>
    </Tooltip>
  )
}

/** 设置行：左侧标签 + 说明（或状态），右侧控件 */
export const SettingCell = ({
  label,
  labelExtra,
  tip,
  description,
  status,
  action,
  className,
}: {
  label: string
  /** 标签后的附加节点，如「已保存」闪烁 */
  labelExtra?: ReactNode
  tip?: string
  description?: string
  status: Status
  action: ReactNode
  className?: string
}) => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  return (
    <div className={clsx(styles.cell, styles.row, className)}>
      <div className={styles.text}>
        <div className={styles.label}>
          {label}
          {tip ? <InfoTip text={tip} /> : null}
          {labelExtra}
        </div>
        {status || description ? (
          <div className={clsx(styles.description, status?.error && styles.error)}>
            {status
              ? t(status.key, status.reason ? { message: t(status.reason) } : status.params)
              : description}
          </div>
        ) : null}
      </div>
      {action}
    </div>
  )
}
