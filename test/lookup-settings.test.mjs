// Session-lookup settings (Config + readLiveSettings, the client settings section and its
// locale copy) and the composer button's draft attachments (lib/client.js).
//
// Techniques:
//  - BVA: sessionLookupRounds -1 / 0 / 10 / 11; non-integer 2.5; client field '', '0',
//    '10', '-1', '11', '2.5'.
//  - EP: readLiveSettings inputs (missing, valid plain, out-of-range plain, non-number);
//    locale (en, zh); attachments (none, some, serializer rejects, service missing).
//  - State transition: idle -> done -> Retry (capsule) and idle -> error -> Retry (bubble),
//    each re-sending the attachments.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import React from 'react'
import TestRenderer from 'react-test-renderer'
import { Config, readLiveSettings } from '../lib/config.js'

const require = createRequire(import.meta.url)
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const DEFAULT_LOOKUP_ROUNDS = 3
const MAX_LOOKUP_ROUNDS = 10

// ================================================================ Config / readLiveSettings (G1)

test('LS-01 [EP default] sessionLookupRounds defaults to 3', () => {
  assert.equal(readLiveSettings(Config({})).sessionLookupRounds, DEFAULT_LOOKUP_ROUNDS)
})

test('LS-02 [BVA valid] the schema accepts 0, 1, 3, 9 and 10 lookup rounds', () => {
  for (const rounds of [0, 1, 3, 9, MAX_LOOKUP_ROUNDS]) {
    assert.doesNotThrow(() => Config({ sessionLookupRounds: rounds }), String(rounds))
    assert.equal(readLiveSettings(Config({ sessionLookupRounds: rounds })).sessionLookupRounds, rounds, String(rounds))
  }
})

test('LS-03 [BVA 11] the schema rejects 11 lookup rounds', () => {
  assert.throws(() => Config({ sessionLookupRounds: MAX_LOOKUP_ROUNDS + 1 }))
})

test('LS-04 [BVA -1] the schema rejects -1 lookup rounds', () => {
  assert.throws(() => Config({ sessionLookupRounds: -1 }))
})

test('LS-05 [EP non-integer] the schema rejects 2.5 lookup rounds', () => {
  assert.throws(() => Config({ sessionLookupRounds: 2.5 }))
})

test('LS-06 [EP plain valid] readLiveSettings reads a valid plain sessionLookupRounds as is', () => {
  assert.equal(readLiveSettings({ sessionLookupRounds: 0 }).sessionLookupRounds, 0)
  assert.equal(readLiveSettings({ sessionLookupRounds: 7 }).sessionLookupRounds, 7)
  assert.equal(readLiveSettings({ sessionLookupRounds: 10 }).sessionLookupRounds, 10)
})

test('LS-07 [EP plain missing/invalid] readLiveSettings falls back to 3 for missing, out-of-range or non-number values', () => {
  assert.equal(readLiveSettings({}).sessionLookupRounds, DEFAULT_LOOKUP_ROUNDS)
  for (const value of [99, 11, -1, 'x', 2.5, null]) {
    assert.equal(readLiveSettings({ sessionLookupRounds: value }).sessionLookupRounds, DEFAULT_LOOKUP_ROUNDS, JSON.stringify(value))
  }
})

test('LS-08 [State] a saved round count is read at call time', () => {
  let rounds = 3
  const raw = { sessionLookupRounds: { get: () => rounds } }
  assert.equal(readLiveSettings(raw).sessionLookupRounds, 3)
  rounds = 0
  assert.equal(readLiveSettings(raw).sessionLookupRounds, 0)
})

// ================================================================ client harness

/** Execute the built bundle and capture its module loader payload. */
async function loadClient(windowExtras = {}, extraRequire = {}) {
  let captured = null
  globalThis.window = { __ModuleLoader__: { load: (m) => { captured = m } }, setTimeout, clearTimeout, ...windowExtras }
  await import('../lib/client.js?cachebust=' + String(Date.now()) + Math.random())
  assert.ok(captured !== null, 'bundle must call window.__ModuleLoader__.load')
  return captured.factory((id) => {
    if (id in extraRequire) return extraRequire[id]
    if (id === 'react') return React
    if (id === 'react-dom') return require('react-dom')
    if (id === 'react/jsx-runtime') return require('react/jsx-runtime')
    if (id === 'react-dom/client') return require('react-dom/client')
    throw new Error('unexpected external: ' + id)
  })
}

/** A fake cordis context; `services` answers ctx.get, `dict` backs the bound translator. */
function fakeCtx(services = {}, dict = {}) {
  const registered = []
  const locales = {}
  const ctx = {
    slots: {
      inject(_seat, fn) { const it = fn(); if (it !== undefined && typeof it.next === 'function') it.next(); return () => {} },
      register(options, component) { registered.push({ options, component }); return () => {} },
    },
    locale: {
      register(ns, d) { locales[ns] = d; return () => {} },
      bind() { return (key) => (dict[key] !== undefined ? dict[key] : key) },
    },
    effect(fn) { return fn() },
    get(name) { return services[name] },
  }
  return { ctx, registered, locales }
}

