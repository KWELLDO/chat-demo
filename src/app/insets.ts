/** 原生外壳注入的安全区，单位 CSS px（= dp），顺序为 top、right、bottom、left */
type InsetTuple = [number, number, number, number]

declare global {
  interface Window {
    /** Android WebView 外壳在页面加载后调用，把系统栏与刘海安全区写入 CSS 变量 */
    __dsApplyInsets?: (top: number, right: number, bottom: number, left: number) => void
    /** 外壳在脚本执行前注入的待应用值，页面启动时补一次（同一单位：CSS px） */
    __dsInsets?: InsetTuple
    /** Android 外壳注入的桥对象；存在即表示运行在 APK 内，安全区由外壳给出 */
    ChatDemoNative?: { setDark?: (dark: boolean) => void }
  }
}

/** 保留两位小数，避免 63 / 2.625 这类换算残留 0.000001 */
const px = (value: number) => `${Math.max(0, Math.round((value || 0) * 100) / 100)}px`

/** 读取浏览器 env(safe-area-inset-*)：只在没有原生外壳时使用 */
const readEnvInsets = (): InsetTuple => {
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none'
  probe.style.setProperty('padding-top', 'env(safe-area-inset-top, 0px)')
  probe.style.setProperty('padding-right', 'env(safe-area-inset-right, 0px)')
  probe.style.setProperty('padding-bottom', 'env(safe-area-inset-bottom, 0px)')
  probe.style.setProperty('padding-left', 'env(safe-area-inset-left, 0px)')
  document.body.appendChild(probe)
  const style = getComputedStyle(probe)
  const insets: InsetTuple = [
    Number.parseFloat(style.paddingTop) || 0,
    Number.parseFloat(style.paddingRight) || 0,
    Number.parseFloat(style.paddingBottom) || 0,
    Number.parseFloat(style.paddingLeft) || 0,
  ]
  probe.remove()
  return insets
}

/**
 * 把安全区同步到 :root 的 --safe-* 变量，单位 CSS px。
 *
 * 单一来源：APK 内由外壳推送（WindowInsets 已按 density 换算成 dp），
 * CSS 默认值为 0，不会和 env() 叠加；浏览器里没有外壳，才读取 env()。
 */
export const setupInsets = () => {
  const apply = (top: number, right: number, bottom: number, left: number) => {
    const style = document.documentElement.style
    style.setProperty('--safe-top', px(top))
    style.setProperty('--safe-right', px(right))
    style.setProperty('--safe-bottom', px(bottom))
    style.setProperty('--safe-left', px(left))
  }
  window.__dsApplyInsets = apply

  // APK 内：键盘由外壳真实缩短 WebView，页面视口已经是可见区域，
  // CSS 用 [data-native-shell] 关掉 visualViewport 的二次高度补偿。
  const nativeShell = Boolean(window.ChatDemoNative) || Array.isArray(window.__dsInsets)
  if (nativeShell) {
    document.documentElement.dataset.nativeShell = ''
  }

  if (Array.isArray(window.__dsInsets) && window.__dsInsets.length === 4) {
    apply(...window.__dsInsets)
    return
  }
  // APK 内：保持 0，等外壳的 onApplyWindowInsets 推送真实值。
  if (window.ChatDemoNative) {
    return
  }
  const applyEnv = () => apply(...readEnvInsets())
  applyEnv()
  // 浏览器旋转/窗口变化时 env() 会变，重新读取。
  window.addEventListener('resize', applyEnv)
}