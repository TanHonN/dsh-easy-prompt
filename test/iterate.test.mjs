// Exercise guided adjustment through the same built module that DSH loads.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import React from 'react'
import TestRenderer from 'react-test-renderer'

const require = createRequire(import.meta.url)
const { act } = TestRenderer
const flush = () => new Promise((resolve) => setImmediate(resolve))
globalThis.IS_REACT_ACT_ENVIRONMENT = true

async function boot() {
  let captured
  const registered = []
  const portals = []
  const keydowns = new Set()
  globalThis.window = {
    __ModuleLoader__: { load: (m) => { captured = m } },
    localStorage: { getItem: () => '1', setItem() {} },
    setTimeout: () => 0, clearTimeout() {},
    addEventListener(type, listener) { if (type === 'keydown') keydowns.add(listener) },
    removeEventListener(type, listener) { if (type === 'keydown') keydowns.delete(listener) },
  }
  await import('../lib/client.js?guided=' + String(Date.now()) + Math.random())
  const plugin = captured.factory((id) => id === 'react' ? React : id === 'react-dom'
    ? { createPortal(element, target) { portals.push(target); return element } } : require(id))
  await act(() => plugin.apply({
    slots: {
      inject(_seat, fn) { fn()?.next?.(); return () => {} },
      register(options, component) { registered.push({ options, component }); return () => {} },
    },
    locale: { register() { return () => {} }, bind() { return (k) => k } },
    effect(fn) { return fn() }, get: () => undefined,
  }))
  return {
    Button: registered.find((r) => r.options.id === 'dsh-easy-prompt-button').component,
    Status: registered.find((r) => r.options.id === 'dsh-easy-prompt-bar').component,
    portals, keydowns,
  }
}

const ok = (text, mode = 'plan') => ({ json: async () => ({ ok: true, text, meta: {
  mode, model: 'p/m', elapsedMs: 1, ratio: 1, ratioLabel: '1x',
  anchors: { total: 0, kept: 0, reinjected: 0 }, note: '', contextUsed: 'none',
} }) })
const fail = { json: async () => ({ ok: false, code: 'UPSTREAM', message: 'down' }) }
const FEEDBACK = 'Keep the criteria and shorten the steps.'

async function withComposer(replies, check) {
  const { Button, Status, portals, keydowns } = await boot()
  const fetch = globalThis.fetch
  const calls = []
  const writes = []
  const submissions = []
  const anchor = { isConnected: true }
  let currentAnchor = anchor
  const card = {
    querySelector: (s) => s === ':scope > [data-composer-overlay]' ? currentAnchor : null,
    contains: (node) => node === composer,
  }
  const composer = { closest: (s) => s === '[data-composer-input="true"]' ? composer : null }
  const otherComposer = { closest: (s) => s === '[data-composer-input="true"]' ? otherComposer : null }
  const ownerDocument = { activeElement: composer }
  const star = { focus: () => { ownerDocument.activeElement = star } }
  const textarea = { focus: () => { ownerDocument.activeElement = textarea } }
  const root = { closest: (s) => s === '[data-composer-card]' ? card : null }
  const panel = { ownerDocument, contains: (node) => node === textarea }
  const nodeMock = (node) => node.props.className === 'dsep-root' ? root
    : node.props.className === 'dsep-btn' ? star : node.props.className === 'dsep-feedback' ? panel
      : node.type === 'textarea' ? textarea : null
  const keyEvent = (key, extra = {}) => ({
    key, nativeEvent: { key, ...extra }, ...extra,
    preventDefault() { this.defaultPrevented = true }, stopPropagation() { this.stopped = true },
  })
  globalThis.fetch = async (_url, init) => {
    calls.push({ body: JSON.parse(init.body), signal: init.signal })
    assert.ok(replies.length > 0, 'no unexpected request')
    return replies.shift()
  }
  const sid = 'guided'
  let draft = 'original draft'
  let rev = 0
  const actions = {
    setDraft(text) { draft = text; rev += 1; writes.push(text) },
    captureInsertion: () => ({ draftRev: rev }),
    submit: () => submissions.push(draft),
  }
  const render = () => React.createElement(React.Fragment, null,
    React.createElement(Button, { sessionId: sid, inputActions: actions,
      useInput: (sel) => sel({ draft, draftRev: rev, phase: 'plain', occurrences: [] }), t: (k) => k }),
    React.createElement(Status, { sessionId: sid, t: (k) => k }))
  let view
  try {
    await act(() => { view = TestRenderer.create(render(), { createNodeMock: nodeMock }) })
    const find = (className) => view.root.findAll((node) => typeof node.type === 'string' && node.props.className === className)
    const dialog = () => find('dsep-feedback')[0]
    const commit = async (fn) => { await act(async () => { fn(); await flush() }); await act(() => view.update(render())) }
    const click = (name = 'dsep-btn') => commit(() => find(name)[0].props.onClick({ detail: 0, stopPropagation() {} }))
    const fill = (value) => commit(() => dialog().findByType('textarea').props.onChange({ target: { value } }))
    const confirm = () => dialog().findByProps({ 'data-primary': 'true' })
    await check({ calls, writes, submissions, anchor, portals, composer, otherComposer, ownerDocument, star, textarea,
      find, dialog, click, fill, confirm, commit, draft: () => draft,
      replaceAnchor: () => { currentAnchor = { isConnected: true }; return currentAnchor },
      panelKey: async (key, extra) => { const event = keyEvent(key, extra); await commit(() => dialog().props.onKeyDown(event)); return event },
      press: async (key, target, extra) => {
        const event = keyEvent(key, { target, ...extra })
        await commit(() => { for (const listener of [...keydowns]) listener(event) })
        return event
      },
      nativeSend: () => commit(() => { actions.submit(); draft = ''; rev += 1 }),
      edit: (value) => commit(() => { draft = value; rev += 1 }),
      adjust: async (value = FEEDBACK) => { await click(); await fill(value); await commit(() => confirm().props.onClick()) },
    })
  } finally {
    if (view !== undefined) await act(() => view.unmount())
    globalThis.fetch = fetch
  }
}