/** Fake host settings primitives (same contract as dsh-client-ui-primitives, as in client.test.mjs). */
function fakePrimitives(onSave, { shellState, onSpecs } = {}) {
  class SettingsFormModel {
    constructor(scope, specs) {
      this.scope = scope
      this.specs = new Map(specs.map((spec) => [spec.field, spec]))
      this.staged = new Map()
      this.listeners = new Set()
      onSpecs?.(specs)
    }
    bind(project) {
      let snap = project()
      const fire = () => { snap = project(); for (const l of this.listeners) l() }
      this.fire = fire
      return { getSnapshot: () => snap, subscribe: (l) => { this.listeners.add(l); return () => this.listeners.delete(l) } }
    }
    shell() { return { available: true, writable: true, dirty: this.staged.size > 0, invalid: false, saving: false, failed: false, ...shellState } }
    field(name) {
      const value = this.scope.getSnapshot().value?.[name]
      const spec = this.specs.get(name)
      const text = this.staged.has(name) ? this.staged.get(name) : spec?.format?.(value) ?? String(value ?? '')
      return { text, overridden: false, invalid: false }
    }
    actions() {
      return {
        edit: (f, text) => { this.staged.set(f, text); this.fire() },
        resetField: () => {},
        save: () => {
          const values = Object.fromEntries([...this.staged].map(([field, text]) => {
            const parse = this.specs.get(field)?.parse
            if (parse === undefined) return [field, text]
            const edit = parse(text)
            assert.equal(edit?.kind, 'set')
            return [field, edit.value]
          }))
          onSave?.(values)
        },
        discard: () => { this.staged.clear(); this.fire() },
      }
    }
    dispose() {}
  }
  const SettingsForm = (props) => React.createElement('form', { 'data-invalid': String(props.state.invalid) }, props.children)
  const SegmentedControl = (props) => React.createElement('div', { 'data-segmented': props.id, 'data-value': props.value })
  const Switch = (props) => React.createElement('button', { role: 'switch', 'aria-checked': props.checked, 'aria-label': props.label, disabled: props.disabled, onClick: () => props.onChange(!props.checked) })
  return { SettingsFormModel, settingsTextField: (field) => ({ field }), settingsNumberField: (field) => ({ field }), SettingsForm, SegmentedControl, Switch }
}

async function registerWithSettings(value, primitives) {
  const module = await loadClient({}, { '@deepseek-ai/dsh-client-ui-primitives': primitives })
  const scope = { getSnapshot: () => ({ status: 'ready', value, writable: true }), subscribe: () => () => {} }
  const { ctx, registered } = fakeCtx({
    configForms: { get: () => scope, whileServed: (_ns, register) => register() },
    remote: { get session() { throw new Error('cannot get property "remote.session" without inject') } },
    'remote.session': { modelCatalog: async () => ({ ok: true, value: { groups: [] } }) },
  })
  await TestRenderer.act(async () => { module.apply(ctx) })
  return registered
}

/** Boot with a served settings scope and return the registered settings section. */
async function bootWithSettings(value, onSave, options) {
  const registered = await registerWithSettings(value, fakePrimitives(onSave, options))
  const entry = registered.find((r) => r.options.name === 'plugins.bundle.config')
  assert.ok(entry !== undefined, 'the settings section is registered')
  return entry
}

async function mount(Component, props, options) {
  let renderer = null
  await TestRenderer.act(async () => { renderer = TestRenderer.create(React.createElement(Component, props), options) })
  return renderer
}

async function mountSection(entry, options) {
  const face = entry.options.inject()
  const store = face.hooks.settingsState
  const props = { ...face, view: 'page', t: (k) => k, useSettingsState: (sel) => sel(store.getSnapshot()) }
  delete props.hooks
  const renderer = await mount(entry.component, props, options)
  const rerender = async () => { await TestRenderer.act(async () => { renderer.update(React.createElement(entry.component, props)) }) }
  const numberInputs = () => renderer.root.findAll((n) => n.type === 'input' && n.props.type === 'number')
  return { face, store, renderer, rerender, numberInputs }
}

// ================================================================ settings section (G2)

test('LS-09 [EP layout] the settings section shows only current controls, in order', async () => {
  const value = {
    newMode: 'standard', modelSource: 'dedicated',
    legacyPromptCompatibility: true, defaultMode: 'detailed',
    completionAnswers: 8, completionRounds: 7, completionWebSearch: true,
  }
  let specs
  const { face, store, renderer, numberInputs } = await mountSection(await bootWithSettings(value, undefined, { onSpecs: (fields) => { specs = fields } }))
  assert.deepEqual(numberInputs().map((n) => n.props['aria-label']), ['settingsMaxQuestions', 'settingsLookupRounds'])
  const switches = renderer.root.findAll((n) => n.type === 'button' && n.props.role === 'switch')
  assert.deepEqual(switches.map((n) => n.props['aria-label']), ['settingsRefineAndSend', 'settingsAutoInspiration', 'settingsMultiDrafts', 'settingsSidebarRefineStatus'])
  const labels = ['settingsMode', 'settingsModel', 'settingsPickModel', 'settingsRefineAndSend', 'settingsShortcut', 'settingsMaxQuestions', 'settingsLookupRounds', 'settingsAutoInspiration', 'settingsMultiDrafts', 'settingsSidebarRefineStatus']
  const text = JSON.stringify(renderer.toJSON())
  const positions = labels.map((label) => text.indexOf('"' + label + '"'))
  assert.ok(positions[0] >= 0)
  for (let i = 1; i < labels.length; i += 1) assert.ok(positions[i] > positions[i - 1], labels[i - 1] + ' before ' + labels[i])
  assert.doesNotMatch(text, /settingsPromptCompatibility|settingsCompletion/u)
  assert.deepEqual(specs.filter((spec) => ['maxQuestions', 'sessionLookupRounds'].includes(spec.field)).map((spec) => spec.field), ['maxQuestions', 'sessionLookupRounds'])
  for (const field of ['legacyPromptCompatibility', 'defaultMode', 'completionAnswers', 'completionRounds', 'completionWebSearch']) {
    assert.ok(!specs.some((spec) => spec.field === field), field + ' is not registered')
    assert.equal(Object.hasOwn(store.getSnapshot(), field), false, field + ' is not projected')
  }
  for (const action of ['setLegacyPromptCompatibility', 'setCompletionCandidateAnswers', 'setCompletionRounds', 'setCompletionWebSearch']) {
    assert.equal(Object.hasOwn(face, action), false)
  }
})

