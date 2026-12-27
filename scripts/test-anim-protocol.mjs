#!/usr/bin/env node
/**
 * Anim protocol unit test. Same approach as test-export-markdown.mjs: run the
 * TypeScript source through Node's built-in type stripping (Node >= 22.18).
 * parseAnim only uses DOMParser when available, so it runs headless here.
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

const { parseAnim } = await import('../src/services/markdown/animProtocol.ts')

let passed = 0
const check = (name, fn) => {
  fn()
  passed += 1
  console.log(`ok ${passed} - ${name}`)
}

const svg =
  '<svg viewBox="0 0 480 320"><style>@keyframes bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(180px)}}.ball{animation:bounce var(--anim-duration) ease-in infinite}</style><circle class="ball" cx="240" cy="60" r="24" fill="#3b82f6"/></svg>'

const anim = (overrides = {}) => JSON.stringify({ title: '小球弹跳', svg, ...overrides })

check('minimal valid payload gets defaults', () => {
  const data = parseAnim(anim())
  assert.ok(data)
  assert.equal(data.title, '小球弹跳')
  assert.equal(data.width, 640)
  assert.equal(data.height, 360)
  assert.equal(data.duration, 4)
  assert.equal(data.loop, true)
  assert.equal(data.svg, svg)
})

check('explicit options are kept', () => {
  const data = parseAnim(
    anim({ subtitle: '重力演示', width: 480, height: 320, duration: 2.5, loop: false })
  )
  assert.ok(data)
  assert.equal(data.subtitle, '重力演示')
  assert.equal(data.width, 480)
  assert.equal(data.height, 320)
  assert.equal(data.duration, 2.5)
  assert.equal(data.loop, false)
})

check('missing viewBox is synthesized from width/height', () => {
  const data = parseAnim(
    anim({ svg: '<svg width="200" height="100"><rect width="200" height="100"/></svg>' })
  )
  assert.ok(data)
  assert.match(data.svg, /^<svg viewBox="0 0 200 100"/)
})

check('missing viewBox without size falls back to defaults', () => {
  const data = parseAnim(anim({ svg: '<svg><rect width="10" height="10"/></svg>' }))
  assert.ok(data)
  assert.match(data.svg, /^<svg viewBox="0 0 640 360"/)
})

check('invalid JSON or shape falls back to null', () => {
  assert.equal(parseAnim('not json'), null)
  assert.equal(parseAnim('[]'), null)
  assert.equal(parseAnim(anim({ title: '' })), null)
  assert.equal(parseAnim(anim({ title: 'x'.repeat(121) })), null)
  assert.equal(parseAnim(anim({ subtitle: 42 })), null)
  assert.equal(parseAnim(anim({ loop: 'yes' })), null)
  assert.equal(parseAnim(JSON.stringify({ title: 'no svg' })), null)
})

check('out-of-range numbers fall back to null', () => {
  assert.equal(parseAnim(anim({ width: 10 })), null)
  assert.equal(parseAnim(anim({ height: 5000 })), null)
  assert.equal(parseAnim(anim({ duration: 0 })), null)
  assert.equal(parseAnim(anim({ duration: 61 })), null)
  assert.equal(parseAnim(anim({ duration: Number.NaN })), null)
})

check('svg must be a single root element', () => {
  assert.equal(parseAnim(anim({ svg: 'hello <svg viewBox="0 0 1 1"/>' })), null)
  assert.equal(parseAnim(anim({ svg: '<div>x</div>' })), null)
  assert.equal(parseAnim(anim({ svg: '<svg></svg><svg></svg>' })), null)
  assert.equal(parseAnim(anim({ svg: '' })), null)
  assert.equal(parseAnim(anim({ svg: 'x'.repeat(40001) })), null)
})

check('scripts, handlers and external references are rejected', () => {
  const wrap = (inner) => `<svg viewBox="0 0 10 10">${inner}</svg>`
  assert.equal(parseAnim(anim({ svg: wrap('<script>alert(1)</script>') })), null)
  assert.equal(parseAnim(anim({ svg: wrap('<rect onclick="evil()" width="1"/>') })), null)
  assert.equal(parseAnim(anim({ svg: wrap('<image href="https://x/y.png"/>') })), null)
  assert.equal(parseAnim(anim({ svg: wrap('<use href="#a"/>') })), null)
  assert.equal(parseAnim(anim({ svg: wrap('<foreignObject><div/></foreignObject>') })), null)
  assert.equal(parseAnim(anim({ svg: wrap('<animate attributeName="x"/>') })), null)
  assert.equal(parseAnim(anim({ svg: wrap('<style>@import url(https://x/y.css);</style>') })), null)
  assert.equal(
    parseAnim(anim({ svg: wrap('<a href="javascript:alert(1)"><text>x</text></a>') })),
    null
  )
})

console.log(`\n${passed} anim protocol tests passed`)
