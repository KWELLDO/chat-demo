import { useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { useTranslate } from '../../i18n/index.js'
import type { Message, UserMessage } from '../../services/chat/types.js'
import { useSkin } from '../base/useSkin.js'
import official from './MessageRail.module.css'
import obsidian from './MessageRail.ob.module.css'

/**
 * 右侧提问导航轨（借鉴 chat.deepseek.com）：每条提问一枚短横线，
 * 悬停展开提问摘要面板，点击滚动定位到该提问；当前视口内的提问高亮。
 */
export const MessageRail = ({
  messages,
  scrollRef,
  onJump,
}: {
  messages: Message[]
  scrollRef: React.RefObject<HTMLDivElement | null>
  onJump: (messageId: string) => void
}) => {
  const styles = useSkin(official, obsidian)
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const questions = useMemo(
    () =>
      messages.filter(
        (message): message is UserMessage =>
          message.role === 'user' && message.content.trim() !== ''
      ),
    [messages]
  )

  // 视口内最靠上的提问作为当前项；滚动时按帧节流更新
  useEffect(() => {
    const scroll = scrollRef.current
    if (!scroll || questions.length < 2) {
      return
    }
    let raf = 0
    const update = () => {
      raf = 0
      const scrollTop = scroll.getBoundingClientRect().top
      let current: string | null = null
      for (const question of questions) {
        const el = scroll.querySelector<HTMLElement>(
          `[data-message-id="${CSS.escape(question.id)}"]`
        )
        if (el && el.getBoundingClientRect().top - scrollTop <= 80) {
          current = question.id
        }
      }
      setActiveId(current ?? questions[0]?.id ?? null)
    }
    const onScroll = () => {
      raf ||= requestAnimationFrame(update)
    }
    update()
    scroll.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      scroll.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(raf)
    }
  }, [scrollRef, questions])

  if (questions.length < 2) {
    return null
  }
  const show = () => {
    clearTimeout(closeTimer.current)
    setOpen(true)
  }
  const hide = () => {
    closeTimer.current = setTimeout(() => setOpen(false), 150)
  }
  return (
    <div className={styles.rail} onMouseEnter={show} onMouseLeave={hide}>
      <div className={styles.ticks} aria-hidden>
        {questions.map((question) => (
          <span
            key={question.id}
            className={clsx(styles.tick, question.id === activeId && styles.tickActive)}
          />
        ))}
      </div>
      {open ? (
        <nav className={styles.panel} aria-label={t('messageRailLabel')}>
          {questions.map((question) => (
            <button
              key={question.id}
              type="button"
              className={clsx(styles.item, question.id === activeId && styles.itemActive)}
              onClick={() => {
                setOpen(false)
                onJump(question.id)
              }}
            >
              {question.content.trim().replace(/\s+/g, ' ').slice(0, 60)}
            </button>
          ))}
        </nav>
      ) : null}
    </div>
  )
}
