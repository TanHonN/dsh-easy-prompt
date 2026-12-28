// Inspiration prompts (client half): the star's two faces and the popover flow, against the
// BUILT bundle (lib/client.js), as the harness loads it.
//
// Requirements under test (user decisions):
//  - Empty composer: a standalone bulb, or an X while the panel is open. A draft shows the selected
//    refine mode glyph instead. Before a finished reply, the bulb opens a waiting explanation.
//  - Star click (panel closed): open; fetch only when nothing was made ("get" — the host returns the
//    made ones without a model call). Star click with the panel open: close it (prompts kept).
//  - Only the panel's More inspiration button asks for more ("more"), appended as a new row.
//  - Picking a prompt writes it into the composer and closes the panel (kept for next time).
//  - Typing while a request runs never leaves the panel stuck (user bug report).
//  - Cards, two per row, spanning the composer; placeholder cards while a row is on the way.
//  - Picking puts the sentence in the composer, marks its card and keeps the popover open; typing closes it.
//  - Closing keeps the prompts: the next click shows them again.
//  - Auto-inspiration default on: prompts are fetched and shown on their own for an empty composer,
//    unless the user closed them for that point.

import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import React from 'react'
import TestRenderer from 'react-test-renderer'

const require = createRequire(import.meta.url)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { act } = TestRenderer

async function loadClient() {
  let captured = null
  globalThis.window = {
    __ModuleLoader__: { load: (m) => { captured = m } },
    localStorage: { getItem: () => '1', setItem() {} },
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
  }
  await import('../lib/client.js?inspiration=' + String(Date.now()) + Math.random())
  return captured.factory((id) => {
    if (id === 'react') return React
    if (id === 'react-dom') return require('react-dom')
    if (id === 'react/jsx-runtime') return require('react/jsx-runtime')
    throw new Error('unexpected external: ' + id)
  })
}

/** A ConfigForm of the plugin entry holding `value`. */
function fakeForm(value) {
  const listeners = new Set()
  const snap = { status: 'ready', value, writable: true }
  return { getSnapshot: () => snap, subscribe: (l) => { listeners.add(l); return () => listeners.delete(l) }, set: async () => true }
}

/** Boot the bundle; `form` serves configForms (the auto-inspiration default lives there). */
async function boot(form) {
  const module = await loadClient()
  const registered = []
  const configForms = form !== undefined ? { get: () => form, whileServed: () => () => {} } : undefined
  const ctx = {
    slots: {
      inject(_seat, fn) { const it = fn(); if (it !== undefined && typeof it.next === 'function') it.next(); return () => {} },
      register(options, component) { registered.push({ options, component }); return () => {} },
    },
    locale: { register() { return () => {} }, bind() { return (k) => k } },
    effect(fn) { return fn() },
    get: (name) => (name === 'configForms' ? configForms : undefined),
    inject(names, apply) { if (names.includes('configForms') && configForms !== undefined) apply(ctx) },
  }
  await act(async () => { module.apply(ctx) })
  const byId = (id) => registered.find((r) => r.options.id === id).component
  return { button: byId('dsh-easy-prompt-button'), popover: byId('dsh-easy-prompt-inspiration') }
}

/** A composer whose draft and agent activity the test changes. */
function composer(sessionId, session = { running: false, blank: false }) {
  const state = { draft: '', session, writes: [] }
  const props = () => ({
    sessionId,
    useInput: (selector) => selector({ draft: state.draft, phase: 'plain' }),
    useSession: (selector) => selector(state.session),
    inputActions: { setDraft: (text) => { state.writes.push(text); state.draft = text } },
    t: (k) => k,
  })
  return { state, props }
}

/** Scripted /inspiration host; every request body is recorded. */
function stubFetch(replies) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), signal: init.signal })
    // A reply may be a promise, so a test can hold the request open.
    const next = await (replies.shift() ?? { ok: false, code: 'UPSTREAM' })
    return { json: async () => next }
  }
  return { calls, restore: () => { globalThis.fetch = original } }
}

/** Host whose replies the test releases one by one; an aborted request rejects like a browser fetch. */
function heldFetch() {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = (url, init) => new Promise((resolve, reject) => {
    calls.push({ body: JSON.parse(init.body), reply: (data) => resolve({ json: async () => data }) })
    init.signal?.addEventListener('abort', () => { reject(new DOMException('aborted', 'AbortError')) })
  })
  return { calls, restore: () => { globalThis.fetch = original } }
}

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
const A = ['Add tests for the limiter', 'Log blocked requests']
const B = ['Load-test the endpoint', 'Make the limit configurable']

