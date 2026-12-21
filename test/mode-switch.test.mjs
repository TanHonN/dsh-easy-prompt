// Mode switching on the composer star (drag left / right), the first-use onboarding window and
// the settings-page drag hint. Black-box, system level: the BUILT client bundle (lib/client.js)
// is booted through its public apply(ctx) against a fake host (slots, locale, and ctx.inject
// serving a fake configForms whose ConfigForm records every write) and rendered with
// react-test-renderer. Expected outcomes come from the mode-switch requirements only (R1..R10).
//
// Techniques:
//  - EP: saved newMode (standard / plan / argument / missing / invalid); host availability
//    (no configForms / loading / unavailable / read-only / ready+writable); pointer button
//    (0 / 1 / 2); click kind (mouse detail 1 / keyboard detail 0); storage (working / methods
//    throw / getter throws); primitives module present / absent; locales zh / en.
//  - BVA: release travel |dx| 0 / 15 / 16 / 20 / 43 / 44 / 88 / 100 / 131 / 132 / 200 / 600 /
//    1000 in both directions (the release selects by distance, 88 px per mode from half a mode,
//    clamped at the ends); dominance |dx| = |dy| (44,44) (100,100) vs |dx| = |dy| + 1 (44,43)
//    (100,99) (-100,99).
//  - Decision table: mode x direction -> write / no write and shown mode (incl. no wrap-around);
//    configForms presence x status x writable -> switching possible / onboarding shown.
//  - State transition: drag sequences; in-flight write (optimistic) -> true / false / rejected;
//    snapshot sync; service arriving late / withdrawn; availability toggling; pointer
//    down -> up | cancel | leave; click after a drag -> suppressed, re-armed by a press;
//    onboarding never shown -> open -> dismissed (Got it / close / improve click) -> reload.
//
// The drag outcome follows the mode-bar rule (see mode-slide.test.mjs): a release >= 16 px sideways
// selects by distance, one mode per 88 px from half a segment, clamped at the ends; DRAG_PX is
// one segment, so "one drag" below still means "one step".
//
// Cases: MS-01..MS-22 star mode + gesture, MS-30..MS-34 clicks, MS-40..MS-49d onboarding,
// MS-50..MS-51 settings page, MS-60 locales.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import React from 'react'
import TestRenderer from 'react-test-renderer'

const require = createRequire(import.meta.url)
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const T = { timeout: 20000 }
const NS = 'dsh-easy-prompt'
const BUTTON_ID = 'dsh-easy-prompt-button'
const SLOT = { overlay: 'conversation.input.overlay', composer: 'conversation.composer', settings: 'plugins.bundle.config' }
const CONFIG_FORMS = 'configForms'
const REMOTE_SESSION = 'remote.session'
const PRIMITIVES_MODULE = '@deepseek-ai/dsh-client-ui-primitives'
const MODE_FIELD = 'newMode'
/** Host Config field recording that the first-use window was shown or dismissed (per profile). */
const ONBOARDING_FIELD = 'onboardingSeen'
/** Left to right, as on the star (R2). */
const MODES = ['standard', 'plan', 'argument']
const MID_MODE = 'plan'
/** Smallest horizontal travel that is a drag (R5). */
const DRAG_MIN_PX = 16
/** One mode-bar segment: a release this far sideways selects the neighbouring mode (S4). */
const SEGMENT_PX = 88
/** Smallest travel that leaves the start segment: half a segment (S4). */
const STEP_MIN_PX = SEGMENT_PX / 2
/** A drag of one segment: one step toward standard (left) or argument (right). */
const DRAG_PX = SEGMENT_PX
const HINT_KEY = { standard: 'modeStandardHint', plan: 'modePlanHint', argument: 'modeArgumentHint' }
const LOCALE_KEYS = ['starDragHintGeneric', 'settingsModeDragHintGeneric', 'modeBarLabel', 'modeStandard', 'modePlan', 'modeArgument', 'onboardingTitle', 'onboardingDragGeneric', 'onboardingDefault', 'onboardingSettings', 'onboardingDismiss', 'onboardingClose']
const KEY = { drag: 'onboardingDragGeneric', dismiss: 'onboardingDismiss', close: 'onboardingClose', settingsHint: 'settingsModeDragHintGeneric' }
const DRAFT = '把那个接口加上限流'
const REFINED = '为登录接口增加按 IP 的限流，每分钟 60 次。'
const META = { mode: 'standard', model: 'p/m', ratio: 1.4, ratioLabel: '1.4x', elapsedMs: 2100, anchors: { total: 0, kept: 0, reinjected: 0 }, note: '', contextUsed: 'none' }
const IMPROVE_URL = '/dsh-easy-prompt/api/improve'
const ORIGIN = { x: 200, y: 300 }
const MOUSE_CLICK = 1
const KEYBOARD_CLICK = 0
/** window timers up to this run for real; longer ones (bubble auto-hide) are parked. */
const REAL_TIMER_MAX_MS = 1000

// ================================================================ harness

const act = (fn) => TestRenderer.act(async () => { await fn() })
const settle = () => act(async () => { for (let i = 0; i < 10; i += 1) await new Promise((r) => setImmediate(r)) })
const textOf = (node) => (typeof node === 'string' ? node : node.children.map(textOf).join(''))
const hasClass = (node, cls) => typeof node.props?.className === 'string' && node.props.className.split(/\s+/).includes(cls)
const byClass = (root, cls) => root.findAll((n) => typeof n.type === 'string' && hasClass(n, cls))
const within = (node, ancestor) => { for (let p = node.parent; p !== null && p !== undefined; p = p.parent) if (p === ancestor) return true; return false }
/** The drawing of an svg: its element types, path data and transforms, in order. */
const glyph = (svg) => JSON.stringify(svg.findAll((n) => typeof n.type === 'string' && n !== svg).map((n) => [n.type, n.props.d ?? n.props.points ?? null, n.props.transform ?? null]))
const pathsOf = (svg) => svg.findAll((n) => n.type === 'path')

async function create(Component, props) {
  let renderer = null
  await act(() => { renderer = TestRenderer.create(React.createElement(Component, props)) })
  return renderer
}

function windowTimers() {
  let seq = 0
  const running = new Map()
  return {
    setTimeout: (fn, ms, ...args) => {
      seq += 1
      const id = seq
      if ((ms ?? 0) <= REAL_TIMER_MAX_MS) running.set(id, setTimeout(() => { running.delete(id); fn(...args) }, ms))
      return id
    },
    clearTimeout: (id) => { if (running.has(id)) { clearTimeout(running.get(id)); running.delete(id) } },
  }
}

/** A working localStorage; reuse the same object across loads to simulate a reload. */
function memoryStorage() {
  const entries = new Map()
  const writes = []
  return {
    entries,
    writes,
    getItem: (k) => (entries.has(String(k)) ? entries.get(String(k)) : null),
    setItem: (k, v) => { const key = String(k); const value = String(v); entries.set(key, value); writes.push([key, value]) },
    removeItem: (k) => { entries.delete(String(k)) },
    clear: () => { entries.clear() },
    key: (i) => [...entries.keys()][i] ?? null,
    get length() { return entries.size },
  }
}

/** Storage whose methods throw (storage disabled by the browser). */
function throwingStorage() {
  const deny = () => { throw new Error('SecurityError: storage is disabled') }
  return { getItem: deny, setItem: deny, removeItem: deny, clear: deny, key: deny, get length() { return 0 } }
}

/** Marker: reading window.localStorage itself throws. */
const STORAGE_GETTER_THROWS = Symbol('storage getter throws')

function installStorage(win, storage) {
  // window === globalThis in a browser, so the storage is reachable both ways.
  const descriptor = storage === STORAGE_GETTER_THROWS
    ? { configurable: true, enumerable: true, get() { throw new Error('SecurityError: access to localStorage is denied') } }
    : { configurable: true, enumerable: true, writable: true, value: storage }
  Object.defineProperty(win, 'localStorage', descriptor)
  Object.defineProperty(globalThis, 'localStorage', descriptor)
}

