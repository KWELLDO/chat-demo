/**
 * 构建版本信息：rspack 的 HtmlRspackPlugin 把 package.json 的版本与 Android
 * versionCode 写进 index.html 的 meta，页面里直接读取，避免代码再硬编码一份。
 * 脚本使用 defer，执行时 head 中的 meta 已经解析；开发服务器同样会注入。
 */
const metaContent = (name: string) =>
  document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content?.trim() ?? ''

const version = metaContent('application-version')
const build = metaContent('application-build')

export const APP_VERSION = version || 'unknown'

/** 形如 `0.1.11 · 111`；缺少构建号时只显示版本 */
export const APP_VERSION_LABEL = build ? `${APP_VERSION} · ${build}` : APP_VERSION