test('settings registration requires each host primitive, without affecting the composer', async () => {
  for (const name of Object.keys(fakePrimitives())) {
    for (const missing of [undefined, null]) {
      const primitives = fakePrimitives()
      if (missing === undefined) delete primitives[name]
      else primitives[name] = missing
      const registered = await registerWithSettings({}, primitives)
      assert.equal(registered.some((r) => r.options.name === 'plugins.bundle.config'), false, name + ': ' + String(missing))
      assert.ok(registered.some((r) => r.options.id === 'dsh-easy-prompt-button'), name + ': composer registered')
    }
  }
})

test('settings switches are disabled in read-only or saving forms', async () => {
  for (const [shellState, disabled] of [[{}, false], [{ writable: false }, true], [{ saving: true }, true]]) {
    const { renderer } = await mountSection(await bootWithSettings({}, undefined, { shellState }))
    const switches = renderer.root.findAll((n) => n.type === 'button' && n.props.role === 'switch')
    assert.equal(switches.length, 4)
    for (const sw of switches) assert.equal(Boolean(sw.props.disabled), disabled, sw.props['aria-label'] + ': ' + JSON.stringify(shellState))
  }
})

test('sidebar status defaults on and stages a boolean until Save or Discard', async () => {
  const field = 'showSidebarRefineStatus'
  assert.equal(Config({})[field].get(), true)
  assert.equal(Config({ [field]: false })[field].get(), false)
  assert.throws(() => Config({ [field]: 'false' }))

  const saved = []
  const { face, store, renderer, rerender } = await mountSection(await bootWithSettings({}, (fields) => saved.push(fields)))
  const toggle = () => renderer.root.findByProps({ role: 'switch', 'aria-label': 'settingsSidebarRefineStatus' })
  assert.equal(toggle().props['aria-checked'], true)
  await TestRenderer.act(async () => toggle().props.onClick())
  await rerender()
  assert.equal(toggle().props['aria-checked'], false)
  assert.equal(store.getSnapshot().dirty, true)
  assert.deepEqual(saved, [])
  await TestRenderer.act(async () => face.discard())
  await rerender()
  assert.equal(toggle().props['aria-checked'], true)
  assert.equal(store.getSnapshot().dirty, false)
  await TestRenderer.act(async () => toggle().props.onClick())
  await TestRenderer.act(async () => face.save())
  assert.deepEqual(saved, [{ [field]: false }])
})

test('the multi-draft switch defaults off and stages changes until Save', async () => {
  const saved = []
  const h = await mountSection(await bootWithSettings({}, (fields) => saved.push(fields)))
  const toggle = () => h.renderer.root.findByProps({ role: 'switch', 'aria-label': 'settingsMultiDrafts' })
  assert.equal(toggle().props['aria-checked'], false)
  await TestRenderer.act(async () => toggle().props.onClick())
  await h.rerender()
  assert.equal(toggle().props['aria-checked'], true)
  assert.deepEqual(saved, [])
  await TestRenderer.act(async () => h.face.discard())
  await h.rerender()
  assert.equal(toggle().props['aria-checked'], false)
  await TestRenderer.act(async () => toggle().props.onClick())
  await TestRenderer.act(async () => h.face.save())
  assert.deepEqual(saved, [{ multiDraftsEnabled: true }])
  await TestRenderer.act(async () => h.renderer.unmount())
})

test('LS-10 [EP lookup field] the second number input is the lookup-round field: placeholder 3, min 0, max 10', async () => {
  const { numberInputs } = await mountSection(await bootWithSettings({ newMode: 'standard', modelSource: 'conversation' }))
  const field = numberInputs()[1]
  assert.equal(field.props.placeholder, '3')
  assert.equal(Number(field.props.min), 0)
  assert.equal(Number(field.props.max), MAX_LOOKUP_ROUNDS)
})

test('LS-11 [EP question field] the first number input has placeholder 5, min 1 and no max', async () => {
  const { numberInputs } = await mountSection(await bootWithSettings({ newMode: 'standard', modelSource: 'conversation' }))
  const field = numberInputs()[0]
  assert.equal(field.props.placeholder, '5')
  assert.equal(Number(field.props.min), 1)
  assert.equal(field.props.max, undefined)
})

test('LS-12 [EP edit] setLookupRounds edits the lookup field and the store snapshot', async () => {
  const { face, store, rerender, numberInputs } = await mountSection(await bootWithSettings({ newMode: 'standard', modelSource: 'conversation' }))
  assert.equal(typeof face.setLookupRounds, 'function')
  await TestRenderer.act(async () => { face.setLookupRounds('7') })
  await rerender()
  assert.equal(String(store.getSnapshot().lookupRounds), '7')
  assert.equal(String(numberInputs()[1].props.value), '7')
  assert.notEqual(String(numberInputs()[0].props.value), '7', 'the question cap is untouched')
})

test('LS-13 [EP saved value] the lookup field shows the saved round count', async () => {
  const { store, numberInputs } = await mountSection(await bootWithSettings({ newMode: 'standard', modelSource: 'conversation', sessionLookupRounds: 4 }))
  assert.equal(String(store.getSnapshot().lookupRounds), '4')
  assert.equal(String(numberInputs()[1].props.value), '4')
})

