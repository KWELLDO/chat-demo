import { useSyncExternalStore } from 'react'
import { useSettings, type ThemePreference, type UiStyle } from '../services/settings.js'

export type Theme = 'light' | 'dark'

const query = window.matchMedia('(prefers-color-scheme: dark)')

const subscribeOsTheme = (listener: () => void) => {
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}

const getOsTheme = (): Theme => (query.matches ? 'dark' : 'light')

const resolveTheme = (preference: ThemePreference, osTheme: Theme, uiStyle: UiStyle): Theme =>
  uiStyle === 'obsidian' ? 'dark' : preference === 'system' ? osTheme : preference

/** 当前实际生效的深浅色：黑曜石恒为暗色；官方下手动选择优先，「跟随系统」时取系统设置 */
export const useTheme = (): Theme => {
  const preference = useSettings((state) => state.themePreference)
  const uiStyle = useSettings((state) => state.uiStyle)
  const osTheme = useSyncExternalStore(subscribeOsTheme, getOsTheme)
  return resolveTheme(preference, osTheme, uiStyle)
}

/** Android 外壳：同步状态栏/导航栏图标明暗与应用底色，避免白色闪烁 */
type NativeShell = { setDark?: (dark: boolean) => void }

const syncPageBackground = () => {
  const backgroundColor = getComputedStyle(document.body).backgroundColor
  document.documentElement.style.backgroundColor = backgroundColor
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', backgroundColor)
}

/** 同步页面主题、界面风格、根画布背景和支持 theme-color 的浏览器栏。 */
const applyTheme = (theme: Theme, uiStyle: UiStyle, chatWidth: string) => {
  const body = document.body
  // 主题切换帧禁用过渡，使页面颜色同步更新
  body.classList.add('change-theme')
  body.dataset.ui = uiStyle
  body.dataset.chatWidth = chatWidth
  body.classList.toggle('dark', theme === 'dark')
  body.classList.toggle('light', theme === 'light')
  if (uiStyle === 'official' && theme === 'dark') {
    body.setAttribute('data-ds-dark-theme', 'dark')
  } else {
    body.removeAttribute('data-ds-dark-theme')
  }
  if (uiStyle === 'obsidian') {
    body.setAttribute('data-ob-theme', 'dark')
  } else {
    body.removeAttribute('data-ob-theme')
  }
  document.documentElement.style.colorScheme = theme
  ;(window as Window & { ChatDemoNative?: NativeShell }).ChatDemoNative?.setDark?.(theme === 'dark')
  // 首次背景色同步在样式表加载完成后执行，适配 WebKit 的 defer 脚本执行顺序。
  if (document.readyState === 'complete') {
    syncPageBackground()
  }
  setTimeout(() => {
    body.classList.remove('change-theme')
  }, 0)
}

let applied: { theme: Theme; uiStyle: UiStyle; chatWidth: string } | null = null

const syncTheme = () => {
  const { themePreference, uiStyle, chatWidth } = useSettings.getState()
  const theme = resolveTheme(themePreference, getOsTheme(), uiStyle)
  if (applied?.theme !== theme || applied.uiStyle !== uiStyle || applied.chatWidth !== chatWidth) {
    applied = { theme, uiStyle, chatWidth }
    applyTheme(theme, uiStyle, chatWidth)
  }
}

/** 首屏渲染前同步应用一次，之后随主题、界面风格与系统深浅色变化更新 */
export const setupTheme = () => {
  syncTheme()
  if (document.readyState !== 'complete') {
    window.addEventListener('load', syncPageBackground, { once: true })
  }
  query.addEventListener('change', syncTheme)
  useSettings.subscribe(syncTheme)
}
