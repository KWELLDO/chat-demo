import { create } from 'zustand'

/** 移动端侧边栏抽屉：顶栏菜单按钮打开，点遮罩、切换会话或开启新对话后关闭 */
type MobileSiderState = {
  /** 抽屉已经停在打开位置（关闭手势收敛中时为 false） */
  open: boolean
  /** 抽屉节点在 DOM 中：空闲时预挂载在屏幕外，打开或跟手拖动时也在 */
  mounted: boolean
}

export const useMobileSider = create<MobileSiderState>(() => ({ open: false, mounted: false }))

const DRAWER_ATTR = 'data-mobile-drawer'
const MASK_ATTR = 'data-drawer-mask'
const FRAME_ATTR = 'data-frame'
/** 遮罩最终不透明度；遮罩本身是纯黑，跟手时直接写 opacity */
const SCRIM_OPACITY = 0.32
const SETTLE_MS = 220
const EASING = 'cubic-bezier(0.2, 0, 0, 1)'

let drawerEl: HTMLElement | null = null
let maskEl: HTMLElement | null = null
let mainEl: HTMLElement | null = null
let frameEl: HTMLElement | null = null
let mainResetTimer: ReturnType<typeof setTimeout> | null = null
let dragging = false
let dragProgress = 0
let dragWidth = 0
let dragRaf = 0
let pendingProgress: number | null = null
/** 本次手势是否已经同步写过第一帧 */
let wroteFirstFrame = false
/** 手势收敛打开时布局副作用会再次触发，跳过从 -100% 重播 */
let skipOpenAnimation = false

const motionDuration = () => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return reduced ? 0 : SETTLE_MS
}

const getElements = () => {
  if (!drawerEl?.isConnected) {
    drawerEl = document.querySelector<HTMLElement>(`[${DRAWER_ATTR}]`)
  }
  if (!maskEl?.isConnected) {
    maskEl = document.querySelector<HTMLElement>(`[${MASK_ATTR}]`)
  }
  return { drawer: drawerEl, mask: maskEl }
}

const fallbackWidth = () =>
  Math.min(300, Math.max(0, document.documentElement.clientWidth - 48))

const getMainPane = () => {
  if (!mainEl?.isConnected) {
    mainEl = document.querySelector<HTMLElement>('[data-main-pane]')
  }
  return mainEl
}

/** 手势态：关闭过渡/动画等逐帧样式工作，只保留两个平移窗格和遮罩。 */
const setDragging = (on: boolean) => {
  if (!frameEl?.isConnected) {
    frameEl = document.querySelector<HTMLElement>(`[${FRAME_ATTR}]`)
  }
  if (!frameEl) {
    return
  }
  if (on) {
    frameEl.setAttribute('data-dragging', '')
  } else {
    frameEl.removeAttribute('data-dragging')
  }
}

/**
 * 主窗格和抽屉是同一张滑动页。关闭态保留 translate3d(0,0,0) 而不是清空 transform：
 * 清空会让合成层在收起动画结束 32ms 后被拆除并整页重新栅格化（实测 116ms 掉帧）。
 * 弹层/菜单都 portal 到 body，主窗格内的 fixed 元素（DragMask）同样是 portal。
 */
const cancelMainReset = () => {
  if (mainResetTimer !== null) {
    clearTimeout(mainResetTimer)
    mainResetTimer = null
  }
}

const resetMainPane = () => {
  cancelMainReset()
  const main = getMainPane()
  if (!main) {
    return
  }
  main.style.transition = 'none'
  main.style.transform = 'translate3d(0px, 0, 0)'
}

const writeMainFrame = (progress: number) => {
  cancelMainReset()
  const main = getMainPane()
  if (!main) {
    return
  }
  main.style.transition = 'none'
  // 手势/收敛期间始终保持合成层与包含块，不在中途清空 transform（会拆层并重绘）。
  main.style.transform = `translate3d(${progress * dragWidth}px, 0, 0)`
}

const settleMainPane = (open: boolean, duration: number, width: number) => {
  const main = getMainPane()
  if (!main) {
    return
  }
  cancelMainReset()
  main.style.transition = `transform ${duration}ms ${EASING}`
  if (open) {
    main.style.transform = `translate3d(${width}px, 0, 0)`
    return
  }
  main.style.transform = 'translate3d(0px, 0, 0)'
  if (duration <= 0) {
    main.style.transition = 'none'
    return
  }
  mainResetTimer = setTimeout(() => {
    mainResetTimer = null
    if (!useMobileSider.getState().open) {
      main.style.transition = 'none'
    }
  }, duration + 32)
}