/** Load the built bundle as the module loader does; primitives null leaves the module out. */
async function loadClient({ storage, primitives }) {
  let captured = null
  const timers = windowTimers()
  const win = {
    __ModuleLoader__: { load: (m) => { captured = m } },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    addEventListener() {},
    removeEventListener() {},
    matchMedia: () => ({ matches: false, media: '', addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
  }
  installStorage(win, storage)
  globalThis.window = win
  await import('../lib/client.js?cachebust=' + String(Date.now()) + Math.random())
  assert.ok(captured !== null, 'bundle must call window.__ModuleLoader__.load')
  return captured.factory((id) => {
    if (id === 'react') return React
    if (id === 'react-dom') return require('react-dom')
    if (id === 'react/jsx-runtime') return require('react/jsx-runtime')
    if (id === 'react-dom/client') return require('react-dom/client')
    if (id === PRIMITIVES_MODULE && primitives !== null) return primitives
    throw new Error('unexpected external: ' + id)
  })
}

/**
 * Fake host ConfigForm for the plugin entry. opts.write decides what set() does:
 *  'commit' - the host folds the value in (snapshot published) and resolves true;
 *  'hold'   - pending; the test settles it through form.held[i].resolve / reject;
 *  'false'  - resolves false; 'reject' - rejects.
 * opts.value may be given explicitly as undefined (nothing loaded).
 */
function fakeForm(opts = {}) {
  const value = 'value' in opts ? opts.value : { newMode: MID_MODE }
  const listeners = new Set()
  let snap = { status: opts.status ?? 'ready', value, base: {}, user: value === undefined ? {} : { ...value }, revision: 1, writable: opts.writable ?? true }
  const form = {
    write: opts.write ?? 'commit',
    /** What a write of the onboarding record does: 'commit' (default), 'false' or 'reject'. */
    onboardingWrite: opts.onboardingWrite ?? 'commit',
    sets: [],
    onboardingSets: [],
    unsets: [],
    mutates: [],
    held: [],
    getSnapshot: () => snap,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
    set(field, next) {
      // Keep all profile writes separately visible; tests distinguish onboarding from the default.
      if (field === ONBOARDING_FIELD) {
        form.onboardingSets.push(next)
        if (form.onboardingWrite === 'reject') return Promise.reject(new Error('write rejected'))
        if (form.onboardingWrite === 'false') return Promise.resolve(false)
        return Promise.resolve().then(() => { form.setValue(field, next); return true })
      }
      form.sets.push([field, next])
      if (form.write === 'false') return Promise.resolve(false)
      if (form.write === 'reject') return Promise.reject(new Error('write rejected'))
      if (form.write === 'hold') return new Promise((resolve, reject) => { form.held.push({ field, value: next, resolve, reject }) })
      return Promise.resolve().then(() => { form.setValue(field, next); return true })
    },
    unset(field) { form.unsets.push(field); return Promise.resolve(true) },
    mutate(ops, expectedRevision) { form.mutates.push({ ops, expectedRevision }); return Promise.resolve(true) },
    /** Host side: replace snapshot fields and notify the subscribers. */
    publish(patch) {
      snap = { ...snap, ...patch, revision: snap.revision + 1 }
      for (const listener of [...listeners]) listener()
    },
    setValue(field, next) { form.publish({ value: { ...(snap.value ?? {}), [field]: next } }) },
  }
  return form
}

/** The configForms service: get(entry) hands out the one ConfigForm of this plugin. */
function configFormsService(form) {
  return {
    get: (id) => (id === NS ? form : undefined),
    whileServed: (_namespaces, register) => { const off = register(); return typeof off === 'function' ? off : () => {} },
  }
}

/**
 * Host primitives stub. The form model reads the ConfigForm snapshot (re-projecting when it
 * changes) and, like the host model, save() writes every staged field through the ConfigForm.
 */
function fakePrimitives() {
  class SettingsFormModel {
    constructor(scope) {
      this.scope = scope
      this.staged = new Map()
      this.listeners = new Set()
      this.fire = () => {}
      this.off = scope.subscribe(() => this.fire())
    }
    bind(project) {
      let snap = project()
      this.fire = () => { snap = project(); for (const l of [...this.listeners]) l() }
      return { getSnapshot: () => snap, subscribe: (l) => { this.listeners.add(l); return () => { this.listeners.delete(l) } } }
    }
    shell() {
      const s = this.scope.getSnapshot()
      return { available: s.status === 'ready', writable: s.writable === true, dirty: this.staged.size > 0, invalid: false, saving: false, failed: false }
    }
    field(name) {
      const saved = this.scope.getSnapshot().value?.[name]
      const text = this.staged.has(name) ? this.staged.get(name) : saved === undefined || saved === null ? '' : String(saved)
      return { text, overridden: false, invalid: false }
    }
    actions() {
      return {
        edit: (field, text) => { this.staged.set(field, text); this.fire() },
        resetField: (field) => { this.staged.delete(field); this.fire() },
        save: () => {
          const staged = [...this.staged]
          this.staged.clear()
          for (const [field, text] of staged) void this.scope.set(field, text)
          this.fire()
        },
        discard: () => { this.staged.clear(); this.fire() },
      }
    }
    dispose() { this.off() }
  }
  return {
    SettingsFormModel,
    settingsTextField: (field) => ({ field }),
    settingsNumberField: (field) => ({ field }),
    SettingsForm: (props) => React.createElement('form', { 'data-invalid': String(props.state.invalid) }, props.children),
    SegmentedControl: (props) => React.createElement('div', { 'data-segmented': props.id, 'data-value': props.value, 'data-options': props.options.map((o) => o.value).join(',') }),
    Switch: (props) => React.createElement('button', { role: 'switch', 'aria-checked': props.checked, 'aria-label': props.label, disabled: props.disabled, onClick: () => props.onChange(!props.checked) }),
  }
}

const REMOTE_SESSION_FACE = { modelCatalog: async () => ({ ok: true, value: { groups: [] } }) }

/**
 * Boot the bundle against a fake host. The translator echoes locale keys.
 *  form       - the ConfigForm configForms serves; omitted = no configForms service at all.
 *  deferred   - configForms is provided later, through env.provide().
 *  storage    - window.localStorage (memoryStorage(), throwingStorage() or STORAGE_GETTER_THROWS).
 *  primitives - the primitives module; null = not available.
 * uiSession is never served, so no composer-seat entry exists.
 */
async function boot({ form, deferred = false, storage = memoryStorage(), primitives = fakePrimitives() } = {}) {
  if (form !== undefined) form.storage = storage
  const module = await loadClient({ storage, primitives })
  const service = form === undefined ? undefined : configFormsService(form)
  const env = { module, form, storage, primitives, registered: [], seats: [], locales: {}, injected: [], served: service !== undefined && !deferred, pending: [], disposers: [] }
  const provided = (name) => {
    if (name === CONFIG_FORMS) return env.served ? service : undefined
    if (name === REMOTE_SESSION) return REMOTE_SESSION_FACE
    return undefined
  }
  env.t = (k) => k
  const ctx = {
    slots: {
      inject(seat, fn) {
        env.seats.push(seat)
        const it = fn()
        if (it !== undefined && it !== null && typeof it.next === 'function') it.next()
        return () => {}
      },
      register(options, component) { env.registered.push({ options, component }); return () => {} },
    },
    locale: { register(ns, dicts) { env.locales[ns] = dicts; return () => {} }, bind() { return env.t } },
    effect(fn) { return fn() },
    on() { return () => {} },
    get: provided,
    inject(names, callback) {
      env.injected.push([...names])
      // This host only ever serves configForms (and only when the test gives a form).
      if (service === undefined || !names.every((n) => n === CONFIG_FORMS)) return () => {}
      // The inner context is disposed (its effects undone) when the service is withdrawn.
      const inner = {
        ...ctx,
        get: provided,
        effect: (fn) => { const off = fn(); if (typeof off === 'function') env.disposers.push(off); return off },
        on: (event, fn) => { if (event === 'dispose') env.disposers.push(fn); return () => {} },
      }
      const run = () => { callback(inner) }
      if (env.served) run()
      else env.pending.push(run)
      return () => {}
    },
  }
  await act(() => { module.apply(ctx) })
  env.provide = () => act(() => { env.served = true; for (const run of env.pending.splice(0)) run() })
  env.withdraw = () => act(() => { env.served = false; for (const off of env.disposers.splice(0).reverse()) off() })
  return env
}

/** Seat props of a session-scoped composer entry. */
function seatProps(env, entry, sessionId, live, actions) {
  const base = typeof entry.options.inject === 'function' ? entry.options.inject(sessionId) : {}
  return { ...base, sessionId, useInput: (sel) => sel({ draft: live.draft, attachmentIds: [], phase: 'plain' }), inputActions: actions, t: env.t }
}

/** Mount the composer star over a live draft. */
async function mountStar(env, sessionId = 's1') {
  const entry = env.registered.find((r) => r.options.id === BUTTON_ID)
  assert.ok(entry !== undefined, 'the composer star is registered')
  const live = { draft: DRAFT }
  const actions = { setDraft: (text) => { live.draft = text } }
  live.renderer = await create(entry.component, seatProps(env, entry, sessionId, live, actions))
  live.root = () => byClass(live.renderer.root, 'dsep-root')[0]
  live.star = () => byClass(live.renderer.root, 'dsep-btn')[0]
  live.icon = () => byClass(live.star(), 'dsep-icon')[0]
  live.unmount = () => act(() => { live.renderer.unmount() })
  return live
}

/** Mount every overlay-slot entry; dialogs() lists the onboarding windows they render. */
async function mountOverlays(env, sessionId = 's1') {
  const live = { draft: DRAFT }
  const renderers = []
  for (const entry of env.registered.filter((r) => r.options.name === SLOT.overlay)) {
    renderers.push(await create(entry.component, seatProps(env, entry, sessionId, live, { setDraft() {} })))
  }
  return {
    renderers,
    dialogs: () => renderers.flatMap((r) => byClass(r.root, 'dsep-onboard')),
    unmount: () => act(() => { for (const renderer of renderers) renderer.unmount() }),
  }
}

/** Mount the plugin settings section with a reactive settings hook, as the host does. */
async function mountSection(env) {
  const entry = env.registered.find((r) => r.options.name === SLOT.settings)
  assert.ok(entry !== undefined, 'the settings section is registered while configForms serves the entry')
  const face = entry.options.inject()
  const store = face.hooks.settingsState
  const useSettingsState = (selector) => selector(React.useSyncExternalStore(store.subscribe, store.getSnapshot))
  const props = { ...face, view: 'page', t: env.t, useSettingsState }
  delete props.hooks
  const renderer = await create(entry.component, props)
  const control = (value) => renderer.root.findAll((n) => n.type === env.primitives.SegmentedControl && n.props.options.some((o) => o.value === value))[0]
  return { face, renderer, modeControl: () => control('standard'), sourceControl: () => control('conversation') }
}

// ---------------------------------------------------------------- gestures and clicks

function pointer(x, y, { button = 0, pointerId = 1 } = {}) {
  const capture = { setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture() { return false } }
  return { pointerId, clientX: x, clientY: y, button, isPrimary: true, pointerType: 'mouse', currentTarget: capture, target: capture, preventDefault() {}, stopPropagation() {} }
}

function handler(live, name) {
  const fn = live.root().props[name]
  assert.equal(typeof fn, 'function', '.dsep-root carries ' + name)
  return fn
}

const at = (dx, dy, opts) => pointer(ORIGIN.x + dx, ORIGIN.y + dy, opts)

async function press(live, opts) { await act(() => { handler(live, 'onPointerDown')(at(0, 0, opts)) }) }

/** A real pointer moves before it is released; a move handler, if any, sees the travel too. */
async function moveTo(live, dx, dy, opts) {
  const move = live.root().props.onPointerMove
  if (typeof move === 'function') await act(() => { move(at(dx, dy, opts)) })
}

async function release(live, dx, dy = 0, opts) {
  await moveTo(live, dx, dy, opts)
  await act(() => { handler(live, 'onPointerUp')(at(dx, dy, opts)) })
  await settle()
}

async function drag(live, dx, dy = 0, opts) { await press(live, opts); await release(live, dx, dy, opts) }

async function click(live, detail) {
  await act(() => { live.star().props.onClick({ detail, button: 0, preventDefault() {}, stopPropagation() {} }) })
  await settle()
}

/** A mouse click as a browser delivers it: pointerdown, pointerup (travel dx), click. */
async function pressAndClick(live, dx = 0) { await drag(live, dx); await click(live, MOUSE_CLICK) }

function stubFetch({ hold = false } = {}) {
  const sent = []
  const original = globalThis.fetch
  globalThis.fetch = (url, init = {}) => {
    sent.push({ url: String(url), body: init.body, signal: init.signal })
    if (!hold) return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, text: REFINED, meta: META }) })
    return new Promise((_resolve, reject) => {
      init.signal?.addEventListener?.('abort', () => reject(Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' })), { once: true })
    })
  }
  return { sent, improves: () => sent.filter((s) => s.url === IMPROVE_URL), restore: () => { globalThis.fetch = original } }
}

