/**
 * 黑曜石只存在暗色形态：设计系统只有一套暗色 token，
 * 主题机制保留为恒定暗色，以兼容 Mermaid 等按主题取值的调用方。
 */
export type Theme = 'light' | 'dark'

const THEME: Theme = 'dark'

/** 当前实际生效的深浅色。黑曜石设计系统恒为暗色。 */
export const useTheme = (): Theme => THEME

/** Android 外壳：同步状态栏/导航栏图标明暗与应用底色，避免白色闪烁 */
type NativeShell = { setDark?: (dark: boolean) => void }

const syncPageBackground = () => {
  const backgroundColor = getComputedStyle(document.body).backgroundColor
  document.documentElement.style.backgroundColor = backgroundColor
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', backgroundColor)
}

const applyTheme = () => {
  const body = document.body
  body.classList.add('dark')
  body.setAttribute('data-ob-theme', THEME)
  document.documentElement.style.colorScheme = THEME
  ;(window as Window & { ChatDemoNative?: NativeShell }).ChatDemoNative?.setDark?.(THEME === 'dark')
  // 首次背景色同步在样式表加载完成后执行，适配 WebKit 的 defer 脚本执行顺序。
  if (document.readyState === 'complete') {
    syncPageBackground()
  }
}

/** 首屏渲染前同步应用一次 */
export const setupTheme = () => {
  applyTheme()
  if (document.readyState !== 'complete') {
    window.addEventListener('load', syncPageBackground, { once: true })
  }
}