test('an exact match opens feedback at its composer without taking focus and requires a separate nonblank revision request', async () => {
  await withComposer([ok('v1'), ok('v2')], async (h) => {
    await h.click()
    assert.equal(h.draft(), 'v1')
    assert.equal(Object.hasOwn(h.calls[0].body, 'feedback'), false)
    assert.equal(h.dialog(), undefined)
    await h.edit('v1') // New editor revision; equality is deliberately text-only.
    await h.click()
    assert.equal(h.portals.at(-1), h.anchor)
    assert.equal(h.ownerDocument.activeElement, h.composer)
    assert.equal(h.dialog().type, 'section')
    assert.equal(h.dialog().props.role, 'dialog')
    assert.notEqual(h.dialog().props['aria-modal'], true)
    assert.equal(h.find('dsep-btn')[0].props['aria-controls'], h.dialog().props.id)
    await h.fill(' \n ')
    assert.equal(h.confirm().props.disabled, true)
    await h.commit(() => h.confirm().props.onClick())
    assert.equal(h.calls.length, 1)
    await h.fill('  ' + FEEDBACK + '  ')
    assert.equal(h.confirm().props.disabled, false)
    await h.commit(() => h.confirm().props.onClick())
    assert.equal(h.dialog(), undefined)
    assert.equal(h.calls[1].body.text, 'v1')
    assert.equal(h.calls[1].body.feedback, FEEDBACK)
    assert.equal(h.calls[1].body.mode, 'plan', 'use the mode that produced the result')
    assert.equal(Object.hasOwn(h.calls[1].body, 'sendAfterRefine'), false)
    assert.deepEqual(h.writes, ['v1', 'v2'])
    assert.deepEqual(h.submissions, [])
    await h.click()
    assert.ok(h.dialog(), 'the next click can adjust the new result again')
    assert.equal(h.dialog().findByType('textarea').props.value, '')
  })
})

test('close and Escape dismiss only this feedback panel, without rewriting or interfering with composition', async () => {
  await withComposer([ok('v1')], async (h) => {
    await h.click()
    await h.click()
    await h.fill(FEEDBACK)
    await h.click('dsep-feedback-close')
    assert.equal(h.dialog(), undefined)
    await h.click()
    assert.equal(h.dialog().findByType('textarea').props.value, '')
    assert.notEqual((await h.press('Escape', h.otherComposer)).defaultPrevented, true)
    assert.notEqual((await h.press('Escape', h.composer, { isComposing: true })).defaultPrevented, true)
    assert.ok(h.dialog())
    assert.equal((await h.press('Escape', h.composer)).defaultPrevented, true)
    assert.equal(h.ownerDocument.activeElement, h.composer)
    assert.equal(h.dialog(), undefined)
    await h.click()
    await h.commit(() => h.find('dsep-btn')[0].props.onKeyDown({
      key: 'ArrowUp', nativeEvent: { key: 'ArrowUp' }, preventDefault() {},
    }))
    assert.equal(h.ownerDocument.activeElement, h.textarea)
    assert.notEqual((await h.panelKey('Escape', { isComposing: true })).defaultPrevented, true)
    assert.ok(h.dialog())
    assert.equal((await h.panelKey('Escape')).defaultPrevented, true)
    assert.equal(h.ownerDocument.activeElement, h.star)
    assert.equal(h.dialog(), undefined)
    assert.equal(h.calls.length, 1)
    assert.deepEqual(h.writes, ['v1'])
  })
})