// ---------------------------------------------------------------- assertions

function assertShows(live, mode, message) {
  assert.ok(live.star() !== undefined, message + ': the star is rendered')
  assert.equal(live.star().props['data-mode'], mode, message + ': button data-mode')
  assert.ok(live.icon() !== undefined, message + ': the star has its dsep-icon svg')
  assert.equal(live.icon().type, 'svg', message + ': the icon is an svg')
  assert.equal(live.icon().props['data-mode'], mode, message + ': svg data-mode')
  assert.equal(Object.hasOwn(live.icon().props, 'data-prompt-set'), false, message + ': no prompt-set marker')
}

/** Session mode writes go to localStorage; the profile's newMode default stays untouched. */
function assertWrites(form, modes, message) {
  const key = 'dsh-easy-prompt.session-mode.v1:s1'
  const writes = form.storage?.writes?.filter(([writtenKey]) => writtenKey === key).map(([, value]) => value) ?? []
  assert.deepEqual(writes.length === 0 ? [] : writes.slice(1), modes, message + ': session mode changes')
  assert.deepEqual(form.sets.filter(([field]) => field === MODE_FIELD), [], message + ': the profile default is not changed by this session')
  assert.equal(form.unsets.length, 0, message + ': no unset')
  assert.equal(form.mutates.length, 0, message + ': no mutate')
}

/** The star's glyph for each mode, each read from a fresh load with that mode saved. */
async function learnGlyphs() {
  const glyphs = {}
  for (const mode of MODES) {
    const live = await mountStar(await boot({ form: fakeForm({ value: { newMode: mode } }) }))
    assertShows(live, mode, 'learning the ' + mode + ' glyph')
    glyphs[mode] = glyph(live.icon())
    await live.unmount()
  }
  return glyphs
}

/** The onboarding rows: the smallest elements holding exactly one mode description and an icon. */
function modeRows(dialog) {
  const modeOf = (n) => { const text = textOf(n); const hits = MODES.filter((m) => text.includes(HINT_KEY[m])); return hits.length === 1 ? hits[0] : null }
  const candidates = dialog.findAll((n) => typeof n.type === 'string' && modeOf(n) !== null && n.findAll((c) => c.type === 'svg').length > 0)
  return candidates
    .filter((n) => !candidates.some((c) => c !== n && within(c, n)))
    .map((n) => ({ mode: modeOf(n), glyphs: n.findAll((c) => c.type === 'svg').map(glyph) }))
}

const pressButton = (node) => act(() => { node.props.onClick({ detail: MOUSE_CLICK, button: 0, preventDefault() {}, stopPropagation() {} }) })

// ================================================================ star: mode shown (R3, R7)

