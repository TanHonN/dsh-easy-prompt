// The success bubble shows once per refine, even across session navigation.
// System level: the BUILT client bundle (lib/client.js) booted through module.apply(ctx),
// components taken from the slot registrations, react-test-renderer, a stubbed global
// fetch and a manual clock behind window.setTimeout.
//
// Techniques:
//  - State transition: idle -> busy -> done(shown) -> {hidden by 8 s timer | navigated away}
//    -> back on A: still not shown; done -> busy -> done (new refine) shows once more.
//  - Decision table: navigation kind (remount, re-render with another sessionId, keyed
//    fresh instance) x return time relative to the 8 s auto-hide.
//  - EP: bubble kind (done suppressed on return / error shown again on return); first
//    observer (bar mounted before vs after the success); session (A vs B).
//  - BVA: return at 7999 ms vs 8000 ms; auto-hide at 7999 vs 8000 ms; error return at 11999 ms.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import React from 'react'
import TestRenderer from 'react-test-renderer'
import { mountRoute, post } from './support/rounds-harness.mjs'

const require = createRequire(import.meta.url)
globalThis.IS_REACT_ACT_ENVIRONMENT = true

/** Requirement timings (ms). */
const DONE_HIDE_MS = 8000
const ERROR_HIDE_MS = 12000
/** Comfortably longer than the "short" exit animation; its exact length is not specified. */
const EXIT_SETTLE_MS = 1000

const A = 'session-a'
const B = 'session-b'
const ORIGINAL = '把那个接口加上限流'
const REWRITTEN = '为登录接口增加按 IP 的限流，每分钟 60 次。'
const RETRIED = '为 /api/login 增加按 IP 的限流，每分钟 60 次。'
const t = (key) => key

/** Manual clock: window.setTimeout timers only fire when advanced. */
function manualClock() {
  let now = 0
  let seq = 0
  const timers = new Map()
  return {
    setTimeout: (fn, ms) => { seq += 1; timers.set(seq, { fn, at: now + (ms ?? 0) }); return seq },
    clearTimeout: (id) => { timers.delete(id) },
    advance(ms) {
      const target = now + ms
      for (;;) {
        const due = [...timers.entries()].filter(([, x]) => x.at <= target).sort((a, b) => a[1].at - b[1].at)[0]
        if (due === undefined) break
        timers.delete(due[0])
        now = due[1].at
        due[1].fn()
      }
      now = target
    },
  }
}

function observable(initial) {
  let snapshot = initial
  const listeners = new Set()
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    set(next) { snapshot = next; for (const listener of listeners) listener() },
    listenerCount: () => listeners.size,
  }
}

/** Boot a fresh copy of the built bundle (fresh module-level store) and return its slot components. */
async function bootClient({ navigation = false, settings, native = false, uiSession, storage } = {}) {
  let captured = null
  const clock = manualClock()
  const keyDown = new Set()
  globalThis.window = {
    __ModuleLoader__: { load: (m) => { captured = m } }, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
    addEventListener(type, listener) { if (type === 'keydown') keyDown.add(listener) },
    removeEventListener(type, listener) { if (type === 'keydown') keyDown.delete(listener) },
    ...(storage === undefined ? {} : { localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) } }),
  }
  const press = (code, target, shiftKey, repeat) => {
    const event = { code, target, ctrlKey: true, shiftKey, repeat, preventDefault() { event.defaultPrevented = true } }
    for (const listener of [...keyDown]) listener(event)
    return event.defaultPrevented === true
  }
  await import('../lib/client.js?cachebust=' + String(Date.now()) + Math.random())
  assert.ok(captured !== null, 'bundle must call window.__ModuleLoader__.load')
  const module = captured.factory((id) => {
    if (id === 'react') return React
    if (id === 'react-dom') return { ...require('react-dom'), createPortal: (element) => element }
    if (id === 'react/jsx-runtime') return require('react/jsx-runtime')
    if (id === 'react-dom/client') return require('react-dom/client')
    throw new Error('unexpected external: ' + id)
  })
  const registered = []
  const current = observable({ key: undefined })
  const panelInfo = observable({ activePanelId: null })
  const locales = {}
  const services = uiSession === undefined ? {} : { uiSession: { ...uiSession } }
  if (navigation) {
    services.uiSession ??= {}
    services.uiSession.adapter = { current }
    services.layout = { panelInfo }
  }
  const nativePending = observable(new Map())
  if (native) {
    services.uiSession ??= {}
    services.uiSession.pendingInteractions = nativePending
  }
  const config = settings === undefined ? undefined : observable({ status: 'ready', writable: true, value: settings })
  if (config !== undefined) {
    services.configForms = { get: () => ({ ...config, async set(field, value) {
      const snapshot = config.getSnapshot()
      config.set({ ...snapshot, value: { ...snapshot.value, [field]: value } })
      return true
    } }) }
  }
  const disposers = []
  const ctx = {
    slots: {
      inject(_seat, fn) { const it = fn(); if (it !== undefined && typeof it.next === 'function') it.next(); return () => {} },
      register(options, component) { registered.push({ options, component }); return () => {} },
    },
    locale: { register(ns, dict) { locales[ns] = dict; return () => {} }, bind() { return (key) => key } },
    effect(fn) { const cleanup = fn(); if (typeof cleanup === 'function') disposers.push(cleanup) },
    get(name) { return services[name] },
    inject(names, apply) { if (names.every((name) => name in services)) apply(ctx) },
  }
  await TestRenderer.act(async () => { module.apply(ctx) })
  const buttonEntry = registered.find((r) => r.options.id === 'dsh-easy-prompt-button')
  const draftList = registered.find((r) => r.options.id === 'dsh-easy-prompt-drafts').component
  const bar = registered.find((r) => r.options.id === 'dsh-easy-prompt-bar').component
  const sidebar = registered.find((r) => r.options.name === 'sidebar.session.row.trailing').component
  const questionPanel = registered.find((r) => r.options.id === 'dsh-easy-prompt-follow-up')?.component
  return { button: buttonEntry.component, buttonInject: buttonEntry.options.inject, draftList, services,
    bar, sidebar, clock, current, panelInfo, config, questionPanel, nativePending, press, locales,
    dispose: () => disposers.splice(0).reverse().forEach((dispose) => dispose()) }
}

/** Install a fetch stub answering from `replies` in order ('hold' parks the reply in `held`). */
function stubFetch(replies) {
  const paths = []
  const sent = []
  const held = []
  const signals = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    paths.push(url)
    sent.push(JSON.parse(init.body))
    signals.push(init.signal)
    const next = replies.shift()
    if (next === undefined) throw new Error('unexpected extra request')
    if (next === 'hold') return new Promise((resolve) => { held.push(resolve) })
    return next()
  }
  return { paths, sent, held, signals, restore: () => { globalThis.fetch = original } }
}

const meta = { mode: 'standard', model: 'p/m', ratio: 1.4, ratioLabel: '1.4x', elapsedMs: 2100, anchors: { total: 0, kept: 0, reinjected: 0 }, note: '', contextUsed: 'none' }
const okReply = (text = REWRITTEN, elapsedMs = 2100, reasoning) => () => ({ json: async () => ({ ok: true, text, meta: { ...meta, elapsedMs, reasoning } }) })
const failReply = () => ({ json: async () => ({ ok: false, code: 'UPSTREAM_X', message: 'gateway exploded' }) })

async function act(fn) { await TestRenderer.act(async () => { await fn() }) }
const flush = () => act(async () => { for (let i = 0; i < 5; i += 1) await new Promise((r) => setImmediate(r)) })
const advance = (env, ms) => act(() => { env.clock.advance(ms) })

/**
 * The host as the plugin sees it: per-session drafts that outlive the components, one
 * composer button and one status bar overlay mounted for the active session.
 */
function host(env, {
  running = false, publishDraft = true, clearOnSubmit = false, inputService = true,
  serializeAttachments = async (ids) => ids.map((id) => ({ id })),
} = {}) {
  const drafts = new Map()
  const draftOf = (sid) => (drafts.has(sid) ? drafts.get(sid) : ORIGINAL)
  const shells = new Map()
  const writes = []
  const submissions = []
  const phases = new Map()
  const attachments = new Map()
  const shellFor = (sid) => {
    if (!shells.has(sid)) {
      const updates = observable(0)
      const shell = { disposed: false, revision: 0, published: null, updates, occurrences: [] }
      shell.input = { state: { getSnapshot: () => ({
        draft: draftOf(sid), draftRev: shell.revision, phase: phases.get(sid) ?? 'plain',
        attachmentIds: attachments.get(sid) ?? [], occurrences: shell.occurrences,
      }) } }
      shell.actions = {
        captureInsertion: () => ({ draftRev: shell.revision }),
        setDraft: (text) => {
          writes.push({ sid, text, disposed: shell.disposed, shell })
          if (shell.disposed) return
          if (!publishDraft) shell.published = { draft: draftOf(sid), draftRev: shell.revision }
          drafts.set(sid, text)
          shell.revision += 1
          if (publishDraft) updates.set(shell.revision)
        },
        submit: () => {
          if (shell.disposed) return
          submissions.push({ sid, text: draftOf(sid), attachmentIds: [...(attachments.get(sid) ?? [])], running })
          if (clearOnSubmit) shell.actions.setDraft('')
        },
      }
      shells.set(sid, shell)
    }
    return shells.get(sid)
  }
  if (inputService) {
    env.services.sessions = { scope: (sid) => shellFor(sid).input }
    env.services.conversation = { input: { for: (scope) => scope } }
  }
  const buttonProps = (sid) => ({
    ...env.buttonInject(sid),
    sessionId: sid,
    useInput: (sel) => {
      const shell = shellFor(sid)
      React.useSyncExternalStore(shell.updates.subscribe, shell.updates.getSnapshot)
      return sel({ ...{ draft: draftOf(sid), draftRev: shell.revision }, ...shell.published,
        phase: phases.get(sid) ?? 'plain', attachmentIds: attachments.get(sid), occurrences: shell.occurrences })
    },
    useSession: (sel) => sel({ running, blank: false }),
    serializeAttachments,
    inputActions: shellFor(sid).actions,
    t,
  })
  const h = { drafts, draftOf, button: null, bar: null, sid: null, barKey: 0, writes, submissions, shellFor, phases, attachments }
  h.mountDraftList = async (sid) => {
    const shell = shellFor(sid)
    // DSH may keep the same revision for a no-op document write.
    shell.input.setDraft = (text) => { if (draftOf(sid) !== text) shell.actions.setDraft(text) }
    shell.input.focus = () => {}
    let list
    await act(() => { list = TestRenderer.create(React.createElement(env.draftList, {
      ...buttonProps(sid), sessionInput: shell.input,
    })) })
    return list
  }
  h.dispose = (sid) => { shellFor(sid).disposed = true; shells.delete(sid) }
  h.edit = (sid, text) => {
    drafts.set(sid, text)
    const shell = shellFor(sid)
    shell.revision += 1
    shell.published = null
  }

  const anchor = { isConnected: true }
  const card = {
    contains: (node) => node === editor,
    querySelector: (s) => s === ':scope > [data-composer-overlay]' ? anchor : null,
  }
  const editor = { closest: (selector) => selector === '[data-composer-input="true"]' ? editor : selector === '[data-composer-card]' ? card : null }
  const pluginButton = { closest: () => null }
  const root = { closest: (selector) => selector === '[data-composer-card]' ? card : null, contains: (node) => node === pluginButton }
  h.pluginButton = pluginButton
  h.press = async (code, target = editor, shiftKey = false, repeat = false) => {
    let handled
    await act(() => { handled = env.press(code, target, shiftKey, repeat) })
    await flush()
    return handled
  }
  h.mountButton = async (sid) => {
    await act(() => { h.button = TestRenderer.create(React.createElement(env.button, buttonProps(sid)), {
      createNodeMock: (element) => element.props.className === 'dsep-root' ? root : null,
    }) })
  }
  h.rerenderButton = async (sid) => { await act(() => { h.button.update(React.createElement(env.button, buttonProps(sid))) }) }
  h.mountBar = async (sid) => { h.sid = sid; await act(() => { h.bar = TestRenderer.create(React.createElement(env.bar, { sessionId: sid, t })) }) }
  h.unmountAll = async () => {
    await act(() => { if (h.bar !== null) h.bar.unmount(); if (h.button !== null) h.button.unmount() })
    h.bar = null
    h.button = null
  }
  /** Open a session: a freshly mounted composer button and status bar. */
  h.open = async (sid) => { await h.mountButton(sid); await h.mountBar(sid) }

  // --- the three ways a host can take the overlay to another session and back
  h.navigate = {
    /** Leaving unmounts the overlay; returning mounts brand-new components. */
    remount: { leave: async () => { await h.unmountAll() }, back: async (sid) => { await h.open(sid) } },
    /** The same instances are re-rendered with another session id, then with A again. */
    rerender: {
      leave: async () => {
        await act(() => {
          h.bar.update(React.createElement(env.bar, { sessionId: B, t }))
          h.button.update(React.createElement(env.button, buttonProps(B)))
        })
      },
      back: async (sid) => {
        await act(() => {
          h.bar.update(React.createElement(env.bar, { sessionId: sid, t }))
          h.button.update(React.createElement(env.button, buttonProps(sid)))
        })
      },
    },
    /** Same root, but a new React key: a fresh StatusBar instance for A replaces the old one. */
    keyed: {
      leave: async () => {
        h.barKey += 1
        await act(() => { h.bar.update(React.createElement(env.bar, { key: 'k' + String(h.barKey), sessionId: B, t })) })
      },
      back: async (sid) => {
        h.barKey += 1
        await act(() => { h.bar.update(React.createElement(env.bar, { key: 'k' + String(h.barKey), sessionId: sid, t })) })
      },
    },
  }

  h.click = async (side = 'dsep-btn') => { await act(() => h.button.root.findByProps({ className: side }).props.onClick()); await flush() }
  h.capsule = (cls) => h.button.root.findAll((n) => n.props.className === cls && typeof n.type === 'string')
  h.giveFeedback = async (value) => {
    const [dialog] = h.capsule('dsep-feedback')
    await act(() => dialog.findByType('textarea').props.onChange({ target: { value } }))
    await act(() => dialog.findByProps({ 'data-primary': 'true' }).props.onClick())
    await flush()
  }
  h.bubbles = () => (h.bar === null ? [] : h.bar.root.findAll((n) => n.props.className === 'dsep-bar'))
  h.active = (kind) => h.bubbles().filter((b) => b.props['data-kind'] === kind && b.props['data-state'] !== 'leaving')
  h.retryInBubble = () => (h.bar === null ? [] : h.bar.root.findAll((n) => n.props.className === 'dsep-bar-retry' && typeof n.type === 'string'))
  return h
}

