import { create } from 'zustand'
import { createId } from '../../utils/id.js'
import { useSettings } from '../settings.js'

export type McpServer = Readonly<{
  id: string
  name: string
  url: string
  token: string
  enabled: boolean
}>

export const SERVER_LIMIT = 4
export const STORAGE_KEY = 'chat-demo:mcp-servers'
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/** 不接受 URL 密钥、片段或模糊的 authority；明文 HTTP 只供本机调试。 */
export const normalizeMcpUrl = (value: string): string | null => {
  const raw = value.trim()
  if (raw.length > 2048 || !/^https?:\/\/[^/]/i.test(raw) || /[\s\\?#\p{Cc}]/u.test(raw)) {
    return null
  }
  try {
    const url = new URL(raw)
    if (url.username || url.password || raw.split('/')[2].includes('@')) {
      return null
    }
    if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
      return null
    }
    return url.href
  } catch {
    return null
  }
}

const tokenSyntax = (token: string) =>
  !token || (token.length <= 4096 && /^[a-zA-Z0-9._~+/-]+=*$/.test(token))
export const validToken = (token: string) => {
  const { apiKey, directApiKey } = useSettings.getState()
  return tokenSyntax(token) && (!token || (token !== apiKey && token !== directApiKey))
}
export const validName = (name: string) =>
  name.trim().length > 0 && name.length <= 64 && !/[\p{Cc}\p{Cf}]/u.test(name)

export const newServer = (): McpServer => ({
  id: createId(),
  name: '',
  url: '',
  token: '',
  enabled: false,
})

/** 地址一旦改变就不再回填旧令牌，测试未保存的地址也遵守这条规则。 */
export const changeServerUrl = (server: McpServer, url: string): McpServer =>
  url === server.url ? server : { ...server, url, token: '', enabled: false }

const readServers = (): McpServer[] => {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    const servers: McpServer[] = []
    if (Array.isArray(stored)) {
      for (const item of stored.slice(0, SERVER_LIMIT)) {
        if (!isRecord(item)) {
          continue
        }
        const { id, name, token, enabled } = item
        const url = typeof item.url === 'string' && normalizeMcpUrl(item.url)
        if (
          url &&
          typeof id === 'string' &&
          id &&
          !servers.some((s) => s.id === id) &&
          typeof name === 'string' &&
          validName(name) &&
          typeof token === 'string' &&
          tokenSyntax(token)
        ) {
          servers.push({ id, name, url, token, enabled: enabled === true })
        }
      }
    }
    return servers
  } catch {
    return []
  }
}

export const useMcpServers = create<{ servers: McpServer[] }>(() => ({ servers: readServers() }))

/** 返回 false 时仍在本页生效，尤其不能因存储不足而忽略禁用/删除。 */
export const saveServers = (servers: McpServer[]): boolean => {
  useMcpServers.setState({ servers })
  try {
    if (servers.length) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(servers))
    } else {
      localStorage.removeItem(STORAGE_KEY)
    }
    return true
  } catch {
    return false
  }
}

export const reloadServers = () => useMcpServers.setState({ servers: readServers() })