test('LS-14 [EP input event] typing in the lookup field updates the snapshot', async () => {
  const { store, rerender, numberInputs } = await mountSection(await bootWithSettings({ newMode: 'standard', modelSource: 'conversation' }))
  await TestRenderer.act(async () => { numberInputs()[1].props.onChange({ target: { value: '2' }, currentTarget: { value: '2' } }) })
  await rerender()
  assert.equal(String(store.getSnapshot().lookupRounds), '2')
})

/** Set the lookup field to each text and assert the section's invalid flag. */
async function assertLookupValidity(cases) {
  const { face, store, rerender } = await mountSection(await bootWithSettings({ newMode: 'standard', modelSource: 'conversation' }))
  for (const [text, invalid] of cases) {
    await TestRenderer.act(async () => { face.setLookupRounds(text) })
    await rerender()
    assert.equal(store.getSnapshot().invalid, invalid, JSON.stringify(text))
  }
}

test('LS-15 [BVA valid] lookup rounds "", "0" and "10" can be saved', async () => {
  await assertLookupValidity([['', false], ['0', false], ['10', false]])
})

test('LS-16 [BVA invalid] lookup rounds "-1", "11" and "2.5" block the save', async () => {
  await assertLookupValidity([['-1', true], ['11', true], ['2.5', true]])
})

test('LS-17 [State] an invalid lookup value fixed back to a valid one unblocks the save', async () => {
  await assertLookupValidity([['11', true], ['10', false], ['-1', true], ['0', false]])
})

// ================================================================ locale (G3)

test('LS-18 [EP en/zh] both locales carry the lookup-round and attachment copy', async () => {
  const module = await loadClient()
  const { ctx, locales } = fakeCtx()
  await TestRenderer.act(async () => { module.apply(ctx) })
  const dict = locales['dsh-easy-prompt']
  assert.ok(dict !== undefined, 'the plugin registers its locale namespace')
  for (const lang of ['en', 'zh']) {
    for (const key of ['settingsLookupRounds', 'settingsLookupRoundsHint', 'settingsMultiDrafts', 'settingsMultiDraftsHint', 'err_ATTACHMENTS']) {
      assert.ok(typeof dict[lang]?.[key] === 'string' && dict[lang][key].length > 0, lang + '.' + key)
    }
  }
  assert.equal(dict.en.err_ATTACHMENTS, 'The attachments are not ready yet (a file may still be uploading); try again shortly')
})

// ================================================================ composer button attachments (H)

const ORIGINAL = '把那个接口加上限流'
const REWRITTEN = '为登录接口增加按 IP 的限流，每分钟 60 次。'
const SERIALIZED = [{ type: 'image', mediaType: 'image/png', data: 'AAAA', name: 'shot.png' }, { type: 'file', receiptId: 'r1' }]
const EN_NOT_READY = 'The attachments are not ready yet (a file may still be uploading); try again shortly'
const meta = { mode: 'standard', model: 'p/m', ratio: 1.4, ratioLabel: '1.4x', elapsedMs: 2100, anchors: { total: 0, kept: 0, reinjected: 0 }, note: '', contextUsed: 'none' }
const okReply = () => ({ json: async () => ({ ok: true, text: REWRITTEN, meta }) })
const failReply = () => ({ json: async () => ({ ok: false, code: 'UPSTREAM_X', message: 'gateway exploded' }) })

/** A conversation service whose serializer records the ids it was asked for. */
function fakeConversation(result = { attachments: SERIALIZED }) {
  const asked = []
  return {
    asked,
    serializeDraftAttachments: async (ids) => {
      asked.push(ids)
      if (result instanceof Error) throw result
      return result
    },
  }
}

/** Boot the bundle with optional host services and a translator dictionary. */
async function bootButton(services = {}, dict = {}) {
  const module = await loadClient()
  const { ctx, registered } = fakeCtx(services, dict)
  await TestRenderer.act(async () => { module.apply(ctx) })
  const entry = registered.find((r) => r.options.id === 'dsh-easy-prompt-button')
  const bar = registered.find((r) => r.options.id === 'dsh-easy-prompt-bar').component
  return { entry, button: entry.component, bar }
}

/** Install a fetch stub answering from `replies`; records parsed bodies. */
function stubFetch(replies) {
  const sent = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body) })
    const next = replies.shift()
    if (next === undefined) throw new Error('unexpected extra request')
    return next()
  }
  return { sent, restore: () => { globalThis.fetch = original } }
}

const flush = async () => { await TestRenderer.act(async () => { for (let i = 0; i < 5; i += 1) await new Promise((r) => setImmediate(r)) }) }

/**
 * Mount the composer button the way the host does: the slot's inject() output merged with
 * the input seat props, over a live draft with attachment ids; plus the status bar.
 */
async function mountComposer(env, { attachmentIds = ['a1', 'a2'], idsAbsent = false, injected = true } = {}) {
  const live = { draft: ORIGINAL, attachmentIds, written: [] }
  const actions = { setDraft: (text) => { live.draft = text; live.written.push(text) } }
  const base = injected ? env.entry.options.inject('s1') : { sessionId: 's1' }
  // idsAbsent models an older host whose input state has no attachmentIds key at all.
  const state = () => (idsAbsent ? { draft: live.draft, phase: 'plain' } : { draft: live.draft, attachmentIds: live.attachmentIds, phase: 'plain' })
  const props = () => ({ ...base, useInput: (sel) => sel(state()), inputActions: actions, t: (k) => k })
  live.button = await mount(env.button, props())
  live.bar = await mount(env.bar, { sessionId: 's1', t: (k) => k })
  live.rerender = async () => { await TestRenderer.act(async () => { live.button.update(React.createElement(env.button, props())) }) }
  live.find = (className) => live.button.root.findAllByProps({ className })
  live.click = async () => { await TestRenderer.act(async () => { await live.find('dsep-btn')[0].props.onClick() }); await flush() }
  live.barText = () => JSON.stringify(live.bar.toJSON())
  return live
}