test('editing or sending closes feedback without submitting it, even if the original text returns', async () => {
  await withComposer([ok('v1')], async (h) => {
    await h.click()
    await h.click()
    await h.fill(FEEDBACK)
    await h.edit('v1 edited')
    assert.equal(h.dialog(), undefined)
    await h.edit('v1')
    assert.equal(h.dialog(), undefined)
    await h.click()
    assert.equal(h.dialog().findByType('textarea').props.value, '')
    await h.fill(FEEDBACK)
    await h.nativeSend()
    assert.equal(h.dialog(), undefined)
    assert.deepEqual(h.submissions, ['v1'])
    assert.equal(h.calls.length, 1)
  })
})

test('confirmation from a replaced overlay is ignored even while the old anchor remains connected', async () => {
  await withComposer([ok('v1'), ok('v2')], async (h) => {
    await h.click()
    await h.click()
    await h.fill(FEEDBACK)
    const replacement = h.replaceAnchor()
    await h.commit(() => h.confirm().props.onClick())
    assert.equal(h.dialog(), undefined)
    assert.equal(h.calls.length, 1)
    assert.deepEqual(h.writes, ['v1'])
    await h.click()
    assert.equal(h.portals.at(-1), replacement)
    assert.equal(h.dialog().findByType('textarea').props.value, '')
    await h.fill(FEEDBACK)
    await h.commit(() => h.confirm().props.onClick())
    assert.deepEqual(h.writes, ['v1', 'v2'])
    assert.deepEqual(h.submissions, [])
  })
})

test('even a one-character draft change takes the normal improvement path', async () => {
  await withComposer([ok('v1'), ok('v2')], async (h) => {
    await h.click()
    await h.edit('v1 ')
    await h.click()
    assert.equal(h.dialog(), undefined)
    assert.equal(h.calls[1].body.text, 'v1 ')
    assert.equal(Object.hasOwn(h.calls[1].body, 'feedback'), false)
    assert.equal(h.draft(), 'v2')
  })
})

test('a failed adjustment leaves the result intact and the failure Retry resends the same feedback', async () => {
  await withComposer([ok('v1'), fail, ok('v3')], async (h) => {
    await h.click()
    await h.adjust()
    assert.equal(h.draft(), 'v1')
    assert.deepEqual(h.writes, ['v1'])
    assert.equal(h.find('dsep-btn').length, 1)
    await h.click('dsep-bar-retry')
    assert.deepEqual(h.calls[2].body, h.calls[1].body)
    assert.deepEqual(h.writes, ['v1', 'v3'])
    assert.deepEqual(h.submissions, [])
  })
})

test('cancelling a running adjustment ignores its late result and keeps the previous text eligible for feedback', async () => {
  let finish
  const late = new Promise((resolve) => { finish = resolve })
  await withComposer([ok('v1'), late], async (h) => {
    await h.click()
    await h.adjust()
    await h.click()
    assert.equal(h.calls[1].signal.aborted, true)
    await h.commit(() => finish(ok('late response')))
    assert.deepEqual(h.writes, ['v1'])
    await h.click()
    assert.ok(h.dialog())
    assert.equal(h.calls.length, 2)
  })
})

test('a reply to feedback cannot overwrite an edit while waiting, and Discard does not register it as applied', async () => {
  let finish
  const late = new Promise((resolve) => { finish = resolve })
  await withComposer([ok('v1'), late, ok('v3')], async (h) => {
    await h.click()
    await h.adjust()
    await h.edit('manual edit')
    await h.commit(() => finish(ok('unapplied result')))
    assert.equal(h.draft(), 'manual edit')
    assert.equal(h.find('dsep-apply').length, 1)
    await h.click('dsep-revert') // Discard the conflicting reply, not the draft.
    await h.edit('unapplied result')
    await h.click()
    assert.equal(Object.hasOwn(h.calls[2].body, 'feedback'), false)
    assert.equal(h.draft(), 'v3')
  })
})