export const getDrawerWidth = () => {
  const { drawer } = getElements()
  if (drawer) {
    const width = drawer.getBoundingClientRect().width
    if (width > 0) {
      return width
    }
  }
  return dragWidth || fallbackWidth()
}

const cancelDragFrame = () => {
  if (dragRaf) {
    cancelAnimationFrame(dragRaf)
    dragRaf = 0
  }
  pendingProgress = null
}

const flushDragFrame = () => {
  dragRaf = 0
  const progress = pendingProgress
  pendingProgress = null
  if (progress !== null && dragging) {
    writeDragFrame(progress)
  }
}

/**
 * 直接写 transform / opacity，不经过 React：一次触摸最多改三个元素的样式，
 * 会话列表不会随手指重渲染。第一次横移同步写一帧（不加视觉延迟），之后每个
 * 动画帧最多写一次：帧内更晚的 move 只更新 pendingProgress，由 rAF 用最新值
 * 上屏。120Hz 触摸在 60/90Hz 合成下不再产生多余的重算，跟手位置不变。
 */
const writeDragFrame = (progress: number) => {
  dragProgress = progress
  const { drawer, mask } = getElements()
  if (!drawer || !mask) {
    return
  }
  if (!dragWidth) {
    dragWidth = drawer.getBoundingClientRect().width || fallbackWidth()
  }
  drawer.style.transition = 'none'
  drawer.style.transform = `translate3d(${-(1 - progress) * dragWidth}px, 0, 0)`
  mask.style.transition = 'none'
  mask.style.opacity = String(progress * SCRIM_OPACITY)
  mask.style.pointerEvents = progress > 0 ? 'auto' : 'none'
  writeMainFrame(progress)
}

/** 关闭态稳定帧：停在屏幕外、不拦截指针；预挂载后一直保持在这里。 */
const writeClosedFrame = () => {
  cancelDragFrame()
  setDragging(false)
  // 主窗格独立复位：切换布局时抽屉节点可能已经先卸载
  resetMainPane()
  const { drawer, mask } = getElements()
  if (!drawer || !mask) {
    return
  }
  const width = drawer.getBoundingClientRect().width || fallbackWidth()
  dragWidth = width
  drawer.style.transition = 'none'
  drawer.style.transform = `translate3d(${-width}px, 0, 0)`
  mask.style.transition = 'none'
  mask.style.opacity = '0'
  mask.style.pointerEvents = 'none'
}

/**
 * 关闭状态下在空闲时预挂载抽屉：touchstart 只写样式，不再等 React 首次挂载。
 * 已在挂载/拖动/打开状态时不动。
 */
export const primeMobileSider = () => {
  const state = useMobileSider.getState()
  if (state.mounted || state.open || dragging) {
    return
  }
  useMobileSider.setState({ open: false, mounted: true })
}

/**
 * touchstart 进入手势态：关闭状态停在屏幕外（未预挂载时这里才触发挂载），
 * 打开状态从当前位置接管（关闭手势）。之后 touchmove 由 dragDrawerTo 写 transform。
 */
export const beginDrawerDrag = (open: boolean) => {
  cancelDragFrame()
  skipOpenAnimation = false
  dragging = true
  wroteFirstFrame = false
  dragProgress = open ? 1 : 0
  dragWidth = 0
  if (!open && !useMobileSider.getState().mounted) {
    useMobileSider.setState({ open: false, mounted: true })
  }
  setDragging(true)
  writeDragFrame(dragProgress)
}

/** progress：0 完全收起，1 完全展开；与手指位移 1:1 */
export const dragDrawerTo = (progress: number) => {
  if (!dragging) {
    return
  }
  const clamped = progress < 0 ? 0 : progress > 1 ? 1 : progress
  if (!wroteFirstFrame) {
    wroteFirstFrame = true
    writeDragFrame(clamped)
    // 本帧剩余 move 合并到下一帧，由 flushDragFrame 用最新进度上屏
    dragRaf = requestAnimationFrame(flushDragFrame)
    return
  }
  pendingProgress = clamped
  if (!dragRaf) {
    dragRaf = requestAnimationFrame(flushDragFrame)
  }
}