test('LS-19 [EP inject] the button entry injects the session id and an attachment serializer', async () => {
  const conversation = fakeConversation()
  const env = await bootButton({ conversation })
  const face = env.entry.options.inject('s9')
  assert.equal(face.sessionId, 's9')
  assert.equal(typeof face.serializeAttachments, 'function')
})

test('LS-20 [EP serializer] serializeAttachments asks the conversation service and resolves to its attachments', async () => {
  const conversation = fakeConversation()
  const env = await bootButton({ conversation })
  const out = await env.entry.options.inject('s1').serializeAttachments(['a1', 'a2'])
  assert.deepEqual(conversation.asked, [['a1', 'a2']])
  assert.deepEqual(out, SERIALIZED)
})

test('LS-21 [EP service missing] serializeAttachments resolves to [] without a conversation service', async () => {
  const env = await bootButton({})
  assert.deepEqual(await env.entry.options.inject('s1').serializeAttachments(['a1']), [])
})

test('LS-22 [EP some attachments] a click with attachment ids posts the serialized attachments with the draft', async () => {
  const conversation = fakeConversation()
  const env = await bootButton({ conversation })
  const net = stubFetch([okReply])
  try {
    const live = await mountComposer(env)
    await live.click()
    assert.equal(net.sent.length, 1)
    assert.equal(net.sent[0].url, '/dsh-easy-prompt/api/improve')
    const { clientId, ...body } = net.sent[0].body
    assert.match(clientId, /^[a-f0-9]{32}$/)
    assert.deepEqual(body, { sessionId: 's1', text: ORIGINAL, mode: 'standard', attachments: SERIALIZED })
    assert.deepEqual(conversation.asked, [['a1', 'a2']])
    assert.deepEqual(live.written, [REWRITTEN])
  } finally { net.restore() }
})

test('LS-23 [BVA no attachments] a click without attachment ids posts no attachments key and never serializes', async () => {
  const conversation = fakeConversation()
  const env = await bootButton({ conversation })
  const net = stubFetch([okReply])
  try {
    const live = await mountComposer(env, { attachmentIds: [] })
    await live.click()
    assert.equal(net.sent.length, 1)
    assert.equal('attachments' in net.sent[0].body, false)
    assert.equal(conversation.asked.length, 0)
  } finally { net.restore() }
})

test('LS-24 [EP ids absent] a host input state without attachmentIds posts no attachments key', async () => {
  const conversation = fakeConversation()
  const env = await bootButton({ conversation })
  const net = stubFetch([okReply])
  try {
    const live = await mountComposer(env, { idsAbsent: true })
    await live.click()
    assert.equal(net.sent.length, 1)
    assert.equal('attachments' in net.sent[0].body, false)
    assert.equal(conversation.asked.length, 0)
  } finally { net.restore() }
})

test('LS-25 [EP no serializer prop] attachment ids without a serializeAttachments prop post no attachments key', async () => {
  const env = await bootButton({ conversation: fakeConversation() })
  const net = stubFetch([okReply])
  try {
    const live = await mountComposer(env, { injected: false })
    await live.click()
    assert.equal(net.sent.length, 1)
    assert.equal('attachments' in net.sent[0].body, false)
  } finally { net.restore() }
})

test('LS-26 [EP serializer rejects] a still-uploading attachment makes no request and shows err_ATTACHMENTS', async () => {
  const conversation = fakeConversation(new Error('upload pending'))
  const env = await bootButton({ conversation }, { err_ATTACHMENTS: EN_NOT_READY })
  const net = stubFetch([okReply])
  try {
    const live = await mountComposer(env)
    await live.click()
    assert.equal(net.sent.length, 0, 'no fetch is made')
    assert.deepEqual(live.written, [], 'the draft is untouched')
    assert.ok(live.barText().includes(EN_NOT_READY), live.barText())
    const bubble = live.bar.root.findAll((n) => n.props.className === 'dsep-bar')
    assert.equal(bubble[0]?.props['data-kind'], 'error')
  } finally { net.restore() }
})

test('LS-27 [State done->retry] Retry on the Revert|Retry capsule re-sends the attachments', async () => {
  const conversation = fakeConversation()
  const env = await bootButton({ conversation })
  const net = stubFetch([okReply, okReply])
  try {
    const live = await mountComposer(env)
    await live.click()
    await live.rerender()
    assert.equal(live.find('dsep-retry').length, 1, 'the capsule shows Retry')
    await TestRenderer.act(async () => { live.find('dsep-retry')[0].props.onClick({ preventDefault() {}, stopPropagation() {} }) })
    await flush()
    assert.equal(net.sent.length, 2)
    assert.equal(net.sent[1].body.text, ORIGINAL)
    assert.deepEqual(net.sent[1].body.attachments, SERIALIZED)
  } finally { net.restore() }
})

