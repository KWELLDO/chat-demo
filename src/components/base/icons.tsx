import type { SVGProps } from 'react'

/**
 * 图标库：统一 24 网格、1.5 描边、圆头圆角，颜色与尺寸跟随 currentColor / 字号。
 * 细描边在黑曜石底上比实心块面更轻，量感更接近玻璃断面的高光。
 */

type IconProps = Omit<SVGProps<SVGSVGElement>, 'width' | 'height' | 'viewBox'> & {
  size?: number
}

const Icon = ({ size = 16, children, ...props }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.5}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    {...props}
  >
    {children}
  </svg>
)

/** 实心图形用：显式填充，避免被外层 stroke 样式影响 */
const Solid = ({ children, ...props }: SVGProps<SVGGElement>) => (
  <g fill="currentColor" stroke="none" {...props}>
    {children}
  </g>
)

export const IconCheckOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4.5 12.5 9.5 17.5 19.5 6.5" />
  </Icon>
)

export const IconCheckedOutline14 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4.5 12.5 9.5 17.5 19.5 6.5" />
  </Icon>
)

export const IconChevronDownOutline14 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M6 9.5 12 15.5 18 9.5" />
  </Icon>
)

export const IconChevronRightOutline14 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M9.5 6 15.5 12 9.5 18" />
  </Icon>
)

export const IconCloseOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M6 6 18 18M18 6 6 18" />
  </Icon>
)

export const IconCloseFill14 = IconCloseOutline16

export const IconCopyOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <rect x="9" y="9" width="11" height="11" rx="2.5" />
    <path d="M5.5 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v.5" />
  </Icon>
)

export const IconEditOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4 20h4.5L19 9.5a2.1 2.1 0 0 0 0-3l-1.5-1.5a2.1 2.1 0 0 0-3 0L4 15.5V20Z" />
    <path d="M14 6.5 17.5 10" />
  </Icon>
)

export const IconEllipsisOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <Solid>
      <circle cx="6" cy="12" r="1.4" />
      <circle cx="12" cy="12" r="1.4" />
      <circle cx="18" cy="12" r="1.4" />
    </Solid>
  </Icon>
)

export const IconTrashOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4.5 6.5h15" />
    <path d="M9.5 6.5V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v1.5" />
    <path d="M6.5 6.5 7.3 19a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12.5" />
    <path d="M10.5 10.5v6M13.5 10.5v6" />
  </Icon>
)

export const IconRefreshOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M20 12a8 8 0 1 1-2.6-5.9" />
    <path d="M20 4.5V9h-4.5" />
  </Icon>
)

export const IconSendOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12 19.5V5" />
    <path d="M5.5 11.5 12 5l6.5 6.5" />
  </Icon>
)

export const IconBrushOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4 20h4.5L19 9.5a2.1 2.1 0 0 0 0-3l-1.5-1.5a2.1 2.1 0 0 0-3 0L4 15.5V20Z" />
    <path d="M14 6.5 17.5 10" />
  </Icon>
)

export const IconSelectionOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="m5 3.8 14.2 8.4-6.4 1.4-3.3 5.6L5 3.8Z" />
  </Icon>
)

export const IconRectangleOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <rect x="4" y="5" width="16" height="14" rx="2.5" />
  </Icon>
)

export const IconEllipseOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <ellipse cx="12" cy="12" rx="8" ry="6.5" />
  </Icon>
)

export const IconDiamondOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12 3.5 20.5 12 12 20.5 3.5 12 12 3.5Z" />
  </Icon>
)

export const IconArrowOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4.5 17.5 19 6" />
    <path d="M12.5 5.5H19v6.5" />
  </Icon>
)

export const IconTextOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M5 6.5V4.5h14v2M12 4.5v15M9 19.5h6" />
  </Icon>
)

export const IconEraserOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="m4 15.5 8.8-9a2 2 0 0 1 2.8 0l2.7 2.7a2 2 0 0 1 0 2.8L10.5 19H5.8L4 17.2a1.2 1.2 0 0 1 0-1.7Z" />
    <path d="m9.5 9.5 5.8 5.8M9.5 19H20" />
  </Icon>
)

export const IconUndoOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M9 7 4.5 11.5 9 16" />
    <path d="M4.5 11.5H15a4.5 4.5 0 0 1 0 9h-2" />
  </Icon>
)

export const IconRedoOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="m15 7 4.5 4.5L15 16" />
    <path d="M19.5 11.5H9a4.5 4.5 0 0 0 0 9h2" />
  </Icon>
)