test('MS-01 [EP saved mode] the star and its svg show the saved newMode: standard / plan / argument', T, async () => {
  for (const mode of MODES) {
    const live = await mountStar(await boot({ form: fakeForm({ value: { newMode: mode } }) }))
    assertShows(live, mode, 'saved ' + mode)
  }
})

test('MS-02 [EP standard icon] Standard uses the page, lines and pen glyph', T, async () => {
  const live = await mountStar(await boot({ form: fakeForm({ value: { newMode: 'standard' } }) }))
  assertShows(live, 'standard', 'standard')
  const paths = pathsOf(live.icon())
  assert.equal(paths.length, 6, 'page, three independently animated writing lines, pen body and nib')
  const own = (className) => live.icon().findAll((node) => node.type === 'path' && node.props.className === className)
  assert.match(own('dsep-mode-standard-page')[0].props.d, /^M3\.2 1\.5h8/u)
  assert.match(own('dsep-mode-standard-pen-body')[0].props.d, /l4-4 1\.5 1\.5/u)
  assert.match(own('dsep-mode-standard-pen-tip')[0].props.d, /^M7\.8 10\.5/u)
})

test('MS-03 [EP invalid / missing] missing or invalid newMode shows Standard', T, async () => {
  const values = [
    {}, { newMode: 'turbo' }, { newMode: 'Plan' }, { newMode: 'detailed' }, { newMode: 'light' },
    { newMode: '' }, { newMode: 42 }, { newMode: null }, undefined,
    { legacyPromptCompatibility: true, defaultMode: 'light' },
  ]
  for (const value of values) {
    const live = await mountStar(await boot({ form: fakeForm({ value }) }))
    assertShows(live, 'standard', 'value ' + JSON.stringify(value))
  }
})

test('MS-04 [EP icons] Standard, Plan and Argument render three different glyphs', T, async () => {
  const glyphs = await learnGlyphs()
  assert.equal(new Set(Object.values(glyphs)).size, 3)
})

// ================================================================ star: availability (R3)

test('MS-05 [Decision availability] switching only with configForms ready AND writable; otherwise no write and the saved mode (or Standard)', T, async () => {
  const rows = [
    { name: 'no configForms service', form: undefined, shows: 'standard' },
    { name: 'loading (writable true)', form: { status: 'loading', value: undefined, writable: true }, shows: 'standard' },
    { name: 'unavailable', form: { status: 'unavailable', value: undefined, writable: false }, shows: 'standard' },
    { name: 'ready, read-only', form: { status: 'ready', value: { newMode: 'argument' }, writable: false }, shows: 'argument' },
  ]
  for (const row of rows) {
    const form = row.form === undefined ? undefined : fakeForm(row.form)
    const live = await mountStar(await boot({ form }))
    assertShows(live, row.shows, row.name)
    await drag(live, -DRAG_PX)
    assertShows(live, row.shows, row.name + ' after a left drag')
    await drag(live, DRAG_PX)
    assertShows(live, row.shows, row.name + ' after a right drag')
    if (form !== undefined) assertWrites(form, [], row.name)
  }
  // Control row: ready + writable switches.
  const form = fakeForm({ value: { newMode: 'argument' } })
  const live = await mountStar(await boot({ form }))
  await drag(live, -DRAG_PX)
  assertWrites(form, ['plan'], 'ready + writable')
  assertShows(live, 'plan', 'ready + writable')
})

// ================================================================ star: drag outcome (R2, R3)

test('MS-06 [Decision mode x direction] a one-segment drag steps toward standard (left) / argument (right); no wrap-around, no write at the ends', T, async () => {
  const rows = [
    { value: { newMode: 'standard' }, dx: -DRAG_PX, write: null, shows: 'standard' },
    { value: { newMode: 'standard' }, dx: DRAG_PX, write: 'plan', shows: 'plan' },
    { value: { newMode: 'plan' }, dx: -DRAG_PX, write: 'standard', shows: 'standard' },
    { value: { newMode: 'plan' }, dx: DRAG_PX, write: 'argument', shows: 'argument' },
    { value: { newMode: 'argument' }, dx: -DRAG_PX, write: 'plan', shows: 'plan' },
    { value: { newMode: 'argument' }, dx: DRAG_PX, write: null, shows: 'argument' },
    // The active mode falls back to Standard, and a drag steps from it.
    { value: {}, dx: -DRAG_PX, write: null, shows: 'standard' },
    { value: { newMode: 'turbo' }, dx: DRAG_PX, write: 'plan', shows: 'plan' },
  ]
  for (const row of rows) {
    const name = JSON.stringify(row.value) + (row.dx < 0 ? ' drag left' : ' drag right')
    const form = fakeForm({ value: row.value })
    const live = await mountStar(await boot({ form }))
    await drag(live, row.dx)
    assertWrites(form, row.write === null ? [] : [row.write], name)
    assertShows(live, row.shows, name)
  }
})

test('MS-07 [BVA travel] from plan a release steps from |dx| 44 (half a segment): 0 / 15 / 16 / 20 / 43 keep plan, 44 steps (both directions)', T, async () => {
  const rows = [
    { dx: 0, write: null }, { dx: DRAG_MIN_PX - 1, write: null }, { dx: DRAG_MIN_PX, write: null },
    { dx: STEP_MIN_PX - 1, write: null }, { dx: STEP_MIN_PX, write: 'argument' },
    { dx: -(DRAG_MIN_PX - 1), write: null }, { dx: -DRAG_MIN_PX, write: null }, { dx: -20, write: null },
    { dx: -(STEP_MIN_PX - 1), write: null }, { dx: -STEP_MIN_PX, write: 'standard' },
  ]
  for (const row of rows) {
    const form = fakeForm()
    const live = await mountStar(await boot({ form }))
    await drag(live, row.dx)
    assertWrites(form, row.write === null ? [] : [row.write], 'dx ' + String(row.dx))
    assertShows(live, row.write ?? MID_MODE, 'dx ' + String(row.dx))
  }
})

test('MS-08 [BVA distance] the release selects by distance (one mode per 88 px from 44) and clamps at the ends', T, async () => {
  const rows = [
    { from: 'plan', dx: -100, write: 'standard' },
    { from: 'standard', dx: 100, write: 'plan' },
    { from: 'standard', dx: 131, write: 'plan' },
    { from: 'standard', dx: 132, write: 'argument' },
    { from: 'standard', dx: 200, write: 'argument' },
    { from: 'standard', dx: 600, write: 'argument' },
    { from: 'argument', dx: -131, write: 'plan' },
    { from: 'argument', dx: -132, write: 'standard' },
    { from: 'argument', dx: -1000, write: 'standard' },
    { from: 'plan', dx: 1000, write: 'argument' },
    { from: 'plan', dx: -600, write: 'standard' },
  ]
  for (const row of rows) {
    const form = fakeForm({ value: { newMode: row.from } })
    const live = await mountStar(await boot({ form }))
    await drag(live, row.dx)
    assertWrites(form, [row.write], row.from + ' dx ' + String(row.dx))
    assertShows(live, row.write, row.from + ' dx ' + String(row.dx))
  }
})

test('MS-09 [BVA dominance] a drag needs |dx| > |dy|: (44,44) no, (44,43) yes, (100,100) no, (100,99) yes, (16,40) no, (-100,99) yes, (-100,-100) no, (0,60) no', T, async () => {
  const rows = [
    { dx: STEP_MIN_PX, dy: STEP_MIN_PX, write: null }, { dx: STEP_MIN_PX, dy: STEP_MIN_PX - 1, write: 'argument' },
    { dx: 100, dy: 100, write: null }, { dx: 100, dy: 99, write: 'argument' }, { dx: DRAG_MIN_PX, dy: 40, write: null },
    { dx: -100, dy: 99, write: 'standard' }, { dx: -100, dy: -100, write: null }, { dx: 0, dy: 60, write: null },
  ]
  for (const row of rows) {
    const name = '(' + String(row.dx) + ',' + String(row.dy) + ')'
    const form = fakeForm()
    const live = await mountStar(await boot({ form }))
    await drag(live, row.dx, row.dy)
    assertWrites(form, row.write === null ? [] : [row.write], name)
    assertShows(live, row.write ?? MID_MODE, name)
  }
})