test('LS-28 [State error->retry] Retry in the error bubble re-sends the attachments', async () => {
  const conversation = fakeConversation()
  const env = await bootButton({ conversation })
  const net = stubFetch([failReply, okReply])
  try {
    const live = await mountComposer(env)
    await live.click()
    const retry = live.bar.root.findAll((n) => n.props.className === 'dsep-bar-retry' && typeof n.type === 'string')
    assert.equal(retry.length, 1, 'the error bubble offers Retry')
    await TestRenderer.act(async () => { retry[0].props.onClick({ preventDefault() {}, stopPropagation() {} }) })
    await flush()
    assert.equal(net.sent.length, 2)
    assert.equal(net.sent[1].body.text, ORIGINAL)
    assert.deepEqual(net.sent[1].body.attachments, SERIALIZED)
    assert.deepEqual(live.written, [REWRITTEN])
  } finally { net.restore() }
})


test('conversation effort stages, discards and saves independently of dedicated effort', async () => {
  const saved = []
  const h = await mountSection(await bootWithSettings({ dedicatedReasoningEffort: 'high' }, (fields) => saved.push(fields)))
  const select = () => h.renderer.root.findByProps({ 'aria-label': 'settingsConversationEffort' })
  const stage = async (value) => {
    await TestRenderer.act(async () => select().props.onChange({ target: { value } }))
    await h.rerender()
  }
  await stage('xhigh')
  assert.equal(select().props.value, 'xhigh')
  assert.deepEqual(saved, [])
  await TestRenderer.act(async () => h.face.discard())
  await h.rerender()
  assert.equal(select().props.value, 'follow')
  await stage('max')
  await TestRenderer.act(async () => h.face.save())
  assert.deepEqual(saved, [{ conversationReasoningEffort: 'max' }])
  const reloaded = await mountSection(await bootWithSettings({ dedicatedReasoningEffort: 'high', ...saved[0] }))
  assert.equal(reloaded.store.getSnapshot().conversationEffort, 'max')
  await TestRenderer.act(async () => reloaded.face.setSource('dedicated'))
  await reloaded.rerender()
  assert.equal(reloaded.renderer.root.findAllByProps({ 'aria-label': 'settingsConversationEffort' }).length, 0)
  assert.equal(reloaded.store.getSnapshot().effort, 'high')
})

test('LS shortcut recorder saves valid keys and clear, supports cancellation, and ignores invalid keys', async () => {
  const saved = []
  let recordFocuses = 0
  const options = { createNodeMock: (element) => element.props.onKeyDown === undefined ? null : { focus: () => { recordFocuses += 1 } } }
  const h = await mountSection(await bootWithSettings({}, (fields) => saved.push(fields)), options)
  const act = TestRenderer.act
  const shortcutRow = (label) => h.renderer.root.findAllByProps({ className: 'dsep-set-shortcut' })
    .find((row) => row.findByProps({ className: 'dsep-set-shortcut-label' }).children.includes(label))
  const refine = () => shortcutRow('settingsShortcutRefine')
  const record = () => refine().find((node) => node.type === 'button' && typeof node.props.onKeyDown === 'function')
  const status = () => refine().findByProps({ role: 'status' }).children
  const key = (code, modifiers = {}) => {
    const nativeEvent = { code, key: code, ...modifiers }
    return act(async () => record().props.onKeyDown({ ...nativeEvent, nativeEvent, preventDefault() {}, stopPropagation() {} }))
  }
  assert.equal(h.store.getSnapshot().refineShortcut, 'Ctrl+P')
  assert.ok(h.renderer.root.findAllByType('span').some((node) => node.children.includes('Ctrl+P')))
  await act(async () => record().props.onClick())
  assert.deepEqual(status(), ['settingsShortcutWaiting'])
  await key('KeyK', { shiftKey: true })
  assert.deepEqual(status(), ['settingsShortcutInvalid'])
  assert.equal(h.store.getSnapshot().refineShortcut, 'Ctrl+P')
  await key('Escape')
  assert.equal(record().props['aria-label'], 'settingsShortcutRefine · settingsShortcutChange')
  await act(async () => record().props.onClick())
  await key('KeyK', { ctrlKey: true, isComposing: true })
  assert.equal(h.store.getSnapshot().refineShortcut, 'Ctrl+P')
  await key('KeyK', { ctrlKey: true })
  await h.rerender()
  assert.equal(h.store.getSnapshot().refineShortcut, 'Ctrl+K')
  assert.equal(h.store.getSnapshot().dirty, true, 'recording stages a change for Save')
  assert.deepEqual(saved, [], 'recording does not save immediately')
  await act(async () => h.face.save())
  assert.deepEqual(saved, [{ refineShortcut: 'Ctrl+K' }])
  await act(async () => h.face.discard())
  await h.rerender()
  assert.equal(h.store.getSnapshot().refineShortcut, 'Ctrl+P', 'discard restores the saved choice')
  const button = (label) => refine().findAllByType('button').find((b) => b.children.includes(label))
  await act(async () => button('settingsShortcutClear').props.onClick())
  assert.equal(recordFocuses, 1, 'clearing returns focus to Record')
  assert.equal(h.store.getSnapshot().refineShortcut, '')
  assert.equal(h.store.getSnapshot().dirty, true, 'Clear also waits for Save')
  await act(async () => h.face.save())
  assert.deepEqual(saved, [{ refineShortcut: 'Ctrl+K' }, { refineShortcut: '' }])

  const disabled = await mountSection(await bootWithSettings(saved[1], (fields) => saved.push(fields)), options)
  assert.equal(disabled.store.getSnapshot().refineShortcut, '', 'a saved empty binding stays disabled after reload')
  const restoredRefine = disabled.renderer.root.findAllByProps({ className: 'dsep-set-shortcut' })
    .find((row) => row.findByProps({ className: 'dsep-set-shortcut-label' }).children.includes('settingsShortcutRefine'))
  const restore = restoredRefine.findAllByType('button').find((b) => b.children.includes('settingsShortcutRestore'))
  await act(async () => restore.props.onClick())
  assert.equal(recordFocuses, 2, 'restoring also returns focus to Record')
  assert.equal(disabled.store.getSnapshot().refineShortcut, 'Ctrl+P')
  await act(async () => disabled.face.save())
  assert.deepEqual(saved[2], { refineShortcut: 'Ctrl+P' })
})