async function mountBoth(env, c) {
  let button, popover
  await act(async () => {
    button = TestRenderer.create(React.createElement(env.button, c.props()))
    popover = TestRenderer.create(React.createElement(env.popover, { sessionId: c.props().sessionId, t: (k) => k }))
  })
  const rerender = () => act(async () => {
    button.update(React.createElement(env.button, c.props()))
    popover.update(React.createElement(env.popover, { sessionId: c.props().sessionId, t: (k) => k }))
  })
  const root = () => button.root.findAllByProps({ className: 'dsep-root' })[0]
  const star = () => button.root.findAllByProps({ className: 'dsep-btn' })[0]
  const glyph = () => star().findByType('svg')
  const click = () => act(async () => { star().props.onClick({ detail: 0 }) })
  const items = () => popover.root.findAll((n) => n.type === 'button' && n.props.className === 'dsep-inspiration-item')
  const more = () => popover.root.findAll((n) => n.type === 'button' && n.props.className === 'dsep-inspiration-more')[0]
  const clickMore = () => act(async () => { more().props.onClick() })
  const placeholders = () => popover.root.findAll((n) => n.props['data-loading'] === 'true')
  const open = () => popover.root.findAllByProps({ className: 'dsep-inspiration' }).length === 1
  return { button, popover, rerender, root, star, glyph, click, items, placeholders, open, more, clickMore }
}

function assertBulb(glyph) {
  assert.equal(glyph.props['data-mode'], undefined, 'the bulb replaces the mode glyph')
  const path = glyph.findByType('path')
  assert.match(path.props.d, /a4\.2 4\.2.*M6\.6 13\.6h2\.8$/u, 'one outlined bulb with a short base and no separate rays')
  assert.equal(path.props.fill, 'none')
}

test('NC-1 the toolbar shows a bulb, an X or the selected refine mode as its role changes', async () => {
  const env = await boot(fakeForm({ newMode: 'plan' }))
  const host = stubFetch([{ ok: true, key: 'k1', prompts: A }])
  try {
    const c = composer('nc1')
    const ui = await mountBoth(env, c)
    assertBulb(ui.glyph())
    assert.equal(ui.root().props['data-inspiration'], 'ready')
    assert.equal(ui.star().props['aria-label'], 'inspirationAria')
    await ui.click()
    await flush()
    assert.equal(ui.root().props['data-inspiration'], 'open')
    assert.equal(ui.glyph().findByType('path').props.d, 'm4.5 4.5 7 7m0-7-7 7', 'the X replaces the bulb')
    assert.equal(ui.star().props.title.split('\n')[0], 'inspirationCloseTitle')
    assert.equal(ui.star().props['aria-expanded'], true)
    assert.equal(ui.root().props['data-armed'], undefined, 'no blue rim on an empty composer')
    await ui.click()
    assertBulb(ui.glyph())
    await ui.click()
    c.state.draft = 'Add rate limiting'
    await ui.rerender()
    assert.equal(ui.open(), false, 'typing closes the panel')
    assert.equal(ui.glyph().props['data-mode'], 'plan', 'the draft restores the selected mode glyph')
    assert.equal(Object.hasOwn(ui.glyph().props, 'data-prompt-set'), false)
    assert.equal(ui.root().props['data-inspiration'], undefined)
    assert.equal(ui.root().props['data-armed'], 'true', 'and turns the rim blue: the star is active for refining')
    c.state.draft = '/help'
    await ui.rerender()
    assert.equal(ui.star().props.disabled, true)
    assert.equal(ui.root().props['data-armed'], undefined, 'no blue rim while the star is disabled')
    assert.equal(ui.star().props['aria-label'], 'buttonAria')
  } finally { host.restore() }
})