test('MS-10 [EP pointer button] only the primary button (0) drags; 1 and 2 do not', T, async () => {
  for (const [button, write] of [[1, null], [2, null], [0, 'argument']]) {
    const form = fakeForm()
    const live = await mountStar(await boot({ form }))
    await drag(live, DRAG_PX, 0, { button })
    assertWrites(form, write === null ? [] : [write], 'button ' + String(button))
    assertShows(live, write ?? MID_MODE, 'button ' + String(button))
  }
})

test('MS-11 [State cancel] pointercancel aborts the gesture: no write, a stray pointerup after it neither; the next drag works', T, async () => {
  const form = fakeForm()
  const live = await mountStar(await boot({ form }))
  await press(live)
  await moveTo(live, 60, 0)
  await act(() => { handler(live, 'onPointerCancel')(at(60, 0)) })
  await settle()
  assertWrites(form, [], 'after pointercancel')
  assertShows(live, MID_MODE, 'after pointercancel')
  await act(() => { handler(live, 'onPointerUp')(at(60, 0)) })
  await settle()
  assertWrites(form, [], 'a pointerup after the cancel')
  await drag(live, DRAG_PX)
  assertWrites(form, ['argument'], 'a fresh drag after the cancel')
  assertShows(live, 'argument', 'a fresh drag after the cancel')
})

test('MS-12 [State leave] up then leave is one drag = one step; leave then up is at most one step; a short leave is no drag', T, async () => {
  // Browser order with pointer capture: pointerup, then pointerleave.
  const upFirst = fakeForm()
  const a = await mountStar(await boot({ form: upFirst }))
  await press(a)
  await release(a, DRAG_PX)
  await act(() => { handler(a, 'onPointerLeave')(at(DRAG_PX, 0)) })
  await settle()
  assertWrites(upFirst, ['argument'], 'up then leave')
  assertShows(a, 'argument', 'up then leave')

  // Leave while still pressed, then up: still a single drag (whether leave ends it or not).
  const leaveFirst = fakeForm()
  const b = await mountStar(await boot({ form: leaveFirst }))
  await press(b)
  await moveTo(b, DRAG_PX, 0)
  await act(() => { handler(b, 'onPointerLeave')(at(DRAG_PX, 0)) })
  await act(() => { handler(b, 'onPointerUp')(at(DRAG_PX, 0)) })
  await settle()
  const selected = leaveFirst.storage.entries.get('dsh-easy-prompt.session-mode.v1:s1')
  assertWrites(leaveFirst, selected === 'argument' ? ['argument'] : [], 'leave then up')
  assertShows(b, selected === 'argument' ? 'argument' : MID_MODE, 'leave then up')

  // Below the threshold nothing happens, whatever the order.
  const short = fakeForm()
  const c = await mountStar(await boot({ form: short }))
  await press(c)
  await moveTo(c, 5, 0)
  await act(() => { handler(c, 'onPointerLeave')(at(5, 0)) })
  await act(() => { handler(c, 'onPointerUp')(at(5, 0)) })
  await settle()
  assertWrites(short, [], 'short leave')
})

test('MS-13 [State sequence] standard -right-> plan -right-> argument -right-> (end) -left-> plan', T, async () => {
  const form = fakeForm({ value: { newMode: 'standard' } })
  const live = await mountStar(await boot({ form }))
  const steps = [[DRAG_PX, 'plan'], [DRAG_PX, 'argument'], [DRAG_PX, 'argument'], [-DRAG_PX, 'plan']]
  for (const [dx, shows] of steps) {
    await drag(live, dx)
    assertShows(live, shows, 'step to ' + shows)
    assert.equal(form.getSnapshot().value.newMode, 'standard', 'the configured default does not follow session switches')
  }
  assertWrites(form, ['plan', 'argument', 'plan'], 'the end-of-range drag writes nothing')
})

// ================================================================ star: in-flight writes (R3)

test('MS-14 [State consecutive] the star shows a session mode immediately; a second quick drag steps from it', T, async () => {
  const form = fakeForm({ value: { newMode: 'standard' }, write: 'hold' })
  const live = await mountStar(await boot({ form }))
  await drag(live, DRAG_PX)
  assertShows(live, 'plan', 'first session selection')
  await drag(live, DRAG_PX)
  assertShows(live, 'argument', 'second session selection starts from plan')
  assertWrites(form, ['plan', 'argument'], 'two quick drags')
  assert.equal(form.getSnapshot().value.newMode, 'standard', 'the profile default is unchanged')
})

test('MS-15 [State storage denied] the current session still switches in memory without changing the profile default', T, async () => {
  for (const storage of [throwingStorage(), STORAGE_GETTER_THROWS]) {
    const form = fakeForm({ value: { newMode: 'plan' } })
    const live = await mountStar(await boot({ form, storage }))
    await drag(live, DRAG_PX)
    assertShows(live, 'argument', 'session selection survives denied local storage in this page')
    assert.equal(form.getSnapshot().value.newMode, 'plan', 'profile default remains plan')
    assert.deepEqual(form.sets, [], 'session selection never writes the profile form')
  }
})

test('MS-16 [State default change] a profile default change applies only to a new session', T, async () => {
  const form = fakeForm({ value: { newMode: 'plan' } })
  const live = await mountStar(await boot({ form }))
  await drag(live, DRAG_PX)
  assertShows(live, 'argument', 'current session selection')
  await act(() => { form.setValue(MODE_FIELD, 'standard') })
  assertShows(live, 'argument', 'current session selection survives default change')
  const newSession = await mountStar(await boot({ form: fakeForm({ value: { newMode: 'standard' } }) }), 's2')
  assertShows(newSession, 'standard', 'new session starts with the updated default')
})

// ================================================================ star: sync (R4)

test('MS-17 [State isolation] session choices stay independent and profile changes only affect new sessions', T, async () => {
  const glyphs = await learnGlyphs()
  const form = fakeForm({ value: { newMode: 'argument' } })
  const env = await boot({ form })
  const s1 = await mountStar(env, 's1')
  const s2 = await mountStar(env, 's2')
  assertShows(s1, 'argument', 'session one inherits profile default')
  assertShows(s2, 'argument', 'session two inherits profile default')
  await drag(s1, -DRAG_PX)
  assertShows(s1, 'plan', 'changed session shows selected mode')
  assertShows(s2, 'argument', 'other session is unchanged')
  assert.equal(form.getSnapshot().value.newMode, 'argument', 'profile default is unchanged')
  assert.equal(glyph(s2.icon()), glyphs.argument, 'other session keeps the matching icon')
  await act(() => { form.setValue(MODE_FIELD, 'standard') })
  assertShows(s1, 'plan', 'current session choice survives default change')
  assertShows(s2, 'argument', 'existing session keeps its captured initial mode')
  const s3 = await mountStar(env, 's3')
  assertShows(s3, 'standard', 'new session uses changed default')
  assert.equal(glyph(s3.icon()), glyphs.standard, 'new session icon follows default')
  await drag(s1, DRAG_PX)
  assertShows(s1, 'argument', 'the first session can switch again')
  assertShows(s2, 'argument', 'the second session remains independent')
})

test('MS-17b [State request] a rewrite sends the active session mode rather than the profile default', T, async () => {
  const form = fakeForm({ value: { newMode: 'argument' } })
  const env = await boot({ form })
  const first = await mountStar(env, 's1')
  const second = await mountStar(env, 's2')
  await drag(first, -DRAG_PX)
  assertShows(first, 'plan', 'session one selected Plan')
  assertShows(second, 'argument', 'session two remains on the default')

  const net = stubFetch()
  try {
    await click(first, MOUSE_CLICK) // the click paired with the slide is swallowed
    await click(first, MOUSE_CLICK) // a subsequent ordinary click starts the rewrite
    const [request] = net.improves()
    assert.ok(request, 'one rewrite request was sent')
    assert.equal(JSON.parse(request.body).mode, 'plan', 'the request uses this session’s mode')
    assert.equal(form.getSnapshot().value.newMode, 'argument', 'the profile default remains unchanged')
  } finally { net.restore() }
})

