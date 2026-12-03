#!/usr/bin/env node
/**
 * Serializer unit test. The repo has no test runner (tsc 7 here has no Android
 * binary package), so this runs the TypeScript source directly through Node's
 * built-in type stripping (Node >= 22.18). A resolve hook maps the repo's ESM
 * `./x.js` specifiers to the `.ts` sources.
 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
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

const { buildConversationMarkdown, markdownExportFileName, slugifyTitle } =
  await import('../src/services/chat/markdownExport.ts')

const now = new Date(2026, 10, 28, 9, 5)
const exportedAt = now.toISOString()
let passed = 0

const check = (name, fn) => {
  fn()
  passed += 1
  console.log(`ok ${passed} - ${name}`)
}

const user = (id, content, extra = {}) => ({
  id,
  role: 'user',
  content,
  files: [],
  createdAt: 0,
  ...extra,
})

const assistant = (id, blocks, extra = {}) => ({
  id,
  role: 'assistant',
  createdAt: 0,
  model: 'deepseek-flash',
  prefix: true,
  status: 'done',
  blocks,
  ...extra,
})

const linear = (title, messages) => ({
  id: 's1',
  title,
  createdAt: 0,
  updatedAt: 0,
  messages: messages.map((message, index) => ({
    ...message,
    parentId: messages[index - 1]?.id ?? null,
    selectedChildId: messages[index + 1]?.id,
  })),
  rootMessageId: messages[0]?.id ?? null,
})

check('header metadata, headings, and localized title fallback', () => {
  const session = {
    id: 's0',
    title: '   ',
    createdAt: 0,
    updatedAt: 0,
    messages: [],
    rootMessageId: null,
  }
  const { content, fileName } = buildConversationMarkdown(session, { now, fallbackTitle: 'Chat' })
  assert.match(content, /^# Chat\n\n- Exported: /)
  assert.ok(content.includes(`- Exported: ${exportedAt}`))
  assert.ok(content.includes('- Messages: 0'))
  assert.ok(!content.includes('- Model:'))
  assert.match(fileName, /^chat-20261128-0905\.md$/)
})

check('code fences and nested headings are preserved verbatim', () => {
  const fence = '```ts\nconst a = 1\n\n# not a heading\n```'
  const question = `Show me:\n\n${fence}`
  const answer = `# Answer\n\n${fence}\n\nDone.`
  const { content } = buildConversationMarkdown(
    linear('Fences', [user('u1', question), assistant('a1', [{ type: 'text', text: answer }])]),
    { now }
  )
  assert.ok(content.includes(`## User\n\n${question}`), 'user content inserted unchanged')
  assert.ok(content.includes(`## Assistant\n\n${answer}`), 'assistant content inserted unchanged')
  assert.equal(
    content.split('```').length,
    5,
    'two fences survived (4 markers + trailing text split)'
  )
  assert.ok(!content.includes('\\`'), 'no escapes were added')
})

check('empty chat exports a valid document', () => {
  const { content } = buildConversationMarkdown(linear('Empty chat', []), { now })
  assert.ok(content.startsWith('# Empty chat\n\n'))
  assert.ok(content.includes('- Messages: 0'))
  assert.ok(!content.includes('## User') && !content.includes('## Assistant'))
  assert.ok(content.endsWith('\n'))
})

check('attachments become a bullet list under the user message', () => {
  const files = [
    {
      id: 'f1',
      serverId: null,
      name: 'photo.png',
      size: 2048,
      isImage: true,
      mimeType: 'image/png',
    },
    {
      id: 'f2',
      serverId: null,
      name: 'notes.pdf',
      size: 3 * 1024 * 1024,
      isImage: false,
      mimeType: 'application/pdf',
    },
  ]
  const { content } = buildConversationMarkdown(
    linear('Files', [user('u1', 'Look at these', { files })]),
    { now }
  )
  assert.ok(
    content.includes(
      '## User\n\nLook at these\n\nAttachments:\n- photo.png (2.0 KB)\n- notes.pdf (3.0 MB)'
    )
  )
})

check('only the selected branch/version is exported', () => {
  const root = user('u1', 'root question')
  const selected = assistant('a1', [{ type: 'text', text: 'selected answer' }], {
    parentId: 'u1',
    selectedChildId: 'u2',
  })
  const selectedFollowUp = user('u2', 'follow up', { parentId: 'a1' })
  const hidden = assistant('a2', [{ type: 'text', text: 'hidden answer' }], { parentId: 'u1' })
  const session = {
    id: 's2',
    title: 'Branches',
    createdAt: 0,
    updatedAt: 0,
    messages: [root, selected, hidden, selectedFollowUp],
    rootMessageId: 'u1',
    selectedChildId: 'a1',
  }
  // selectedChildId lives on the parent; getVisibleMessages starts at root.
  session.messages = [{ ...root, selectedChildId: 'a1' }, selected, hidden, selectedFollowUp]
  const { content } = buildConversationMarkdown(session, { now })
  assert.ok(content.includes('root question'))
  assert.ok(content.includes('selected answer'))
  assert.ok(content.includes('follow up'))
  assert.ok(!content.includes('hidden answer'), 'unselected sibling is not exported')
  assert.ok(content.includes('- Messages: 3'))
})

check('thinking blocks, citations, and models', () => {
  const blocks = [
    { type: 'thinking', thinking: 'Step 1\n\nStep 2' },
    {
      type: 'text',
      text: 'Grounded answer [citation:1]',
      citations: [
        { url: 'https://example.com/a', title: 'Source A' },
        { url: 'https://example.com/a', title: 'Duplicate A' },
        { url: 'https://example.com/b', title: 'Source [B]' },
      ],
    },
  ]
  const { content } = buildConversationMarkdown(
    linear('Sources', [user('u1', 'cite something'), assistant('a1', blocks)]),
    { now }
  )
  assert.ok(
    content.includes('<details>\n<summary>Thinking</summary>\n\nStep 1\n\nStep 2\n\n</details>')
  )
  assert.ok(content.includes('### Sources'))
  assert.ok(content.includes('1. [Source A](<https://example.com/a>)'))
  assert.ok(content.includes('2. [Source \\[B\\]](<https://example.com/b>)'))
  assert.equal(
    (content.match(/https:\/\/example\.com\/a/g) ?? []).length,
    1,
    'citations deduped by URL'
  )
  assert.ok(content.includes('- Model: deepseek-flash'))
})

check('filename sanitization', () => {
  assert.equal(slugifyTitle('Hello / World: "Test"?'), 'hello-world-test')
  assert.equal(slugifyTitle('  ../..  '), '')
  assert.equal(slugifyTitle('会话 一'), '会话-一')
  assert.equal(markdownExportFileName('', now), 'chat-20261128-0905.md')
  assert.equal(markdownExportFileName('A/B: C*', now), 'a-b-c-20261128-0905.md')
  assert.ok(!markdownExportFileName('x'.repeat(200), now).slice(0, -20).includes('/'))
  assert.match(markdownExportFileName('x'.repeat(200), now), /^x{60}-20261128-0905\.md$/)
})

console.log(`\n${passed} serializer tests passed`)