test('the shortcut panel stages distinct actions and blocks duplicate bindings', async () => {
  const saved = []
  const h = await mountSection(await bootWithSettings({ refineShortcut: 'Ctrl+K' }, (fields) => saved.push(fields)))
  const act = TestRenderer.act
  const rows = () => h.renderer.root.findAllByProps({ className: 'dsep-set-shortcut' })
  const send = () => rows()[1]
  const record = () => send().find((node) => node.type === 'button' && typeof node.props.onKeyDown === 'function')
  const bind = async (code) => {
    await act(() => record().props.onClick())
    const nativeEvent = { code, key: code, ctrlKey: true }
    await act(() => record().props.onKeyDown({ ...nativeEvent, nativeEvent, preventDefault() {}, stopPropagation() {} }))
    await h.rerender()
  }
  assert.deepEqual(rows().map((row) => row.findByProps({ className: 'dsep-set-shortcut-label' }).children[0]), ['settingsShortcutRefine', 'buttonSend', 'settingsShortcutNextDraft', 'revert', 'retry', 'iterate'])
  assert.equal(h.store.getSnapshot().refineAndSendShortcut, 'Ctrl+Shift+P')
  assert.ok(send().findAllByType('span').some((node) => node.children.includes('Ctrl+Shift+P')))
  assert.equal(h.store.getSnapshot().nextDraftShortcut, 'Ctrl+[')
  assert.ok(rows()[2].findAllByType('span').some((node) => node.children.includes('Ctrl+[')))
  await bind('KeyK')
  assert.equal(h.renderer.root.findByType('form').props['data-invalid'], 'true')
  assert.deepEqual(h.renderer.root.findByProps({ role: 'alert' }).children, ['settingsShortcutConflict'])
  await act(() => h.face.save())
  assert.deepEqual(saved, [])
  await bind('KeyJ')
  assert.equal(h.renderer.root.findByType('form').props['data-invalid'], 'false')
  await act(() => h.face.save())
  assert.deepEqual(saved, [{ refineAndSendShortcut: 'Ctrl+J' }])
  const restore = send().findAllByType('button').find((button) => button.children.includes('settingsShortcutRestore'))
  await act(() => restore.props.onClick())
  await h.rerender()
  assert.equal(h.store.getSnapshot().refineAndSendShortcut, 'Ctrl+Shift+P')
  assert.equal(h.store.getSnapshot().refineShortcut, 'Ctrl+K')
  await act(() => h.face.save())
  assert.deepEqual(saved[1], { refineAndSendShortcut: 'Ctrl+Shift+P' })
  await act(() => h.renderer.unmount())
})

test('the next-draft shortcut records Ctrl+[ as a physical bracket key and supports clear and restore', async () => {
  const saved = []
  const h = await mountSection(await bootWithSettings({ multiDraftsEnabled: true }, (fields) => saved.push(fields)))
  const act = TestRenderer.act
  const rows = () => h.renderer.root.findAllByProps({ className: 'dsep-set-shortcut' })
  const nextDraft = () => rows().find((row) => row.findByProps({ className: 'dsep-set-shortcut-label' }).children.includes('settingsShortcutNextDraft'))
  const record = () => nextDraft().find((node) => node.type === 'button' && typeof node.props.onKeyDown === 'function')
  const press = async (extra = {}) => {
    const nativeEvent = { code: 'BracketLeft', key: 'Escape', ctrlKey: true, ...extra }
    await act(() => record().props.onKeyDown({ ...nativeEvent, nativeEvent, preventDefault() {}, stopPropagation() {} }))
    await h.rerender()
  }
  assert.equal(h.store.getSnapshot().nextDraftShortcut, 'Ctrl+[')
  await act(() => record().props.onClick())
  await act(() => record().props.onKeyDown({
    code: 'KeyP', key: 'P', ctrlKey: true, nativeEvent: { code: 'KeyP', key: 'P', ctrlKey: true },
    preventDefault() {}, stopPropagation() {},
  }))
  await h.rerender()
  assert.equal(h.renderer.root.findByType('form').props['data-invalid'], 'true', 'the new binding participates in duplicate checks')
  await act(() => record().props.onClick())
  await press({ altKey: true })
  assert.equal(h.store.getSnapshot().nextDraftShortcut, 'Ctrl+Alt+[')
  assert.equal(h.renderer.root.findByType('form').props['data-invalid'], 'false')
  assert.equal(h.store.getSnapshot().dirty, true)
  assert.deepEqual(saved, [], 'a custom binding waits for Save')
  await act(() => h.face.save())
  assert.deepEqual(saved, [{ nextDraftShortcut: 'Ctrl+Alt+[' }])

  const clear = nextDraft().findAllByType('button').find((button) => button.children.includes('settingsShortcutClear'))
  await act(() => clear.props.onClick())
  assert.equal(h.store.getSnapshot().nextDraftShortcut, '')
  await act(() => h.face.save())
  assert.deepEqual(saved[1], { nextDraftShortcut: '' })

  const reloaded = await mountSection(await bootWithSettings(saved[1], (fields) => saved.push(fields)))
  const restored = reloaded.renderer.root.findAllByProps({ className: 'dsep-set-shortcut' })
    .find((row) => row.findByProps({ className: 'dsep-set-shortcut-label' }).children.includes('settingsShortcutNextDraft'))
  const restore = restored.findAllByType('button').find((button) => button.children.includes('settingsShortcutRestore'))
  await act(() => restore.props.onClick())
  assert.equal(reloaded.store.getSnapshot().nextDraftShortcut, 'Ctrl+[')
  await act(() => reloaded.face.save())
  assert.deepEqual(saved[2], { nextDraftShortcut: 'Ctrl+[' })
  await act(() => h.renderer.unmount())
  await act(() => reloaded.renderer.unmount())
})

