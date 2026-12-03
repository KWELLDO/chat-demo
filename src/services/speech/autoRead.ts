import { create } from 'zustand'
import { buildReplyView } from '../chat/view.js'
import type { AssistantMessage } from '../chat/types.js'
import { useSettings } from '../settings.js'

/**
 * 自动播报：助手回复流式结束后用设备语音朗读这条回复。
 *
 * 引擎优先级：
 * - APK 内：`ChatDemoNative.speak / stopSpeaking / isSpeaking`（Android TextToSpeech，离线，无需权限）；
 * - 浏览器：`window.speechSynthesis`；
 * - 都没有时按钮仍可切换设置，只是不会有声音。
 *
 * 与逐条朗读按钮（services/speech/readAloud.ts，走服务端 TTS 音色）相互独立：
 * 自动播报不需要 API Key，也不会和它抢同一个 AudioContext。
 */

type AutoReadState = {
  /** 正在朗读（原生 TTS 或浏览器语音） */
  speaking: boolean
}

export const useAutoRead = create<AutoReadState>(() => ({ speaking: false }))

/** 一次最多播报的字符数：超长回答只读前半段，避免占住系统语音队列 */
export const MAX_SPEECH_CHARS = 1200

type NativeSpeechBridge = {
  speak?: (text: string) => void
  stopSpeaking?: () => void
  isSpeaking?: () => boolean
}

const nativeSpeech = () =>
  (window as Window & { ChatDemoNative?: NativeSpeechBridge }).ChatDemoNative

/** 原生桥只在 Android 上返回真实布尔值，其余实现按「还在读」处理以免状态永远不回落 */
const nativeStillSpeaking = (native: NativeSpeechBridge) => {
  try {
    return native.isSpeaking?.() === true
  } catch {
    return false
  }
}

const browserSpeech = () => (window.speechSynthesis ?? null)

let pollTimer: ReturnType<typeof setInterval> | undefined

const clearPoll = () => {
  if (pollTimer !== undefined) {
    clearInterval(pollTimer)
    pollTimer = undefined
  }
}

/** 引擎侧停止不改变设置，只把 UI 状态收回到 idle */
const silence = () => {
  clearPoll()
  try {
    nativeSpeech()?.stopSpeaking?.()
  } catch {
    // 原生桥异常时仍然继续清理浏览器语音
  }
  browserSpeech()?.cancel()
  if (useAutoRead.getState().speaking) {
    useAutoRead.setState({ speaking: false })
  }
}

/** 停止当前自动播报（用户再次点击、关闭开关、切换会话、发送新消息、页面卸载） */
export const stopAutoRead = silence

/**
 * Markdown → 可朗读的纯文本：去掉代码块、标记与引用角标，
 * 链接只保留文字，表格竖线换成停顿。
 */
export const toSpeechText = (markdown: string): string =>
  markdown
    // 代码块整体跳过：朗读代码没有意义
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    // 图片只读 alt，链接读文字
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    // 引用角标 [citation:N] 与脚注标记
    .replace(/\[citation:\d+\]/gi, '')
    .replace(/\[\^\d+\]/g, '')
    // 标题、引用、列表符号、分隔线
    .replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]{0,3}>[ \t]?/gm, '')
    .replace(/^[ \t]{0,3}(?:[-*+]|\d{1,3}[.)])[ \t]+/gm, '')
    .replace(/^[ \t]{0,3}(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm, '')
    // 表格：竖线读成停顿，表头分隔行整行删除
    .replace(/^[ \t]*\|?[ \t:|-]+\|[ \t:|-]*$/gm, '')
    .replace(/[ \t]*\|[ \t]*/g, '，')
    // 强调与行内代码的标记，保留内容
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    // 残留 HTML 标签
    .replace(/<[^>\n]+>/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

/** 超长正文在句末截断，避免半句话结束 */
const capForSpeech = (text: string) => {
  if (text.length <= MAX_SPEECH_CHARS) {
    return text
  }
  const head = text.slice(0, MAX_SPEECH_CHARS)
  const boundary = Math.max(
    head.lastIndexOf('。'),
    head.lastIndexOf('！'),
    head.lastIndexOf('？'),
    head.lastIndexOf('. '),
    head.lastIndexOf('! '),
    head.lastIndexOf('? ')
  )
  return boundary >= MAX_SPEECH_CHARS * 0.6 ? head.slice(0, boundary + 1) : head
}

/** 朗读一段纯文本；已有播报先停掉，保证同一时间只有一条 */
export const speakText = (plainText: string) => {
  const text = capForSpeech(plainText)
  if (!text) {
    return
  }
  silence()
  const native = nativeSpeech()
  if (typeof native?.speak === 'function') {
    try {
      native.speak(text)
      if (typeof native.isSpeaking !== 'function') {
        // 只有发声接口时无法感知结束，状态立即回落
        return
      }
      useAutoRead.setState({ speaking: true })
      pollTimer = setInterval(() => {
        if (!nativeStillSpeaking(native)) {
          clearPoll()
          useAutoRead.setState({ speaking: false })
        }
      }, 500)
      return
    } catch {
      // 原生桥调用失败时继续尝试浏览器语音
    }
  }
  const synth = browserSpeech()
  if (!synth) {
    return
  }
  try {
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = useSettings.getState().locale === 'en-US' ? 'en-US' : 'zh-CN'
    useAutoRead.setState({ speaking: true })
    utterance.onend = () => useAutoRead.setState({ speaking: false })
    utterance.onerror = () => useAutoRead.setState({ speaking: false })
    synth.speak(utterance)
  } catch {
    // 语音接口存在但不可用（部分 WebView）：保持静默，不影响阅读
    useAutoRead.setState({ speaking: false })
  }
}

/**
 * 一条回复结束后调用：仅在自动播报开启、会话在前台可见、回复正常结束时朗读正文。
 * 错误、被用户停止、页面不可见都不出声。
 */
export const autoReadReply = (reply: AssistantMessage, activeSession: boolean) => {
  if (
    !activeSession ||
    !useSettings.getState().autoRead ||
    reply.status !== 'done' ||
    document.visibilityState === 'hidden'
  ) {
    return
  }
  const answer = buildReplyView(reply, false).answer
  if (answer) {
    speakText(toSpeechText(answer.text))
  }
}