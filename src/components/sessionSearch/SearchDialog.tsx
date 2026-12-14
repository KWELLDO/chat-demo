import { useEffect, useMemo, useRef, useState } from 'react'
import { useIsMobile } from '../../app/viewport.js'
import { useTranslate } from '../../i18n/index.js'
import { loadAllSessions } from '../../services/chat/db.js'
import { requestScrollToMessage } from '../../services/chat/scrollToMessage.js'
import { searchSessions, splitHighlight, type SearchHit } from '../../services/chat/search.js'
import { selectSession, useChatStore } from '../../services/chat/store.js'
import type { Session } from '../../services/chat/types.js'
import { IconCloseFill14, IconSearchOutline16 } from '../base/icons.js'
import { useSkin } from '../base/useSkin.js'
import { closeMobileSider } from '../sider/mobileSiderState.js'
import { useSearchDialog } from './searchDialogState.js'
import official from './SearchDialog.module.css'
import obsidian from './SearchDialog.ob.module.css'

/** 内存里的会话可能比库里新（正在流式生成），用缓存覆盖同 id 的库记录 */
const mergeCache = (sessions: Session[]): Session[] => {
  const cache = useChatStore.getState().sessionCache
  const merged = new Map(sessions.map((session) => [session.id, session]))
  for (const session of Object.values(cache)) {
    merged.set(session.id, session)
  }
  return [...merged.values()]
}

/** 全局搜索：标题与正文一起搜，回车打开命中的会话并定位到那条消息 */
export const SearchDialog = () => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const isMobile = useIsMobile()
  const open = useSearchDialog((state) => state.open)
  const closeSearch = useSearchDialog((state) => state.closeSearch)
  const [query, setQuery] = useState('')
  const [sessions, setSessions] = useState<Session[] | null>(null)
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    setQuery('')
    setActive(0)
    setSessions(null)
    inputRef.current?.focus()
    let alive = true
    void loadAllSessions()
      .then(mergeCache)
      .then((loaded) => {
        if (alive) {
          setSessions(loaded)
        }
      })
      .catch(() => {
        if (alive) {
          setSessions([])
        }
      })
    return () => {
      alive = false
    }
  }, [open])

  useEffect(() => {
    if (open) {
      setActive(0)
    }
  }, [query, open])

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>('[data-active="true"]')
      ?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const hits = useMemo(() => (sessions ? searchSessions(sessions, query) : []), [sessions, query])

  if (!open) {
    return null
  }

  const openHit = (hit: SearchHit) => {
    closeSearch()
    closeMobileSider()
    selectSession(hit.sessionId)
    if (hit.messageId) {
      requestScrollToMessage(hit.sessionId, hit.messageId)
    }
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeSearch()
      return
    }
    if (hits.length === 0) {
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const delta = event.key === 'ArrowDown' ? 1 : -1
      setActive((index) => (index + delta + hits.length) % hits.length)
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      const hit = hits[Math.min(active, hits.length - 1)]
      if (hit) {
        openHit(hit)
      }
    }
  }

  return (
    <div className={styles.overlay} onClick={closeSearch}>
      <div
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-label={t('searchSessionsTitle')}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className={styles.searchRow}>
          <span className={styles.searchIcon}>
            <IconSearchOutline16 />
          </span>
          <input
            ref={inputRef}
            className={styles.input}
            value={query}
            placeholder={t('searchSessionsPlaceholder')}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query ? (
            <button
              type="button"
              className={styles.clear}
              aria-label={t('searchSessionsClear')}
              onClick={() => {
                setQuery('')
                inputRef.current?.focus()
              }}
            >
              <IconCloseFill14 />
            </button>
          ) : null}
          <button type="button" className={styles.cancel} onClick={closeSearch}>
            {t('cancel')}
          </button>
        </div>
        <div ref={listRef} className={styles.results}>
          {sessions === null ? (
            <div className={styles.hint}>{t('searchSessionsLoading')}</div>
          ) : !query.trim() ? (
            <div className={styles.hint}>{t('searchSessionsTip')}</div>
          ) : hits.length === 0 ? (
            <div className={styles.hint}>{t('searchSessionsEmpty')}</div>
          ) : (
            hits.map((hit, index) => (
              <button
                type="button"
                key={`${hit.sessionId}-${hit.messageId ?? 'title'}`}
                data-active={index === active}
                className={styles.hit}
                onMouseEnter={() => setActive(index)}
                onClick={() => openHit(hit)}
              >
                <div className={styles.hitTitle}>
                  <span className={styles.hitLabel}>{hit.sessionTitle}</span>
                  <span className={styles.hitRole}>
                    {hit.role === 'title'
                      ? t('searchSessionsTitleMatch')
                      : hit.role === 'user'
                        ? t('searchSessionsFromUser')
                        : t('searchSessionsFromAssistant')}
                  </span>
                </div>
                {hit.role === 'title' ? null : (
                  <div className={styles.hitSnippet}>
                    {splitHighlight(hit.snippet, query).map((part, partIndex) =>
                      part.hit ? (
                        <mark key={partIndex} className={styles.mark}>
                          {part.text}
                        </mark>
                      ) : (
                        <span key={partIndex}>{part.text}</span>
                      )
                    )}
                  </div>
                )}
              </button>
            ))
          )}
        </div>
        {!isMobile && hits.length > 0 ? (
          <div className={styles.footer}>{t('searchSessionsCount', { count: hits.length })}</div>
        ) : null}
      </div>
    </div>
  )
}