test('MS-17c [State onboarding] each session highlights its own mode in the onboarding window', T, async () => {
  const env = await boot({ form: fakeForm({ value: { newMode: 'argument' } }) })
  const first = await mountStar(env, 's1')
  const second = await mountStar(env, 's2')
  await drag(first, -DRAG_PX)
  await settle()
  const firstOverlay = await mountOverlays(env, 's1')
  const secondOverlay = await mountOverlays(env, 's2')
  try {
    await settle()
    const activeMode = (dialog) => dialog.findAll((node) => node.props.className === 'dsep-onboard-mode' && node.props['data-active'] === 'true').map((node) => node.props['data-mode'])
    assert.deepEqual(activeMode(firstOverlay.dialogs()[0]), ['plan'], 'session one shows its selected mode')
    assert.deepEqual(activeMode(secondOverlay.dialogs()[0]), ['argument'], 'session two shows its own mode')
  } finally {
    await firstOverlay.unmount()
    await secondOverlay.unmount()
    await first.unmount()
    await second.unmount()
  }
})

test('MS-18 [State availability] loading -> ready+writable -> read-only -> writable -> unavailable', T, async () => {
  const form = fakeForm({ status: 'loading', value: undefined, writable: true })
  const live = await mountStar(await boot({ form }))
  await drag(live, DRAG_PX)
  assertWrites(form, [], 'loading')
  assertShows(live, 'standard', 'loading')

  await act(() => { form.publish({ status: 'ready', value: { newMode: 'argument' }, writable: true }) })
  assertShows(live, 'argument', 'ready')
  await drag(live, -DRAG_PX)
  assertWrites(form, ['plan'], 'ready + writable')

  await act(() => { form.publish({ writable: false }) })
  await drag(live, -DRAG_PX)
  assertWrites(form, ['plan'], 'read-only: no new write')
  assertShows(live, 'plan', 'read-only shows the saved mode')

  await act(() => { form.publish({ writable: true }) })
  await drag(live, -DRAG_PX)
  assertWrites(form, ['plan', 'standard'], 'writable again')

  await act(() => { form.publish({ status: 'unavailable', writable: false }) })
  await drag(live, DRAG_PX)
  assertWrites(form, ['plan', 'standard'], 'unavailable: no new write')
})

test('MS-19 [State late service] configForms provided after the star mounted: Standard and inert before, saved mode and switching after', T, async () => {
  const form = fakeForm({ value: { newMode: 'argument' } })
  const env = await boot({ form, deferred: true })
  assert.ok(env.injected.some((names) => names.length === 1 && names[0] === CONFIG_FORMS), 'the plugin waits for configForms with ctx.inject')
  const live = await mountStar(env)
  assertShows(live, 'standard', 'before the service exists')
  await drag(live, -DRAG_PX)
  assertWrites(form, [], 'before the service exists')
  await env.provide()
  await settle()
  assertShows(live, 'argument', 'once provided')
  await drag(live, -DRAG_PX)
  assertWrites(form, ['plan'], 'once provided')
})

test('MS-20 [State withdrawn service] when configForms goes away the saved session mode remains visible and cannot be changed', T, async () => {
  const form = fakeForm({ value: { newMode: 'argument' } })
  const env = await boot({ form })
  const live = await mountStar(env)
  assertShows(live, 'argument', 'served')
  await env.withdraw()
  await settle()
  assertShows(live, 'argument', 'withdrawn retains this session mode')
  await drag(live, -DRAG_PX)
  assertWrites(form, [], 'withdrawn')
})

test('MS-21 [State reload] the icon and session mode survive client reload without modifying the default', T, async () => {
  const glyphs = await learnGlyphs()
  const first = fakeForm()
  const storage = memoryStorage()
  const live1 = await mountStar(await boot({ form: first, storage }))
  await drag(live1, -DRAG_PX)
  assertWrites(first, ['standard'], 'the drag')
  assertShows(live1, 'standard', 'after the drag')
  const afterDrag = glyph(live1.icon())
  assert.equal(afterDrag, glyphs.standard, 'the standard icon after the drag')
  assert.equal(first.getSnapshot().value.newMode, MID_MODE, 'profile default stays Plan')

  // Reload: a fresh bundle reads session storage while the profile default remains Plan.
  const second = fakeForm({ value: { ...first.getSnapshot().value } })
  const live2 = await mountStar(await boot({ form: second, storage }))
  assertShows(live2, 'standard', 'after a reload')
  assert.equal(glyph(live2.icon()), afterDrag, 'the same standard icon after the reload')
  assert.equal(second.getSnapshot().value.newMode, MID_MODE, 'reload leaves the profile default alone')
})

test('MS-22 [EP primitives absent] without the primitives module (no settings section) the star still shows and switches the mode', T, async () => {
  const form = fakeForm({ value: { newMode: 'argument' } })
  const env = await boot({ form, primitives: null })
  assert.equal(env.registered.some((r) => r.options.name === SLOT.settings), false, 'no settings section without the primitives')
  const live = await mountStar(env)
  assertShows(live, 'argument', 'saved mode')
  await drag(live, -DRAG_PX)
  assertWrites(form, ['plan'], 'drag')
  assertShows(live, 'plan', 'drag')
})

// ================================================================ clicks (R6)

test('MS-30 [EP click without a drag] press + release with dx 0 or 15, then a mouse click: one improve, no mode write', T, async () => {
  for (const dx of [0, DRAG_MIN_PX - 1]) {
    const net = stubFetch()
    try {
      const form = fakeForm()
      const live = await mountStar(await boot({ form }))
      await pressAndClick(live, dx)
      assert.equal(net.improves().length, 1, 'dx ' + String(dx) + ': the click improves')
      assertWrites(form, [], 'dx ' + String(dx))
    } finally { net.restore() }
  }
})

test('MS-31 [State click after drag] the mouse click following a 16 px drag (no step) does not improve; a press without drag re-arms the click', T, async () => {
  const net = stubFetch()
  try {
    const form = fakeForm()
    const live = await mountStar(await boot({ form }))
    await drag(live, DRAG_MIN_PX)
    await click(live, MOUSE_CLICK)
    assert.equal(net.improves().length, 0, 'the click after the drag is swallowed')
    assertWrites(form, [], 'a 16 px drag stays on its start segment')
    assertShows(live, MID_MODE, 'a 16 px drag stays on its start segment')
    await pressAndClick(live, 0)
    assert.equal(net.improves().length, 1, 'a later normal click improves again')
  } finally { net.restore() }
})

test('MS-32 [EP keyboard click] a keyboard click (detail 0) improves even right after a drag', T, async () => {
  const net = stubFetch()
  try {
    const live = await mountStar(await boot({ form: fakeForm() }))
    await drag(live, -DRAG_PX)
    await click(live, KEYBOARD_CLICK)
    assert.equal(net.improves().length, 1)
  } finally { net.restore() }
})

test('MS-33 [State busy] a click without a drag still cancels a refine in flight', T, async () => {
  const net = stubFetch({ hold: true })
  try {
    const live = await mountStar(await boot({ form: fakeForm() }))
    await pressAndClick(live, 0)
    assert.equal(net.improves().length, 1, 'the first click starts a refine')
    assert.equal(net.improves()[0].signal?.aborted, false, 'in flight')
    // Pointer handlers while busy are not specified; press and release when they exist.
    for (const name of ['onPointerDown', 'onPointerUp']) {
      const fn = live.root().props[name]
      if (typeof fn === 'function') await act(() => { fn(at(0, 0)) })
    }
    await click(live, MOUSE_CLICK)
    assert.equal(net.improves().length, 1, 'the second click starts nothing new')
    assert.equal(net.improves()[0].signal?.aborted, true, 'the second click cancels the refine')
  } finally { net.restore() }
})