/** Assert no success bubble is visible now, nor later as time passes (no late re-appearance). */
async function assertNoDoneBubbleStays(env, h, label) {
  assert.equal(h.active('done').length, 0, label + ': no active success bubble')
  await advance(env, EXIT_SETTLE_MS)
  assert.equal(h.bubbles().filter((b) => b.props['data-kind'] === 'done').length, 0, label + ': nothing left sliding out')
  await advance(env, DONE_HIDE_MS * 3)
  assert.equal(h.bubbles().filter((b) => b.props['data-kind'] === 'done').length, 0, label + ': still nothing later')
}

/** Refine in A with the overlay mounted; the success bubble is shown once. */
async function refineInA(env, h) {
  await h.open(A)
  await h.click()
  assert.equal(h.draftOf(A), REWRITTEN)
  assert.equal(h.active('done').length, 1, 'the first mount observing the success shows it')
  assert.equal(h.active('done')[0].props['data-state'], 'entering')
}

// ================================================================ unchanged behaviour

for (const [finish, code] of [
  ['error', 'UPSTREAM'], ['aborted', 'ABORTED'], ['max-tokens', 'INCOMPLETE_OUTPUT'], [undefined, 'INCOMPLETE_OUTPUT'],
  ['lookup-overrun', 'TOOL_CALL'],
]) for (const detached of [false, true]) {
  test(`the ${detached ? 'detached' : 'mounted'} plane keeps the original after model ${finish ?? 'EOF'}`, async () => {
    const env = await bootClient({ navigation: true })
    const h = host(env)
    const modelStarted = Promise.withResolvers()
    const end = Promise.withResolvers()
    const response = Promise.withResolvers()
    let requests = 0
    const overrunsLookup = finish === 'lookup-overrun'
    const { route } = mountRoute({ raw: { sessionLookupRounds: overrunsLookup ? 1 : 0 }, services: { llm: { async *stream() {
      requests += 1
      if (overrunsLookup) {
        if (requests > 1) yield { type: 'text-delta', text: 'I still need to check the release window.' }
        if (requests === 2) { modelStarted.resolve(); await end.promise }
        yield { type: 'block-end', index: 1, block: {
          type: 'tool-call', name: 'search_session', id: `lookup-${requests}`, arguments: '{"query":"release"}',
        } }
        yield { type: 'finish', reason: { kind: 'tool-calls' } }
        return
      }
      yield { type: 'text-delta', text: 'Update the release plan and then' }
      modelStarted.resolve()
      await end.promise
      if (finish !== undefined) yield { type: 'finish', reason: { kind: finish, failure: { message: 'offline fixture' } } }
    } } } })
    const originalFetch = globalThis.fetch
    globalThis.fetch = async (url, init) => {
      const reply = await post(route, url.split('/').at(-1), JSON.parse(init.body), { signal: init.signal })
      response.resolve(reply.json)
      return { json: async () => reply.json }
    }
    try {
      await act(() => env.current.set({ key: A }))
      await h.open(A)
      await h.click('dsep-send')
      await modelStarted.promise
      if (detached) {
        await act(() => env.current.set({ key: B }))
        await h.navigate.rerender.leave()
      }
      await act(async () => { end.resolve(); await response.promise })
      await flush()
      assert.equal(h.draftOf(A), ORIGINAL)
      assert.deepEqual(h.writes, [])
      assert.deepEqual(h.submissions, [])
      const result = await response.promise
      assert.equal(result.ok, false)
      assert.equal(result.code, code)
      assert.equal(result.text, undefined)
      assert.equal(requests, overrunsLookup ? 3 : 1)
    } finally {
      end.resolve()
      await h.unmountAll()
      globalThis.fetch = originalFetch
      env.dispose()
    }
  })
}

for (const cancelFirst of [false, true]) test(cancelFirst
  ? 'cancelling the desktop improvement leaves the Web improvement in the same Host session running'
  : 'two client bundles improve the same Host session concurrently and fill only their own composer', async () => {
  const first = Promise.withResolvers()
  const second = Promise.withResolvers()
  const entered = []
  const llm = { stream(options) {
    const reply = [first, second][entered.length]
    entered.push(options.signal)
    assert.ok(reply, 'one model request per client')
    return (async function* () {
      yield { type: 'text-delta', index: 0, text: await reply.promise }
      yield { type: 'finish', reason: { kind: 'stop' } }
    })()
  } }
  const { route } = mountRoute({ raw: { sessionLookupRounds: 0 }, services: { llm } })
  const left = await bootClient()
  const right = await bootClient()
  const desktop = host(left)
  const web = host(right)
  const originalFetch = globalThis.fetch
  const requests = []
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body)
    requests.push(body)
    const reply = await post(route, url.split('/').at(-1), body, { signal: init.signal })
    return { json: async () => reply.json }
  }
  const desktopDraft = '整理发布计划'
  const webDraft = '更新提交指南'
  const desktopResult = '拟定发布计划并列出验收条件。'
  const webResult = '更新提交指南，说明如何提交与复核。'
  try {
    desktop.edit(A, desktopDraft)
    web.edit(A, webDraft)
    await desktop.open(A)
    await web.open(A)
    await desktop.click()
    await web.click()
    assert.deepEqual(requests.map(({ sessionId, text }) => [sessionId, text]), [[A, desktopDraft], [A, webDraft]])
    for (const { clientId } of requests) assert.match(clientId, /^[a-f0-9]{32}$/)
    assert.notEqual(requests[0].clientId, requests[1].clientId)
    assert.deepEqual(entered.map((signal) => signal.aborted), [false, false])
    if (cancelFirst) {
      await desktop.click()
      assert.deepEqual(entered.map((signal) => signal.aborted), [true, false])
    }
    await act(() => second.resolve(webResult))
    await flush()
    assert.equal(web.draftOf(A), webResult)
    assert.equal(desktop.draftOf(A), desktopDraft)
    await act(() => first.resolve(desktopResult))
    await flush()
    assert.equal(desktop.draftOf(A), cancelFirst ? desktopDraft : desktopResult)
    assert.equal(web.draftOf(A), webResult)
    assert.deepEqual([desktop.writes.length, web.writes.length], [cancelFirst ? 0 : 1, 1])
    assert.deepEqual([desktop.submissions, web.submissions], [[], []])
  } finally {
    first.resolve(desktopResult)
    second.resolve(webResult)
    await desktop.unmountAll()
    await web.unmountAll()
    globalThis.fetch = originalFetch
    left.dispose()
    right.dispose()
  }
})

test('SN-01 [BVA 8 s / State done->leaving->gone] the success bubble is shown until 7999 ms, slides out at 8000 ms, then is gone', async () => {
  const env = await bootClient()
  const net = stubFetch([okReply()])
  try {
    const h = host(env)
    await refineInA(env, h)
    await advance(env, DONE_HIDE_MS - 1)
    assert.equal(h.active('done').length, 1, 'still shown at 7999 ms')
    await advance(env, 1)
    const after = h.bubbles()
    assert.equal(after.length, 1, 'kept mounted for its exit animation at 8000 ms')
    assert.equal(after[0].props['data-state'], 'leaving')
    await advance(env, EXIT_SETTLE_MS)
    assert.equal(h.bar.toJSON(), null, 'gone after the exit animation')
    await h.rerenderButton(A)
    await h.click()
    assert.equal(h.capsule('dsep-feedback').length, 1, 'the auto-hide does not forget the applied result')
    assert.equal(net.sent.length, 1)
  } finally { net.restore() }
})

test('the same overlay shows a new success even if it matches the auto-hidden result and elapsed time', async () => {
  const env = await bootClient()
  const net = stubFetch([okReply(), okReply()])
  try {
    const h = host(env)
    await refineInA(env, h)
    await advance(env, DONE_HIDE_MS)
    await advance(env, EXIT_SETTLE_MS)
    assert.equal(h.active('done').length, 0)

    h.edit(A, ORIGINAL)
    await h.rerenderButton(A)
    await h.click()
    assert.equal(net.sent.length, 2)
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.equal(h.active('done').length, 1, 'this request gets its own visible success')
    await advance(env, DONE_HIDE_MS - 1)
    assert.equal(h.active('done').length, 1)
    await advance(env, 1)
    assert.equal(h.active('done').length, 0, 'this success also auto-hides')
  } finally { net.restore() }
})

test('SN-02 [EP first observer] a success that finished while no overlay was mounted is shown by the first overlay mount, once', async () => {
  const env = await bootClient()
  const net = stubFetch([okReply()])
  try {
    const h = host(env)
    await h.mountButton(A)
    await h.click()
    assert.equal(h.draftOf(A), REWRITTEN)
    await h.mountBar(A)
    assert.equal(h.active('done').length, 1, 'the first mount that observes the success shows it')
    await h.navigate.remount.leave()
    await h.navigate.remount.back(A)
    await assertNoDoneBubbleStays(env, h, 'second mount')
  } finally { net.restore() }
})

// ================================================================ decision table: navigation x return time

/**
 * stayMs: time spent on A after the success before leaving; awayMs: time spent away.
 * Return time = stayMs + awayMs relative to the success.
 */
const RETURN_TIMES = [
  { name: 'returns immediately (0 ms)', stayMs: 0, awayMs: 0 },
  { name: 'returns at 3000 ms, before the auto-hide', stayMs: 1000, awayMs: 2000 },
  { name: 'returns at 7999 ms, just before the auto-hide', stayMs: 0, awayMs: DONE_HIDE_MS - 1 },
  { name: 'leaves at 7999 ms while shown, returns at once', stayMs: DONE_HIDE_MS - 1, awayMs: 0 },
  { name: 'returns at 8000 ms, away during the auto-hide boundary', stayMs: 0, awayMs: DONE_HIDE_MS },
  { name: 'leaves after the auto-hide (8000 ms + exit), returns at once', stayMs: DONE_HIDE_MS + EXIT_SETTLE_MS, awayMs: 0 },
  { name: 'returns much later (60 s)', stayMs: 2000, awayMs: 58000 },
]

