#!/usr/bin/env node
/**
 * Streaming safe-prefix unit test. Same approach as test-export-markdown.mjs:
 * run the TypeScript source through Node's built-in type stripping.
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

const { completedPrefixEnd } = await import('../src/services/markdown/streamPrefix.ts')

let passed = 0
const check = (name, fn) => {
  fn()
  passed += 1
  console.log(`ok ${passed} - ${name}`)
}

check('plain text is fully renderable', () => {
  const text = '# 标题\n\n正文 **加粗** 与列表\n- 一项\n- 两项'
  assert.equal(completedPrefixEnd(text), text.length)
})

check('closed fence keeps everything', () => {
  const text = '前文\n\n```anim\n{"title":"x"}\n```\n\n后文'
  assert.equal(completedPrefixEnd(text), text.length)
})

check('open fence rolls back to before the fence', () => {
  const head = '前文\n\n'
  const text = head + '```anim\n{"title":"x","svg":"<svg viewBox=\\'
  assert.equal(completedPrefixEnd(text), head.length)
})

check('fence at the very start yields zero', () => {
  assert.equal(completedPrefixEnd('```html\n<div>'), 0)
})

check('longer closing fence closes a shorter opener', () => {
  const text = '```js\ncode\n````\ntail'
  assert.equal(completedPrefixEnd(text), text.length)
})

check('tilde fence is tracked separately from backticks', () => {
  const head = '~~~\ninner ```js\n'
  assert.equal(completedPrefixEnd(head + 'still open'), 0)
  const closed = head + '~~~\nafter'
  assert.equal(completedPrefixEnd(closed), closed.length)
})

check('inline code backticks are not fences', () => {
  const text = '行内 `code` 与 ``more`` 正常'
  assert.equal(completedPrefixEnd(text), text.length)
})

check('unclosed block math rolls back', () => {
  const head = '公式如下\n\n'
  const text = head + '$$\nx = y +'
  assert.equal(completedPrefixEnd(text), head.length)
})

check('closed block math keeps everything', () => {
  const text = '$$\nx = y\n$$\n\n完毕'
  assert.equal(completedPrefixEnd(text), text.length)
})

check('unclosed math after a closed fence rolls back only the math', () => {
  const head = '```js\nok\n```\n\n'
  const text = head + '$$\nE = mc'
  assert.equal(completedPrefixEnd(text), head.length)
})

check('fence marker inside math does not confuse tracking', () => {
  const text = '$$\na\n$$\n\n```anim\n{}\n```\n'
  assert.equal(completedPrefixEnd(text), text.length)
})

console.log(`\n${passed} stream prefix tests passed`)
