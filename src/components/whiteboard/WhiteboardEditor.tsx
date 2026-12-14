import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react'
import clsx from 'clsx'
import { Excalidraw, newElementWith } from '@excalidraw/excalidraw'
import type {
  AppState,
  BinaryFiles,
  ExcalidrawImperativeAPI,
} from '@excalidraw/excalidraw/types'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { ToolType } from '@excalidraw/excalidraw/types'
import '@excalidraw/excalidraw/index.css'
import { useTheme } from '../../app/theme.js'
import { useIsMobile } from '../../app/viewport.js'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import { useSettings, type UiStyle } from '../../services/settings.js'
import {
  getSceneStats,
  type WhiteboardSceneStats,
} from '../../services/whiteboard/scene.js'
import {
  getWhiteboardEntry,
  updateWhiteboardScene,
} from '../../services/whiteboard/store.js'
import {
  IconArrowOutline16,
  IconBrushOutline16,
  IconChevronDownOutline14,
  IconDiamondOutline16,
  IconEllipseOutline16,
  IconEraserOutline16,
  IconFlowOutline16,
  IconRectangleOutline16,
  IconRedoOutline16,
  IconSelectionOutline16,
  IconTextOutline16,
  IconTrashOutline16,
  IconUndoOutline16,
} from '../base/icons.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { Tooltip } from '../base/Tooltip.js'
import { useSkin } from '../base/useSkin.js'
import official from './Whiteboard.module.css'
import obsidian from './Whiteboard.ob.module.css'

type ToolButton = {
  type: Exclude<ToolType, 'image' | 'line' | 'frame' | 'magicframe' | 'embeddable' | 'laser' | 'hand'>
  label:
    | 'whiteboardToolSelect'
    | 'whiteboardToolPen'
    | 'whiteboardToolRectangle'
    | 'whiteboardToolEllipse'
    | 'whiteboardToolDiamond'
    | 'whiteboardToolArrow'
    | 'whiteboardToolText'
    | 'whiteboardToolEraser'
  icon: ReactNode
}

const TOOL_BUTTONS: ToolButton[] = [
  {
    type: 'selection',
    label: 'whiteboardToolSelect',
    icon: <IconSelectionOutline16 />,
  },
  { type: 'freedraw', label: 'whiteboardToolPen', icon: <IconBrushOutline16 /> },
  {
    type: 'rectangle',
    label: 'whiteboardToolRectangle',
    icon: <IconRectangleOutline16 />,
  },
  { type: 'ellipse', label: 'whiteboardToolEllipse', icon: <IconEllipseOutline16 /> },
  { type: 'diamond', label: 'whiteboardToolDiamond', icon: <IconDiamondOutline16 /> },
  { type: 'arrow', label: 'whiteboardToolArrow', icon: <IconArrowOutline16 /> },
  { type: 'text', label: 'whiteboardToolText', icon: <IconTextOutline16 /> },
  { type: 'eraser', label: 'whiteboardToolEraser', icon: <IconEraserOutline16 /> },
]

const HINTS: Record<string, TranslationKey> = {
  selection: 'whiteboardHintSelect',
  freedraw: 'whiteboardHintPen',
  rectangle: 'whiteboardHintShape',
  ellipse: 'whiteboardHintShape',
  diamond: 'whiteboardHintShape',
  arrow: 'whiteboardHintArrow',
  text: 'whiteboardHintText',
  eraser: 'whiteboardHintEraser',
}

const paletteTokens: Record<
  UiStyle,
  { ink: string; muted: string; red: string; deep: string }
> = {
  official: {
    ink: '--dsw-alias-label-primary',
    muted: '--dsw-alias-label-secondary',
    red: '--dsw-alias-brand-text',
    deep: '--dsw-alias-brand-primary',
  },
  obsidian: {
    ink: '--ob-text-primary',
    muted: '--ob-text-secondary',
    red: '--ob-brand-text',
    deep: '--ob-brand',
  },
}

const readPalette = (uiStyle: UiStyle) => {
  const tokens = paletteTokens[uiStyle]
  const computed = getComputedStyle(document.body)
  const read = (name: string) => computed.getPropertyValue(name).trim()
  return {
    ink: read(tokens.ink),
    muted: read(tokens.muted),
    red: read(tokens.red),
    deep: read(tokens.deep),
  }
}

type ExcalidrawProps = ComponentProps<typeof Excalidraw>

let activeUnloadGuard: (() => void) | null = null