test('NC-2 an empty star explains why prompts are unavailable without requesting them', async () => {
  const env = await boot()
  const net = stubFetch([{ ok: true, key: 'k1', prompts: A }])
  try {
    const sessions = [
      { running: false, blank: true },
      { running: true, blank: false },
      { running: false, blank: false, pendingSubmissions: [{ placement: 'transcript' }] },
    ]
    for (const [index, session] of sessions.entries()) {
      const c = composer(`nc2-${index}`, session)
      const ui = await mountBoth(env, c)
      assert.equal(ui.star().props.disabled, false)
      assert.equal(ui.star().props.title, 'inspirationWaitTitle')
      assertBulb(ui.glyph())
      assert.equal(ui.root().props['data-inspiration'], undefined, 'the bulb is shown without marking suggestions ready')
      assert.equal(ui.button.root.findByProps({ className: 'dsep-send' }).props.disabled, true)
      await ui.click()
      assert.equal(ui.open(), true)
      assert.equal(ui.glyph().findByType('path').props.d, 'm4.5 4.5 7 7m0-7-7 7', 'the waiting panel also shows the X')
      assert.equal(ui.popover.root.findByProps({ className: 'dsep-inspiration-note' }).children[0], 'inspirationWaitTitle')
      assert.equal(ui.items().length, 0)
      assert.equal(ui.more(), undefined)
      await ui.click()
      assert.equal(ui.open(), false)
      await ui.click()
      c.state.session = { running: false, blank: false }
      await ui.rerender()
      assert.equal(ui.open(), false, 'dismisses the explanation once the answer is ready')
    }
    assert.equal(net.calls.length, 0)
    const queued = await mountBoth(env, composer('nc2-queued', { running: false, blank: false, pendingSubmissions: [{ placement: 'queued' }] }))
    await queued.click()
    await flush()
    assert.equal(net.calls.length, 1, 'a queued message does not block prompts from a finished reply')
    assert.deepEqual(queued.items().map((item) => item.children[0]), A)
  } finally { net.restore() }
})

test('NC-3 star opens and fetches; the panel More inspiration button appends a row; a pick fills the composer and closes it', async () => {
  const env = await boot()
  const host = heldFetch()
  try {
    const c = composer('nc3')
    const ui = await mountBoth(env, c)
    await ui.click()
    assert.equal(ui.placeholders().length, 2, 'two placeholder cards while the first row is on the way')
    assert.equal(ui.more().props.disabled, true, 'no second request while one runs')
    host.calls[0].reply({ ok: true, key: 'k1', prompts: A })
    await flush()
    assert.deepEqual(host.calls.map((x) => x.body), [{ sessionId: 'nc3', request: 'get' }])
    assert.deepEqual(ui.items().map((i) => i.children[0]), A)

    await ui.clickMore()
    assert.equal(host.calls[1].body.request, 'more')
    host.calls[1].reply({ ok: true, key: 'k1', prompts: [...A, ...B] })
    await flush()
    assert.deepEqual(ui.items().map((i) => i.children[0]), [...A, ...B], 'the new row lands below the first')

    await act(async () => { ui.items()[2].props.onClick() })
    await ui.rerender()
    assert.deepEqual(c.state.writes, [B[0]])
    assert.equal(ui.open(), false, 'picking closes the panel (user decision)')
    // The prompts are kept: clear the composer and the star shows all four again.
    c.state.draft = ''
    await ui.rerender()
    await ui.click()
    assert.deepEqual(ui.items().map((i) => i.children[0]), [...A, ...B])
  } finally { host.restore() }
})

test('NC-4 the star closes an open panel without asking for more; the next click shows the kept ones', async () => {
  const env = await boot()
  const host = heldFetch()
  try {
    const c = composer('nc4')
    const ui = await mountBoth(env, c)
    await ui.click()
    host.calls[0].reply({ ok: true, key: 'k1', prompts: A })
    await flush()
    await ui.click()
    assert.equal(ui.open(), false, 'a star click with the panel open closes it (user decision)')
    assert.equal(host.calls.length, 1, 'and asks for nothing')
    await ui.click()
    assert.ok(ui.open())
    assert.deepEqual(ui.items().map((i) => i.children[0]), A, 'shown at once, before the host replies')
    assert.equal(ui.placeholders().length, 0, 'no placeholder row for a reopen')
    assert.equal(host.calls[1].body.request, 'get', 'a reopen never asks for more')
    host.calls[1].reply({ ok: true, key: 'k1', prompts: A })
    await flush()

    // The close button on the panel does the same as the star.
    await act(async () => { ui.popover.root.findAllByProps({ className: 'dsep-onboard-close' })[0].props.onClick() })
    assert.equal(ui.open(), false)
    await ui.click()
    host.calls[2].reply({ ok: true, key: 'k1', prompts: A })
    await flush()
    c.state.draft = 'something else entirely'
    await ui.rerender()
    assert.equal(ui.open(), false, 'typing closes it')
  } finally { host.restore() }
})

