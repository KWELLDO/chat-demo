import clsx from 'clsx'
import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  IconPanelLeftOutline16,
  IconSearchOutline16,
  IconSettingsOutline16,
  NewChatIcon,
} from '../base/icons.js'
import { setSiderCollapsed, useSettings } from '../../services/settings.js'
import { groupSessions } from '../../services/chat/sessionGroups.js'
import { newChat, removeSession, useChatStore } from '../../services/chat/store.js'
import type { SessionSummary } from '../../services/chat/types.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import { showToast } from '../base/toastState.js'
import { useSkin } from '../base/useSkin.js'
import { useSearchDialog } from '../sessionSearch/searchDialogState.js'
import { openSettings } from '../settings/settingsDialogState.js'
import { closeMobileSider, syncDrawerAfterMount, useMobileSider } from './mobileSiderState.js'
import { SessionItem } from './SessionItem.js'
import official from './Sider.module.css'
import obsidian from './Sider.ob.module.css'

/** 品牌标记：一枚带切面的碎片，颜色由 CSS 的 --ob-brand 决定 */
const BrandMark = ({ className }: { className?: string }) => (
  <svg
    className={className}
    width="16"
    height="16"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.2"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M8 1.5 14 8l-6 6.5L2 8Z" />
    <path d="M8 1.5 11 8 8 14.5 5 8Z" fill="currentColor" stroke="none" />
  </svg>
)

/** 展开的侧边栏：名称与收起按钮、开启新对话、按时间分组的会话列表、底部设置；移动端放在抽屉里，收起按钮关闭抽屉 */
export const Sider = ({ mobile = false }: { mobile?: boolean }) => {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const isObsidian = useSettings((state) => state.uiStyle) === 'obsidian'
  const sessions = useChatStore((state) => state.sessions)
  const activeId = useChatStore((state) => state.activeId)
  const [now, setNow] = useState(Date.now)
  const groups = useMemo(() => groupSessions(sessions, now, t), [sessions, now, t])
  const [deleting, setDeleting] = useState<SessionSummary | null>(null)
  const [deletePending, setDeletePending] = useState(false)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const refresh = () => {
      clearTimeout(timer)
      const time = Date.now()
      setNow(time)
      const midnight = new Date(time).setHours(24, 0, 0, 0)
      timer = setTimeout(refresh, midnight - time)
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refresh()
      }
    }
    refresh()
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('focus', refresh)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  return (
    <div className={clsx(styles.sider, mobile && styles.mobile)}>
      <div className={styles.top}>
        <div className={styles.brand}>
          {isObsidian ? <BrandMark className={styles.brandMark} /> : null}
          <div className={styles.appName}>
            {t(isObsidian ? 'appName' : 'appNameOfficial')}
          </div>
        </div>
        <div className={styles.topActions}>
          <IconButton
            size="m"
            icon={<IconSearchOutline16 />}
            tooltip={t('searchSessionsTitle')}
            tooltipPlacement="bottom"
            onClick={() => {
              useSearchDialog.getState().openSearch()
              if (mobile) {
                closeMobileSider()
              }
            }}
          />
          <IconButton
            size="m"
            icon={<IconPanelLeftOutline16 />}
            tooltip={t('collapseSiderbarButton')}
            tooltipPlacement="bottom"
            onClick={() => (mobile ? closeMobileSider() : setSiderCollapsed(true))}
          />
        </div>
      </div>
      <button
        type="button"
        className={styles.newChat}
        onClick={() => {
          newChat()
          closeMobileSider()
        }}
      >
        <span className={styles.newChatIcon}>
          <NewChatIcon />
        </span>
        {t('newChat')}
      </button>
      <div className={styles.listWrap}>
        <div className={styles.list}>
          {groups.map((group) => (
            <div key={group.key} className={styles.section}>
              <div className={styles.sectionHeader}>{group.label}</div>
              {group.sessions.map((session) => (
                <SessionItem
                  key={session.id}
                  session={session}
                  active={session.id === activeId}
                  onDelete={() => setDeleting(session)}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className={styles.bottom}>
        <button type="button" className={styles.settings} onClick={() => openSettings('general')}>
          <span className={styles.settingsIcon}>
            <IconSettingsOutline16 />
          </span>
          <span className={styles.settingsLabel}>{t('settings')}</span>
        </button>
      </div>
      {deleting ? (
        <Modal
          title={t('deleteSessionModalContentTitle')}
          onClose={() => {
            if (!deletePending) {
              setDeleting(null)
            }
          }}
          footer={
            <>
              <Button variant="outlined" disabled={deletePending} onClick={() => setDeleting(null)}>
                {t('cancel')}
              </Button>
              <Button
                variant="danger"
                disabled={deletePending}
                onClick={async () => {
                  setDeletePending(true)
                  try {
                    if (await removeSession(deleting.id)) {
                      setDeleting(null)
                    } else {
                      showToast({ key: 'sessionDeleteFailed', type: 'error' })
                    }
                  } finally {
                    setDeletePending(false)
                  }
                }}
              >
                {t('delete')}
              </Button>
            </>
          }
        >
          {t('deleteSessionWithFilesDescription')}
        </Modal>
      ) : null}
    </div>
  )
}

/** 移动端抽屉：浮在页面上方，点空白区域关闭。 */
export const MobileSider = () => {
  const styles = useSkin(official, obsidian)
  const open = useMobileSider((state) => state.open)
  const mounted = useMobileSider((state) => state.mounted)
  // 手势可能先把抽屉挂到屏幕外再逐帧写 transform；挂载后在这里补上当前帧，
  // 菜单按钮打开时则播放 220ms 入场过渡。
  //
  // 关闭态不再切 inert：inert 会让浏览器在整棵抽屉子树上重算 pointer-events
  // （369px 手机上 300 个会话约 2700 个节点，实测一次 47~106ms），收敛结束时
  // 正好卡住动画。改用 aria-hidden + 捕获阶段的点击/焦点守卫。
  useLayoutEffect(() => {
    syncDrawerAfterMount(open, mounted)
  }, [open, mounted])
  if (!mounted) {
    return null
  }
  const closed = () => !useMobileSider.getState().open
  return (
    <>
      <div
        className={styles.drawerMask}
        data-drawer-mask=""
        aria-hidden
        onClick={closeMobileSider}
      />
      <div
        className={styles.drawer}
        data-mobile-drawer=""
        aria-hidden={!open}
        onClickCapture={(event) => {
          // 收起动画期间抽屉仍在屏幕上，吞掉误触
          if (closed()) {
            event.preventDefault()
            event.stopPropagation()
          }
        }}
        onFocusCapture={(event) => {
          // 关闭态（含收起动画）屏幕外的会话列表不参与键盘焦点
          if (closed()) {
            ;(event.target as HTMLElement).blur()
          }
        }}
      >
        <Sider mobile />
      </div>
    </>
  )
}
