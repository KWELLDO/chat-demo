import {
  IconMenuOutline20,
  IconAddOutline20,
  IconSpeakerMuteOutline20,
  IconSpeakerOutline20,
} from '../base/icons.js'
import { useTranslate } from '../../i18n/index.js'
import { newChat } from '../../services/chat/store.js'
import { setAutoRead, useSettings } from '../../services/settings.js'
import { stopAutoRead, useAutoRead } from '../../services/speech/autoRead.js'
import { IconButton } from '../base/IconButton.js'
import { openMobileSider } from '../sider/mobileSiderState.js'
import { ExportButton } from './ExportDialog.js'
import { useSkin } from '../base/useSkin.js'
import official from './MobileHeader.module.css'
import obsidian from './MobileHeader.ob.module.css'

/**
 * 移动端顶栏：左侧菜单打开侧边栏；会话页再显示标题与导出按钮；自动播报开关与开启新对话始终显示。
 * 右侧顺序与原生 App 一致：⬇ 导出 → 喇叭 → ＋。导出是一级入口，直接触发，不藏在 ⋯ 菜单里。
 * 欢迎页没有会话，因此不渲染导出按钮，用弹性占位把喇叭与＋贴在右侧。
 */
export const MobileHeader = ({ title }: { title?: string }) => {
  const styles = useSkin(official, obsidian)
  const t = useTranslate()
  const autoRead = useSettings((state) => state.autoRead)
  const speaking = useAutoRead((state) => state.speaking)
  return (
    <div className={styles.header}>
      <IconButton
        size="xl"
        tone="primary"
        icon={<IconMenuOutline20 />}
        aria-label={t('expandSiderbarButton')}
        onClick={openMobileSider}
      />
      {title === undefined ? (
        <div className={styles.spacer} />
      ) : (
        <>
          <div className={styles.title}>{title}</div>
          <ExportButton />
        </>
      )}
      <IconButton
        size="xl"
        tone={autoRead ? 'primary' : 'tertiary'}
        icon={autoRead ? <IconSpeakerOutline20 /> : <IconSpeakerMuteOutline20 />}
        aria-label={speaking ? t('autoReadStop') : t('autoRead')}
        aria-pressed={autoRead}
        onClick={() => {
          if (speaking) {
            stopAutoRead()
            return
          }
          setAutoRead(!autoRead)
        }}
      />
      <IconButton
        size="xl"
        tone="primary"
        icon={<IconAddOutline20 />}
        aria-label={t('newChat')}
        onClick={newChat}
      />
    </div>
  )
}
