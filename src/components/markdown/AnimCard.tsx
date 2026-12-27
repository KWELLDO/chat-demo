import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import clsx from 'clsx'
import { useTheme } from '../../app/theme.js'
import { parseAnim, type AnimData } from '../../services/markdown/animProtocol.js'
import { useTranslate } from '../../i18n/index.js'
import { Modal } from '../base/Modal.js'
import { useSkin } from '../base/useSkin.js'
import { CodeBlock } from './CodeBlock.js'
import official from './AnimCard.module.css'
import obsidian from './AnimCard.ob.module.css'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

/** 跟随系统减弱动效偏好：默认不自动播放，用户点播放后仍可观看 */
const usePrefersReducedMotion = (): boolean => {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(REDUCED_MOTION_QUERY).matches
  )
  useEffect(() => {
    const query = window.matchMedia(REDUCED_MOTION_QUERY)
    const onChange = () => setReduced(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  return reduced
}

type MotionState = 'play' | 'pause' | 'off'

/**
 * 沙箱内控制器：pause 用 animation-play-state 停在当前帧，off 关闭动画显示静态首帧。
 * 父页面通过 postMessage 下发状态；重播由父页面重挂载 iframe 实现。
 */
const controllerScript = (initial: MotionState): string =>
  '<script>(function(){var s=document.createElement("style");document.head.appendChild(s);' +
  'function apply(v){s.textContent=v==="off"?"svg *{animation:none!important}":' +
  'v==="pause"?"svg *{animation-play-state:paused!important}":""}' +
  `apply(${JSON.stringify(initial)});` +
  'addEventListener("message",function(e){var d=e.data;' +
  'if(d&&d.ns==="anim-card")apply(d.state)})})();</script>'

/** SVG 放入无同源权限的沙箱 iframe：模型 CSS 与页面样式完全隔离，脚本仅注入播放器控制器 */
const buildSrcDoc = (data: AnimData, dark: boolean, initial: MotionState): string =>
  '<!doctype html><html><head><style>:root{--anim-duration:' +
  data.duration +
  's}html,body{margin:0;height:100%;overflow:hidden;background:' +
  (dark ? '#1e1e1e' : '#ffffff') +
  '}svg{display:block;width:100%;height:100%}</style></head><body>' +
  data.svg +
  controllerScript(initial) +
  '</body></html>'

const AnimPlayer = ({
  data,
  playing,
  motionAllowed,
  epoch,
  large = false,
}: {
  data: AnimData
  playing: boolean
  motionAllowed: boolean
  epoch: number
  large?: boolean
}) => {
  const styles = useSkin(official, obsidian)
  const t = useTranslate()
  const dark = useTheme() === 'dark'
  const frameRef = useRef<HTMLIFrameElement>(null)
  const state: MotionState = !motionAllowed ? 'off' : playing ? 'play' : 'pause'
  const stateRef = useRef(state)
  stateRef.current = state
  const srcDoc = useMemo(() => buildSrcDoc(data, dark, stateRef.current), [data, dark])
  const sendState = () => {
    frameRef.current?.contentWindow?.postMessage({ ns: 'anim-card', state: stateRef.current }, '*')
  }
  useEffect(sendState, [state])
  return (
    <div
      className={clsx(styles.stage, large && styles.stageLarge)}
      style={{ aspectRatio: `${data.width} / ${data.height}` } as CSSProperties}
    >
      <iframe
        key={epoch}
        ref={frameRef}
        className={styles.canvas}
        srcDoc={srcDoc}
        sandbox="allow-scripts"
        title={data.title}
        onLoad={sendState}
      />
      <span className={styles.loopHint}>{t(data.loop ? 'animLoop' : 'animOnce')}</span>
    </div>
  )
}

const AnimControls = ({
  playing,
  onTogglePlay,
  onReplay,
  onFullscreen,
}: {
  playing: boolean
  onTogglePlay: () => void
  onReplay: () => void
  onFullscreen?: () => void
}) => {
  const styles = useSkin(official, obsidian)
  const t = useTranslate()
  return (
    <div className={styles.controls}>
      <button
        type="button"
        className={styles.controlButton}
        aria-pressed={playing}
        onClick={onTogglePlay}
      >
        {playing ? (
          <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <rect x="6" y="4.5" width="4.5" height="15" rx="1.2" />
            <rect x="13.5" y="4.5" width="4.5" height="15" rx="1.2" />
          </svg>
        ) : (
          <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M7 5.3a1.2 1.2 0 0 1 1.83-1.02l10.4 6.7a1.2 1.2 0 0 1 0 2.03l-10.4 6.7A1.2 1.2 0 0 1 7 18.7V5.3Z" />
          </svg>
        )}
        <span>{t(playing ? 'animPause' : 'animPlay')}</span>
      </button>
      <button type="button" className={styles.controlButton} onClick={onReplay}>
        <svg
          width={14}
          height={14}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M4.5 12a7.5 7.5 0 1 1 2.2 5.3" />
          <path d="M4.5 17.5v-4h4" />
        </svg>
        <span>{t('animReplay')}</span>
      </button>
      {onFullscreen ? (
        <button
          type="button"
          className={styles.controlButton}
          aria-label={t('previewFullscreen')}
          title={t('previewFullscreen')}
          onClick={onFullscreen}
        >
          <svg
            width={14}
            height={14}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M9 4.5H4.5V9M15 4.5h4.5V9M9 19.5H4.5V15M15 19.5h4.5V15" />
          </svg>
        </button>
      ) : null}
    </div>
  )
}

/** 动画卡片：合法 anim 协议渲染为可播放动画，其余情况回退代码块 */
export const AnimCard = memo(function AnimCard({
  code,
  loading = false,
}: {
  code: string
  loading?: boolean
}) {
  const styles = useSkin(official, obsidian)
  const t = useTranslate()
  const data = useMemo(() => parseAnim(code), [code])
  const reducedMotion = usePrefersReducedMotion()
  const [playing, setPlaying] = useState(!reducedMotion)
  const [epoch, setEpoch] = useState(0)
  const [fullscreenOpen, setFullscreenOpen] = useState(false)
  if (!data || loading) {
    return <CodeBlock code={code} infostring="anim" loading={loading} />
  }
  const replay = () => {
    setEpoch((value) => value + 1)
    setPlaying(true)
  }
  const motionAllowed = playing || !reducedMotion
  return (
    <section className={styles.card}>
      <div className={styles.header}>
        <div className={styles.heading}>
          <div className={styles.title}>{data.title}</div>
          {data.subtitle ? <div className={styles.subtitle}>{data.subtitle}</div> : null}
        </div>
        <span className={styles.badge}>{t('animBadge')}</span>
      </div>
      <AnimPlayer data={data} playing={playing} motionAllowed={motionAllowed} epoch={epoch} />
      <AnimControls
        playing={playing}
        onTogglePlay={() => setPlaying((value) => !value)}
        onReplay={replay}
        onFullscreen={() => setFullscreenOpen(true)}
      />
      {fullscreenOpen ? (
        <Modal
          title={data.title}
          closable
          className={styles.fullscreenModal}
          mainClassName={styles.fullscreenMain}
          onClose={() => setFullscreenOpen(false)}
        >
          <div className={styles.fullscreenBody}>
            <AnimPlayer
              data={data}
              playing={playing}
              motionAllowed={motionAllowed}
              epoch={epoch}
              large
            />
            <AnimControls
              playing={playing}
              onTogglePlay={() => setPlaying((value) => !value)}
              onReplay={replay}
            />
          </div>
        </Modal>
      ) : null}
    </section>
  )
})