test('MS-34 [Decision click after an end-of-range drag] a drag that cannot step (left on standard) is still a drag: its click does not improve', T, async () => {
  const net = stubFetch()
  try {
    const form = fakeForm({ value: { newMode: 'standard' } })
    const live = await mountStar(await boot({ form }))
    await drag(live, -DRAG_PX)
    assertWrites(form, [], 'no wrap-around')
    await click(live, MOUSE_CLICK)
    assert.equal(net.improves().length, 0, 'the click after the drag is swallowed')
    await pressAndClick(live, 0)
    assert.equal(net.improves().length, 1, 'a later normal click improves')
  } finally { net.restore() }
})

// ================================================================ onboarding (R8)

test('MS-40 [State first use] the window opens when the star is first shown (ready + writable), as an overlay dialog, and is recorded', T, async () => {
  const env = await boot({ form: fakeForm() })
  const overlays = await mountOverlays(env)
  assert.equal(overlays.dialogs().length, 0, 'not before the star is shown')
  const before = env.storage.entries.size
  await mountStar(env)
  await settle()
  const dialogs = overlays.dialogs()
  assert.equal(dialogs.length, 1, 'one onboarding window in the overlay slot')
  assert.equal(dialogs[0].props.role, 'dialog')
  assert.ok(env.storage.entries.size > before, 'showing it is recorded in localStorage')
  assert.equal(env.registered.some((r) => r.options.name === SLOT.composer), false, 'it does not take the composer seat')
  assert.equal(env.seats.includes(SLOT.composer), false, 'no conversation.composer entry is injected')
})

test('MS-41 [EP content] drag explanation, one row per mode (standard, plan, argument) with its icon and description, Got it and close', T, async () => {
  const glyphs = await learnGlyphs()
  const env = await boot({ form: fakeForm() })
  await mountStar(env)
  const overlays = await mountOverlays(env)
  const [dialog] = overlays.dialogs()
  assert.ok(dialog !== undefined, 'the onboarding window is open')
  const text = textOf(dialog)
  assert.ok(text.includes(KEY.drag), 'the drag explanation')
  for (const mode of MODES) assert.equal(text.split(HINT_KEY[mode]).length - 1, 1, HINT_KEY[mode] + ' appears exactly once')
  const rows = modeRows(dialog)
  assert.deepEqual(rows.map((r) => r.mode), MODES, 'rows in the order standard, plan, argument')
  for (const row of rows) assert.ok(row.glyphs.includes(glyphs[row.mode]), row.mode + ' row carries the ' + row.mode + ' icon')
  const gotIt = dialog.findAll((n) => n.type === 'button' && textOf(n).includes(KEY.dismiss))
  assert.equal(gotIt.length, 1, 'one "Got it" button (onboardingDismiss)')
  const close = dialog.findAll((n) => typeof n.type === 'string' && n.props['aria-label'] === KEY.close)
  assert.equal(close.length, 1, 'one close control labelled onboardingClose')
  assert.equal(close[0].type, 'button', 'the close control is a button')
})

test('MS-42 [State Got it] "Got it" hides it; it does not reopen when the star is shown again, nor after a reload', T, async () => {
  const storage = memoryStorage()
  const env = await boot({ form: fakeForm(), storage })
  const live = await mountStar(env)
  const overlays = await mountOverlays(env)
  const [dialog] = overlays.dialogs()
  assert.ok(dialog !== undefined, 'open')
  await pressButton(dialog.findAll((n) => n.type === 'button' && textOf(n).includes(KEY.dismiss))[0])
  await settle()
  assert.equal(overlays.dialogs().length, 0, 'hidden by Got it')
  await live.unmount()
  await mountStar(env)
  await settle()
  assert.equal(overlays.dialogs().length, 0, 'the star shown again does not reopen it')

  const reload = await boot({ form: fakeForm(), storage })
  await mountStar(reload)
  assert.equal((await mountOverlays(reload)).dialogs().length, 0, 'never again after a reload')
})

test('MS-43 [State close] the close button hides it', T, async () => {
  const env = await boot({ form: fakeForm() })
  await mountStar(env)
  const overlays = await mountOverlays(env)
  const close = overlays.dialogs()[0]?.findAll((n) => typeof n.type === 'string' && n.props['aria-label'] === KEY.close)[0]
  assert.ok(close !== undefined, 'open, with its close button')
  await pressButton(close)
  await settle()
  assert.equal(overlays.dialogs().length, 0)
})

test('MS-44 [State improve click] clicking the star to improve hides it (and improves)', T, async () => {
  const net = stubFetch()
  try {
    const env = await boot({ form: fakeForm() })
    const live = await mountStar(env)
    const overlays = await mountOverlays(env)
    assert.equal(overlays.dialogs().length, 1, 'open')
    await pressAndClick(live, 0)
    assert.equal(net.improves().length, 1, 'the click improves')
    assert.equal(overlays.dialogs().length, 0, 'and hides the onboarding window')
  } finally { net.restore() }
})

test('MS-45 [State reload without dismissing] once shown it never appears in a later load, even if never dismissed', T, async () => {
  const storage = memoryStorage()
  const env = await boot({ form: fakeForm(), storage })
  await mountStar(env)
  assert.equal((await mountOverlays(env)).dialogs().length, 1, 'shown in the first load')
  const reload = await boot({ form: fakeForm(), storage })
  await mountStar(reload)
  assert.equal((await mountOverlays(reload)).dialogs().length, 0, 'not shown in the reload')
})

test('MS-46 [Decision availability] not shown without configForms, while loading, unavailable or read-only; a later ready load shows it', T, async () => {
  const storage = memoryStorage()
  const rows = [
    { name: 'no configForms', form: undefined },
    { name: 'loading', form: { status: 'loading', value: undefined, writable: true } },
    { name: 'unavailable', form: { status: 'unavailable', value: undefined, writable: false } },
    { name: 'ready, read-only', form: { status: 'ready', value: { newMode: 'plan' }, writable: false } },
  ]
  for (const row of rows) {
    const env = await boot({ form: row.form === undefined ? undefined : fakeForm(row.form), storage })
    await mountStar(env)
    assert.equal((await mountOverlays(env)).dialogs().length, 0, row.name)
  }
  const ready = await boot({ form: fakeForm(), storage })
  await mountStar(ready)
  assert.equal((await mountOverlays(ready)).dialogs().length, 1, 'nothing was recorded while it could not show; ready + writable shows it')
})

test('MS-47 [State loading -> ready] a star shown while loading opens the window once the form becomes ready and writable', T, async () => {
  const form = fakeForm({ status: 'loading', value: undefined, writable: false })
  const env = await boot({ form })
  await mountStar(env)
  const overlays = await mountOverlays(env)
  assert.equal(overlays.dialogs().length, 0, 'loading')
  await act(() => { form.publish({ status: 'ready', value: { newMode: 'plan' }, writable: true }) })
  await settle()
  assert.equal(overlays.dialogs().length, 1, 'ready + writable while the star is shown')
})

test('MS-48 [EP storage unavailable] storage methods throwing, or the storage getter throwing: the window still opens once, recorded in the profile; the star still switches', T, async () => {
  for (const [name, storage] of [['methods throw', throwingStorage()], ['getter throws', STORAGE_GETTER_THROWS]]) {
    const form = fakeForm()
    const env = await boot({ form, storage })
    const live = await mountStar(env)
    assert.equal((await mountOverlays(env)).dialogs().length, 1, name + ': the profile can record it, so it opens')
    await settle()
    assert.deepEqual(form.onboardingSets, [true], name + ': recorded in the profile')
    await drag(live, DRAG_PX)
    assert.deepEqual(form.sets.filter(([field]) => field === MODE_FIELD), [], name + ': the drag does not write the profile mode')
    assert.equal(form.getSnapshot().value.newMode, MID_MODE, name + ': the profile default stays unchanged')
    assertShows(live, 'argument', name)
    const restart = await boot({ form: fakeForm({ value: form.getSnapshot().value }), storage })
    await mountStar(restart)
    assert.equal((await mountOverlays(restart)).dialogs().length, 0, name + ': not again after a restart')
  }
})