export const IconFlowOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <rect x="4" y="4.5" width="7" height="7" rx="1.5" />
    <rect x="13" y="12.5" width="7" height="7" rx="1.5" />
    <path d="M8 11.5v4.8a1.2 1.2 0 0 0 1.2 1.2H13" />
  </Icon>
)

export const IconImageOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
    <circle cx="8.5" cy="9.5" r="1.5" />
    <path d="m5.5 17 4.2-4.2a1.5 1.5 0 0 1 2.1 0l1.5 1.5 1.1-1.1a1.5 1.5 0 0 1 2.1 0l2 2" />
  </Icon>
)

export const IconStopFill16 = (props: IconProps) => (
  <Icon {...props}>
    <Solid>
      <rect x="6" y="6" width="12" height="12" rx="2.5" />
    </Solid>
  </Icon>
)

export const IconPaperclipOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M20 11.5 12.3 19.2a5 5 0 0 1-7.1-7.1l8.2-8.2a3.4 3.4 0 0 1 4.8 4.8l-8 8a1.8 1.8 0 0 1-2.5-2.5l7.2-7.2" />
  </Icon>
)

export const IconSearchOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M16 16 20 20" />
  </Icon>
)

/** 搜索失败：放大镜 + 斜杠 */
export const IconSearchWarningOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M16 16 20 20" />
    <path d="M8.5 8.5 13.5 13.5M13.5 8.5 8.5 13.5" />
  </Icon>
)

export const IconLinkOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M10.5 13.5a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5" />
    <path d="M13.5 10.5a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5" />
  </Icon>
)

export const IconLinkOutline14 = IconLinkOutline16

/** 外链箭头 */
export const IconRightUpOutline14 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M7 17 17 7" />
    <path d="M8.5 7H17v8.5" />
  </Icon>
)

export const IconDownloadOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12 4.5v11" />
    <path d="M7.5 11 12 15.5 16.5 11" />
    <path d="M4.5 16.5v1.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-1.5" />
  </Icon>
)

export const IconUploadOutline14 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12 15.5v-11" />
    <path d="M7.5 9 12 4.5 16.5 9" />
    <path d="M4.5 16.5v1.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-1.5" />
  </Icon>
)

export const IconSettingsOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6 7.4 7.4M16.6 16.6l1.8 1.8M18.4 5.6 16.6 7.4M7.4 16.6l-1.8 1.8" />
  </Icon>
)

export const IconPanelLeftOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
    <path d="M9.5 4.5v15" />
  </Icon>
)

export const IconMenuOutline20 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4.5 7.5h15M4.5 16.5h10" />
  </Icon>
)

export const IconSpeakerOutline20 = ({ size = 20, ...props }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 20 20"
    fill="none"
    aria-hidden="true"
    focusable="false"
    {...props}
  >
    <path
      d="M11.3 2.9v14.2c0 .62-.72.96-1.19.56L5.9 13.9H3.6A1.6 1.6 0 0 1 2 12.3V7.7a1.6 1.6 0 0 1 1.6-1.6h2.3l4.21-3.76c.47-.4 1.19-.06 1.19.56Z"
      fill="currentColor"
    />
    <path
      d="M13.9 7.3a3.8 3.8 0 0 1 0 5.4M16.1 4.7a7 7 0 0 1 0 10.6"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
    />
  </svg>
)

export const IconSpeakerMuteOutline20 = ({ size = 20, ...props }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 20 20"
    fill="none"
    aria-hidden="true"
    focusable="false"
    {...props}
  >
    <path
      d="M11.3 2.9v14.2c0 .62-.72.96-1.19.56L5.9 13.9H3.6A1.6 1.6 0 0 1 2 12.3V7.7a1.6 1.6 0 0 1 1.6-1.6h2.3l4.21-3.76c.47-.4 1.19-.06 1.19.56Z"
      fill="currentColor"
    />
    <path
      d="M13.8 8.1l3.9 3.9M17.7 8.1l-3.9 3.9"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
    />
  </svg>
)

export const IconAddOutline20 = ({ size = 20, ...props }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 20 20"
    fill="none"
    aria-hidden="true"
    focusable="false"
    {...props}
  >
    <path d="M9.25 2h1.5v7.25H18v1.5h-7.25V18h-1.5v-7.25H2v-1.5h7.25V2Z" fill="currentColor" />
  </svg>
)