test('an inactive next-draft binding does not conflict until multiple drafts are enabled', async () => {
  const saved = []
  const h = await mountSection(await bootWithSettings({
    multiDraftsEnabled: false, refineShortcut: 'Ctrl+K', nextDraftShortcut: 'Ctrl+K',
  }, (fields) => saved.push(fields)))
  const act = TestRenderer.act
  const form = () => h.renderer.root.findByType('form')
  const toggle = () => h.renderer.root.findByProps({ role: 'switch', 'aria-label': 'settingsMultiDrafts' })
  assert.equal(form().props['data-invalid'], 'false', 'the saved next-draft shortcut is inactive while its feature is off')
  await act(() => toggle().props.onClick())
  await h.rerender()
  assert.equal(form().props['data-invalid'], 'true', 'enabling multiple drafts activates duplicate validation')
  await act(() => h.face.save())
  assert.deepEqual(saved, [], 'an active duplicate prevents saving')
  await act(() => h.renderer.unmount())
})

test('turning off improve and send stages only the switch and keeps its binding', async () => {
  const saved = []
  const h = await mountSection(await bootWithSettings({ refineAndSendShortcut: 'Ctrl+J' }, (fields) => saved.push(fields)))
  const act = TestRenderer.act
  const toggle = () => h.renderer.root.findByProps({ role: 'switch', 'aria-label': 'settingsRefineAndSend' })
  const rows = () => h.renderer.root.findAllByProps({ className: 'dsep-set-shortcut' })
  const rowDisabled = () => rows().map((row) => row.findAllByType('button').every((button) => button.props.disabled))
  assert.equal(toggle().props['aria-checked'], true)
  assert.deepEqual(rowDisabled(), [false, false, false, false, false, false])
  await act(() => toggle().props.onClick())
  await h.rerender()
  assert.deepEqual(rowDisabled(), [false, true, false, false, false, false])
  assert.ok(rows()[1].findAllByType('span').some((node) => node.children.includes('Ctrl+J')))
  assert.deepEqual(saved, [])
  await act(() => h.face.save())
  assert.deepEqual(saved, [{ refineAndSend: false }])
  await act(() => h.face.discard())
  await h.rerender()
  assert.deepEqual(rowDisabled(), [false, false, false, false, false, false])
  await act(() => h.renderer.unmount())
})

test('result shortcuts start empty, save recorded combinations, and clear like other bindings', async () => {
  const saved = []
  const h = await mountSection(await bootWithSettings({}, (fields) => saved.push(fields)))
  const act = TestRenderer.act
  const controls = (label) => h.renderer.root.findAllByProps({ className: 'dsep-set-shortcut' })
    .find((row) => row.findByProps({ className: 'dsep-set-shortcut-label' }).children.includes(label))
  const record = async (label, code) => {
    const button = controls(label).find((node) => node.type === 'button' && typeof node.props.onKeyDown === 'function')
    await act(() => button.props.onClick())
    const nativeEvent = { code, key: code, ctrlKey: true }
    await act(() => button.props.onKeyDown({ ...nativeEvent, nativeEvent, preventDefault() {}, stopPropagation() {} }))
    await h.rerender()
  }
  const shortcuts = [['revert', 'KeyU'], ['retry', 'KeyJ'], ['iterate', 'KeyI']]
  for (const [label] of shortcuts) {
    assert.deepEqual(controls(label).findByProps({ className: 'dsep-set-shortcut-unset' }).children, ['settingsShortcutUnset'])
  }
  await record('revert', 'KeyP')
  assert.equal(h.renderer.root.findByType('form').props['data-invalid'], 'true', 'a result binding cannot shadow Improve')
  await act(() => h.face.save())
  assert.deepEqual(saved, [])
  for (const [label, code] of shortcuts) await record(label, code)
  assert.equal(h.renderer.root.findByType('form').props['data-invalid'], 'false')
  await act(() => h.face.save())
  assert.deepEqual(saved, [{ revertShortcut: 'Ctrl+U', retryShortcut: 'Ctrl+J', iterateShortcut: 'Ctrl+I' }])
  await act(() => h.renderer.unmount())

  const reloaded = await mountSection(await bootWithSettings(saved[0], (fields) => saved.push(fields)))
  const iterate = reloaded.renderer.root.findAllByProps({ className: 'dsep-set-shortcut' })
    .find((row) => row.findByProps({ className: 'dsep-set-shortcut-label' }).children.includes('iterate'))
  assert.deepEqual(iterate.findByProps({ className: 'dsep-set-sr-only' }).children, ['Ctrl+I'])
  const clear = iterate.findAllByType('button').find((button) => button.children.includes('settingsShortcutClear'))
  await act(() => clear.props.onClick())
  await act(() => reloaded.face.save())
  assert.deepEqual(saved[1], { iterateShortcut: '' })
  await act(() => reloaded.renderer.unmount())
})