for (const kind of ['remount', 'rerender', 'keyed']) {
  for (const when of RETURN_TIMES) {
    test(`SN-DT [${kind}] ${when.name}: the same refine's success bubble is not shown again`, async () => {
      const env = await bootClient()
      const net = stubFetch([okReply()])
      try {
        const h = host(env)
        await refineInA(env, h)
        await advance(env, when.stayMs)
        await h.navigate[kind].leave()
        await advance(env, when.awayMs)
        await h.navigate[kind].back(A)
        await assertNoDoneBubbleStays(env, h, kind + ' / ' + when.name)
        assert.equal(net.sent.length, 1, 'navigation sends nothing')
      } finally { net.restore() }
    })
  }
}

test('SN-03 [State] going away and back repeatedly never brings the success bubble back', async () => {
  const env = await bootClient()
  const net = stubFetch([okReply()])
  try {
    const h = host(env)
    await refineInA(env, h)
    for (const kind of ['rerender', 'keyed', 'remount', 'rerender', 'remount']) {
      await h.navigate[kind].leave()
      await advance(env, 500)
      await h.navigate[kind].back(A)
      assert.equal(h.active('done').length, 0, 'after ' + kind)
    }
    await assertNoDoneBubbleStays(env, h, 'after repeated navigation')
  } finally { net.restore() }
})

// ================================================================ applied text survives navigation

for (const kind of ['remount', 'rerender']) {
  test(`SN-04 [${kind}] the button still offers feedback on the unchanged result after navigation`, async () => {
    const env = await bootClient()
    const net = stubFetch([okReply()])
    try {
      const h = host(env)
      await refineInA(env, h)
      await h.navigate[kind].leave()
      await advance(env, 3000)
      await h.navigate[kind].back(A)
      if (kind === 'rerender') await h.rerenderButton(A)
      assert.equal(h.capsule('dsep-btn').length, 1)
      assert.equal(h.active('done').length, 0, 'but no success bubble')

      await h.click()
      assert.equal(h.capsule('dsep-feedback').length, 1)
      assert.equal(h.draftOf(A), REWRITTEN)
      assert.equal(net.sent.length, 1)
    } finally { net.restore() }
  })
}

// ================================================================ a NEW refine shows its bubble again, once

test('SN-05 a guided adjustment after navigating back shows its success bubble once', async () => {
  const env = await bootClient()
  const net = stubFetch([okReply(), okReply(RETRIED, 3300)])
  try {
    const h = host(env)
    await refineInA(env, h)
    await h.navigate.remount.leave()
    await advance(env, DONE_HIDE_MS + EXIT_SETTLE_MS)
    await h.navigate.remount.back(A)
    assert.equal(h.active('done').length, 0)

    await h.click()
    await h.giveFeedback('少一点说明')
    assert.equal(net.sent.length, 2)
    assert.equal(net.sent[1].text, REWRITTEN, 'the revision builds on the current result')
    assert.equal(net.sent[1].feedback, '少一点说明')
    assert.equal(h.draftOf(A), RETRIED)
    assert.equal(h.active('done').length, 1, 'the new refine shows its own success bubble')

    await h.navigate.remount.leave()
    await h.navigate.remount.back(A)
    await assertNoDoneBubbleStays(env, h, 'after the guided revision')
  } finally { net.restore() }
})

test('SN-06 a new click after editing, with the overlay kept from navigation, shows the success bubble once more', async () => {
  const env = await bootClient()
  const net = stubFetch([okReply(), okReply(REWRITTEN, 2100)])
  try {
    const h = host(env)
    await refineInA(env, h)
    await h.navigate.rerender.leave()
    await h.navigate.rerender.back(A)
    await h.rerenderButton(A)
    assert.equal(h.active('done').length, 0)

    h.edit(A, ORIGINAL)
    await h.rerenderButton(A)
    await h.click()
    assert.equal(net.sent.length, 2)
    // Same reply text and meta as the first refine: only the fact that it is a new refine differs.
    assert.equal(h.active('done').length, 1, 'a new refine in the same session shows its bubble')

    await h.navigate.rerender.leave()
    await h.navigate.rerender.back(A)
    await assertNoDoneBubbleStays(env, h, 'after the second refine')
  } finally { net.restore() }
})

test('SN-07 a guided adjustment that finishes while A is away fills the new composer on return, once', async () => {
  const env = await bootClient()
  const net = stubFetch([okReply(), 'hold'])
  try {
    const h = host(env)
    await refineInA(env, h)
    await advance(env, DONE_HIDE_MS + EXIT_SETTLE_MS)
    await h.rerenderButton(A)
    await h.click()
    await h.giveFeedback('换成三条步骤')
    const oldShell = h.shellFor(A)
    await h.navigate.remount.leave()
    h.dispose(A)
    await h.open(B)
    assert.equal(net.held.length, 1, 'the guided revision is in flight')
    await act(() => { net.held[0](okReply(RETRIED, 3300)()) })
    await flush()
    assert.equal(h.draftOf(A), REWRITTEN, 'the detached composer is untouched')
    assert.equal(h.draftOf(B), ORIGINAL, 'the active session is untouched')
    assert.equal(h.writes.length, 1, 'no write attempt was made while A was away')
    await h.unmountAll()
    await h.navigate.remount.back(A)
    assert.equal(h.draftOf(A), RETRIED)
    assert.equal(h.writes.length, 2, 'exactly one new write')
    assert.notEqual(h.writes[1].shell, oldShell, 'the write uses the recreated composer')
    assert.equal(h.active('done').length, 1, 'the first mount observing the new success shows it')
    await h.navigate.remount.leave()
    await h.navigate.remount.back(A)
    await assertNoDoneBubbleStays(env, h, 'second return')
  } finally { net.restore() }
})

for (const decision of ['apply', 'discard']) {
  test(`SN-07b a result conflicts with an edited draft on return and waits for ${decision}`, async () => {
    const env = await bootClient()
    const net = stubFetch(['hold'])
    const latest = 'A newer draft that must be kept'
    try {
      const h = host(env)
      await h.open(A)
      await h.click()
      assert.equal(net.held.length, 1)
      await h.unmountAll()
      h.dispose(A)
      h.edit(A, latest)
      await h.open(B)
      await act(() => { net.held[0](okReply()()) })
      assert.equal(h.writes.length, 0)
      assert.equal(h.capsule('dsep-apply').length, 0, 'B does not see the action')
      await h.unmountAll()
      await h.open(A)
      assert.equal(h.draftOf(A), latest)
      assert.equal(h.writes.length, 0)
      assert.equal(h.active('done').length, 0, 'result ready is not a successful fill')
      assert.equal(h.active('pending').length, 1, 'the result is visibly marked as pending')
      const apply = h.capsule('dsep-apply')[0]
      assert.ok(apply, 'A offers an explicit Apply action')
      if (decision === 'apply') {
        await act(() => apply.props.onClick())
        assert.equal(h.draftOf(A), REWRITTEN)
        assert.equal(h.writes.length, 1)
        assert.equal(h.writes[0].sid, A)
      } else {
        await act(() => h.capsule('dsep-revert')[0].props.onClick())
        assert.equal(h.draftOf(A), latest)
        assert.equal(h.writes.length, 0)
      }
      assert.equal(net.sent.length, 1, 'applying or discarding makes no new request')
      assert.equal(h.capsule('dsep-apply').length, 0)
      await h.unmountAll()
    } finally { net.restore() }
  })
}

test('SN-07c a same-shell edit back to the old text still requires explicit Apply', async () => {
  const env = await bootClient()
  const net = stubFetch(['hold'])
  try {
    const h = host(env)
    await h.open(A)
    await h.click()
    h.edit(A, 'new text')
    h.edit(A, ORIGINAL)
    await h.rerenderButton(A)
    await act(() => { net.held[0](okReply()()) })
    assert.equal(h.draftOf(A), ORIGINAL)
    assert.equal(h.writes.length, 0)
    assert.equal(h.capsule('dsep-apply').length, 1)
    await h.unmountAll()
  } finally { net.restore() }
})

test('SN-07d a completed request waits until a temporarily frozen draft can be changed', async () => {
  const env = await bootClient()
  const net = stubFetch(['hold'])
  try {
    const h = host(env)
    await h.open(A)
    await h.click()
    h.phases.set(A, 'submitting')
    await h.rerenderButton(A)
    await act(() => { net.held[0](okReply()()) })
    assert.equal(h.writes.length, 0)
    h.phases.set(A, 'plain')
    await h.rerenderButton(A)
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.equal(h.writes.length, 1)
    await h.unmountAll()
  } finally { net.restore() }
})

