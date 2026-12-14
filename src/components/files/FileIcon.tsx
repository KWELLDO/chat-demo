import type { ReactNode } from 'react'

const IMAGE_EXTS = ['JPG', 'JPEG', 'PNG', 'GIF', 'WEBP', 'BMP', 'SVG', 'HEIC', 'TIF', 'TIFF']
const TABLE_EXTS = ['XLS', 'XLSX', 'CSV']
const PPT_EXTS = ['PPT', 'PPTX']

/** ext 为大写扩展名 */
export function FileIcon({ ext }: { ext: string }) {
  if (IMAGE_EXTS.includes(ext)) {
    return <ImageIcon />
  }
  if (ext === 'PDF') {
    return <PdfIcon />
  }
  if (TABLE_EXTS.includes(ext)) {
    return <TableFileIcon />
  }
  if (PPT_EXTS.includes(ext)) {
    return <PptFileIcon />
  }
  return <OtherFileIcon />
}

/**
 * 文件类型图标：统一单色描边，颜色跟随 currentColor。
 * 不靠颜色区分类型，只靠纸面折角内的图形差异。
 */
function FileIconFrame({ children }: { children: ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="28"
      height="28"
      viewBox="0 0 28 28"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {/* 纸面：左上直角、右上折角 */}
      <path d="M6.5 3.5h9.2L22.5 10.3V21a3.5 3.5 0 0 1-3.5 3.5H6.5A3.5 3.5 0 0 1 3 21V7a3.5 3.5 0 0 1 3.5-3.5Z" />
      <path d="M15.5 3.6V8.6a1.9 1.9 0 0 0 1.9 1.9h5" />
      {children}
    </svg>
  )
}

function OtherFileIcon() {
  return (
    <FileIconFrame>
      <path d="M8 14h12M8 17.5h12M8 21h7" />
    </FileIconFrame>
  )
}

/** PDF：一条从左下甩到右上的曲线，暗示「签好的文件」 */
function PdfIcon() {
  return (
    <FileIconFrame>
      <path d="M8 20.5c2.2 0 2.6-5.5 4.2-5.5s1.5 3.5 3.2 3.5 1.6-2 2.6-2 1.4 1 2 1" />
      <path d="M8 14.5h6" />
    </FileIconFrame>
  )
}

function TableFileIcon() {
  return (
    <FileIconFrame>
      <rect x="7.5" y="13.5" width="13" height="8" rx="1.5" />
      <path d="M7.5 17.5h13M14 13.5v8" />
    </FileIconFrame>
  )
}

function ImageIcon() {
  return (
    <FileIconFrame>
      <rect x="7.5" y="13.5" width="13" height="8" rx="1.5" />
      <path d="M7.5 19.5 11 16.5l2.5 2 2-1.8 2.5 2.3" />
      <circle cx="16.8" cy="15.8" r="0.9" fill="currentColor" stroke="none" />
    </FileIconFrame>
  )
}

/** PPT：饼图缺一角 */
function PptFileIcon() {
  return (
    <FileIconFrame>
      <path d="M13.2 13.5a4.2 4.2 0 1 0 4.2 4.2h-4.2v-4.2Z" />
      <path d="M15.6 13.2a4.2 4.2 0 0 1 3.7 3.7h-3.7v-3.7Z" />
    </FileIconFrame>
  )
}