/** 新对话：方框 + 加号 */
export const IconNewChatOutline20 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M20 12.5v5a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-11A2.5 2.5 0 0 1 6.5 4H13" />
    <path d="M18 3.5v6M15 6.5h6" />
  </Icon>
)

export const NewChatIcon = IconNewChatOutline20

export const IconDataOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <ellipse cx="12" cy="6" rx="7" ry="2.5" />
    <path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6" />
    <path d="M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" />
  </Icon>
)

export const IconGlobeLanguageOutline14 = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="8" />
    <path d="M4 12h16" />
    <path d="M12 4c2.2 2.2 3.3 5 3.3 8s-1.1 5.8-3.3 8c-2.2-2.2-3.3-5-3.3-8S9.8 6.2 12 4Z" />
  </Icon>
)

export const IconInfoOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 11v5.5" />
    <Solid>
      <circle cx="12" cy="8" r="1" />
    </Solid>
  </Icon>
)

/** 警告：三角 + 感叹号 */
export const IconWarningOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12 4.5 21 19.5H3L12 4.5Z" />
    <path d="M12 10v4" />
    <Solid>
      <circle cx="12" cy="16.8" r="1" />
    </Solid>
  </Icon>
)

/** 圆形错误：圆环 + 感叹号 */
export const IconToastError16 = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 7.5v5.5" />
    <Solid>
      <circle cx="12" cy="16.2" r="1" />
    </Solid>
  </Icon>
)

/** 网页正文 */
export const IconBrowseOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <rect x="4.5" y="3.5" width="15" height="17" rx="2.5" />
    <path d="M8 8h8M8 12h8M8 16h5" />
  </Icon>
)

/** 网页读取失败：虚线框 */
export const IconBrowseWarningOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path
      d="M6.5 3.5h11a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z"
      strokeDasharray="2.5 2.5"
    />
    <path d="M8.5 8h7M8.5 12h4" />
  </Icon>
)

export const IconPlayMediaOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4.5 9.5v5a1 1 0 0 0 1 1h2.5l4 3.5v-14l-4 3.5H5.5a1 1 0 0 0-1 1Z" />
    <path d="M15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10" />
  </Icon>
)

export const IconMicOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <rect x="9" y="3.5" width="6" height="10.5" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" />
    <path d="M12 18v2.5" />
  </Icon>
)

/** 录音中：实心胶囊 + 外弧 */
export const IconMicFill16 = (props: IconProps) => (
  <Icon {...props}>
    <Solid>
      <rect x="9" y="3.5" width="6" height="10.5" rx="3" />
    </Solid>
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" />
    <path d="M12 18v2.5" />
  </Icon>
)

/** 图片加载失败 */
export const IconPhotoErrorFill20 = (props: IconProps) => (
  <Icon {...props}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
    <path d="M3.5 16.5 8 12l3 3 2.5-2.5 7 7" />
    <Solid>
      <circle cx="15.5" cy="9" r="1.4" />
    </Solid>
  </Icon>
)

/** 深度思考：原子轨道 */
export const IconThinkOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="2" />
    <ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(-30 12 12)" />
    <ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(30 12 12)" />
  </Icon>
)

export const IconThinkOutline14 = IconThinkOutline16

/** 加载中：四分之三弧，转动由全局 .ob-spin 完成 */
export const IconLoadingOutline16 = ({ className, ...props }: IconProps) => (
  <Icon className={className ? `ob-spin ${className}` : 'ob-spin'} {...props}>
    <path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5" opacity={0.9} />
  </Icon>
)

/* 以下三个图标随主题设置下线，保留导出以免调用方断裂 */
export const IconDarkOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
  </Icon>
)

export const IconLightOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6 7.4 7.4M16.6 16.6l1.8 1.8M18.4 5.6 16.6 7.4M7.4 16.6l-1.8 1.8" />
  </Icon>
)

export const IconFollowsystemOutline16 = (props: IconProps) => (
  <Icon {...props}>
    <rect x="3.5" y="4.5" width="17" height="11.5" rx="2" />
    <path d="M8.5 20h7M12 16v4" />
  </Icon>
)

export const IconExpandOutline16 = () => (
  <svg width={16} height={16} viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path
      d="M2 2H7V3.5H3.5V7H2V2ZM9 2H14V7H12.5V3.5H9V2ZM2 9H3.5V12.5H7V14H2V9ZM12.5 9H14V14H9V12.5H12.5V9Z"
      fill="currentColor"
    />
  </svg>
)
