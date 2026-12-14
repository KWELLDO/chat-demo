import clsx from 'clsx'
import type { ButtonHTMLAttributes } from 'react'
import { useSkin } from './useSkin.js'
import official from './Button.module.css'
import obsidian from './Button.ob.module.css'

export const Button = ({
  variant = 'primary',
  size = 'l',
  block = false,
  className,
  ...props
}: {
  variant?: 'primary' | 'outlined' | 'danger' | 'dangerOutlined'
  size?: 'l' | 'm' | 's'
  block?: boolean
} & ButtonHTMLAttributes<HTMLButtonElement>) => {
  const styles = useSkin(official, obsidian)
  return (
    <button
      type="button"
      className={clsx(styles.button, styles[variant], styles[size], block && styles.block, className)}
      {...props}
    />
  )
}
