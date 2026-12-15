#!/usr/bin/env node
// Node >= 22.18。和 test-export 一样直接加载源文件；网络只在本机临时端口内往返。
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { registerHooks } from 'node:module'
import { after, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && specifier.endsWith('.js') && context.parentURL) {
      const url = new URL(specifier.replace(/\.js$/, '.ts'), context.parentURL)
      if (existsSync(fileURLToPath(url))) {
        return { url: url.href, shortCircuit: true }
      }
    }
    return nextResolve(specifier, context)
  },
})

const storage = new Map()
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  },
})
globalThis.__DEV__ = false
const requests = []
const event = (value) => `data: ${JSON.stringify(value)}\r\n\r\n`
const tool = { name: 'demo.echo', description: 'Echo text', inputSchema: { type: 'object' } }
const start = (index, content_block) => ({ type: 'content_block_start', index, content_block })
const delta = (index, delta) => ({ type: 'content_block_delta', index, delta })
const stop = (index) => ({ type: 'content_block_stop', index })
const text = (text) => [
  start(0, { type: 'text', text: '' }),
  delta(0, { type: 'text_delta', text }),
  stop(0),
]
const use = (index, name, id, input = {}) => start(index, { type: 'tool_use', id, name, input })
const json = (index, partial_json) => delta(index, { type: 'input_json_delta', partial_json })
const reply = (blocks, stop_reason = 'tool_use') => [
  { type: 'message_start', message: { id: 'test', model: 'deepseek-flash' } },
  ...blocks,
  { type: 'message_delta', delta: { stop_reason } },
  { type: 'message_stop' },
]
const answer = reply(text('done'), 'end_turn')
const calls = () => requests.filter(({ body }) => body.method === 'tools/call')
const chats = () => requests.filter(({ url }) => url.endsWith('/messages'))
const alias = (body) => body.tools.find((item) => item.input_schema)?.name
let chatResponse
let callResponse
const server = createServer(async (req, res) => {
  let data = ''
  for await (const chunk of req) {
    data += chunk
  }
  const body = JSON.parse(data || '{}')
  requests.push({ url: req.url, body, headers: req.headers })
  if (req.url.endsWith('/messages')) {
    const response = chatResponse(body, chats().length)
    if (Array.isArray(response)) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.end(response.map(event).join(''))
    } else {
      res.writeHead(response.status)
      res.end(response.message)
    }
    return
  }
  const envelope = (result) => ({ jsonrpc: '2.0', id: body.id, result })
  const send = (result) => {
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(envelope(result)))
  }
  if (req.url === '/redirect') {
    res.writeHead(307, { Location: '/leak' })
    res.end()
  } else if (req.url === '/unauth') {
    res.writeHead(401)
    res.end('sensitive error body')
  } else if (req.url === '/slow') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.write(': waiting\n\n')
  } else if (req.url === '/large') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.end('x'.repeat(1024 * 1024 + 1))
  } else if (body.method === 'initialize') {
    res.setHeader('Mcp-Session-Id', 'session-secret')
    send({ protocolVersion: '2025-06-18', capabilities: { tools: {} } })
  } else if (body.method === 'notifications/initialized') {
    res.writeHead(202)
    res.end()
  } else if (body.method === 'tools/list') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' })
    res.write(': keep-alive\n\n' + event({ jsonrpc: '2.0', method: 'notifications/progress' }))
    res.write(event({ jsonrpc: '2.0', id: 999, result: { tools: [] } }))
    const result =
      req.url === '/pages'
        ? body.params.cursor
          ? { tools: Array.from({ length: 20 }, (_, i) => ({ ...tool, name: `tool${i}` })) }
          : { tools: [tool], nextCursor: 'page2' }
        : { tools: req.url === '/empty' ? [] : [tool] }
    const encoded = event(envelope(result))
    res.write(encoded.slice(0, 9))
    res.write(encoded.slice(9)) // 有意保持 SSE 连接，客户端拿到对应 id 后必须主动结束。
  } else if (body.method === 'tools/call') {
    callResponse(send, res, body)
  } else {
    res.writeHead(404)
    res.end()
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = `http://127.0.0.1:${server.address().port}`
globalThis.__API_ORIGIN__ = origin
after(() => {
  server.close()
  server.closeAllConnections()
})
const { connectMcp, MAX_INPUT } = await import('../src/services/mcp/client.ts')
const {
  changeServerUrl,
  newServer,
  normalizeMcpUrl,
  useMcpServers,
  saveServers,
  reloadServers,
  STORAGE_KEY,
} = await import('../src/services/mcp/config.ts')
const { useApprovals, useMcpNotice } = await import('../src/services/mcp/approval.ts')
const { streamWithMcp } = await import('../src/services/mcp/stream.ts')
const { useSettings, setApiKey, setApiEndpoint } = await import('../src/services/settings.ts')
const { applyEvent } = await import('../src/services/chat/reply.ts')
const enabled = {
  id: 'one',
  name: 'Echo',
  url: `${origin}/mcp`,
  token: 'independent-token',
  enabled: true,
}
const original = {
  model: 'deepseek-flash',
  system: 'keep this',
  tools: [{ type: 'deepseek_read_url', name: 'deepseek_read_url' }],
  thinking: { type: 'enabled' },
  safety_check: { level: 'high' },
  title: { enabled: true },
  messages: [
    {
      role: 'user',
      content: [
        { type: 'image', source: { type: 'file', file_id: 'file-a' } },
        { type: 'text', text: 'ask' },
      ],
    },
  ],
}
const simpleCall = (body, n) =>
  n === 1 ? reply([use(0, alias(body), 'c1', { a: 1 }), stop(0)]) : answer
beforeEach(() => {
  requests.length = 0
  useSettings.setState({ apiEndpoint: null, apiKey: 'chat-key' })
  saveServers([enabled])
  useMcpNotice.setState({ last: undefined })
  chatResponse = simpleCall
  callResponse = (send) => send({ content: [{ type: 'text', text: 'private-result' }] })
})

const run = async (
  onApproval,
  controller = new AbortController(),
  body = original,
  search = false
) => {
  const pending = []
  const unsub = useApprovals.subscribe(({ queue }) => {
    if (queue[0]) {
      pending.push(queue[0])
      onApproval?.(queue[0], pending.length)
    }
  })
  const timeout = setTimeout(() => controller.abort(), 4000)
  let stored = { blocks: [], status: 'pending', prefix: true }
  const indexes = new Map()
  const events = []
  try {
    for await (const event of streamWithMcp(body, controller, 'session-1', search)) {
      stored = applyEvent(stored, event, 0, indexes)
      events.push(event)
    }
    return { pending, stored, events }
  } finally {
    unsub()
    clearTimeout(timeout)
    assert.equal(useApprovals.getState().queue.length, 0)
  }
}
const approve = (prompt) => prompt.decide(true)

test('只允许 HTTPS 或严格的本机 HTTP；地址变化清掉令牌并关停，持久化按白名单读取', () => {
  for (const bad of [
    'file:///tmp/a',
    'javascript:alert(1)',
    '//remote',
    'http://remote/mcp',
    'http://localhost.evil',
    'http://192.168.1.1/mcp',
    'https://user:pass@host',
    'https://host?token=key',
    'https://host#mcp',
    'https://host\\@evil',
  ]) {
    assert.equal(normalizeMcpUrl(bad), null, bad)
  }
  assert.equal(normalizeMcpUrl(' https://example.org/mcp/ '), 'https://example.org/mcp/')
  assert.equal(normalizeMcpUrl('http://[::1]:9000/mcp'), 'http://[::1]:9000/mcp')
  assert.equal(newServer().enabled, false)
  const edited = changeServerUrl(enabled, `${origin}/other`)
  assert.equal(edited.token, '')
  assert.equal(edited.enabled, false)
  storage.set(
    STORAGE_KEY,
    JSON.stringify([
      enabled,
      { ...enabled, id: 'bad', url: 'file://example.org' },
      { ...edited, id: 'two', enabled: 'true' },
    ])
  )
  reloadServers()
  assert.deepEqual(useMcpServers.getState().servers, [enabled, { ...edited, id: 'two' }])
  saveServers([])
  assert.equal(storage.has(STORAGE_KEY), false)
})

test('真实 HTTP 初始化 / JSON + 长连接 SSE / 会话协议头 / 分页与结果上限', async () => {
  const client = await connectMcp(
    { ...enabled, url: `${origin}/pages` },
    new AbortController().signal
  )
  assert.equal(client.tools.length, 8)
  assert.equal(client.limited, true)
  assert.equal(requests[3].body.params.cursor, 'page2')
  callResponse = (send) =>
    send({
      content: [{ type: 'text', text: `${enabled.token} session-secret ${'a'.repeat(20000)}` }],
    })
  const result = await client.call(tool.name, { q: 'abc' })
  assert.ok(result.content.length <= 12000)
  assert.doesNotMatch(result.content, /session-secret|independent-token/)
  assert.match(result.content, /truncated/)
  assert.deepEqual(
    requests.map(({ body }) => body.method),
    ['initialize', 'notifications/initialized', 'tools/list', 'tools/list', 'tools/call']
  )
  assert.equal('id' in requests[1].body, false)
  for (const [index, { headers }] of requests.entries()) {
    assert.equal(headers.authorization, `Bearer ${enabled.token}`)
    assert.equal(headers['x-api-key'], undefined)
    assert.equal(headers.cookie, undefined)
    assert.equal(headers['mcp-session-id'], index ? 'session-secret' : undefined)
    assert.equal(headers['mcp-protocol-version'], index ? '2025-06-18' : undefined)
  }
})

test('重定向不跟随、错误正文不外泄、SSE 超时和体积上限', async () => {
  for (const [path, code] of [
    ['redirect', 'network'],
    ['unauth', 'auth'],
    ['slow', 'timeout'],
    ['large', 'large'],
  ]) {
    await assert.rejects(
      connectMcp(
        { ...enabled, url: `${origin}/${path}` },
        new AbortController().signal,
        path === 'slow' ? 100 : 2000
      ),
      (error) => error.code === code && !error.message.includes('sensitive')
    )
  }
  assert.ok(!requests.some(({ url }) => url === '/leak'))
})

test('禁用时原请求不变；不可用时跳过并反馈；无 token 不发送鉴权头', async () => {
  chatResponse = () => answer
  saveServers([{ ...enabled, enabled: false }])
  await run()
  assert.equal(requests.length, 1)
  assert.deepEqual(chats()[0].body, { ...original, stream: true, max_tokens: 8192 })
  saveServers([{ ...enabled, token: '', url: `${origin}/unauth` }])
  await run()
  assert.equal(requests[1].headers.authorization, undefined)
  assert.equal(useMcpNotice.getState().last.reason, 'auth')
  assert.deepEqual(chats()[1].body, chats()[0].body)
  saveServers([{ ...enabled, url: `${origin}/empty` }])
  await run()
  assert.deepEqual(chats()[2].body, chats()[0].body)
})

test('智能搜索优先：DeepSeek、网关和已完成的官方搜索均不发现 MCP，不改原请求', async () => {
  chatResponse = () => answer
  const fetchTool = { type: 'web_fetch_20250910', name: 'web_fetch' }
  for (const body of [
    {
      ...original,
      tools: [...original.tools, { type: 'deepseek_web_search', name: 'deepseek_web_search' }],
    },
    { ...original, tools: [fetchTool, { type: 'web_search_20250305', name: 'web_search' }] },
    { ...original, system: '官方搜索摘要', tools: [fetchTool] },
  ]) {
    requests.length = 0
    await run(undefined, new AbortController(), body, true)
    assert.equal(requests.length, 1)
    assert.deepEqual(chats()[0].body, { ...body, stream: true, max_tokens: 8192 })
  }
})

test('并行工具按索引重组、逐次批准和拒绝、成组回传并续答，文件、搜索和签名保持原样', async () => {
  const search = { type: 'server_tool_use', name: 'web_search', id: 'server01', input: {} }
  const fetch = {
    type: 'web_fetch_tool_result',
    tool_use_id: 'link',
    kind: 'read_link',
    signature: 'page-signature',
    content: { type: 'web_fetch_tool_result_error', error_code: 'unavailable' },
  }
  const input = { q: 'find private-argument', items: [1, 2, 3], tail: 'x'.repeat(1500) }
  chatResponse = (body, n) =>
    n === 1
      ? reply([
          start(0, { type: 'thinking', thinking: '' }),
          delta(0, { type: 'thinking_delta', thinking: 'reason' }),
          delta(0, { type: 'signature_delta', signature: 'sig' }),
          delta(0, { type: 'signature_delta', signature: 'nature' }),
          stop(0),
          start(1, search),
          json(1, '{"query":"search"}'),
          stop(1),
          start(2, fetch),
          stop(2),
          use(3, alias(body), 'ok'),
          use(4, alias(body), 'no'),
          json(3, JSON.stringify(input).slice(0, 4)),
          json(4, '{"deny":true}'),
          json(3, JSON.stringify(input).slice(4)),
          stop(3),
          stop(4),
        ])
      : answer
  const { pending, stored, events } = await run((prompt, i) => prompt.decide(i === 1))
  assert.equal(pending.length, 2)
  assert.deepEqual(JSON.parse(pending[0].parameters), input)
  assert.equal(pending[0].server, 'Echo')
  assert.equal(pending[0].url, enabled.url)
  assert.equal(pending[0].tool, 'demo.echo')
  assert.doesNotMatch(JSON.stringify(pending), /chat-key|independent-token|session-secret/)
  assert.equal(calls().length, 1)
  assert.deepEqual(calls()[0].body.params, { name: 'demo.echo', arguments: input })
  assert.equal(chats().length, 2)
  const follow = chats()[1].body
  assert.equal(follow.tools.length, 1)
  assert.ok(alias(follow))
  assert.deepEqual(follow.tools, chats()[0].body.tools)
  assert.deepEqual(follow.messages[0], original.messages[0])
  assert.deepEqual(follow.messages[1].content.slice(0, 3), [
    { type: 'thinking', thinking: 'reason', signature: 'signature' },
    { ...search, input: { query: 'search' } },
    fetch,
  ])
  assert.equal(follow.messages[2].role, 'user')
  const results = follow.messages[2].content
  assert.deepEqual(
    results.map((r) => [r.type, r.tool_use_id, r.is_error]),
    [
      ['tool_result', 'ok', false],
      ['tool_result', 'no', true],
    ]
  )
  assert.equal(results[0].content, 'private-result')
  assert.match(results[1].content, /declined/)
  assert.equal(events.filter((e) => e.type === 'message_stop').length, 1)
  assert.equal(stored.stopReason, 'end_turn')
  assert.equal(stored.blocks.at(-1).text, 'done')
  assert.doesNotMatch(
    JSON.stringify(stored),
    /private-result|private-argument|independent-token|tool_result.*private/
  )
  assert.doesNotMatch(JSON.stringify(chats()), /independent-token|session-secret/)
  for (const chat of chats()) {
    assert.equal(chat.headers['anthropic-beta'], 'files-api-2025-04-14')
    assert.equal(chat.headers['x-api-key'], 'chat-key')
  }
})

test('审批期间停止、换聊天地址/Key、删改或关闭服务器：失效批准不能触发请求', async () => {
  for (const revoke of [
    (p) => p.stop(),
    () => setApiKey('other-key'),
    () => setApiEndpoint(`${origin}/other`),
    () => saveServers([]),
    () => saveServers([{ ...enabled, enabled: false }]),
    () => saveServers([{ ...enabled, url: `${origin}/new` }]),
  ]) {
    requests.length = 0
    setApiKey('chat-key')
    setApiEndpoint(null)
    saveServers([enabled])
    let pending
    await assert.rejects(
      run((prompt) => {
        pending = prompt
        revoke(prompt)
        prompt.decide(true)
      }),
      { name: 'AbortError' }
    )
    assert.ok(pending)
    assert.equal(calls().length, 0)
    assert.equal(chats().length, 1)
  }
})

test('已批准的调用网络等待中停止，不再发送后续模型请求', async () => {
  const controller = new AbortController()
  callResponse = () => controller.abort()
  await assert.rejects(run(approve, controller), { name: 'AbortError' })
  assert.equal(calls().length, 1)
  assert.equal(chats().length, 1)
})

test('stop_reason 非 tool_use 或缺失 message_stop 均不得执行，非法、超长、未闭合参数和未知工具逐项返回错误', async () => {
  for (const reason of ['max_tokens', 'refusal', 'end_turn', null]) {
    chatResponse = (body) => reply([use(0, alias(body), 'a'), stop(0)], reason)
    const { pending } = await run(approve)
    assert.equal(pending.length, 0)
  }
  chatResponse = (body) => simpleCall(body, 1).slice(0, -1)
  await assert.rejects(run(approve), { kind: 'interrupted' })
  requests.length = 0
  chatResponse = (body, n) =>
    n === 1
      ? reply([
          use(0, alias(body), 'a'),
          json(0, '{"broken":'),
          stop(0),
          use(1, alias(body), 'b'),
          json(1, JSON.stringify({ data: 'x'.repeat(MAX_INPUT) })),
          stop(1),
          use(2, 'unlisted', 'c'),
          stop(2),
          use(3, alias(body), 'd', { q: 'chat-key' }),
          stop(3),
          use(4, alias(body), 'e'),
          json(4, '{}'),
        ])
      : answer
  const { pending } = await run(approve)
  assert.equal(pending.length, 0)
  const errors = chats()[1].body.messages.at(-1).content
  assert.equal(errors.length, 5)
  assert.ok(errors.every((result) => result.is_error))
  assert.equal(calls().length, 0)
})

test('MCP JSON-RPC 错误转为工具错误，模型仍可续答', async () => {
  callResponse = (_, res, body) => {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        jsonrpc: '2.0',
        id: body.id,
        error: { code: -32000, message: 'private error' },
      })
    )
  }
  const { stored } = await run(approve)
  assert.equal(chats()[1].body.messages.at(-1).content[0].is_error, true)
  assert.doesNotMatch(JSON.stringify(chats()), /private error/)
  assert.equal(stored.blocks.at(-1).text, 'done')
})

