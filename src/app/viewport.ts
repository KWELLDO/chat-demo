import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'

/** 窄于 768px 按移动端布局 */
const query = window.matchMedia('not all and (min-width: 768px)')

const subscribe = (onChange: () => void) => {
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

export const useIsMobile = () => useSyncExternalStore(subscribe, () => query.matches)

const SCROLLABLE = /auto|scroll/

/** 手势起点是否落在可滚动容器里；只判定一次，整段手势沿用结论。 */
const startsInScroller = (target: EventTarget | null) => {
  for (
    let element = target instanceof Element ? target : null;
    element && element !== document.body;
    element = element.parentElement
  ) {
    const style = getComputedStyle(element)
    const scrollsY =
      SCROLLABLE.test(style.overflowY) && element.scrollHeight > element.clientHeight
    const scrollsX =
      SCROLLABLE.test(style.overflowX) && element.scrollWidth > element.clientWidth
    if (scrollsY || scrollsX) {
      return true
    }
  }
  return false
}

/**
 * 阻止移动端整页滚动，保留内部可滚动区域的滚动和双指缩放。
 *
 * 只在手势起点不在滚动容器内时才挂上非被动的 touchmove：页面里大多数滑动都发生在
 * 消息列表里，这些手势不再经过 JS，滚动继续走浏览器的快速滚动路径。起点判定每段
 * 手势只做一次，之后不再读取样式和布局。
 */
export const usePreventPageScroll = (enabled: boolean) => {
  useEffect(() => {
    if (!enabled) {
      return
    }
    const blockPagePan = (event: TouchEvent) => {
      if (event.touches.length === 1 && event.cancelable) {
        event.preventDefault()
      }
    }
    const detach = () => document.removeEventListener('touchmove', blockPagePan)
    const onTouchStart = (event: TouchEvent) => {
      detach()
      if (event.touches.length === 1 && !startsInScroller(event.target)) {
        document.addEventListener('touchmove', blockPagePan, { passive: false })
      }
    }
    document.addEventListener('touchstart', onTouchStart, { passive: true })
    document.addEventListener('touchend', detach, { passive: true })
    document.addEventListener('touchcancel', detach, { passive: true })
    return () => {
      detach()
      document.removeEventListener('touchstart', onTouchStart)
      document.removeEventListener('touchend', detach)
      document.removeEventListener('touchcancel', detach)
    }
  }, [enabled])
}

/** 移动端页面跟随视觉视口，键盘弹出后顶栏和输入框仍留在可见区域。 */
export const useMobileViewport = (enabled: boolean) => {
  const frameRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const frame = frameRef.current
    if (!enabled || !frame) {
      return
    }
    const viewport = window.visualViewport
    // APK 外壳会真实缩短 WebView：高度由原生布局决定，这里只做焦点可见性兜底。
    const nativeShell = document.documentElement.hasAttribute('data-native-shell')
    const inputSelector = 'textarea, input:not([type="file"])'
    let animationFrame = 0
    let revealFrame = 0
    let revealTimer = 0
    const reset = () => {
      frame.style.removeProperty('--app-viewport-height')
      frame.style.removeProperty('--app-viewport-top')
    }
    /** 键盘/视口变化后，若输入框底部落到可见区域外，把它滚回视野内。 */
    const revealFocusedInput = () => {
      const active = document.activeElement
      if (!(active instanceof HTMLElement) || !active.matches(inputSelector)) {
        return
      }
      if (viewport && viewport.scale !== 1) {
        return
      }
      const top = viewport?.offsetTop ?? 0
      const bottom = top + (viewport?.height ?? window.innerHeight)
      const rect = active.getBoundingClientRect()
      if (rect.top < top || rect.bottom > bottom) {
        active.scrollIntoView({ block: 'nearest' })
      }
    }
    const scheduleReveal = () => {
      cancelAnimationFrame(revealFrame)
      revealFrame = requestAnimationFrame(revealFocusedInput)
      window.clearTimeout(revealTimer)
      // 软键盘动画结束后再校准一次（Safari 的视口读数有延迟）。
      revealTimer = window.setTimeout(revealFocusedInput, 320)
    }
    const update = () => {
      // APK 内：视口高度已经跟随 WebView 的物理尺寸，不再用 visualViewport 叠加。
      if (nativeShell) {
        reset()
        return
      }
      // 双指缩放由浏览器处理，保持当前布局尺寸。
      if (viewport && viewport.scale !== 1) {
        return
      }
      // 失焦后直接恢复 CSS 的全高布局，不等 Safari 收键盘后的 resize。
      if (!document.activeElement?.matches(inputSelector)) {
        reset()
        return
      }
      frame.style.setProperty(
        '--app-viewport-height',
        `${viewport?.height ?? window.innerHeight}px`
      )
      frame.style.setProperty('--app-viewport-top', `${viewport?.offsetTop ?? 0}px`)
    }
    const scheduleFrame = () => {
      cancelAnimationFrame(animationFrame)
      animationFrame = requestAnimationFrame(update)
    }
    const schedule = () => {
      // 先同步跟上键盘动画，下一帧再校准 Safari 延迟更新的视口读数。
      update()
      scheduleFrame()
    }
    const onFocusIn = () => {
      if (document.activeElement?.matches(inputSelector)) {
        schedule()
        scheduleReveal()
      }
    }

    update()
    viewport?.addEventListener('resize', schedule)
    viewport?.addEventListener('scroll', schedule)
    window.addEventListener('resize', schedule)
    document.addEventListener('focusin', onFocusIn)
    // 等点击和焦点切换完成，避免按钮移动、或切换输入框时短暂恢复全高。
    document.addEventListener('focusout', scheduleFrame)
    return () => {
      cancelAnimationFrame(animationFrame)
      cancelAnimationFrame(revealFrame)
      window.clearTimeout(revealTimer)
      viewport?.removeEventListener('resize', schedule)
      viewport?.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', scheduleFrame)
      reset()
    }
  }, [enabled])

  return frameRef
}