test('NC-5 [bug] typing while "more" runs, then clearing: more prompts still arrive', async () => {
  const env = await boot()
  const host = heldFetch()
  try {
    const c = composer('nc5')
    const ui = await mountBoth(env, c)
    await ui.click()
    host.calls[0].reply({ ok: true, key: 'k1', prompts: A })
    await flush()
    await ui.clickMore()
    c.state.draft = 'x'
    await ui.rerender()
    assert.equal(ui.open(), false, 'typing closes the panel and drops the request')
    host.calls[1].reply({ ok: true, key: 'k1', prompts: [...A, ...B] })
    await flush()
    c.state.draft = ''
    await ui.rerender()
    await ui.click()
    host.calls[2].reply({ ok: true, key: 'k1', prompts: [...A, ...B] })
    await flush()
    assert.equal(ui.more().props.disabled, false, 'the More inspiration button is usable again')
    await ui.clickMore()
    assert.equal(host.calls[3].body.request, 'more')
    host.calls[3].reply({ ok: true, key: 'k1', prompts: [...A, ...B, 'C1', 'C2'] })
    await flush()
    assert.equal(ui.items().length, 6, 'the next row arrives')
  } finally { host.restore() }
})

test('NC-6 [bug] auto-inspiration: a reply landing after the user started typing does not open the panel over the draft', async () => {
  const env = await boot(fakeForm({ autoInspiration: true }))
  const host = heldFetch()
  try {
    const c = composer('nc6')
    const ui = await mountBoth(env, c)
    await flush()
    assert.equal(host.calls[0].body.request, 'get')
    c.state.draft = 'x'
    await ui.rerender()
    host.calls[0].reply({ ok: true, key: 'k1', prompts: A })
    await flush()
    await ui.rerender()
    assert.equal(ui.open(), false, 'stays closed: the user is typing (this left the panel stuck)')
    // Back to an empty composer, the star opens the kept prompts and the More inspiration button works.
    c.state.draft = ''
    await ui.rerender()
    await ui.click()
    host.calls[1].reply({ ok: true, key: 'k1', prompts: A })
    await flush()
    assert.deepEqual(ui.items().map((i) => i.children[0]), A)
    await ui.clickMore()
    assert.equal(host.calls[2].body.request, 'more')
  } finally { host.restore() }
})

test('a dismissed inspiration reply cannot replace the prompts from a subsequent request', async () => {
  const env = await boot()
  const old = Promise.withResolvers()
  const reopened = Promise.withResolvers()
  const next = { ok: true, key: 'new', prompts: B }
  const host = stubFetch([old.promise, next, reopened.promise])
  try {
    const ui = await mountBoth(env, composer('stale-inspiration'))
    await ui.click()
    await ui.click()
    await ui.click()
    await flush()
    assert.deepEqual(ui.items().map((item) => item.children[0]), B)

    old.resolve({ ok: true, key: 'old', prompts: A })
    await flush()
    await ui.click()
    await ui.click()
    assert.deepEqual(ui.items().map((item) => item.children[0]), B, 'reopening still shows the newer prompts')
  } finally {
    reopened.resolve(next)
    await flush()
    host.restore()
  }
})

test('a new agent turn retires in-flight automatic inspiration before it opens a panel', async () => {
  const env = await boot(fakeForm({ autoInspiration: true }))
  const old = Promise.withResolvers()
  const host = stubFetch([old.promise, { ok: true, key: 'new', prompts: B }])
  try {
    const c = composer('automatic-turn-changed')
    const ui = await mountBoth(env, c)
    assert.equal(host.calls.length, 1)
    c.state.session = { running: true, blank: false }
    await ui.rerender()
    old.resolve({ ok: true, key: 'old', prompts: A })
    await flush()
    assert.equal(ui.open(), false, 'the previous reply cannot open a panel during the new turn')
    assert.equal(host.calls[0].signal.aborted, true)

    c.state.session = { running: false, blank: false }
    await ui.rerender()
    await flush()
    assert.deepEqual(ui.items().map((item) => item.children[0]), B)
    assert.equal(host.calls.length, 2)
  } finally { host.restore() }
})

test('NC-7 auto-inspiration on: shown on their own for an empty composer, not after the user closed them', async () => {
  const env = await boot(fakeForm({ autoInspiration: true }))
  const host = stubFetch([{ ok: true, key: 'k1', prompts: A }, { ok: true, key: 'k1', prompts: A }])
  try {
    const c = composer('nc7')
    const ui = await mountBoth(env, c)
    await flush()
    assert.equal(host.calls.length, 1)
    assert.ok(ui.open(), 'opened without a click')
    await act(async () => { ui.popover.root.findAllByProps({ className: 'dsep-onboard-close' })[0].props.onClick() })
    c.state.session = { running: true, blank: false }
    await ui.rerender()
    c.state.session = { running: false, blank: false }
    await ui.rerender()
    await flush()
    assert.equal(ui.open(), false, 'the same reply does not reopen it')
  } finally { host.restore() }
})