test('模型拒绝自定义工具时仅降级一次；后续请求错误不含原始结果、不重放', async () => {
  chatResponse = (_, n) => (n === 1 ? { status: 422, message: 'tools unsupported' } : answer)
  await run()
  assert.equal(chats().length, 2)
  assert.deepEqual(chats()[1].body.tools, original.tools)
  assert.equal(useMcpNotice.getState().last.code, 'unsupported')
  requests.length = 0
  chatResponse = (body, n) =>
    n === 1 ? simpleCall(body, n) : { status: 400, message: 'private-result' }
  await assert.rejects(
    run(approve),
    (error) => error.status === 400 && !error.message.includes('private-result')
  )
  assert.equal(chats().length, 2)
  assert.equal(calls().length, 1)
})

test('MCP 定义和结果全程不与自动联网工具共存，达到上限的最后一轮也不恢复网页读取', async () => {
  chatResponse = (body, n) =>
    alias(body) ? reply([use(0, alias(body), `id${n}`), stop(0)]) : answer
  for (const tools of [original.tools, [{ type: 'web_fetch_20250910', name: 'web_fetch' }]]) {
    requests.length = 0
    await run(approve, new AbortController(), { ...original, tools })
    assert.equal(calls().length, 3)
    assert.equal(chats().length, 4)
    for (const { body } of chats().slice(0, -1)) {
      assert.equal(body.tools.length, 1)
      assert.match(alias(body), /^mcp_/)
    }
    const last = chats().at(-1).body
    assert.equal(last.messages.at(-1).content[0].type, 'tool_result')
    assert.deepEqual(last.tools, [])
  }
})
