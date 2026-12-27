import { create } from 'zustand'
import type { TtsVoice } from './api/speech.js'
import { normalizeLocation, type UserLocation } from './location.js'
import { isWebUrl } from '../utils/url.js'

export type Locale = 'zh-CN' | 'en-US'

/** 界面风格：官方自带（明暗可选）或黑曜石（仅暗色） */
export type UiStyle = 'official' | 'obsidian'

/** 主题偏好；默认跟随系统 */
export type ThemePreference = 'light' | 'dark' | 'system'

/** 附件通道：official 直连官方（需官方 Key）；gateway 经网关 native 透传（仅网关 Key） */
export type MediaChannel = 'official' | 'gateway'

/** 联网搜索工具协议：auto 按当前服务选择，deepseek 用私有扩展，anthropic 用标准工具 */
export type SearchToolMode = 'auto' | 'deepseek' | 'anthropic'

/** 联网搜索来源：gateway 由网关执行，official 先调用 DeepSeek 官方搜索再交给当前模型 */
export type SearchSource = 'gateway' | 'official'

/** 对话区宽度档位；宽/超宽/全宽仅在大屏生效，小屏仍走响应式断点 */
export type ChatWidth = 'default' | 'wide' | 'xwide' | 'full'

/** 本机设置，存 localStorage：API Key、自定义 API 地址与模型、官方 Key、语言、主题、位置、朗读音色、深度思考、搜索来源、侧边栏收起状态 */
type Settings = {
  apiKey: string | null
  /** 自定义 Anthropic 兼容 API 地址（如本地网关）；null 用构建期默认地址 */
  apiEndpoint: string | null
  /** 自定义模型 id；null 用默认模型 deepseek-flash */
  model: string | null
  /** 官方 Key；语音固定使用，附件直连和官方搜索也会使用 */
  directApiKey: string | null
  /** 附件通道；默认直连官方。语音不随此设置变化 */
  mediaChannel: MediaChannel
  /** gateway 通道下 magpie 的供应商 id（native 路径用），默认 deepseek */
  nativeProvider: string
  locale: Locale
  uiStyle: UiStyle
  themePreference: ThemePreference
  chatWidth: ChatWidth
  location: UserLocation | null
  ttsVoice: TtsVoice
  thinking: boolean
  search: boolean
  /** 搜索来源；自定义服务下可选网关搜索或官方搜索 */
  searchSource: SearchSource
  /** 搜索工具协议；默认自动：自定义服务走标准 web_search，默认服务走 DeepSeek 扩展 */
  searchToolMode: SearchToolMode
  siderCollapsed: boolean
  /** 自动播报：助手回复完成后用系统语音朗读；开启状态持久化 */
  autoRead: boolean
}

const KEYS = {
  apiKey: 'chat-demo:api-key',
  apiEndpoint: 'chat-demo:api-endpoint',
  model: 'chat-demo:model',
  directApiKey: 'chat-demo:direct-api-key',
  mediaChannel: 'chat-demo:media-channel',
  nativeProvider: 'chat-demo:native-provider',
  locale: 'chat-demo:locale',
  uiStyle: 'chat-demo:ui-style',
  chatWidth: 'chat-demo:chat-width',
  location: 'chat-demo:location',
  themePreference: 'chat-demo:theme-preference',
  ttsVoice: 'chat-demo:tts-voice',
  thinking: 'chat-demo:thinking',
  search: 'chat-demo:search',
  searchSource: 'chat-demo:search-source',
  searchToolMode: 'chat-demo:search-tool-mode',
  siderCollapsed: 'chat-demo:sider-collapsed',
  autoRead: 'chat-demo:auto-read',
} as const

const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const write = (key: string, value: string | null) => {
  try {
    if (value === null) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, value)
    }
  } catch {
    // 存储不可用时只在内存中生效
  }
}

/** 位置选择模式跟随浏览器语言，与应用内选择的界面语言无关。 */
export const isChineseBrowser = (): boolean =>
  (typeof navigator === 'undefined' ? 'zh' : navigator.language).toLowerCase().startsWith('zh')

const initialLocale = (): Locale => {
  const saved = read(KEYS.locale)
  if (saved === 'zh-CN' || saved === 'en-US') {
    return saved
  }
  return isChineseBrowser() ? 'zh-CN' : 'en-US'
}

const initialLocation = (): UserLocation | null => {
  try {
    const location = normalizeLocation(JSON.parse(read(KEYS.location) ?? 'null'))
    if (!location) {
      return null
    }
    return isChineseBrowser()
      ? location.region === 'CN' && location.province
        ? location
        : null
      : { region: location.region }
  } catch {
    return null
  }
}

