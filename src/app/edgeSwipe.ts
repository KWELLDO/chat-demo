import { useEffect } from 'react'
import {
  abortDrawerDrag,
  beginDrawerDrag,
  dragDrawerTo,
  getDrawerWidth,
  primeMobileSider,
  settleDrawer,
  useMobileSider,
} from '../components/sider/mobileSiderState.js'
import { useChatStore } from '../services/chat/store.js'

/**
 * 抽屉关闭时，距屏幕左边缘多少 px 内算作边缘手势起点（不含刘海安全区）。
 *
 * Android 手势导航的「返回」保留带通常在 20~32dp，WebView 拿不到从带内开始的
 * 横向触摸；外壳用 setSystemGestureExclusionRects 预留 24dp 后仍有系统抖动余量，
 * 所以网页侧放宽到 40 CSS px，让贴着系统保留带内侧开始的滑动也能打开抽屉。
 * 该值只用于关闭态；抽屉打开后的左滑关闭不看起点。
 */
const EDGE_ZONE = 40
/**
 * 新建对话（welcome）没有可横向拖动的正文：关闭态允许从左侧 1/3 宽度内起手拉开
 * 抽屉。369 CSS px 手机上左 20% 只有 74px，用户从左侧空白区中部（如 120px）起手
 * 会完全没反应；1/3 覆盖这段空白，仍避开中间的问候语和底部输入框。
 */
const WELCOME_DRAG_FRACTION = 1 / 3
/** 判定手势方向前允许的抖动；6px 时第一次明显横移就锁定并立刻写帧 */
const DIRECTION_SLOP = 6
/** 收敛阈值：打开手势滑过 35% 宽度，或关闭手势拖走 35% 宽度 */
const SETTLE_THRESHOLD = 0.35
/** 快速滑动判定，单位 px/ms */
const FLICK_VELOCITY = 0.4
/** 速度取样窗口 */
const VELOCITY_WINDOW = 100
/** 输入框、可编辑区域内的触摸不参与边缘手势 */
const EDITABLE_SELECTOR =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"]'

type Intent = 'open' | 'close'
type Mode = 'pending' | 'horizontal' | 'vertical'
type Sample = { x: number; t: number }

type Gesture = {
  startX: number
  startY: number
  mode: Mode
  intent: Intent
  /** 抽屉宽度，横向锁定后测量一次 */
  width: number
  samples: Sample[]
}

/** 缓存 --safe-left：只在挂载、窗口变化和安全区变量更新时读取，避免每次按下都强制样式计算。 */
const readEdge = () => {
  const inset = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--safe-left')
  )
  return EDGE_ZONE + (Number.isFinite(inset) ? inset : 0)
}

const record = (gesture: Gesture, x: number, t: number) => {
  gesture.samples.push({ x, t })
  while (gesture.samples.length > 2 && t - gesture.samples[0].t > VELOCITY_WINDOW) {
    gesture.samples.shift()
  }
}

const velocityOf = (gesture: Gesture) => {
  const first = gesture.samples[0]
  const last = gesture.samples[gesture.samples.length - 1]
  if (!first || !last || last === first) {
    return 0
  }
  const dt = last.t - first.t
  return dt > 0 ? (last.x - first.x) / dt : 0
}

/**
 * 移动端边缘滑动跟手打开对话侧边栏；抽屉打开后，在抽屉表面左滑跟手关闭。
 *
 * - 常驻监听只有被动的 touchstart；起点不在左边缘（且抽屉未打开）时完全不注册
 *   touchmove，页面滚动保持浏览器的快速滚动路径；
 * - 起点贴边或落在抽屉/遮罩上时才临时注册 touchmove（非被动），手势结束立即移除；
 * - 方向锁定为横向后才 preventDefault，纵向滚动不拦截；边缘纵向手势会撤销临时挂载；
 * - 横向拖动期间直接写抽屉 transform 与遮罩 opacity，不触发 React 重渲染；
 * - 松手按进度/甩动速度收敛，动画由 CSS transition 完成。
 */
