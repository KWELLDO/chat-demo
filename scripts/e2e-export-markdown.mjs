#!/usr/bin/env node
/**
 * End-to-end test for "Export as Markdown".
 *
 * - Drives the running dev server (http://localhost:8090) in headless Chromium
 *   over raw CDP, saves the API key through Settings, sends one streamed
 *   question, then exports from the session header (desktop: ⋯ menu; mobile: direct button).
 * - Asserts the downloaded file (Browser.setDownloadBehavior → ~/tmp/exports).
 * - Then installs a fake window.ChatDemoNative bridge and asserts the native
 *   path is preferred with name/mime/content, and that no second download
 *   happens. Also exercises the sidebar conversation menu entry.
 *
 * The API key is read from ~/.deepseek-key.tmp (or DEEPSEEK_KEY_FILE) and is
 * never printed; error text is redacted before it reaches stdout.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const APP_URL = 'http://localhost:8090/'
const CDP_PORT = 9223
const EXPORT_DIR = path.join(homedir(), 'tmp', 'exports')
const PROFILE_DIR = path.join(homedir(), 'tmp', 'chromium-export-profile')
const PROMPT = 'In one short sentence, explain what Markdown is.'

const key = readFileSync(
  process.env.DEEPSEEK_KEY_FILE || path.join(homedir(), '.deepseek-key.tmp'),
  'utf8'
).trim()
const redact = (text) => String(text).split(key).join('<redacted>')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

mkdirSync(EXPORT_DIR, { recursive: true })
for (const name of readdirSync(EXPORT_DIR)) {
  if (name.endsWith('.md')) {
    rmSync(path.join(EXPORT_DIR, name))
  }
}
rmSync(PROFILE_DIR, { recursive: true, force: true })

const chrome = spawn(
  'chromium-browser',
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--window-size=1100,900',
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${PROFILE_DIR}`,
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] }
)
let chromeLog = ''
chrome.stderr.on('data', (chunk) => {
  chromeLog += chunk.toString()
})

const cleanup = () => {
  try {
    chrome.kill('SIGKILL')
  } catch {
    // already gone
  }
}
process.on('exit', cleanup)
process.on('SIGINT', () => {
  cleanup()
  process.exit(130)
})

const fetchJson = async (url) => {
  const response = await fetch(url)
  return response.json()
}

let browserWs
for (let attempt = 0; attempt < 100 && !browserWs; attempt += 1) {
  try {
    const version = await fetchJson(`http://127.0.0.1:${CDP_PORT}/json/version`)
    browserWs = version.webSocketDebuggerUrl
  } catch {
    await sleep(200)
  }
}
assert.ok(browserWs, `chromium did not expose CDP on ${CDP_PORT}\n${chromeLog.slice(-2000)}`)

/** Minimal raw-CDP client (browser socket, flat sessions). */
const connect = (url) =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    let nextId = 1
    const pending = new Map()
    ws.addEventListener('open', () => {
      resolve({
        send(method, params = {}, sessionId) {
          const id = nextId++
          return new Promise((resolveCommand, rejectCommand) => {
            pending.set(id, { resolveCommand, rejectCommand, method })
            ws.send(JSON.stringify({ id, method, params, sessionId }))
          })
        },
        close: () => ws.close(),
      })
    })
    ws.addEventListener('error', () => reject(new Error('CDP websocket error')))
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (message.id && pending.has(message.id)) {
        const { resolveCommand, rejectCommand, method } = pending.get(message.id)
        pending.delete(message.id)
        if (message.error) {
          rejectCommand(new Error(`${method}: ${message.error.message}`))
        } else {
          resolveCommand(message.result)
        }
      }
    })
  })

const cdp = await connect(browserWs)
const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' })
const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true })

const send = (method, params = {}) => cdp.send(method, params, sessionId)
const evaluate = async (expression) => {
  const { result, exceptionDetails } = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (exceptionDetails) {
    throw new Error(
      `page error: ${exceptionDetails.exception?.description || exceptionDetails.text}`
    )
  }
  return result.value
}

const until = async (check, label, timeout = 45_000, interval = 250) => {
  const started = Date.now()
  let last
  while (Date.now() - started < timeout) {
    last = await check()
    if (last) {
      return last
    }
    await sleep(interval)
  }
  throw new Error(`timeout waiting for ${label}`)
}

const mdFiles = () =>
  readdirSync(EXPORT_DIR)
    .filter((name) => name.endsWith('.md'))
    .sort()

const results = []
const pass = (label, detail) => {
  results.push(label)
  console.log(`ok - ${label}${detail ? `: ${detail}` : ''}`)
}