/** 手势结束：按 220ms ease-out 收敛；关闭后仍预挂载在屏幕外 */
export const settleDrawer = (open: boolean) => {
  if (!dragging) {
    return
  }
  cancelDragFrame()
  dragging = false
  setDragging(false)
  const duration = motionDuration()
  const { drawer, mask } = getElements()
  const width = dragWidth || drawer?.getBoundingClientRect().width || fallbackWidth()
  const wasOpen = useMobileSider.getState().open
  if (drawer && mask) {
    drawer.style.transition = `transform ${duration}ms ${EASING}`
    drawer.style.transform = open ? 'translate3d(0px, 0, 0)' : `translate3d(${-width}px, 0, 0)`
    mask.style.transition = `opacity ${duration}ms ${EASING}`
    mask.style.opacity = open ? String(SCRIM_OPACITY) : '0'
    mask.style.pointerEvents = open ? 'auto' : 'none'
    settleMainPane(open, duration, width)
  }
  if (open) {
    if (!wasOpen) {
      // 只有已经拿到节点、目标样式已写入时才跳过入场动画；否则交给挂载副作用滑入
      skipOpenAnimation = Boolean(drawer && mask)
      useMobileSider.setState({ open: true, mounted: true })
    }
    return
  }
  useMobileSider.setState({ open: false })
}

/** 纵向手势或轻点边缘：结束拖动，回到预挂载的关闭帧 */
export const abortDrawerDrag = () => {
  if (!dragging) {
    return
  }
  dragging = false
  dragProgress = 0
  cancelDragFrame()
  setDragging(false)
  if (!useMobileSider.getState().open) {
    writeClosedFrame()
  }
}

/**
 * MobileSider 的布局副作用：挂载后应用当前帧。
 * - 手势中挂载：补上停靠位置（不播放入场动画）
 * - 菜单按钮打开：从屏幕外 220ms 滑入
 * - 手势收敛打开：跳过，settleDrawer 已经设置好过渡目标
 */
export const syncDrawerAfterMount = (open: boolean, mounted: boolean) => {
  if (!mounted) {
    return
  }
  if (!open) {
    if (dragging) {
      writeDragFrame(dragProgress)
      return
    }
    // 预挂载后写一次关闭帧；收起过渡已有内联 transform 时不能再写，否则会跳过 220ms 动画
    const { drawer } = getElements()
    if (drawer && !drawer.style.transform) {
      writeClosedFrame()
    }
    return
  }
  if (skipOpenAnimation) {
    skipOpenAnimation = false
    return
  }
  if (dragging) {
    return
  }
  animateDrawerIn()
}

const animateDrawerIn = () => {
  const { drawer, mask } = getElements()
  if (!drawer || !mask) {
    return
  }
  const width = drawer.getBoundingClientRect().width || fallbackWidth()
  dragWidth = width
  const duration = motionDuration()
  const main = getMainPane()
  drawer.style.transition = 'none'
  drawer.style.transform = 'translate3d(-100%, 0, 0)'
  mask.style.transition = 'none'
  mask.style.opacity = '0'
  mask.style.pointerEvents = 'auto'
  cancelMainReset()
  if (main) {
    main.style.transition = 'none'
    main.style.transform = 'translate3d(0px, 0, 0)'
  }
  // 先让浏览器记录隐藏状态，再切到目标位置，保证过渡从 -100% 开始。
  void drawer.offsetWidth
  drawer.style.transition = `transform ${duration}ms ${EASING}`
  drawer.style.transform = 'translate3d(0px, 0, 0)'
  mask.style.transition = `opacity ${duration}ms ${EASING}`
  mask.style.opacity = String(SCRIM_OPACITY)
  if (main) {
    main.style.transition = `transform ${duration}ms ${EASING}`
    main.style.transform = `translate3d(${width}px, 0, 0)`
  }
}

export const openMobileSider = () => {
  skipOpenAnimation = false
  const state = useMobileSider.getState()
  if (state.open && state.mounted) {
    return
  }
  useMobileSider.setState({ open: true, mounted: true })
}

export const closeMobileSider = () => {
  skipOpenAnimation = false
  cancelDragFrame()
  setDragging(false)
  const state = useMobileSider.getState()
  if (!state.open) {
    // 已关闭（含预挂载）：收起动画进行中不要再 snapping 一次（activeId 变化会重复调用）。
    dragging = false
    dragProgress = 0
    if (mainResetTimer !== null) {
      return
    }
    writeClosedFrame()
    return
  }
  // 与手势收敛一致：两页在 220ms 内一起滑回，会话切换/遮罩点按也走这条路径
  const duration = motionDuration()
  const { drawer, mask } = getElements()
  const width = dragWidth || drawer?.getBoundingClientRect().width || fallbackWidth()
  dragging = false
  dragProgress = 0
  if (drawer && mask) {
    drawer.style.transition = `transform ${duration}ms ${EASING}`
    drawer.style.transform = `translate3d(${-width}px, 0, 0)`
    mask.style.transition = `opacity ${duration}ms ${EASING}`
    mask.style.opacity = '0'
    mask.style.pointerEvents = 'none'
    settleMainPane(false, duration, width)
  } else {
    writeClosedFrame()
  }
  useMobileSider.setState({ open: false })
}