const guardUnloadRegistration = () => {
  if (activeUnloadGuard) {
    return activeUnloadGuard
  }
  const original = window.addEventListener
  const dispatch = original.bind(window) as (
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions
  ) => void
  window.addEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions
  ) => {
    if (type === 'unload') {
      return
    }
    dispatch(type, listener, options)
  }) as typeof window.addEventListener
  const release = () => {
    if (activeUnloadGuard !== release) {
      return
    }
    window.addEventListener = original
    activeUnloadGuard = null
  }
  activeUnloadGuard = release
  return release
}

class ExcalidrawSurface extends Component<ExcalidrawProps> {
  private readonly releaseUnloadGuard: () => void

  constructor(props: ExcalidrawProps) {
    super(props)
    this.releaseUnloadGuard = guardUnloadRegistration()
  }

  override componentWillUnmount() {
    this.releaseUnloadGuard()
  }

  override render() {
    return <Excalidraw {...this.props} />
  }
}

const emptyStats: WhiteboardSceneStats = {
  shapes: 0,
  labels: 0,
  edges: 0,
  freehand: 0,
  unboundArrows: 0,
}

export function WhiteboardEditor({
  panelId,
  sessionId,
  onCollapse,
  onOpenExport,
  onClearArtifacts,
}: {
  panelId: string
  sessionId: string | null
  onCollapse: () => void
  onOpenExport: () => void
  onClearArtifacts: () => void
}) {
  const t = useTranslate()
  const styles = useSkin(official, obsidian)
  const uiStyle = useSettings((state) => state.uiStyle)
  const activeTheme = useTheme()
  const isMobile = useIsMobile()
  const entry = useMemo(() => getWhiteboardEntry(sessionId), [sessionId])
  const { ink, muted, red, deep } = readPalette(uiStyle)
  const colors = useMemo(
    () => [
      { id: 'ink', value: ink, label: t('whiteboardColorInk') },
      { id: 'muted', value: muted, label: t('whiteboardColorMuted') },
      { id: 'red', value: red, label: t('whiteboardColorRed') },
      { id: 'deep', value: deep, label: t('whiteboardColorDeep') },
    ],
    [ink, muted, red, deep, t]
  )
  const widths = useMemo(
    () => [
      { value: 1.5, label: t('whiteboardWidthThin'), dot: 2 },
      { value: 2.5, label: t('whiteboardWidthMedium'), dot: 3 },
      { value: 4, label: t('whiteboardWidthBold'), dot: 5 },
    ],
    [t]
  )
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const [apiReady, setApiReady] = useState(false)
  const [activeTool, setActiveTool] = useState<string>('selection')
  const [strokeColor, setStrokeColor] = useState(ink)
  const [strokeWidth, setStrokeWidth] = useState(2.5)
  const [history, setHistory] = useState({ canUndo: false, canRedo: false })
  const [stats, setStats] = useState(entry.stats ?? emptyStats)
  const [hasContent, setHasContent] = useState(entry.hasContent)
  const previousHasContentRef = useRef(entry.hasContent)
  const syncHistory = useCallback(() => {
    const host = hostRef.current
    if (!host) {
      return
    }
    const undoButton = host.querySelector<HTMLButtonElement>('[data-testid="button-undo"]')
    const redoButton = host.querySelector<HTMLButtonElement>('[data-testid="button-redo"]')
    const next = {
      canUndo: Boolean(undoButton && !undoButton.disabled),
      canRedo: Boolean(redoButton && !redoButton.disabled),
    }
    setHistory((current) =>
      current.canUndo === next.canUndo && current.canRedo === next.canRedo
        ? current
        : next
    )
  }, [])

  const syncToolbar = useCallback(
    (appState: AppState) => {
      setActiveTool(appState.activeTool.type)
      const color = appState.currentItemStrokeColor.toLowerCase()
      const match = colors.find((item) => item.value.toLowerCase() === color)
      if (match) {
        setStrokeColor(match.value)
      }
      setStrokeWidth(appState.currentItemStrokeWidth)
    },
    [colors]
  )

  useEffect(() => {
    if (!apiReady) {
      return
    }
    const host = hostRef.current
    if (!host) {
      return
    }
    syncHistory()
    const observer = new MutationObserver(syncHistory)
    observer.observe(host, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['disabled', 'aria-disabled', 'class'],
    })
    return () => observer.disconnect()
  }, [apiReady, syncHistory])

  useEffect(() => {
    const api = apiRef.current
    if (!apiReady || !api) {
      return
    }
    return api.onPointerDown((active) => {
      syncToolbar({
        ...api.getAppState(),
        activeTool: active as AppState['activeTool'],
      })
    })
  }, [apiReady, syncToolbar])

  useEffect(() => {
    const root = hostRef.current?.querySelector<HTMLElement>('.excalidraw')
    if (root) {
      root.setAttribute('aria-label', t('whiteboardCanvasLabel'))
      root.setAttribute('aria-describedby', `${panelId}-instructions`)
    }
  }, [apiReady, panelId, t])

  const focusCanvas = () => {
    const host = hostRef.current
    const target =
      host?.querySelector<HTMLElement>('.excalidraw__canvas.interactive') ??
      host?.querySelector<HTMLElement>('.excalidraw')
    target?.focus({ preventScroll: true })
  }

  const applyStyle = (color: string, width: number) => {
    const api = apiRef.current
    if (!api) {
      return
    }
    api.updateScene({
      appState: {
        currentItemStrokeColor: color,
        currentItemFontColor: color,
        currentItemStrokeWidth: width,
      },
    })
    const selectedIds = new Set(Object.keys(api.getAppState().selectedElementIds))
    if (selectedIds.size > 0) {
      const elements = api
        .getSceneElementsIncludingDeleted()
        .map((element: ExcalidrawElement) =>
          selectedIds.has(element.id)
            ? newElementWith(element, {
                strokeColor: color,
                strokeWidth: element.type === 'text' ? element.strokeWidth : width,
              })
            : element
        )
      api.updateScene({ elements })
    }
  }

  const setTool = (type: ToolType) => {
    const api = apiRef.current
    if (!api) {
      return
    }
    api.setActiveTool({
      type: type as Exclude<ToolType, 'image'>,
      locked: type !== 'selection',
    })
    setActiveTool(type)
    focusCanvas()
  }

  const setColor = (color: string) => {
    setStrokeColor(color)
    applyStyle(color, strokeWidth)
  }

  const setWidth = (width: number) => {
    setStrokeWidth(width)
    applyStyle(strokeColor, width)
  }

  const undo = () => {
    hostRef.current?.querySelector<HTMLButtonElement>(
      '[data-testid="button-undo"]'
    )?.click()
    requestAnimationFrame(syncHistory)
  }

  const redo = () => {
    hostRef.current?.querySelector<HTMLButtonElement>(
      '[data-testid="button-redo"]'
    )?.click()
    requestAnimationFrame(syncHistory)
  }

  const clear = () => {
    const api = apiRef.current
    if (!api || !hasContent) {
      return
    }
    api.updateScene({ elements: [] })
    onClearArtifacts()
    requestAnimationFrame(syncHistory)
  }

  const onChange = (
    elements: readonly ExcalidrawElement[],
    appState: AppState,
    files: BinaryFiles
  ) => {
    updateWhiteboardScene(sessionId, elements, files)
    const nextStats = getSceneStats({ elements, files })
    const nextHasContent = elements.some((element) => !element.isDeleted)
    setStats((current) =>
      current.shapes === nextStats.shapes &&
      current.labels === nextStats.labels &&
      current.edges === nextStats.edges &&
      current.freehand === nextStats.freehand &&
      current.unboundArrows === nextStats.unboundArrows
        ? current
        : nextStats
    )
    setHasContent(nextHasContent)
    if (previousHasContentRef.current && !nextHasContent) {
      onClearArtifacts()
    }
    previousHasContentRef.current = nextHasContent
    syncToolbar(appState)
    requestAnimationFrame(syncHistory)
  }

  const hintKey = HINTS[activeTool] ?? 'whiteboardHintSelect'

  return (
    <section className={styles.panel} id={panelId} aria-labelledby={`${panelId}-title`}>
      <div className={styles.header}>
        <div className={styles.identity}>
          <span className={styles.identityMark} aria-hidden>
            <IconBrushOutline16 />
          </span>
          <div className={styles.identityCopy}>
            <div className={styles.identityLine}>
              <h2 className={styles.identityTitle} id={`${panelId}-title`}>
                {t('whiteboardTitle')}
              </h2>
              <span className={styles.identityKind}>{t('whiteboardInputKind')}</span>
            </div>
            <p className={styles.identityMeta}>
              {t('whiteboardMeta', {
                shapes: stats.shapes,
                labels: stats.labels,
                edges: stats.edges,
              })}
            </p>
          </div>
        </div>
        <div className={styles.headerActions}>
          <div className={styles.history} role="group" aria-label={t('whiteboardHistoryLabel')}>
            <IconButton
              size={isMobile ? 'xl' : 'm'}
              icon={<IconUndoOutline16 />}
              tooltip={t('whiteboardUndo')}
              disabled={!history.canUndo}
              onClick={undo}
            />
            <IconButton
              size={isMobile ? 'xl' : 'm'}
              icon={<IconRedoOutline16 />}
              tooltip={t('whiteboardRedo')}
              disabled={!history.canRedo}
              onClick={redo}
            />
          </div>
          <Button
            className={styles.formatButton}
            variant="outlined"
            size="m"
            disabled={!hasContent}
            aria-label={t('whiteboardChooseFormat')}
            aria-haspopup="dialog"
            onClick={onOpenExport}
          >
            <IconFlowOutline16 />
            <span className={styles.formatLabel}>{t('whiteboardChooseFormat')}</span>
          </Button>
          <IconButton
            size={isMobile ? 'xl' : 'm'}
            icon={<IconChevronDownOutline14 />}
            tooltip={t('whiteboardCollapse')}
            onClick={onCollapse}
          />
        </div>
      </div>

      <div className={styles.toolbar} role="toolbar" aria-label={t('whiteboardToolbarLabel')}>
        <div className={styles.toolGroup}>
          {TOOL_BUTTONS.map((tool) => {
            const active = activeTool === tool.type
            return (
              <IconButton
                key={tool.type}
                className={clsx(styles.tool, active && styles.activeTool)}
                size={isMobile ? 'xl' : 'm'}
                tone={active ? 'brand' : 'tertiary'}
                icon={tool.icon}
                tooltip={t(tool.label)}
                aria-pressed={active}
                onClick={() => setTool(tool.type)}
              />
            )
          })}
        </div>
        <span className={styles.divider} aria-hidden />
        <div className={styles.swatchGroup} role="group" aria-label={t('whiteboardColorsLabel')}>
          {colors.map((color) => (
            <Tooltip content={color.label} key={color.id}>
              <button
                type="button"
                className={styles.swatchButton}
                aria-label={color.label}
                aria-pressed={strokeColor.toLowerCase() === color.value.toLowerCase()}
                onClick={() => setColor(color.value)}
              >
                <span
                  className={styles.swatchDot}
                  style={{ backgroundColor: color.value }}
                />
              </button>
            </Tooltip>
          ))}
        </div>
        <span className={styles.divider} aria-hidden />
        <div className={styles.widthGroup} role="group" aria-label={t('whiteboardWidthsLabel')}>
          {widths.map((width) => (
            <Tooltip content={width.label} key={width.value}>
              <button
                type="button"
                className={styles.widthButton}
                aria-label={width.label}
                aria-pressed={strokeWidth === width.value}
                onClick={() => setWidth(width.value)}
              >
                <span
                  className={styles.widthDot}
                  style={{ height: width.dot }}
                />
              </button>
            </Tooltip>
          ))}
        </div>
        <span className={styles.divider} aria-hidden />
        <IconButton
          size={isMobile ? 'xl' : 'm'}
          icon={<IconTrashOutline16 />}
          tooltip={t('whiteboardClear')}
          disabled={!hasContent}
          onClick={clear}
        />
      </div>

      <div className={styles.stage}>
        <div ref={hostRef} className={styles.canvasHost} aria-label={t('whiteboardCanvasLabel')}>
          <ExcalidrawSurface
            initialData={{
              elements: entry.scene.elements,
              files: entry.scene.files,
              appState: {
                theme: activeTheme,
                viewBackgroundColor: 'transparent',
                currentItemStrokeColor: ink,
                currentItemBackgroundColor: 'transparent',
                currentItemFontColor: ink,
                currentItemStrokeWidth: 2.5,
              },
            }}
            theme={activeTheme}
            UIOptions={{
              canvasActions: {
                changeViewBackgroundColor: false,
                clearCanvas: false,
                export: false,
                loadScene: false,
                saveToActiveFile: false,
                saveAsImage: false,
                toggleTheme: false,
              },
              tools: { image: false },
            }}
            renderTopRightUI={() => null}
            detectScroll={false}
            handleKeyboardGlobally={false}
            autoFocus={false}
            aiEnabled={false}
            excalidrawAPI={(api: ExcalidrawImperativeAPI) => {
              apiRef.current = api
              setApiReady(true)
            }}
            onChange={onChange}
            onPointerUp={() => requestAnimationFrame(syncHistory)}
          />
        </div>
        {!hasContent ? (
          <div className={styles.emptyState} aria-hidden>
            <span className={styles.emptyMark}>
              <IconBrushOutline16 />
            </span>
            <strong>{t('whiteboardEmptyTitle')}</strong>
            <span>{t('whiteboardEmptyHint')}</span>
          </div>
        ) : null}
        <span className={styles.stageHint} aria-hidden>
          <span className={styles.stageHintDot} />
          {t(hintKey)}
        </span>
      </div>
      <p className={styles.srOnly} id={`${panelId}-instructions`}>
        {t('whiteboardInstructions')}
      </p>
    </section>
  )
}