test('NC-8 auto-inspiration off (default): nothing is fetched until the click', async () => {
  const env = await boot(fakeForm({}))
  const host = stubFetch([])
  try {
    await mountBoth(env, composer('nc8'))
    await flush()
    assert.equal(host.calls.length, 0)
  } finally { host.restore() }
})

test('NC-9 a failure shows its note and keeps earlier prompts', async () => {
  const env = await boot()
  const host = stubFetch([{ ok: true, key: 'k1', prompts: A }, { ok: false, code: 'TIMEOUT', message: 'host copy' }])
  try {
    const ui = await mountBoth(env, composer('nc9'))
    await ui.click()
    await flush()
    await ui.clickMore()
    await flush()
    assert.deepEqual(ui.items().map((i) => i.children[0]), A)
    // The echo translator has no copy for err_TIMEOUT, so refine.ts falls back to the host's message.
    assert.equal(ui.popover.root.findAllByProps({ role: 'alert' })[0].children[0], 'host copy')
  } finally { host.restore() }
})

test('NC-10 the panel is part of the composer flow: it takes layout space instead of floating over the messages', async () => {
  const fs = await import('node:fs')
  const css = fs.readFileSync(new URL('../src/client/styles.ts', import.meta.url), 'utf8')
  const rule = css.slice(css.indexOf("'.dsep-inspiration{"), css.indexOf("'.dsep-inspiration *{"))
  assert.match(rule, /position:relative/, 'in flow, so the composer grows and the transcript is pushed up')
  assert.doesNotMatch(rule, /position:absolute|position:fixed/, 'never floats over the messages')
  assert.doesNotMatch(rule, /box-shadow/, 'no floating shadow: it reads as part of the composer')
})

test('NC-11 [bug] a user request is never replaced by an automatic one that answers later', async () => {
  const env = await boot(fakeForm({ autoInspiration: true }))
  const host = heldFetch()
  try {
    const c = composer('nc11')
    const ui = await mountBoth(env, c)
    await flush()
    assert.equal(host.calls[0].body.request, 'get', 'the automatic request')
    // The user opens the panel and asks for more while the automatic request is still out.
    await ui.click()
    host.calls[1].reply({ ok: true, key: 'k1', prompts: A })
    await flush()
    await ui.clickMore()
    host.calls[2].reply({ ok: true, key: 'k1', prompts: [...A, ...B] })
    await flush()
    assert.deepEqual(ui.items().map((i) => i.children[0]), [...A, ...B])
    // The automatic request answers last, with the shorter list.
    host.calls[0].reply({ ok: true, key: 'k1', prompts: A })
    await flush()
    assert.deepEqual(ui.items().map((i) => i.children[0]), [...A, ...B], 'the user\'s prompts stay')
  } finally { host.restore() }
})

test('NC-12 [bug] after a new reply, the click shows only the new prompts: the previous round never flashes', async () => {
  const env = await boot(fakeForm({}))
  const host = heldFetch()
  try {
    const c = composer('nc12')
    const ui = await mountBoth(env, c)
    await ui.click()
    host.calls[0].reply({ ok: true, key: 'k1', prompts: A })
    await flush()
    await ui.click()
    // The user sends; the agent replies.
    c.state.session = { running: true, blank: false }
    await ui.rerender()
    c.state.session = { running: false, blank: false }
    await ui.rerender()
    await ui.click()
    assert.deepEqual(ui.items(), [], 'the previous round is not shown while the new one is on its way')
    assert.equal(ui.placeholders().length, 2, 'placeholders instead')
    host.calls[1].reply({ ok: true, key: 'k2', prompts: B })
    await flush()
    assert.deepEqual(ui.items().map((i) => i.children[0]), B)
  } finally { host.restore() }
})

test('NC-13 back from another session: kept prompts wait for the host before they show', async () => {
  const env = await boot(fakeForm({}))
  const host = heldFetch()
  try {
    const c = composer('nc13')
    const first = await mountBoth(env, c)
    await first.click()
    host.calls[0].reply({ ok: true, key: 'k1', prompts: A })
    await flush()
    await first.click()
    await act(async () => { first.button.unmount(); first.popover.unmount() })
    // The conversation may have moved on while another session showed.
    const ui = await mountBoth(env, c)
    await ui.click()
    assert.deepEqual(ui.items(), [], 'not shown before the host confirms them')
    host.calls[1].reply({ ok: true, key: 'k2', prompts: B })
    await flush()
    assert.deepEqual(ui.items().map((i) => i.children[0]), B)
  } finally { host.restore() }
})