// ---------------------------------------------------------------- onboarding across restarts
// DSH Web listens on an OS-picked port, so every restart is a new browser origin with EMPTY
// localStorage. A restart below is therefore a fresh boot with a NEW memoryStorage() and a form
// holding only what the previous run saved in the profile.

/** A DSH restart: the saved profile values carried over, browser storage empty (a new origin). */
async function restart(previous) {
  const form = fakeForm({ value: previous.getSnapshot().value })
  const env = await boot({ form, storage: memoryStorage() })
  await mountStar(env)
  return { form, overlays: await mountOverlays(env) }
}

/** The first-use window's dismiss controls, each pressed from an open window. */
const DISMISS_PATHS = [
  ['Got it', async (overlays) => { await pressButton(overlays.dialogs()[0].findAll((n) => n.type === 'button' && textOf(n).includes(KEY.dismiss))[0]) }],
  ['close (x)', async (overlays) => { await pressButton(overlays.dialogs()[0].findAll((n) => typeof n.type === 'string' && n.props['aria-label'] === KEY.close)[0]) }],
  ['star click', async (overlays, live) => { await pressAndClick(live, 0) }],
]

test('MS-49 [State first ever] a new profile shows the window once and records onboardingSeen in the profile; a restart does not show it', T, async () => {
  const form = fakeForm()
  const env = await boot({ form, storage: memoryStorage() })
  await mountStar(env)
  const overlays = await mountOverlays(env)
  assert.equal(overlays.dialogs().length, 1, 'shown on the first ever load')
  await settle()
  assert.deepEqual(form.onboardingSets, [true], 'showing it writes onboardingSeen: true to the profile')
  assert.equal(form.getSnapshot().value[ONBOARDING_FIELD], true)
  assert.equal(overlays.dialogs().length, 1, 'recording it does not close it')
  const next = await restart(form)
  assert.equal(next.overlays.dialogs().length, 0, 'not shown after a restart, even never dismissed')
  assert.deepEqual(next.form.onboardingSets, [], 'and nothing is written again')
})

test('MS-49b [State each dismiss path] Got it, close and a star click each persist onboardingSeen (even when the write at opening failed); a restart does not show it', T, async () => {
  const net = stubFetch()
  try {
    for (const [name, dismiss] of DISMISS_PATHS) {
      const form = fakeForm({ onboardingWrite: 'false' })
      const env = await boot({ form, storage: memoryStorage() })
      const live = await mountStar(env)
      const overlays = await mountOverlays(env)
      await settle()
      assert.equal(overlays.dialogs().length, 1, name + ': open')
      assert.equal(form.getSnapshot().value[ONBOARDING_FIELD], undefined, name + ': the write at opening was refused')
      form.onboardingWrite = 'commit'
      await dismiss(overlays, live)
      await settle()
      assert.equal(overlays.dialogs().length, 0, name + ': closed')
      assert.deepEqual(form.onboardingSets, [true, true], name + ': the dismissal writes the record again')
      assert.equal(form.getSnapshot().value[ONBOARDING_FIELD], true, name + ': saved in the profile')
      assert.equal((await restart(form)).overlays.dialogs().length, 0, name + ': not shown after a restart')
    }
  } finally { net.restore() }
})

test('MS-49c [State saved] a profile with onboardingSeen: true never renders the window, not even while the form loads (no flash)', T, async () => {
  const form = fakeForm({ status: 'loading', value: undefined, writable: false })
  const env = await boot({ form, storage: memoryStorage() })
  await mountStar(env)
  const overlays = await mountOverlays(env)
  let rendered = overlays.dialogs().length
  await act(() => { form.publish({ status: 'ready', value: { newMode: 'plan', [ONBOARDING_FIELD]: true }, writable: true }) })
  rendered += overlays.dialogs().length
  await settle()
  rendered += overlays.dialogs().length
  assert.equal(rendered, 0, 'never rendered')
  assert.deepEqual(form.onboardingSets, [], 'nothing written')
})

test('MS-49d [State migration] a browser that recorded it in localStorage before keeps it closed and copies the record to the profile', T, async () => {
  const storage = memoryStorage()
  storage.setItem('dsh-easy-prompt.onboarding-shown', '1')
  const form = fakeForm()
  const env = await boot({ form, storage })
  await mountStar(env)
  assert.equal((await mountOverlays(env)).dialogs().length, 0, 'not shown')
  await settle()
  assert.deepEqual(form.onboardingSets, [true], 'copied to the profile')
  assert.equal((await restart(form)).overlays.dialogs().length, 0, 'and not shown after a restart on a new origin')
})

// ================================================================ settings page (R9)

test('MS-50 [EP settings hint] the mode row shows the drag hint; the model row does not', T, async () => {
  const env = await boot({ form: fakeForm({ value: { newMode: 'plan', modelSource: 'conversation' } }) })
  const section = await mountSection(env)
  assert.ok(textOf(section.renderer.root).includes(KEY.settingsHint), 'the section shows the drag hint')
  const modeControl = section.modeControl()
  assert.ok(modeControl !== undefined, 'the mode SegmentedControl is rendered')
  let row = modeControl.parent
  while (row !== null && !textOf(row).includes(KEY.settingsHint)) row = row.parent
  assert.ok(row !== null, 'an ancestor of the mode control holds the hint')
  assert.equal(row.findAll((n) => n === section.sourceControl()).length, 0, 'the hint sits in the mode row, not around the model row')
})

test('MS-51 [State settings default] setMode + save changes the new-session default; the open session stays independent', T, async () => {
  const form = fakeForm({ value: { newMode: 'plan', modelSource: 'conversation' } })
  const env = await boot({ form })
  const live = await mountStar(env)
  const section = await mountSection(env)
  assert.equal(section.modeControl().props.value, 'plan', 'the setting shows the current default')
  assertShows(live, 'plan', 'the session starts from the current default')
  await act(() => { section.face.setMode('argument') })
  await act(() => { section.face.save() })
  await settle()
  assert.deepEqual(form.sets.filter(([field]) => field === MODE_FIELD), [[MODE_FIELD, 'argument']], 'settings explicitly save the profile default')
  assertShows(live, 'plan', 'changing the default does not change the open session')
  assert.equal(section.modeControl().props.value, 'argument')
  await drag(live, -DRAG_PX)
  assertShows(live, 'standard', 'the drag changes only this session')
  assert.equal(form.getSnapshot().value.newMode, 'argument', 'session mode never overwrites the configured default')
  assert.equal(section.modeControl().props.value, 'argument', 'the setting remains the default')
})

// ================================================================ locales (R10)

test('MS-60 [EP locales] zh and en define every new key with non-empty copy; the hold copy says 按住 / "hold" and the English copy names "Got it"', T, async () => {
  const env = await boot({ form: fakeForm() })
  const dicts = env.locales[NS]
  assert.ok(dicts !== undefined, 'the bundle registers its dictionaries')
  for (const lang of ['zh', 'en']) {
    for (const key of [...LOCALE_KEYS, ...Object.values(HINT_KEY)]) {
      assert.ok(typeof dicts[lang]?.[key] === 'string' && dicts[lang][key].trim().length > 0, lang + '.' + key)
    }
  }
  // The mode is picked by press-and-hold / slide on the mode bar, so the gesture copy names the hold.
  for (const key of ['starDragHintGeneric', 'onboardingDragGeneric', 'settingsModeDragHintGeneric']) {
    assert.ok(dicts.zh[key].includes('按住'), 'zh.' + key + ' mentions 按住')
    assert.match(dicts.en[key], /hold/i, 'en.' + key + ' mentions hold')
  }
  assert.match(dicts.en.onboardingDismiss, /got it/i)
})