/** 未保存过时跟随系统 */
const initialThemePreference = (): ThemePreference => {
  const saved = read(KEYS.themePreference)
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

/** 未保存过时使用黑曜石（本 fork 的品牌形态） */
const initialUiStyle = (): UiStyle => (read(KEYS.uiStyle) === 'official' ? 'official' : 'obsidian')

const initialChatWidth = (): ChatWidth => {
  const saved = read(KEYS.chatWidth)
  return saved === 'wide' || saved === 'xwide' || saved === 'full' ? saved : 'default'
}

/** 未保存过时使用服务端默认音色 stella（海星） */
const initialTtsVoice = (): TtsVoice => (read(KEYS.ttsVoice) === 'tide' ? 'tide' : 'stella')

/** 自定义 API 地址：只接受 http(s)，去掉末尾斜杠；非法或空返回 null */
export const normalizeApiEndpoint = (value: string): string | null => {
  const trimmed = value.trim().replace(/\/+$/, '')
  return trimmed && isWebUrl(trimmed) ? trimmed : null
}

export const useSettings = create<Settings>(() => ({
  apiKey: read(KEYS.apiKey),
  apiEndpoint: normalizeApiEndpoint(read(KEYS.apiEndpoint) ?? ''),
  model: read(KEYS.model)?.trim() || null,
  directApiKey: read(KEYS.directApiKey),
  mediaChannel: read(KEYS.mediaChannel) === 'gateway' ? 'gateway' : 'official',
  nativeProvider: read(KEYS.nativeProvider)?.trim() || 'deepseek',
  locale: initialLocale(),
  uiStyle: initialUiStyle(),
  chatWidth: initialChatWidth(),
  location: initialLocation(),
  themePreference: initialThemePreference(),
  ttsVoice: initialTtsVoice(),
  thinking: read(KEYS.thinking) === 'true',
  search: read(KEYS.search) === 'true',
  searchSource: read(KEYS.searchSource) === 'official' ? 'official' : 'gateway',
  searchToolMode:
    read(KEYS.searchToolMode) === 'deepseek' || read(KEYS.searchToolMode) === 'anthropic'
      ? (read(KEYS.searchToolMode) as SearchToolMode)
      : 'auto',
  siderCollapsed: read(KEYS.siderCollapsed) === 'true',
  autoRead: read(KEYS.autoRead) === 'true',
}))

export const setLocale = (locale: Locale) => {
  write(KEYS.locale, locale)
  useSettings.setState({ locale })
}

export const setUiStyle = (uiStyle: UiStyle) => {
  write(KEYS.uiStyle, uiStyle)
  useSettings.setState({ uiStyle })
}

export const setChatWidth = (chatWidth: ChatWidth) => {
  write(KEYS.chatWidth, chatWidth)
  useSettings.setState({ chatWidth })
}

export const setLocation = (value: UserLocation | null) => {
  const location = normalizeLocation(value)
  write(KEYS.location, location ? JSON.stringify(location) : null)
  useSettings.setState({ location })
}

export const setThemePreference = (themePreference: ThemePreference) => {
  write(KEYS.themePreference, themePreference)
  useSettings.setState({ themePreference })
}

export const setTtsVoice = (ttsVoice: TtsVoice) => {
  write(KEYS.ttsVoice, ttsVoice)
  useSettings.setState({ ttsVoice })
}

export const setApiKey = (apiKey: string | null) => {
  write(KEYS.apiKey, apiKey)
  useSettings.setState({ apiKey })
}

export const setApiEndpoint = (value: string | null) => {
  const apiEndpoint = value === null ? null : normalizeApiEndpoint(value)
  write(KEYS.apiEndpoint, apiEndpoint)
  useSettings.setState({ apiEndpoint })
}

export const setModel = (value: string | null) => {
  const model = value?.trim() || null
  write(KEYS.model, model)
  useSettings.setState({ model })
}

export const setDirectApiKey = (directApiKey: string | null) => {
  write(KEYS.directApiKey, directApiKey)
  useSettings.setState({ directApiKey })
}

export const setMediaChannel = (mediaChannel: MediaChannel) => {
  write(KEYS.mediaChannel, mediaChannel)
  useSettings.setState({ mediaChannel })
}

export const setNativeProvider = (value: string) => {
  const nativeProvider = value.trim() || 'deepseek'
  write(KEYS.nativeProvider, nativeProvider)
  useSettings.setState({ nativeProvider })
}

export const setThinking = (thinking: boolean) => {
  write(KEYS.thinking, String(thinking))
  useSettings.setState({ thinking })
}

export const setSearch = (search: boolean) => {
  write(KEYS.search, String(search))
  useSettings.setState({ search })
}

export const setSearchSource = (searchSource: SearchSource) => {
  write(KEYS.searchSource, searchSource)
  useSettings.setState({ searchSource })
}

export const setSearchToolMode = (searchToolMode: SearchToolMode) => {
  write(KEYS.searchToolMode, searchToolMode)
  useSettings.setState({ searchToolMode })
}

/** 当前实际使用的搜索协议：auto 在自定义服务下走标准工具，默认服务走 DeepSeek 扩展 */
export const resolveSearchToolMode = (): Exclude<SearchToolMode, 'auto'> => {
  const { apiEndpoint, searchToolMode } = useSettings.getState()
  if (searchToolMode !== 'auto') {
    return searchToolMode
  }
  return apiEndpoint ? 'anthropic' : 'deepseek'
}

export const setSiderCollapsed = (siderCollapsed: boolean) => {
  write(KEYS.siderCollapsed, String(siderCollapsed))
  useSettings.setState({ siderCollapsed })
}

export const setAutoRead = (autoRead: boolean) => {
  write(KEYS.autoRead, String(autoRead))
  useSettings.setState({ autoRead })
}
