import type { WebSearchResult } from './types.js'
import { ApiError, DEFAULT_API_ORIGIN, request } from './client.js'
import { useSettings } from '../settings.js'

const MAX_RESULTS = 8

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/** 搜索摘要自带的引用占位不是给模型抄的；保留真正的 Markdown 链接。 */
const cleanSearchText = (value: string) =>
  value
    .replace(/【[^】]*†[^】]*】/g, '')
    .replace(/\[(?:来源|source)\](?!\()/gi, '')
    .trim()

/**
 * 官方搜索：自定义服务经 Magpie native 复用其 DeepSeek 供应商能力；
 * 默认服务直接调用官方 Search API。返回值转换成聊天界面已有的网页结果结构。
 */
const searchTarget = (): { url: string; apiKey: string } => {
  const { apiEndpoint, apiKey, directApiKey, nativeProvider } = useSettings.getState()
  if (apiEndpoint) {
    return {
      url: `${apiEndpoint}/v1/magpie/native/${nativeProvider}/v1/tools/search`,
      apiKey: apiKey ?? '',
    }
  }
  return {
    url: `${DEFAULT_API_ORIGIN}/v1/tools/search`,
    apiKey: directApiKey ?? apiKey ?? '',
  }
}

const readResult = (value: unknown): WebSearchResult | null => {
  if (!isRecord(value) || typeof value.url !== 'string' || !value.url) {
    return null
  }
  const title = typeof value.title === 'string' && value.title ? value.title : value.url
  const snippet =
    cleanSearchText(
      (typeof value.snippet === 'string' && value.snippet) ||
        (typeof value.summary === 'string' && value.summary) ||
        (typeof value.content === 'string' ? value.content.slice(0, 1500) : '')
    ) || ''
  return {
    type: 'web_search_result',
    title,
    url: value.url,
    snippet,
    site_icon: typeof value.site_icon === 'string' ? value.site_icon : null,
    site_name: typeof value.site_name === 'string' ? value.site_name : null,
    encrypted_content: '',
    page_age: typeof value.date === 'string' ? value.date : null,
  }
}

/** 调用 DeepSeek 官方联网搜索；multipart 无关，JSON 请求可绕过 Magpie 的脱敏限制 */
export const searchOfficial = async (
  query: string,
  signal?: AbortSignal
): Promise<WebSearchResult[]> => {
  const { url, apiKey } = searchTarget()
  if (!apiKey) {
    throw new ApiError('http', { key: 'officialKeyRequired' }, 401)
  }
  const response = await request(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, max_results: MAX_RESULTS }),
    signal,
  })
  const body: unknown = await response.json()
  if (!isRecord(body) || !Array.isArray(body.results)) {
    throw new ApiError('protocol', 'Unexpected search response')
  }
  return body.results.flatMap((item): WebSearchResult[] => {
    const result = readResult(item)
    return result ? [result] : []
  })
}