test('native input locks disable new refinement but leave an in-flight refinement cancellable', async () => {
  const env = await bootClient()
  const net = stubFetch(['hold'])
  const h = host(env)
  try {
    await h.open(A)
    for (const phase of ['adjudicating', 'submitting', 'sending']) {
      h.phases.set(A, phase)
      await h.rerenderButton(A)
      assert.equal(h.capsule('dsep-btn')[0].props.disabled, true, phase)
      assert.equal(await h.press('KeyP'), false, phase)
      assert.equal(net.sent.length, 0)
    }
    h.phases.set(A, 'plain')
    await h.rerenderButton(A)
    await h.click()
    h.phases.set(A, 'sending')
    await h.rerenderButton(A)
    assert.equal(h.capsule('dsep-btn')[0].props.disabled, false, 'the same button can still cancel')
    assert.equal(await h.press('KeyP'), true)
    assert.equal(net.signals[0].aborted, true)
    assert.equal(net.sent.length, 1)
    assert.equal(h.writes.length, 0)
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('a new refine reads the native lock even before the toolbar rerenders', async () => {
  const env = await bootClient()
  const net = stubFetch([okReply()])
  const h = host(env)
  try {
    await h.open(A)
    assert.equal(h.capsule('dsep-btn')[0].props.disabled, false)
    h.phases.set(A, 'sending')
    await h.click()
    assert.equal(net.sent.length, 0)
    assert.equal(h.writes.length, 0)

    h.phases.set(A, 'plain')
    await h.rerenderButton(A)
    await h.click()
    assert.equal(net.sent.length, 1)
    assert.equal(h.draftOf(A), REWRITTEN)
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('a temporary native lock holds a result when the composer still renders an unlocked phase', async () => {
  const env = await bootClient()
  const net = stubFetch(['hold'])
  const h = host(env)
  try {
    const { state } = h.shellFor(A).input
    const getSnapshot = state.getSnapshot
    let nativePhase = 'plain'
    state.getSnapshot = () => ({ ...getSnapshot(), phase: nativePhase })
    await h.open(A)
    await h.click()
    nativePhase = 'sending'
    await act(() => net.held[0](okReply()()))
    await flush()
    assert.equal(h.draftOf(A), ORIGINAL)
    assert.equal(h.writes.length, 0)

    h.phases.set(A, 'sending')
    await h.rerenderButton(A)
    nativePhase = 'plain'
    h.phases.set(A, 'plain')
    await h.rerenderButton(A)
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.equal(h.writes.length, 1)
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('explicit Apply of a pending result cannot write into an input whose live lock just changed', async () => {
  const env = await bootClient()
  const net = stubFetch(['hold'])
  const h = host(env)
  const edit = 'A newer draft'
  try {
    await h.open(A)
    await h.click()
    h.edit(A, edit)
    await h.rerenderButton(A)
    await act(() => net.held[0](okReply()()))
    await flush()
    const apply = () => h.capsule('dsep-apply')[0]
    assert.equal(apply().props.disabled, false)
    h.phases.set(A, 'sending')
    await act(() => apply().props.onClick())
    assert.equal(h.draftOf(A), edit)
    assert.equal(h.writes.length, 0)

    h.phases.set(A, 'plain')
    await h.rerenderButton(A)
    await act(() => apply().props.onClick())
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.equal(h.writes.length, 1)
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('the refine request does not start if the native input locks during attachment preparation', async () => {
  const env = await bootClient()
  const net = stubFetch([okReply()])
  const prepared = Promise.withResolvers()
  const h = host(env, { serializeAttachments: () => prepared.promise })
  try {
    h.attachments.set(A, ['image-a'])
    await h.open(A)
    await h.click()
    assert.equal(net.sent.length, 0)
    h.phases.set(A, 'sending')
    await act(() => prepared.resolve([{ id: 'image-a' }]))
    await flush()
    assert.equal(net.sent.length, 0)
    assert.equal(h.draftOf(A), ORIGINAL)
    assert.deepEqual(h.active('error')[0].findByProps({ className: 'dsep-bar-text' }).children, ['err_INPUT_LOCKED'])

    h.phases.set(A, 'plain')
    await h.rerenderButton(A)
    await act(() => h.retryInBubble()[0].props.onClick({ stopPropagation() {} }))
    await flush()
    assert.equal(net.sent.length, 1)
    assert.equal(h.draftOf(A), REWRITTEN)
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('SN-07e changing attachments without a text revision also requires explicit Apply', async () => {
  const env = await bootClient()
  const net = stubFetch(['hold'])
  try {
    const h = host(env)
    h.attachments.set(A, ['old-image'])
    await h.open(A)
    await h.click()
    h.attachments.set(A, ['new-image'])
    await h.rerenderButton(A)
    await act(() => { net.held[0](okReply()()) })
    assert.equal(h.draftOf(A), ORIGINAL)
    assert.equal(h.writes.length, 0)
    assert.equal(h.capsule('dsep-apply').length, 1)
    await h.unmountAll()
  } finally { net.restore() }
})

// ================================================================ error bubbles keep their behaviour

for (const kind of ['remount', 'rerender']) {
  test(`SN-08 [EP error / BVA 11999 ms, ${kind}] an error bubble is shown again when coming back within 12 s, with its Retry button`, async () => {
    const env = await bootClient()
    const net = stubFetch([failReply])
    try {
      const h = host(env)
      await h.open(A)
      await h.click()
      assert.equal(h.active('error').length, 1)
      await h.navigate[kind].leave()
      await advance(env, ERROR_HIDE_MS - 1)
      await h.navigate[kind].back(A)
      assert.equal(h.active('error').length, 1, 'the error is shown again')
      assert.equal(h.retryInBubble().length, 1, 'with its Retry button')
      assert.equal(h.draftOf(A), ORIGINAL, 'the draft is untouched')
    } finally { net.restore() }
  })
}

test('SN-09 [BVA 12000 ms] an error bubble left mounted auto-clears at 12000 ms and is not shown on return', async () => {
  const env = await bootClient()
  const net = stubFetch([failReply])
  try {
    const h = host(env)
    await h.open(A)
    await h.click()
    await advance(env, ERROR_HIDE_MS - 1)
    assert.equal(h.active('error').length, 1, 'still shown at 11999 ms')
    await advance(env, 1)
    assert.equal(h.active('error').length, 0, 'auto-cleared at 12000 ms')
    await advance(env, EXIT_SETTLE_MS)
    await h.navigate.remount.leave()
    await h.navigate.remount.back(A)
    assert.equal(h.bar.toJSON(), null)
  } finally { net.restore() }
})

test('SN-10 [State error->busy->done] a failed refine retried from the bubble shows success once; navigation does not repeat it', async () => {
  const env = await bootClient()
  const net = stubFetch([failReply, okReply()])
  try {
    const h = host(env)
    await h.open(A)
    await h.click()
    await act(() => { h.retryInBubble()[0].props.onClick({ preventDefault() {}, stopPropagation() {} }) })
    await flush()
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.equal(h.active('done').length, 1)
    await h.navigate.remount.leave()
    await h.navigate.remount.back(A)
    await assertNoDoneBubbleStays(env, h, 'after a retried failure')
  } finally { net.restore() }
})

// ================================================================ sessions are independent

test('sidebar activity stays on the source row through navigation and ends before a pending result is applied', async () => {
  const env = await bootClient()
  const net = stubFetch(['hold'])
  const h = host(env)
  let rows
  const row = (sid) => React.createElement(env.sidebar, { sessionId: sid })
  const view = (first) => React.createElement('aside', {}, row(first), row(B))
  try {
    await act(() => { rows = TestRenderer.create(view(A)) })
    const activity = () => rows.toJSON().children ?? []
    assert.deepEqual(activity(), [], 'idle rows add no icon or placeholder')

    await h.open(A)
    await h.click()
    assert.equal(activity().length, 1)
    const [icon] = activity()
    assert.equal(icon.props['data-activity'], 'running')
    const glyph = icon.children[0]
    const composerGlyph = h.button.root.findByProps({ className: 'dsep-icon' })
    assert.equal(glyph.props.viewBox, '0 0 16 16')
    assert.equal(Object.hasOwn(glyph.props, 'data-prompt-set'), false)
    assert.equal(Object.hasOwn(glyph.props, 'data-mode'), false, 'the sidebar glyph is independent of the mode')
    assert.equal(composerGlyph.props['data-mode'], 'standard')
    assert.equal(Object.hasOwn(composerGlyph.props, 'data-prompt-set'), false)
    assert.equal(glyph.props.className, 'dsep-sidebar-icon dsep-sidebar-running')
    const glyphClasses = glyph.children.map((part) => part.props.className)
    for (const part of ['dsep-sidebar-run-line-1', 'dsep-sidebar-run-line-2', 'dsep-sidebar-run-line-3',
      'dsep-sidebar-run-arrow-shaft', 'dsep-sidebar-run-arrow-head']) assert.ok(glyphClasses.includes(part), part)
    assert.equal(icon.props.role, 'img')
    assert.equal(icon.props['aria-label'], 'sidebarRefineRunning')
    assert.equal(icon.props.title, icon.props['aria-label'])
    assert.equal(icon.props.tabIndex, undefined, 'the icon is not a new keyboard stop')

    // Reusing a row instance for another id must drop its old subscription. Restoring the
    // source row during the same run must recover the indicator from the shared store.
    await h.navigate.remount.leave()
    await h.open(B)
    assert.deepEqual(activity(), [icon], 'switching composers keeps the original row running')
    await act(() => { rows.update(view(undefined)) })
    assert.deepEqual(activity(), [], 'a row without the source id does not show the activity')
    await act(() => { rows.update(view(A)) })
    assert.deepEqual(activity(), [icon], 'the source row reads the ongoing activity on mount')

    h.edit(A, 'Changed draft')
    await act(() => net.held[0](okReply()()))
    assert.deepEqual(activity(), [], 'a result ready in the background is no longer running')
    assert.deepEqual(h.writes, [], 'nothing was applied while the other composer was open')

    await h.navigate.remount.leave()
    await h.open(A)
    assert.equal(h.active('pending').length, 1, 'the result is still waiting to be applied')
    assert.deepEqual(activity(), [], 'Apply/Discard belongs to the composer, not the sidebar')
    await act(() => h.capsule('dsep-apply')[0].props.onClick())
    assert.deepEqual(activity(), [])
  } finally {
    net.restore()
    await h.unmountAll()
    if (rows !== undefined) await act(() => { rows.unmount() })
  }
})

test('a background success leaves its green document-and-check mark on its own row until visible', async () => {
  const env = await bootClient({ navigation: true })
  const net = stubFetch(['hold'])
  const h = host(env)
  let rows
  const view = (source) => React.createElement('aside', {}, source && React.createElement(env.sidebar, { sessionId: A }),
    React.createElement(env.sidebar, { sessionId: B }))
  try {
    await act(() => { env.current.set({ key: A }); rows = TestRenderer.create(view(true)) })
    await h.open(A)
    await h.click()
    const running = rows.toJSON().children[0]
    h.edit(A, 'Changed draft')
    await h.navigate.remount.leave()
    await act(() => { env.current.set({ key: B }); rows.update(view(false)) })
    await h.open(B)
    await act(() => net.held[0](okReply()()))
    assert.equal(rows.toJSON().children, null, 'the destination row is not marked')
    assert.deepEqual(h.writes, [], 'the background result does not write into either composer')

    await act(() => rows.update(view(true)))
    const [unread] = rows.toJSON().children
    assert.equal(unread.props['data-activity'], 'unread')
    assert.equal(unread.props['aria-label'], 'sidebarRefineUnread')
    assert.equal(unread.props.title, 'sidebarRefineUnread')
    assert.equal(unread.props.role, 'img')
    assert.equal(unread.props.tabIndex, undefined, 'the icon is not a new keyboard stop')
    const glyph = unread.children[0]
    assert.equal(glyph.props.className, 'dsep-sidebar-icon dsep-sidebar-unread')
    assert.ok(glyph.children.some((part) => part.props.className === 'dsep-sidebar-mark-check'), 'the completion check sits below the down arrow')
    await act(() => rows.update(view(false)))
    await act(() => rows.update(view(true)))
    assert.deepEqual(rows.toJSON().children, [unread], 'a hidden and remounted row still shows unread')

    await h.navigate.remount.leave()
    await act(() => env.current.set({ key: A }))
    assert.equal(rows.toJSON().children, null, 'opening the conversation clears the icon before its composer mounts')
    await h.open(A)
    assert.equal(h.draftOf(A), 'Changed draft')
    assert.equal(h.active('pending').length, 1, 'clearing unread does not consume the result')
    await act(() => h.capsule('dsep-apply')[0].props.onClick())
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.equal(rows.toJSON().children, null)
  } finally {
    net.restore()
    await h.unmountAll()
    if (rows !== undefined) await act(() => rows.unmount())
    env.dispose()
  }
})

test('the selected conversation is not marked read while another main panel covers it', async () => {
  const env = await bootClient({ navigation: true })
  const net = stubFetch(['hold'])
  const h = host(env)
  let row
  try {
    await act(() => {
      env.current.set({ key: A })
      row = TestRenderer.create(React.createElement(env.sidebar, { sessionId: A }))
    })
    await h.open(A)
    await h.click()
    await act(() => env.panelInfo.set({ activePanelId: 'settings' }))
    await h.navigate.remount.leave()
    await act(() => net.held[0](okReply()()))
    assert.equal(row.toJSON().props['data-activity'], 'unread')
    await act(() => { env.current.set({ key: B }); env.current.set({ key: A }) })
    assert.equal(row.toJSON().props['data-activity'], 'unread', 'selection behind settings does not clear unread')
    await act(() => env.panelInfo.set({ activePanelId: null }))
    assert.equal(row.toJSON(), null, 'returning to the conversation clears unread without changing session id')
    assert.equal(env.current.listenerCount(), 1)
    assert.equal(env.panelInfo.listenerCount(), 1)
    env.dispose()
    assert.equal(env.current.listenerCount(), 0)
    assert.equal(env.panelInfo.listenerCount(), 0)
  } finally {
    net.restore()
    await h.unmountAll()
    if (row !== undefined) await act(() => row.unmount())
    env.dispose()
  }
})

test('foreground success, background failure and a late reply after cancel use distinct sidebar states', async () => {
  const env = await bootClient({ navigation: true })
  const net = stubFetch([okReply(), 'hold', 'hold'])
  const h = host(env)
  let row
  try {
    await act(() => {
      env.current.set({ key: A })
      row = TestRenderer.create(React.createElement(env.sidebar, { sessionId: A }))
    })
    await h.open(A)
    await h.click()
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.equal(row.toJSON(), null, 'success while visible does not flash unread')

    h.edit(A, 'Second draft')
    await h.rerenderButton(A)
    await h.click()
    assert.equal(row.toJSON().props['data-activity'], 'running')
    await act(() => env.current.set({ key: B }))
    await act(() => net.held[0](failReply()))
    assert.equal(row.toJSON().props['data-activity'], 'error', 'a background failure gets its own error mark, not the unread-success mark')

    await act(() => env.current.set({ key: A }))
    await h.click()
    assert.equal(row.toJSON().props['data-activity'], 'running')
    await h.click() // cancel the in-flight refine
    assert.equal(net.signals[2].aborted, true)
    await act(() => env.current.set({ key: B }))
    await act(() => net.held[1](okReply()()))
    assert.equal(row.toJSON().props['data-activity'], 'error', 'cancellation stays in the error state; a late success cannot replace it with unread')
  } finally {
    net.restore()
    await h.unmountAll()
    if (row !== undefined) await act(() => row.unmount())
    env.dispose()
  }
})

async function saveSidebarPreference(env, showSidebarRefineStatus) {
  await act(() => {
    const snapshot = env.config.getSnapshot()
    env.config.set({ ...snapshot, value: { ...snapshot.value, showSidebarRefineStatus } })
  })
}

test('a saved sidebar preference hides and restores running and native waiting status without cancelling the rewrite', async () => {
  const env = await bootClient({ settings: {}, native: true })
  const net = stubFetch(['hold'])
  const h = host(env)
  let rows
  const question = { kind: 'question', questions: [{ id: 'dsh-easy-prompt-native-q1' }] }
  try {
    await act(() => {
      rows = TestRenderer.create(React.createElement('aside', {},
        React.createElement(env.sidebar, { sessionId: A }), React.createElement(env.sidebar, { sessionId: B })))
    })
    await h.open(A)
    await h.click()
    const indicators = () => rows.toJSON().children ?? []
    const activity = () => indicators()[0]?.props['data-activity'] ?? null
    assert.equal(activity(), 'running', 'the missing setting means on')
    const runningGlyph = indicators()[0].children[0]
    assert.equal(indicators()[0].props['aria-label'], 'sidebarRefineRunning')
    await saveSidebarPreference(env, false)
    assert.equal(activity(), null)
    assert.ok(h.button.root.findByProps({ className: 'dsep-btn' }), 'the composer action stays mounted')
    assert.equal(net.signals[0].aborted, false)
    await saveSidebarPreference(env, true)
    assert.equal(activity(), 'running')

    await act(() => env.nativePending.set(new Map([[A, { kind: 'question', questions: [{ id: 'unrelated-q1' }] }], [B, question]])))
    assert.equal(activity(), 'running', 'another plugin’s card does not change this rewrite’s status')
    assert.equal(indicators().length, 1, 'a native card in a different session does not mark that row')
    await act(() => env.nativePending.set(new Map([[A, question]])))
    assert.equal(activity(), 'waiting')
    assert.equal(indicators()[0].props['aria-label'], 'sidebarRefineWaiting')
    const waitingGlyph = indicators()[0].children[0]
    assert.equal(waitingGlyph.props.className, 'dsep-sidebar-icon dsep-sidebar-waiting')
    assert.ok(waitingGlyph.children.some((part) => part.props.className === 'dsep-sidebar-mark-question'), 'the question mark sits below the down arrow')
    assert.equal(waitingGlyph.children.find((part) => part.props.className === 'dsep-sidebar-static-arrow-shaft').props.d,
      runningGlyph.children.find((part) => part.props.className === 'dsep-sidebar-track' && part.props.d === 'M11.5 2V10.5').props.d,
      'waiting and running share the same arrow shaft geometry')
    assert.equal(h.draftOf(A), ORIGINAL, 'the draft stays unchanged while DSH waits')
    assert.deepEqual(h.writes, [])
    assert.deepEqual(h.submissions, [])
    await saveSidebarPreference(env, false)
    assert.equal(activity(), null)
    assert.equal(env.nativePending.getSnapshot().get(A), question, 'DSH still owns its pending card')
    assert.equal(net.signals[0].aborted, false)
    await saveSidebarPreference(env, true)
    assert.equal(activity(), 'waiting')
    await act(() => env.nativePending.set(new Map()))
    assert.equal(activity(), 'running', 'the original improve request still processes the native answers')
    await saveSidebarPreference(env, false)
    await act(() => net.held[0](okReply()()))
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.deepEqual(net.paths, ['/dsh-easy-prompt/api/improve'], 'native settlement uses the original request only')
    assert.equal(activity(), null)
  } finally {
    net.restore()
    await h.unmountAll()
    await act(() => { rows?.unmount() })
    env.dispose()
  }
})

test('a failed refine shows the matching static error mark below the sidebar down arrow', async () => {
  const env = await bootClient({ navigation: true })
  const net = stubFetch([failReply])
  const h = host(env)
  let row
  try {
    await act(() => {
      env.current.set({ key: A })
      row = TestRenderer.create(React.createElement(env.sidebar, { sessionId: A }))
    })
    await h.open(A)
    await h.click()
    const icon = row.toJSON()
    assert.equal(icon.props['data-activity'], 'error')
    assert.equal(icon.props['aria-label'], 'sidebarRefineError')
    assert.equal(icon.props.role, 'img')
    const glyph = icon.children[0]
    assert.equal(glyph.props.className, 'dsep-sidebar-icon dsep-sidebar-error')
    assert.ok(glyph.children.some((part) => part.props.className === 'dsep-sidebar-mark-error'), 'the cross sits below the down arrow')
    assert.ok(glyph.children.some((part) => part.props.className === 'dsep-sidebar-static-arrow-head'))
  } finally {
    net.restore()
    await h.unmountAll()
    if (row !== undefined) await act(() => row.unmount())
    env.dispose()
  }
})

test('the success bubble includes token usage when present, including zero, and omits it when absent', async () => {
  for (const [usage, expected] of [
    [{ input: 1200, cached: 3400, output: 560 }, '1200(3400) - 560'],
    [{ input: 0, cached: 0, output: 0 }, '0(0) - 0'],
    [{ input: 1, cached: 0, output: 1 }, '1(0) - 1'],
    [undefined, null],
  ]) {
    const env = await bootClient()
    const net = stubFetch([() => ({ json: async () => ({ ok: true, text: REWRITTEN, meta: { ...meta, ...(usage === undefined ? {} : { usage }) } }) })])
    const h = host(env)
    try {
      await h.open(A)
      await h.click()
      const [status] = h.active('done')
      assert.ok(status, JSON.stringify(usage))
      const text = status.findByProps({ className: 'dsep-bar-text' }).children.join('')
      if (expected === null) {
        assert.doesNotMatch(text, /tokens|\d+\(\d+\) - \d+/u)
      } else {
        assert.ok(text.includes(expected), JSON.stringify(usage) + ': ' + text)
        assert.ok(text.includes('tokens') && text.indexOf('tokens') < text.indexOf(expected), 'the report label precedes the figures')
      }
      for (const lang of ['en', 'zh']) assert.ok(env.locales['dsh-easy-prompt'][lang].tokens.trim())
    } finally { await h.unmountAll(); net.restore(); env.dispose() }
  }
})

test('re-enabling sidebar status does not replay old or hidden completions and preserves pending results', async () => {
  const env = await bootClient({ navigation: true, settings: {} })
  const net = stubFetch(['hold', 'hold', 'hold'])
  const h = host(env)
  let row
  try {
    await act(() => { env.current.set({ key: B }); row = TestRenderer.create(React.createElement(env.sidebar, { sessionId: A })) })
    const activity = () => row.toJSON()?.props['data-activity'] ?? null
    const finishWhileHidden = async (index) => {
      h.edit(A, 'New draft ' + index)
      await act(() => env.current.set({ key: A }))
      await h.open(A)
      await h.click()
      await h.unmountAll()
      await act(() => env.current.set({ key: B }))
      h.edit(A, 'Edited draft ' + index)
      await act(() => net.held[index](okReply()()))
    }

    await finishWhileHidden(0)
    assert.equal(activity(), 'unread')
    await saveSidebarPreference(env, false)
    assert.equal(activity(), null)
    await saveSidebarPreference(env, true)
    assert.equal(activity(), null, 'an old unread marker stays cleared')
    await h.open(A)
    assert.equal(h.active('pending').length, 1)
    await act(() => h.capsule('dsep-apply')[0].props.onClick())
    assert.equal(h.draftOf(A), REWRITTEN)
    await h.unmountAll()

    await saveSidebarPreference(env, false)
    await finishWhileHidden(1)
    assert.equal(activity(), null)
    await saveSidebarPreference(env, true)
    assert.equal(activity(), null, 'a result finished while disabled does not appear later')
    await h.open(A)
    assert.equal(h.active('pending').length, 1)
    await act(() => h.capsule('dsep-apply')[0].props.onClick())
    assert.equal(h.draftOf(A), REWRITTEN)
    await h.unmountAll()

    await finishWhileHidden(2)
    assert.equal(activity(), 'unread', 'new background completions mark unread again')
  } finally {
    net.restore()
    await h.unmountAll()
    await act(() => row?.unmount())
    env.dispose()
  }
})

test('reasoning fallback is shown with the pending result and after Apply, only in the original session', async () => {
  const env = await bootClient()
  const net = stubFetch(['hold'])
  try {
    const h = host(env)
    await h.open(A)
    await h.click()
    h.edit(A, 'Changed draft')
    await h.navigate.rerender.leave()
    await act(() => net.held[0](okReply(REWRITTEN, 2100, { requested: 'max', effective: 'xhigh', fallback: 'unsupported-override' })()))
    assert.equal(h.bar.toJSON(), null)
    await h.navigate.rerender.back(A)
    const text = () => h.bar.root.findByProps({ className: 'dsep-bar-text' }).children.join('')
    assert.equal(h.active('pending').length, 1)
    assert.match(text(), /effort_max → effort_xhigh \(effortUnsupported\)/)
    await act(() => h.capsule('dsep-apply')[0].props.onClick())
    assert.equal(h.active('done').length, 1)
    assert.match(text(), /effort_max → effort_xhigh \(effortUnsupported\)/)
    await h.navigate.rerender.leave()
    assert.equal(h.bar.toJSON(), null, 'no exit animation carrying the report into B')
    await h.unmountAll()
  } finally { net.restore() }
})

test('SN-11 [EP session] B shows its own success bubble after A\'s was shown; returning to A shows nothing', async () => {
  const env = await bootClient()
  const net = stubFetch([okReply(), okReply()])
  try {
    const h = host(env)
    await refineInA(env, h)
    await h.navigate.remount.leave()
    await h.open(B)
    await h.click()
    assert.equal(h.draftOf(B), REWRITTEN)
    assert.deepEqual(net.sent.map((s) => s.sessionId), [A, B])
    assert.equal(h.active('done').length, 1, 'B shows its own success bubble (same text as A)')

    await h.navigate.remount.leave()
    await h.open(A)
    await assertNoDoneBubbleStays(env, h, 'back on A')

    await h.navigate.remount.leave()
    await h.open(B)
    await assertNoDoneBubbleStays(env, h, 'back on B')
  } finally { net.restore() }
})

test('SN-12 [EP session, rerender] a B success that finished while A was shown appears when the overlay switches to B', async () => {
  const env = await bootClient()
  const net = stubFetch([okReply(), okReply()])
  try {
    const h = host(env)
    // B refines first through its own composer, with no overlay showing B.
    await h.mountButton(B)
    await h.click()
    await act(() => { h.button.unmount() })
    await refineInA(env, h)
    await h.navigate.rerender.leave() // overlay now shows B
    assert.equal(h.active('done').length, 1, 'B\'s success is shown on the first overlay render for B')
    await h.navigate.rerender.back(A)
    assert.equal(h.active('done').length, 0, 'A\'s already shown success stays hidden')
    await h.navigate.rerender.leave()
    assert.equal(h.active('done').length, 0, 'and B\'s is not repeated either')
  } finally { net.restore() }
})


// The plane uses the same mounted composer snapshot as native submit. These tests
// observe the handoff, including the text and attachments the host would send.
for (const running of [false, true]) {
  test(`plane hands off the enhanced draft once when the agent is ${running ? 'replying' : 'idle'}`, async () => {
    const env = await bootClient({ navigation: true })
    const net = stubFetch(['hold'])
    const h = host(env, { running, clearOnSubmit: !running })
    try {
      await act(() => env.current.set({ key: A }))
      h.attachments.set(A, ['image-2', 'document-1'])
      await h.open(A)
      const plane = () => h.capsule('dsep-send')[0]
      const group = () => h.capsule('dsep-root')[0]
      assert.equal(plane().props.disabled, false)
      assert.equal(plane().props.title, 'buttonSend')
      await h.click('dsep-send')
      assert.equal(group().props['data-busy'], 'true')
      assert.equal(group().props['data-send-busy'], 'true')
      assert.equal(plane().props.title, 'buttonSend')
      assert.equal(plane().props['aria-label'], 'buttonTitleBusy')
      assert.deepEqual(net.sent[0].attachments, [{ id: 'image-2' }, { id: 'document-1' }])
      assert.deepEqual(h.submissions, [])
      await act(() => net.held[0](okReply()()))
      assert.deepEqual(h.submissions, [{ sid: A, text: REWRITTEN, attachmentIds: ['image-2', 'document-1'], running }])
      assert.equal(group().props['data-busy'] === 'true', false)
      assert.equal(group().props['data-send-busy'], undefined)
      assert.equal(h.draftOf(A), running ? REWRITTEN : '', 'a host that has not accepted the send still has the improved draft')
      await h.rerenderButton(A)
      await h.unmountAll()
      await h.open(A)
      assert.equal(h.submissions.length, 1)
    } finally { await h.unmountAll(); net.restore(); env.dispose() }
  })
}

for (const start of ['dsep-btn', 'dsep-send']) {
  for (const cancel of ['dsep-btn', 'dsep-send']) {
    test(`${cancel} cancels a rewrite started through ${start}, even if the response arrives later`, async () => {
      const env = await bootClient()
      const net = stubFetch(['hold'])
      const h = host(env)
      try {
        await h.open(A)
        await h.click(start)
        assert.equal(h.capsule('dsep-root')[0].props['data-send-busy'], start === 'dsep-send' ? 'true' : undefined)
        for (const side of ['dsep-btn', 'dsep-send']) assert.equal(h.capsule(side)[0].props.disabled, false)
        await h.click(cancel)
        assert.equal(net.signals[0].aborted, true)
        await act(() => net.held[0](okReply()()))
        assert.equal(h.draftOf(A), ORIGINAL)
        assert.deepEqual(h.writes, [])
        assert.deepEqual(h.submissions, [])
        assert.equal(net.sent.length, 1)
      } finally { await h.unmountAll(); net.restore(); env.dispose() }
    })
  }
}

for (const outcome of ['resolves', 'rejects']) {
  test(`a cancelled rewrite leaves the next rewrite alone when attachment serialization ${outcome} late`, async () => {
    const env = await bootClient()
    const net = stubFetch(['hold'])
    const serializations = []
    const h = host(env, {
      serializeAttachments: (ids) => new Promise((resolve, reject) => {
        serializations.push({ ids: [...ids], resolve, reject })
      }),
    })
    const nextDraft = '为文件上传接口增加限流'
    const nextRewrite = '为文件上传接口加入按用户限流，每分钟最多上传 10 次。'
    const nextAttachments = [{ id: 'new-file' }, { id: 'new-image' }]
    try {
      h.attachments.set(A, ['old-image'])
      await h.open(A)
      await h.click()
      assert.deepEqual(serializations.map(({ ids }) => ids), [['old-image']])
      assert.deepEqual(net.sent, [], 'no request while the first attachment is being serialized')

      await h.click() // cancel while the host is still serializing the first attachment
      assert.equal(h.draftOf(A), ORIGINAL)
      assert.deepEqual(h.writes, [])
      assert.deepEqual(net.sent, [], 'cancelling before serialization finishes does not send a request')
      assert.equal(h.active('error')[0]?.findByProps({ className: 'dsep-bar-text' }).children.join(''), 'err_ABORTED')

      h.edit(A, nextDraft)
      h.attachments.set(A, ['new-file', 'new-image'])
      await h.rerenderButton(A)
      await h.click()
      assert.deepEqual(serializations.map(({ ids }) => ids), [['old-image'], ['new-file', 'new-image']])

      await act(() => {
        if (outcome === 'resolves') serializations[0].resolve([{ id: 'old-image' }])
        else serializations[0].reject(new Error('the cancelled attachment could not be serialized'))
      })
      assert.equal(h.draftOf(A), nextDraft)
      assert.deepEqual(h.writes, [])
      assert.deepEqual(net.sent, [], 'the cancelled serialization does not send on behalf of either rewrite')
      assert.equal(h.active('error').length, 0, 'the cancelled serialization does not show a new failure')
      assert.equal(h.active('done').length, 0, 'neither rewrite has produced a result yet')
      assert.equal(h.capsule('dsep-btn')[0].props['aria-label'], 'buttonTitleBusy', 'the second rewrite is still waiting')

      await act(() => serializations[1].resolve(nextAttachments))
      assert.equal(net.sent.length, 1)
      assert.equal(net.sent[0].sessionId, A)
      assert.equal(net.sent[0].text, nextDraft)
      assert.deepEqual(net.sent[0].attachments, nextAttachments)
      assert.deepEqual(h.writes, [], 'do not replace the draft before the reply')

      await act(() => net.held[0](okReply(nextRewrite)()))
      assert.equal(h.draftOf(A), nextRewrite)
      assert.deepEqual(h.writes.map(({ sid, text }) => ({ sid, text })), [{ sid: A, text: nextRewrite }])
      assert.equal(h.active('done').length, 1)
      assert.equal(h.active('error').length, 0)
      assert.equal(net.sent.length, 1)
      assert.deepEqual(h.submissions, [], 'a regular rewrite does not submit the draft')
    } finally { await h.unmountAll(); net.restore(); env.dispose() }
  })
}

test('a failed plane rewrite and its successful Retry never send either draft', async () => {
  const env = await bootClient()
  const net = stubFetch([failReply, okReply()])
  const h = host(env)
  try {
    await h.open(A)
    await h.click('dsep-send')
    assert.equal(h.draftOf(A), ORIGINAL)
    assert.deepEqual(h.submissions, [])
    await act(() => h.retryInBubble()[0].props.onClick({ stopPropagation() {} }))
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.deepEqual(h.submissions, [])
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

for (const conflict of ['edited and restored text', 'reordered attachments', 'frozen composer', 'remounted composer', 'opened another main panel']) {
  test(`a plane rewrite loses its send authorization after ${conflict}`, async () => {
    const env = await bootClient({ navigation: true })
    const net = stubFetch(['hold'])
    const h = host(env)
    try {
      await act(() => env.current.set({ key: A }))
      h.attachments.set(A, ['one', 'two'])
      await h.open(A)
      await h.click('dsep-send')
      switch (conflict) {
        case 'edited and restored text': h.edit(A, 'changed'); h.edit(A, ORIGINAL); break
        case 'reordered attachments': h.attachments.set(A, ['two', 'one']); break
        case 'frozen composer': h.phases.set(A, 'sending'); break
        case 'remounted composer': await h.unmountAll(); await h.open(A); break
        case 'opened another main panel': await act(() => { env.panelInfo.set({ activePanelId: 'settings' }); env.panelInfo.set({ activePanelId: null }) }); break
      }
      await h.rerenderButton(A)
      await act(() => net.held[0](okReply()()))
      const apply = h.capsule('dsep-apply')[0]
      if (apply !== undefined) {
        assert.equal(h.draftOf(A), ORIGINAL)
        await act(() => apply.props.onClick())
      }
      if (conflict === 'frozen composer') {
        assert.equal(h.draftOf(A), ORIGINAL)
        h.phases.delete(A)
        await h.rerenderButton(A)
      }
      assert.equal(h.draftOf(A), REWRITTEN)
      assert.deepEqual(h.submissions, [])
    } finally { await h.unmountAll(); net.restore(); env.dispose() }
  })
}

test('a plane send stays bound to A and submits there after navigation to B', async () => {
  const env = await bootClient({ navigation: true })
  const net = stubFetch(['hold'])
  const h = host(env)
  try {
    await act(() => env.current.set({ key: A }))
    await h.open(A)
    await h.click('dsep-send')
    await act(() => env.current.set({ key: B }))
    await h.navigate.rerender.leave()
    await act(() => net.held[0](okReply()()))
    await flush()

    assert.deepEqual(h.submissions, [{ sid: A, text: REWRITTEN, attachmentIds: [], running: false }])
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.equal(h.draftOf(B), ORIGINAL)

    await act(() => env.current.set({ key: A }))
    await h.navigate.rerender.back(A)
    assert.equal(h.draftOf(A), REWRITTEN, 'returning to A shows its sent prompt')
    assert.equal(h.active('pending').length, 0, 'the result is no longer waiting to be applied')
    assert.equal(h.submissions.length, 1, 'returning does not submit twice')
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('turning refine-and-send off while A is away revokes intent even if it is reenabled before completion', async () => {
  const env = await bootClient({ navigation: true, settings: {} })
  const net = stubFetch(['hold'])
  const h = host(env)
  try {
    await act(() => env.current.set({ key: A }))
    await h.open(A)
    await h.click('dsep-send')
    await act(() => env.current.set({ key: B }))
    await h.navigate.rerender.leave()
    const snapshot = env.config.getSnapshot()
    await act(() => env.config.set({ ...snapshot, value: { ...snapshot.value, refineAndSend: false } }))
    const disabled = env.config.getSnapshot()
    await act(() => env.config.set({ ...disabled, value: { ...disabled.value, refineAndSend: true } }))
    await act(() => net.held[0](okReply()()))
    await flush()

    assert.equal(h.draftOf(A), ORIGINAL)
    assert.deepEqual(h.submissions, [])
    await act(() => env.current.set({ key: A }))
    await h.navigate.rerender.back(A)
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.deepEqual(h.submissions, [])
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('editing A while away prevents detached send and leaves the rewrite for explicit apply', async () => {
  const env = await bootClient({ navigation: true })
  const net = stubFetch(['hold'])
  const h = host(env)
  try {
    await act(() => env.current.set({ key: A }))
    await h.open(A)
    await h.click('dsep-send')
    await act(() => env.current.set({ key: B }))
    await h.navigate.rerender.leave()
    h.edit(A, 'edited while hidden')
    await act(() => net.held[0](okReply()()))
    await flush()

    assert.equal(h.draftOf(A), 'edited while hidden')
    assert.deepEqual(h.submissions, [])

    await act(() => env.current.set({ key: A }))
    await h.navigate.rerender.back(A)
    assert.equal(h.capsule('dsep-apply').length, 1, 'the changed hidden draft requires explicit Apply')
    assert.deepEqual(h.submissions, [])
    await act(() => h.capsule('dsep-apply')[0].props.onClick())
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.deepEqual(h.submissions, [], 'explicit Apply does not inherit the send intent')
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('a plane send submits A with its attachments immediately after navigation to B', async () => {
  const env = await bootClient({ navigation: true })
  const net = stubFetch(['hold'])
  const h = host(env)
  try {
    await act(() => env.current.set({ key: A }))
    h.attachments.set(A, ['image-a'])
    await h.open(A)
    await h.click('dsep-send')
    await act(() => env.current.set({ key: B }))
    await h.navigate.rerender.leave()
    await act(() => net.held[0](okReply()()))
    await flush()

    assert.deepEqual(h.submissions, [{ sid: A, text: REWRITTEN, attachmentIds: ['image-a'], running: false }])
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.equal(h.draftOf(B), ORIGINAL)

    await act(() => env.current.set({ key: A }))
    await h.navigate.rerender.back(A)
    assert.equal(h.draftOf(A), REWRITTEN, 'returning to A shows its sent prompt')
    assert.equal(h.active('pending').length, 0, 'the result is no longer waiting to be applied')
    assert.equal(h.submissions.length, 1, 'returning does not submit twice')
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

for (const [label, attachmentIds] of [
  ['replaced', ['image-b', 'file-a']], ['reordered', ['file-a', 'image-a']], ['removed', []],
]) test(`a detached plane leaves the result pending when A attachments were ${label}`, async () => {
  const env = await bootClient({ navigation: true })
  const net = stubFetch(['hold'])
  const h = host(env)
  try {
    await act(() => env.current.set({ key: A }))
    h.attachments.set(A, ['image-a', 'file-a'])
    await h.open(A)
    await h.click('dsep-send')
    await act(() => env.current.set({ key: B }))
    await h.navigate.rerender.leave()
    h.attachments.set(A, attachmentIds)
    await act(() => net.held[0](okReply()()))
    await flush()

    assert.deepEqual(net.sent[0].attachments, [{ id: 'image-a' }, { id: 'file-a' }])
    assert.equal(h.draftOf(A), ORIGINAL)
    assert.deepEqual(h.submissions, [])
    await act(() => env.current.set({ key: A }))
    await h.navigate.rerender.back(A)
    assert.equal(h.capsule('dsep-apply').length, 1)
    await act(() => h.capsule('dsep-apply')[0].props.onClick())
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.deepEqual(h.submissions, [], 'explicit Apply cannot restore the revoked send')
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

for (const entry of ['star', 'plane', 'detached plane']) test(`${entry} cannot deliver into a different draft with identical native contents`, async () => {
  const storedKey = 'dsh-easy-prompt.drafts.v1:' + A
  const storage = new Map([[storedKey, JSON.stringify({ activeId: 'first', items: ['first', 'second'].map((id) => ({
    id, snapshot: { text: ORIGINAL, references: [] },
  })) })]])
  const env = await bootClient({ navigation: true, settings: { multiDraftsEnabled: true }, storage })
  const net = stubFetch(['hold'])
  const h = host(env)
  const list = await h.mountDraftList(A)
  try {
    await act(() => env.current.set({ key: A }))
    await h.open(A)
    await h.click(entry === 'star' ? 'dsep-btn' : 'dsep-send')
    assert.equal(net.sent.length, 1)
    const revision = h.shellFor(A).revision
    await act(() => list.root.find((node) => node.type === 'button' && node.props.title === ORIGINAL).props.onClick())
    assert.equal(JSON.parse(storage.get(storedKey)).activeId, 'second')
    assert.equal(h.shellFor(A).revision, revision)
    if (entry === 'detached plane') {
      await act(() => env.current.set({ key: B }))
      await h.navigate.rerender.leave()
    }
    await act(() => net.held[0](okReply()()))
    await flush()
    assert.equal(h.draftOf(A), ORIGINAL)
    assert.deepEqual(h.submissions, [])
    if (entry === 'detached plane') {
      await act(() => env.current.set({ key: A }))
      await h.navigate.rerender.back(A)
    }
    assert.equal(h.capsule('dsep-apply').length, 1)
    await act(() => h.capsule('dsep-apply')[0].props.onClick())
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.deepEqual(h.submissions, [])
  } finally { await act(() => list.unmount()); await h.unmountAll(); net.restore(); env.dispose() }
})

test('the detached plane checks attachments again after writing and before submitting', async () => {
  const env = await bootClient({ navigation: true })
  const net = stubFetch(['hold'])
  const h = host(env)
  try {
    await act(() => env.current.set({ key: A }))
    h.attachments.set(A, ['image-a'])
    await h.open(A)
    await h.click('dsep-send')
    await act(() => env.current.set({ key: B }))
    await h.navigate.rerender.leave()
    const actions = h.shellFor(A).actions
    const write = actions.setDraft
    actions.setDraft = (text) => { write(text); h.attachments.set(A, ['image-b']) }
    await act(() => net.held[0](okReply()()))
    await flush()
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.deepEqual(h.submissions, [])
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('the detached plane cannot submit a native @ reference added during write-back', async () => {
  const env = await bootClient({ navigation: true })
  const net = stubFetch(['hold'])
  const h = host(env)
  const result = 'Document @module in the release plan.'
  try {
    await act(() => env.current.set({ key: A }))
    await h.open(A)
    await h.click('dsep-send')
    await act(() => env.current.set({ key: B }))
    await h.navigate.rerender.leave()
    const { actions } = h.shellFor(A)
    const write = actions.setDraft
    actions.setDraft = (text) => {
      write(text)
      h.shellFor(A).occurrences = [{ source: 'file', ref: '/tmp/module', offset: 9, length: 7, label: 'module', clipboardText: '@module' }]
    }
    await act(() => net.held[0](okReply(result)()))
    await flush()
    assert.equal(h.draftOf(A), result)
    assert.deepEqual(h.submissions, [])
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('without a readable detached snapshot the plane leaves the result for the original session', async () => {
  const env = await bootClient({ navigation: true })
  const net = stubFetch(['hold'])
  const h = host(env, { inputService: false })
  try {
    await act(() => env.current.set({ key: A }))
    await h.open(A)
    await h.click('dsep-send')
    await act(() => env.current.set({ key: B }))
    await h.navigate.rerender.leave()
    await act(() => net.held[0](okReply()()))
    await flush()
    assert.equal(h.draftOf(A), ORIGINAL)
    assert.deepEqual(h.submissions, [])
    await act(() => env.current.set({ key: A }))
    await h.navigate.rerender.back(A)
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.deepEqual(h.submissions, [])
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

for (const changed of ['text', 'attachments']) test(`Retry checks live ${changed} before resending and works after restoring the original inputs`, async () => {
  const env = await bootClient()
  const net = stubFetch([failReply, okReply()])
  const h = host(env)
  try {
    h.attachments.set(A, ['image-a', 'file-a'])
    await h.open(A)
    await h.click()
    // Change the shell without rerendering, as when a sibling slot updates the same draft.
    if (changed === 'text') h.edit(A, 'another draft')
    else h.attachments.set(A, ['file-a', 'image-a'])
    const retry = () => act(() => h.retryInBubble()[0].props.onClick({ stopPropagation() {} }))
    await retry()
    await flush()
    assert.equal(net.sent.length, 1, 'the changed inputs must not start another request')
    assert.deepEqual(h.active('error')[0].findByProps({ className: 'dsep-bar-text' }).children, ['retryDraftChanged'])
    if (changed === 'text') h.edit(A, ORIGINAL)
    else h.attachments.set(A, ['image-a', 'file-a'])
    await h.rerenderButton(A)
    await retry()
    await flush()
    assert.deepEqual(net.sent[1], net.sent[0])
    assert.equal(h.draftOf(A), REWRITTEN)
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('Retry rechecks live inputs if attachment serialization has not completed', async () => {
  const env = await bootClient()
  const net = stubFetch([failReply])
  const delayed = Promise.withResolvers()
  let serializations = 0
  const h = host(env, { serializeAttachments: async (ids) => {
    if (++serializations === 2) await delayed.promise
    return ids.map((id) => ({ id }))
  } })
  try {
    h.attachments.set(A, ['image-a'])
    await h.open(A)
    await h.click()
    await act(() => h.retryInBubble()[0].props.onClick({ stopPropagation() {} }))
    assert.equal(serializations, 2)
    h.attachments.set(A, ['image-b'])
    await act(() => delayed.resolve())
    await flush()
    assert.equal(net.sent.length, 1)
    assert.deepEqual(h.active('error')[0].findByProps({ className: 'dsep-bar-text' }).children, ['retryDraftChanged'])
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('Retry leaves the failure available without resending while native input is locked', async () => {
  const env = await bootClient()
  const net = stubFetch([failReply, okReply()])
  const h = host(env)
  try {
    await h.open(A)
    await h.click()
    const retry = () => act(() => h.retryInBubble()[0].props.onClick({ stopPropagation() {} }))
    h.phases.set(A, 'submitting')
    await retry()
    await flush()
    assert.equal(net.sent.length, 1)
    assert.equal(h.retryInBubble().length, 1)

    h.phases.set(A, 'plain')
    await retry()
    await flush()
    assert.equal(net.sent.length, 2)
    assert.equal(h.draftOf(A), REWRITTEN)
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('confirming a previously opened feedback dialog rechecks the native lock', async () => {
  const env = await bootClient()
  const net = stubFetch([okReply(), okReply(RETRIED)])
  const h = host(env)
  try {
    await refineInA(env, h)
    await h.click()
    h.phases.set(A, 'sending')
    await h.giveFeedback('Shorten it')
    assert.equal(net.sent.length, 1)
    assert.equal(h.draftOf(A), REWRITTEN)
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('a disposed target session is not submitted when its detached result settles', async () => {
  const env = await bootClient({ navigation: true })
  const net = stubFetch(['hold'])
  const h = host(env)
  try {
    await act(() => env.current.set({ key: A }))
    await h.open(A)
    await h.click('dsep-send')
    await act(() => env.current.set({ key: B }))
    await h.navigate.rerender.leave()
    h.dispose(A)
    await act(() => net.held[0](okReply()()))
    await flush()
    assert.deepEqual(h.submissions, [], 'DSH ignores submit on the disposed Session shell')
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('unloading the client revokes a detached plane even while the original Session is alive', async () => {
  const env = await bootClient({ navigation: true })
  const net = stubFetch(['hold'])
  const h = host(env)
  try {
    await act(() => env.current.set({ key: A }))
    await h.open(A)
    await h.click('dsep-send')
    await act(() => env.current.set({ key: B }))
    await h.navigate.rerender.leave()
    await act(() => env.dispose())
    await h.unmountAll()
    assert.equal(h.shellFor(A).disposed, false, 'only the plugin was unloaded')

    await act(() => net.held[0](okReply()()))
    await flush()
    assert.deepEqual(h.submissions, [])
    assert.equal(h.draftOf(A), ORIGINAL)
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

for (const detached of [false, true]) {
  test(`unloading the client during ${detached ? 'detached' : 'mounted'} write-back revokes the plane before submit`, async () => {
    const env = await bootClient({ navigation: true })
    const net = stubFetch(['hold'])
    const h = host(env)
    try {
      await act(() => env.current.set({ key: A }))
      await h.open(A)
      await h.click('dsep-send')
      if (detached) {
        await act(() => env.current.set({ key: B }))
        await h.navigate.rerender.leave()
      }
      const { actions } = h.shellFor(A)
      const write = actions.setDraft
      actions.setDraft = (text) => { write(text); env.dispose() }
      await act(() => net.held[0](okReply()()))
      await flush()
      assert.equal(h.draftOf(A), REWRITTEN, 'the native write had already happened')
      assert.deepEqual(h.submissions, [], 'a completed write is not permission to send after unload')
    } finally { await h.unmountAll(); net.restore(); env.dispose() }
  })
}

test('the plane checks the written draft again before invoking native submit', async () => {
  const env = await bootClient()
  const net = stubFetch([okReply()])
  const h = host(env, { publishDraft: false })
  try {
    await h.open(A)
    await h.click('dsep-send')
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.deepEqual(h.submissions, [], 'native snapshot has not yet shown the write')
    h.edit(A, 'edited after the write')
    await h.rerenderButton(A)
    assert.deepEqual(h.submissions, [])
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('only observable native cards enable question requests; no host gets a plugin follow-up panel', async () => {
  const rows = [
    ['no uiSession', undefined, false],
    ['register-only uiSession', { registerPendingInteraction() { assert.fail('the plugin must not register a replacement panel') } }, false],
    ['incomplete observable', { pendingInteractions: { getSnapshot: () => new Map() } }, false],
    ['native uiSession', undefined, true],
  ]
  for (const [name, uiSession, native] of rows) {
    const env = await bootClient({ uiSession, native })
    const net = stubFetch([okReply()])
    const h = host(env)
    try {
      await h.open(A)
      await h.click()
      assert.equal(h.draftOf(A), REWRITTEN, name)
      assert.equal(env.questionPanel, undefined, name)
      assert.deepEqual(net.paths, ['/dsh-easy-prompt/api/improve'], name)
      const { clientId, ...body } = net.sent[0]
      assert.match(clientId, /^[a-f0-9]{32}$/u, name)
       assert.deepEqual(body, { sessionId: A, text: ORIGINAL, mode: 'standard', ...(native ? { nativeQuestions: true } : {}) }, name)
    } finally { await h.unmountAll(); net.restore(); env.dispose() }
  }
})

for (const outcome of ['star', 'plane', 'edited draft', 'recreated shell', 'unobserved card', 'cancel']) {
  test(`native question takeover (${outcome}) leaves sending with the checked composer`, async () => {
    const env = await bootClient({ navigation: true, native: true })
    const net = stubFetch(['hold'])
    const h = host(env)
    try {
      await act(() => env.current.set({ key: A }))
      await h.open(A)
      await h.click(outcome === 'star' ? 'dsep-btn' : 'dsep-send')
      assert.equal(net.sent[0].nativeQuestions, true)
      assert.equal(net.sent[0].sendAfterRefine, outcome === 'star' ? undefined : true)
      assert.equal(Object.hasOwn(net.sent[0], 'interactive'), false)
      assert.equal(env.questionPanel, undefined, 'no plugin panel is required for this card')
      if (outcome === 'unobserved card') await act(() => env.current.set({ key: B }))
      else await act(() => env.nativePending.set(new Map([[A, {
        kind: 'question', questions: [{ id: 'dsh-easy-prompt-native-q1' }],
      }]])))
      await h.unmountAll()
      if (outcome === 'edited draft') h.edit(A, 'Changed while the card was open')
      if (outcome === 'recreated shell') h.dispose(A)
      await act(() => env.nativePending.set(new Map()))
      await act(() => net.held[0]({ json: async () => outcome === 'cancel'
        ? { ok: false, code: 'ABORTED' }
        : { ok: true, text: REWRITTEN, meta: { ...meta, nativeQuestionShown: true } } }))
      assert.deepEqual(h.submissions, [], 'card settlement never sends through a detached composer')
      assert.equal(h.writes.length, 0)
      await act(() => env.current.set({ key: A }))
      await h.open(A)
      await flush()
      assert.equal(h.submissions.length, outcome === 'plane' || outcome === 'unobserved card' ? 1 : 0)
      if (outcome === 'edited draft') {
        assert.equal(h.draftOf(A), 'Changed while the card was open')
        assert.equal(h.capsule('dsep-apply').length, 1)
      } else assert.equal(h.draftOf(A), outcome === 'cancel' ? ORIGINAL : REWRITTEN)
      await h.unmountAll()
      await h.open(A)
      assert.equal(h.submissions.length, outcome === 'plane' || outcome === 'unobserved card' ? 1 : 0, 'no repeat send on remount')
      assert.deepEqual(net.paths, ['/dsh-easy-prompt/api/improve'], 'native answers never use the legacy plugin HTTP endpoints')
    } finally { await h.unmountAll(); net.restore(); env.dispose() }
  })
}

test('the plane requires an ordinary message and never submits a generated slash command', async () => {
  const env = await bootClient()
  const net = stubFetch([okReply('/clear')])
  const h = host(env)
  try {
    h.attachments.set(A, ['image'])
    for (const text of ['', '  ', '/clear', ' /bugfix with a body', 'Intro\n> quoted text']) {
      h.edit(A, text)
      if (h.button === null) await h.open(A)
      else await h.rerenderButton(A)
      assert.equal(h.capsule('dsep-send')[0].props.disabled, true, JSON.stringify(text))
    }
    h.edit(A, 'plain text with an inline reference')
    h.shellFor(A).occurrences = [{ type: 'reference' }]
    await h.rerenderButton(A)
    assert.equal(h.capsule('dsep-send')[0].props.disabled, true)
    h.shellFor(A).occurrences = []
    await h.rerenderButton(A)
    await h.click('dsep-send')
    assert.equal(h.draftOf(A), '/clear')
    assert.deepEqual(h.submissions, [])
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

const INLINE_QUOTE_TEXT = 'Compare > excerpt with the plan'
const INLINE_QUOTE = { offset: 'Compare '.length, length: '> excerpt'.length, text: 'excerpt' }

function exposeNativeQuotes(h, sid, readQuotes) {
  const { input, actions, occurrences } = h.shellFor(sid)
  input.insertQuote = actions.insertQuote = () => false
  Object.defineProperty(input, 'draftSnapshot', { get: () => {
    const quotes = readQuotes()
    return { text: h.draftOf(sid), references: occurrences, ...(quotes.length === 0 ? {} : { quotes }) }
  } })
}

test('the plane and shortcut reject an inline native quote but accept the same literal text', async () => {
  const env = await bootClient({ settings: { refineAndSendShortcut: 'Ctrl+J' } })
  const net = stubFetch([okReply()])
  const h = host(env)
  let quotes = [INLINE_QUOTE]
  exposeNativeQuotes(h, A, () => quotes)
  try {
    h.edit(A, INLINE_QUOTE_TEXT)
    await h.open(A)
    assert.equal(h.capsule('dsep-send')[0].props.disabled, true)
    assert.equal(h.capsule('dsep-btn')[0].props.disabled, false, 'ordinary refinement is unchanged')
    assert.equal(await h.press('KeyJ'), false)
    assert.deepEqual(net.sent, [])
    assert.deepEqual(h.submissions, [])

    quotes = []
    h.edit(A, INLINE_QUOTE_TEXT)
    await h.rerenderButton(A)
    assert.equal(h.capsule('dsep-send')[0].props.disabled, false)
    await h.click('dsep-send')
    assert.equal(net.sent[0].text, INLINE_QUOTE_TEXT)
    assert.equal(h.submissions.length, 1)
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('the plane rechecks native quote metadata on click and does not treat an unreadable quote-capable shell as plain', async () => {
  const env = await bootClient()
  const net = stubFetch([okReply()])
  const h = host(env)
  let quotes = []
  let readable = true
  exposeNativeQuotes(h, A, () => {
    if (!readable) throw new Error('semantic input not available')
    return quotes
  })
  try {
    h.edit(A, INLINE_QUOTE_TEXT)
    await h.open(A)
    assert.equal(h.capsule('dsep-send')[0].props.disabled, false)
    quotes = [INLINE_QUOTE] // A sibling updated the native document; the cached button is still enabled.
    await h.click('dsep-send')
    assert.equal(net.sent.length, 0)
    assert.deepEqual(h.submissions, [])

    readable = false
    await h.rerenderButton(A)
    assert.equal(h.capsule('dsep-send')[0].props.disabled, true)
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

for (const detached of [false, true]) test(`the ${detached ? 'detached' : 'mounted'} plane rechecks for native quotes after write-back`, async () => {
  const env = await bootClient({ navigation: true })
  const net = stubFetch(['hold'])
  const h = host(env)
  let quotes = []
  exposeNativeQuotes(h, A, () => quotes)
  try {
    await act(() => env.current.set({ key: A }))
    await h.open(A)
    await h.click('dsep-send')
    if (detached) {
      await act(() => env.current.set({ key: B }))
      await h.navigate.rerender.leave()
    }
    const actions = h.shellFor(A).actions
    const write = actions.setDraft
    actions.setDraft = (text) => { quotes = [INLINE_QUOTE]; write(text) }
    await act(() => net.held[0](okReply(INLINE_QUOTE_TEXT)()))
    await flush()
    assert.equal(h.draftOf(A), INLINE_QUOTE_TEXT)
    assert.deepEqual(h.submissions, [])
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})


test('a saved switch hides the plane and disables its shortcut, then restores the existing binding', async () => {
  const env = await bootClient({ settings: { refineAndSend: false, refineShortcut: 'Ctrl+K', refineAndSendShortcut: 'Ctrl+J' } })
  const h = host(env, { running: true })
  const net = stubFetch(['hold', okReply()])
  try {
    h.edit(A, '')
    await h.open(A)
    assert.equal(h.capsule('dsep-send').length, 0)
    assert.equal(h.capsule('dsep-btn')[0].props.disabled, false)
    assert.equal(h.capsule('dsep-root')[0].props['data-split'], undefined)
    h.edit(A, ORIGINAL)
    await h.rerenderButton(A)
    assert.equal(await h.press('KeyJ'), false)
    assert.deepEqual(net.sent, [])
    assert.equal(await h.press('KeyK'), true, 'the saved ordinary binding still starts a rewrite')
    assert.equal(h.capsule('dsep-root')[0].props['data-send-busy'], undefined)
    assert.equal(await h.press('KeyK'), true, 'the same binding cancels a busy rewrite')
    assert.equal(net.signals[0].aborted, true)

    const snapshot = env.config.getSnapshot()
    await act(() => env.config.set({ ...snapshot, value: { ...snapshot.value, refineAndSend: true } }))
    assert.equal(h.capsule('dsep-send')[0].props.disabled, false)
    assert.equal(h.capsule('dsep-root')[0].props['data-split'], 'true')
    assert.equal(await h.press('KeyJ', { closest: () => null }), false, 'keys outside this composer do not send')
    assert.equal(await h.press('KeyJ'), true)
    assert.deepEqual(h.submissions, [{ sid: A, text: REWRITTEN, attachmentIds: [], running: true }])
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('the send shortcut follows the plane rules for empty drafts and cancellation', async () => {
  const env = await bootClient({ settings: { refineAndSendShortcut: 'Ctrl+J' } })
  const h = host(env)
  const net = stubFetch(['hold'])
  try {
    h.edit(A, '')
    await h.open(A)
    assert.equal(h.capsule('dsep-send')[0].props.disabled, true)
    assert.equal(await h.press('KeyJ'), false)
    assert.deepEqual(net.sent, [])
    h.edit(A, ORIGINAL)
    await h.rerenderButton(A)
    assert.equal(await h.press('KeyJ'), true)
    assert.equal(h.capsule('dsep-root')[0].props['data-send-busy'], 'true')
    assert.equal(await h.press('KeyJ'), true)
    assert.equal(net.signals[0].aborted, true)
    assert.deepEqual(h.submissions, [])
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('turning off improve and send during a rewrite lets it fill the draft without submitting', async () => {
  const env = await bootClient({ settings: {} })
  const h = host(env)
  const net = stubFetch(['hold'])
  try {
    await h.open(A)
    await h.click('dsep-send')
    const snapshot = env.config.getSnapshot()
    await act(() => env.config.set({ ...snapshot, value: { refineAndSend: false } }))
    assert.equal(h.capsule('dsep-send').length, 0)
    assert.equal(net.signals[0].aborted, false)
    await act(() => net.held[0](okReply()()))
    await flush()
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.deepEqual(h.submissions, [])
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})


test('default Ctrl+P fills the draft and Ctrl+Shift+P hands it to DSH once', async () => {
  const env = await bootClient({ settings: {} })
  const h = host(env)
  const net = stubFetch([okReply(), okReply()])
  try {
    await h.open(A)
    assert.equal(await h.press('KeyP'), true)
    assert.equal(h.draftOf(A), REWRITTEN)
    assert.deepEqual(h.submissions, [])

    h.edit(A, ORIGINAL)
    await h.rerenderButton(A)
    assert.equal(await h.press('KeyP', undefined, true), true)
    assert.deepEqual(h.submissions, [{ sid: A, text: REWRITTEN, attachmentIds: [], running: false }])
    assert.equal(net.sent.length, 2)
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('the Improve shortcut opens the same feedback panel and retired shortcuts stay inactive', async () => {
  const env = await bootClient({ settings: { revertShortcut: 'Ctrl+U', retryShortcut: 'Ctrl+J', iterateShortcut: 'Ctrl+I' } })
  const h = host(env)
  const net = stubFetch([okReply(), okReply(RETRIED)])
  try {
    await h.open(A)
    for (const code of ['KeyU', 'KeyJ', 'KeyI']) assert.equal(await h.press(code), false, 'inactive before any result')
    await h.click()
    assert.equal(h.draftOf(A), REWRITTEN)
    for (const code of ['KeyU', 'KeyJ', 'KeyI']) assert.equal(await h.press(code), false, 'old result binding is ignored')
    const foreignCard = {}
    const foreignEditor = { closest: (s) => s === '[data-composer-input="true"]' ? foreignEditor : s === '[data-composer-card]' ? foreignCard : null }
    assert.equal(await h.press('KeyP', foreignEditor), false, 'another composer may not adjust this one')
    assert.equal(await h.press('KeyP', h.pluginButton), true, 'it opens from a focused plugin button')
    assert.equal(h.capsule('dsep-feedback').length, 1)
    assert.equal(net.sent.length, 1)
    const feedbackInput = { closest: () => null }
    assert.equal(await h.press('KeyP', feedbackInput, true), false, 'the send binding is inactive inside the feedback field')
    await h.giveFeedback('只保留核心要求')
    assert.equal(h.draftOf(A), RETRIED)
    assert.equal(net.sent[1].text, REWRITTEN)
    assert.equal(net.sent[1].feedback, '只保留核心要求')
    assert.equal(net.sent.length, 2)
    assert.deepEqual(h.submissions, [])
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('the composer can still refine and send while feedback is open, without sending the feedback', async () => {
  const env = await bootClient({ settings: {} })
  const h = host(env)
  const net = stubFetch([okReply(), okReply(RETRIED)])
  try {
    await h.open(A)
    await h.click()
    await h.click()
    const [panel] = h.capsule('dsep-feedback')
    await act(() => panel.findByType('textarea').props.onChange({ target: { value: 'Do not send this feedback' } }))
    assert.equal(await h.press('KeyP', undefined, true), true)
    assert.equal(h.capsule('dsep-feedback').length, 0)
    assert.equal(net.sent.length, 2)
    assert.equal(net.sent[1].text, REWRITTEN)
    assert.equal(Object.hasOwn(net.sent[1], 'feedback'), false)
    assert.deepEqual(h.submissions, [{ sid: A, text: RETRIED, attachmentIds: [], running: false }])
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('the feedback panel closes on navigation and its text cannot be submitted in another session', async () => {
  const env = await bootClient({ settings: {} })
  const h = host(env)
  const net = stubFetch([okReply(), okReply()])
  try {
    await h.open(A)
    await h.click()
    await h.click()
    const [dialog] = h.capsule('dsep-feedback')
    await act(() => dialog.findByType('textarea').props.onChange({ target: { value: '只保留核心要求' } }))
    await h.navigate.rerender.leave()
    assert.equal(h.capsule('dsep-feedback').length, 0)
    await h.navigate.rerender.back(A)
    assert.equal(h.capsule('dsep-feedback').length, 0)
    await h.click()
    assert.equal(h.capsule('dsep-feedback')[0].findByType('textarea').props.value, '')
    assert.equal(net.sent.length, 1)
    assert.equal(h.draftOf(A), REWRITTEN)
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})

test('the Improve shortcut leaves Apply and Discard alone when a result is pending', async () => {
  const env = await bootClient({ settings: { revertShortcut: 'Ctrl+U', retryShortcut: 'Ctrl+J', iterateShortcut: 'Ctrl+I' } })
  const h = host(env)
  const net = stubFetch(['hold'])
  try {
    await h.open(A)
    await h.click()
    h.edit(A, '等待时的新草稿')
    await h.rerenderButton(A)
    await act(() => net.held[0](okReply()()))
    assert.equal(h.capsule('dsep-apply').length, 1)
    for (const code of ['KeyP', 'KeyU', 'KeyJ', 'KeyI']) assert.equal(await h.press(code), false)
    assert.equal(h.capsule('dsep-apply').length, 1)
    assert.equal(h.draftOf(A), '等待时的新草稿')
    assert.equal(net.sent.length, 1)
  } finally { await h.unmountAll(); net.restore(); env.dispose() }
})