try {
  await send('Page.enable')
  await send('Runtime.enable')
  try {
    await send('Browser.setDownloadBehavior', {
      behavior: 'allow',
      downloadPath: EXPORT_DIR,
      eventsEnabled: true,
    })
  } catch {
    // Older Chromium only exposes the page-level command.
    await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: EXPORT_DIR })
  }
  await send('Page.navigate', { url: APP_URL })
  await until(
    () => evaluate(`document.readyState === 'complete' && !!document.querySelector('textarea')`),
    'app ready'
  )
  pass('app loaded from dev server')

  // ---- API key through Settings (dialog auto-opens when no key) ----
  await until(
    () => evaluate(`!!document.querySelector('input[type="password"]')`),
    'settings dialog'
  )
  await evaluate(`(() => {
    const input = document.querySelector('input[type="password"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(key)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return input.value.length;
  })()`)
  await evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find((item) => item.textContent.trim() === 'Confirm');
    if (!button) throw new Error('Confirm button missing');
    button.click();
    return true;
  })()`)
  await until(
    () =>
      evaluate(
        `!document.querySelector('input[type="password"]') && !!localStorage.getItem('chat-demo:api-key')`
      ),
    'API key saved and verified'
  )
  pass('API key saved via Settings (not printed)')

  // ---- one short streamed question ----
  await evaluate(`(() => {
    const textarea = document.querySelector('textarea');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, ${JSON.stringify(PROMPT)});
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    return textarea.value;
  })()`)
  await until(
    () => evaluate(`!document.querySelector('button[aria-label="Send"]').disabled`),
    'send enabled'
  )
  await evaluate(`document.querySelector('button[aria-label="Send"]').click(); true`)
  await until(
    () => evaluate(`document.querySelectorAll('[data-assistant-message]').length === 1`),
    'assistant message'
  )
  await until(
    () =>
      evaluate(`(() => {
        const content = document.querySelector('[data-assistant-message] .ds-assistant-message-main-content');
        const text = content ? content.innerText.trim() : '';
        return !document.querySelector('button[aria-label="Stop"]') && text.length > 20 ? text : '';
      })()`),
    'stream finished'
  )
  let stableFor = 0
  let previous = ''
  while (stableFor < 3) {
    const current = await evaluate(`document.querySelector('[data-assistant-message]').innerText`)
    stableFor = current === previous ? stableFor + 1 : 0
    previous = current
    await sleep(400)
  }
  const answerText = await evaluate(
    `document.querySelector('[data-assistant-message] .ds-assistant-message-main-content').innerText`
  )
  pass('streamed answer finished', `${answerText.length} chars`)

  // ---- export from the session header ----
  const before = mdFiles()
  await evaluate(`(() => {
    const button = document.querySelector('main button[aria-label="More"]');
    if (!button) throw new Error('session header More missing');
    button.click();
    return true;
  })()`)
  await until(
    () => evaluate(`document.querySelectorAll('[role="menuitem"]').length > 0`),
    'header menu'
  )
  await evaluate(`(() => {
    const item = [...document.querySelectorAll('[role="menuitem"]')].find((node) => node.textContent.trim() === 'Export as Markdown');
    if (!item) throw new Error('Export as Markdown item missing');
    item.click();
    return true;
  })()`)
  await until(() => mdFiles().length > before.length, 'markdown download', 30_000)
  await until(() => evaluate(`!!document.querySelector('[role="status"]')`), 'success toast')
  const toast = await evaluate(`document.querySelector('[role="status"]').textContent`)
  assert.match(toast, /^Exported to .+\.md$/, `unexpected toast: ${toast}`)
  const fileName = mdFiles().at(-1)
  const filePath = path.join(EXPORT_DIR, fileName)
  const content = readFileSync(filePath, 'utf8')
  assert.ok(content.length > 100, 'exported markdown is non-trivial')
  assert.ok(
    !/[\\/:*?"<>|\u0000-\u001f]/.test(fileName),
    'filename has no filesystem-reserved chars'
  )
  assert.match(fileName, /^.+-\d{8}-\d{4}\.md$/, `bad filename: ${fileName}`)
  assert.ok(!content.includes(key), 'API key is not in the export')
  assert.match(
    content,
    /^# .+\n\n- Exported: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\n- Messages: 2\n- Model: /
  )
  assert.ok(content.includes(`## User\n\n${PROMPT}`), 'prompt exported verbatim')
  assert.match(content, /## Assistant\n\n\S[\s\S]{40,}/, 'assistant section has content')
  const answerToken = answerText
    .replace(/[*_`#>\[\]()]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 6)
    .sort((a, b) => b.length - a.length)[0]
  assert.ok(answerToken, 'answer has a distinctive token')
  assert.ok(content.includes(answerToken), `exported answer contains "${answerToken}"`)
  pass('browser download', `${fileName} (${content.length} bytes)`)
  pass('toast', toast.trim())
  pass('export structure', 'header metadata, ## User, ## Assistant, prompt + answer, no key')

  // ---- native bridge preference ----
  await evaluate(`(() => {
    window.__nativeCalls = [];
    window.ChatDemoNative = {
      saveTextFile(name, mime, content) {
        window.__nativeCalls.push({ name, mime, content });
        return JSON.stringify({ ok: true, path: 'Download/termux/' + name });
      },
    };
    return true;
  })()`)
  const downloadsBeforeNative = mdFiles().length
  await evaluate(`document.querySelector('main button[aria-label="More"]').click(); true`)
  await until(
    () => evaluate(`document.querySelectorAll('[role="menuitem"]').length > 0`),
    'header menu (native)'
  )
  await evaluate(`(() => {
    [...document.querySelectorAll('[role="menuitem"]')].find((node) => node.textContent.trim() === 'Export as Markdown').click();
    return true;
  })()`)
  await until(() => evaluate(`window.__nativeCalls.length === 1`), 'native bridge call')
  const nativeCall = await evaluate(`window.__nativeCalls[0]`)
  assert.match(nativeCall.name, /^.+-\d{8}-\d{4}\.md$/)
  assert.equal(nativeCall.mime, 'text/markdown;charset=utf-8')
  assert.ok(!nativeCall.content.includes(key), 'native content has no API key')
  assert.ok(nativeCall.content.includes(PROMPT))
  const normalize = (markdown) => markdown.replace(/^- Exported: .+$/m, '- Exported: <time>')
  assert.equal(normalize(nativeCall.content), normalize(content), 'native content matches download')
  await sleep(800)
  assert.equal(
    mdFiles().length,
    downloadsBeforeNative,
    'native path did not trigger a second download'
  )
  const nativeToast = await evaluate(`document.querySelector('[role="status"]').textContent`)
  assert.ok(
    nativeToast.includes(`Download/termux/${nativeCall.name}`),
    `native toast: ${nativeToast}`
  )
  pass(
    'native bridge preferred',
    `${nativeCall.name}, ${Buffer.byteLength(nativeCall.content, 'utf8')} bytes, toast "${nativeToast.trim()}"`
  )

  // ---- sidebar conversation item menu ----
  await evaluate(`window.__nativeCalls = []; true`)
  await evaluate(`(() => {
    const button = [...document.querySelectorAll('button[aria-label="More"]')].find((item) => !item.closest('main'));
    if (!button) throw new Error('sidebar More missing');
    button.click();
    return true;
  })()`)
  await until(
    () => evaluate(`document.querySelectorAll('[role="menuitem"]').length > 0`),
    'sidebar menu'
  )
  const sidebarItem = await evaluate(`(() => {
    const item = [...document.querySelectorAll('[role="menuitem"]')].find((node) => node.textContent.trim() === 'Export as Markdown');
    return item ? item.textContent.trim() : '';
  })()`)
  assert.equal(sidebarItem, 'Export as Markdown')
  await evaluate(`(() => {
    [...document.querySelectorAll('[role="menuitem"]')].find((node) => node.textContent.trim() === 'Export as Markdown').click();
    return true;
  })()`)
  await until(() => evaluate(`window.__nativeCalls.length === 1`), 'sidebar export')
  const sidebarCall = await evaluate(`window.__nativeCalls[0]`)
  assert.equal(normalize(sidebarCall.content), normalize(nativeCall.content))
  assert.ok(sidebarCall.content.includes(PROMPT))
  pass('sidebar menu export', sidebarCall.name)

  // ---- mobile header (APK layout): direct export button, no ⋯ menu ----
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  })
  await until(
    () => evaluate(`!!document.querySelector('main button[aria-label="Open sidebar"]')`),
    'mobile header'
  )
  await evaluate(`window.__nativeCalls = []; true`)
  const buttonRect = await evaluate(`(() => {
    const button = document.querySelector('main button[aria-label="Export as Markdown"]');
    if (!button) throw new Error('mobile header export button missing');
    if (document.querySelector('main button[aria-label="More"]')) {
      throw new Error('mobile header still renders a More menu');
    }
    const rect = button.getBoundingClientRect();
    button.click();
    return {
      left: rect.left,
      right: rect.right,
      width: rect.width,
      height: rect.height,
      viewport: window.innerWidth,
    };
  })()`)
  assert.ok(
    buttonRect.right <= buttonRect.viewport + 1 && buttonRect.left >= 0,
    'mobile export button on screen'
  )
  assert.ok(
    buttonRect.width >= 44 && buttonRect.height >= 44,
    `mobile export button is a 44px touch target (${buttonRect.width}x${buttonRect.height})`
  )
  assert.ok(
    !(await evaluate(`document.querySelectorAll('[role="menu"]').length > 0`)),
    'clicking the mobile export button opens no menu'
  )
  await until(() => evaluate(`window.__nativeCalls.length === 1`), 'mobile native export')
  const mobileCall = await evaluate(`window.__nativeCalls[0]`)
  assert.match(mobileCall.name, /^.+-\d{8}-\d{4}\.md$/)
  assert.equal(mobileCall.mime, 'text/markdown;charset=utf-8')
  assert.equal(normalize(mobileCall.content), normalize(content))
  pass(
    'mobile header export',
    `button right=${Math.round(buttonRect.right)}px of ${buttonRect.viewport}px, ${mobileCall.name}`
  )

  console.log(`\n${results.length} E2E checks passed`)
  console.log(`downloaded: ${filePath}`)
  console.log(`sha256: ${createHash('sha256').update(content).digest('hex')}`)
} catch (error) {
  console.error(`E2E FAILED: ${redact(error?.stack || error)}`)
  process.exitCode = 1
} finally {
  cdp.close()
  cleanup()
}