export const useEdgeSwipe = (enabled: boolean) => {
  useEffect(() => {
    if (!enabled) {
      return
    }
    let gesture: Gesture | null = null
    let edge = readEdge()
    let listening = false

    const stopListening = () => {
      if (!listening) {
        return
      }
      listening = false
      document.removeEventListener('touchmove', onTouchMove)
      document.removeEventListener('touchend', onTouchEnd)
      document.removeEventListener('touchcancel', onTouchCancel)
    }

    const onTouchMove = (event: TouchEvent) => {
      if (!gesture || event.touches.length !== 1) {
        return
      }
      const touch = event.touches[0]
      record(gesture, touch.clientX, event.timeStamp)
      const dx = touch.clientX - gesture.startX
      const dy = touch.clientY - gesture.startY
      if (gesture.mode === 'pending') {
        if (Math.abs(dx) < DIRECTION_SLOP && Math.abs(dy) < DIRECTION_SLOP) {
          return
        }
        gesture.mode = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical'
        if (gesture.mode === 'vertical') {
          // 纵向滚动：不拦截、不跟手，边缘临时挂载的抽屉立即撤销
          gesture = null
          stopListening()
          abortDrawerDrag()
          return
        }
        if (!gesture.width) {
          gesture.width = getDrawerWidth()
        }
      }
      if (gesture.mode !== 'horizontal') {
        return
      }
      if (event.cancelable) {
        event.preventDefault()
      }
      const width = gesture.width || (gesture.width = getDrawerWidth())
      const progress = gesture.intent === 'open' ? dx / width : 1 + dx / width
      dragDrawerTo(progress)
    }

    const onTouchEnd = (event: TouchEvent) => {
      const current = gesture
      gesture = null
      stopListening()
      if (!current || current.mode !== 'horizontal') {
        abortDrawerDrag()
        return
      }
      // 横向拖动结束后浏览器仍会补一个 click；阻止它落到遮罩/底层内容上
      if (event.cancelable) {
        event.preventDefault()
      }
      const end = event.changedTouches[0]
      if (end) {
        record(current, end.clientX, event.timeStamp)
      }
      const last = current.samples[current.samples.length - 1]
      const endX = end ? end.clientX : last.x
      const width = current.width || getDrawerWidth()
      const dx = endX - current.startX
      const velocity = velocityOf(current)
      if (current.intent === 'open') {
        const progress = Math.min(1, Math.max(0, dx / width))
        dragDrawerTo(progress)
        settleDrawer(progress >= SETTLE_THRESHOLD || velocity > FLICK_VELOCITY)
      } else if (current.intent === 'close') {
        const dragged = -dx / width
        dragDrawerTo(1 + dx / width)
        settleDrawer(!(dragged >= SETTLE_THRESHOLD || velocity < -FLICK_VELOCITY))
      }
    }

    const onTouchCancel = () => {
      const current = gesture
      gesture = null
      stopListening()
      if (current?.mode === 'horizontal') {
        // 被系统打断时回到手势开始时的稳定状态
        if (current.intent === 'open') {
          settleDrawer(false)
        } else if (current.intent === 'close') {
          settleDrawer(true)
        }
      } else {
        abortDrawerDrag()
      }
    }

    const startListening = () => {
      if (listening) {
        return
      }
      listening = true
      // 该次触摸可能横向拖动抽屉：只有这里注册的 touchmove 需要阻止浏览器滚动。
      // touchend 也用非被动，横向拖动结束后 preventDefault 以吞掉合成 click。
      document.addEventListener('touchmove', onTouchMove, { passive: false })
      document.addEventListener('touchend', onTouchEnd, { passive: false })
      document.addEventListener('touchcancel', onTouchCancel, { passive: true })
    }

    const onTouchStart = (event: TouchEvent) => {
      // 上一次手势的残留监听先清掉（例如第二根手指按下打断）
      stopListening()
      gesture = null
      if (event.touches.length !== 1) {
        return
      }
      const touch = event.touches[0]
      const target = event.target instanceof Element ? event.target : null
      // 输入框、可编辑区域内的触摸不参与抽屉手势（重命名、输入框选择文本等）
      if (target?.closest(EDITABLE_SELECTOR)) {
        return
      }
      const open = useMobileSider.getState().open
      if (open) {
        // 抽屉已打开：抽屉表面、遮罩或可见主窗格上的左拖都接管为跟手关闭，
        // 两页一起移动并按 35%/速度收敛；点按遮罩仍由 click 直接关闭。
        gesture = {
          startX: touch.clientX,
          startY: touch.clientY,
          mode: 'pending',
          intent: 'close',
          width: getDrawerWidth(),
          samples: [{ x: touch.clientX, t: event.timeStamp }],
        }
        // 预先停掉可能在跑的收敛过渡并从打开位置接管
        beginDrawerDrag(true)
        startListening()
        return
      }
      if (touch.clientX > edge) {
        // 新建对话页没有可横向拖动的正文：左侧 1/3 宽度内起手也允许拉开抽屉，
        // 避免用户从系统返回保留带内侧起手却因为超出边缘区而完全没有反应。
        const welcome = useChatStore.getState().activeId === null
        if (!welcome || touch.clientX > window.innerWidth * WELCOME_DRAG_FRACTION) {
          return
        }
      }
      gesture = {
        startX: touch.clientX,
        startY: touch.clientY,
        mode: 'pending',
        intent: 'open',
        width: 0,
        samples: [{ x: touch.clientX, t: event.timeStamp }],
      }
      // 先把抽屉挂到屏幕外，横向锁定时即可逐帧跟手
      beginDrawerDrag(false)
      startListening()
    }

    const refreshEdge = () => {
      edge = readEdge()
    }

    document.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('resize', refreshEdge)
    window.addEventListener('orientationchange', refreshEdge)
    // 外壳推送 WindowInsets 时会改 <html> 的 style（--safe-*）：只在此时重算一次。
    const insetsObserver = new MutationObserver(refreshEdge)
    insetsObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style'],
    })
    return () => {
      stopListening()
      insetsObserver.disconnect()
      document.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('resize', refreshEdge)
      window.removeEventListener('orientationchange', refreshEdge)
    }
  }, [enabled])

  // 首屏结束后在空闲时预挂载抽屉：触边时只写样式，不再支付 React 首次挂载
  // （移动端会话列表较大，实测一次挂载会占用主线程数十毫秒，正好吞掉起手帧）。
  useEffect(() => {
    if (!enabled) {
      return
    }
    let idleId: number | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(primeMobileSider, { timeout: 500 })
    } else {
      timer = setTimeout(primeMobileSider, 250)
    }
    return () => {
      if (idleId !== null) {
        window.cancelIdleCallback(idleId)
      }
      clearTimeout(timer)
    }
  }, [enabled])
}