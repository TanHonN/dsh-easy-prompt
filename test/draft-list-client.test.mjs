import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import React from 'react'
import TestRenderer from 'react-test-renderer'

const require = createRequire(import.meta.url)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { act } = TestRenderer

async function loadClient(storage = new Map()) {
  let captured
  const listeners = new Map()
  globalThis.window = {
    __ModuleLoader__: { load: (module) => { captured = module } },
    localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => { storage.set(key, value) } },
    addEventListener(type, listener) {
      const set = listeners.get(type) ?? new Set()
      set.add(listener)
      listeners.set(type, set)
    },
    removeEventListener(type, listener) { listeners.get(type)?.delete(listener) },
    dispatchEvent(event) { for (const listener of listeners.get(event.type) ?? []) listener(event) },
  }
  await import('../lib/client.js?draft-list=' + String(Date.now()) + Math.random())
  return captured.factory((id) => {
    if (id === 'react') return React
    if (id === 'react-dom') return require('react-dom')
    if (id === 'react/jsx-runtime') return require('react/jsx-runtime')
    throw new Error('unexpected external: ' + id)
  })
}

function composer(sessionId = 'draft-session') {
  const state = { draft: '', phase: 'plain', draftRev: 0, attachmentIds: [], occurrences: [], claim: undefined }
  const submissions = []
  const submittedAttachments = []
  const releasedAttachments = []
  const notices = []
  const beganCommands = []
  const submittedClaims = []
  const focusCalls = []
  let occurrenceId = 0

  const detectOffsetToText = (offset) => {
    let result = offset
    for (const item of [...state.occurrences].sort((a, b) => a.offset - b.offset)) {
      const detectStart = item.offset - state.occurrences
        .filter((prior) => prior.offset < item.offset)
        .reduce((sum, prior) => sum + prior.length - 1, 0)
      if (detectStart < offset) result += item.length - 1
    }
    return result
  }
  const textOffsetToDetect = (offset) => {
    let result = offset
    for (const item of [...state.occurrences].sort((a, b) => a.offset - b.offset)) {
      if (item.offset >= offset) break
      result -= item.length - 1
    }
    return result
  }
  const updateDraft = (text) => {
    if (state.draft === text) return
    state.draft = text
    state.draftRev += 1
    state.occurrences = []
    state.claim = undefined
    state.phase = 'plain'
  }
  const actions = {
    setDraft: updateDraft,
    insertText: (text, span) => {
      if (span.draftRev !== state.draftRev || state.phase !== 'plain') return false
      const start = detectOffsetToText(span.start)
      const end = detectOffsetToText(span.end)
      const delta = text.length - (end - start)
      state.draft = state.draft.slice(0, start) + text + state.draft.slice(end)
      state.occurrences = state.occurrences.flatMap((item) => {
        const detectStart = textOffsetToDetect(item.offset)
        if (detectStart < span.end && detectStart + 1 > span.start) return []
        return [{ ...item, offset: item.offset >= end ? item.offset + delta : item.offset }]
      })
      state.draftRev += 1
      return true
    },
    submit: () => { submissions.push({ mode: 'queue', source: undefined }); state.phase = 'sending' },
  }
  const sessionInput = {
    state: { getSnapshot: () => state },
    setDraft: updateDraft,
    insertReference: (reference, span) => {
      if (span.draftRev !== state.draftRev || !['plain', 'claimed'].includes(state.phase)) return false
      const start = detectOffsetToText(span.start)
      const end = detectOffsetToText(span.end)
      const tail = state.draft.slice(end, end + 1)
      state.draft = state.draft.slice(0, start) + reference.clipboardText + (tail === ' ' ? '' : ' ') + state.draft.slice(end)
      state.occurrences.push({ ...reference, occurrenceId: ++occurrenceId, offset: start, length: reference.clipboardText.length })
      state.occurrences.sort((a, b) => a.offset - b.offset)
      state.draftRev += 1
      return true
    },
    beginCommand: (claim, span) => {
      if (span.draftRev !== state.draftRev || state.phase !== 'plain') return false
      beganCommands.push(claim)
      state.claim = claim
      state.phase = 'claimed'
      return true
    },
    submit: (mode, source) => {
      submissions.push({ mode, source })
      submittedAttachments.push([...state.attachmentIds])
      submittedClaims.push(state.claim)
      state.claim = undefined
      state.phase = 'sending'
    },
    addAttachments: (ids) => {
      if (!['plain', 'claimed'].includes(state.phase)) return false
      state.attachmentIds = [...state.attachmentIds, ...ids]
      return true
    },
    removeAttachment: (id) => {
      if (!['plain', 'claimed'].includes(state.phase)) return false
      const next = state.attachmentIds.filter((candidate) => candidate !== id)
      if (next.length === state.attachmentIds.length) return false
      state.attachmentIds = next
      return true
    },
    focus() { focusCalls.push(true) },
    notify: (level, text) => { notices.push({ level, text }) },
  }
  const props = () => ({
    sessionId,
    useInput: (selector) => selector(state),
    inputActions: actions,
    sessionInput,
    t: (key) => key,
  })
  const resolveClaim = async (token) => ({ token: token + ' ', name: token.slice(1) })
  const setText = (text) => { updateDraft(text) }
  const settleFailure = () => {
    const command = state.draft.match(/^\/[^\s]+\s/)
    state.claim = command === null ? undefined : { token: command[0] }
    state.phase = state.claim === undefined ? 'plain' : 'claimed'
  }
  const settleSuccess = () => {
    state.draft = ''
    state.attachmentIds = []
    state.phase = 'plain'
    state.draftRev += 1
    state.occurrences = []
    state.claim = undefined
  }
  const releaseDraftAttachment = (id) => { releasedAttachments.push(id) }
  return { state, submissions, submittedAttachments, releasedAttachments, notices, beganCommands, submittedClaims, focusCalls, actions, sessionInput, props, resolveClaim, setText, settleFailure, settleSuccess, releaseDraftAttachment }
}

/** Model the current DSH shell: only its semantic draft API exposes native quote nodes. */
function quoteComposer() {
  const c = composer()
  const { state, sessionInput } = c
  const setPlain = sessionInput.setDraft
  let quotes = []
  sessionInput.insertQuote = () => { throw new Error('the plugin should restore quotes with the semantic draft API') }
  sessionInput.setDraft = (value) => {
    const draft = typeof value === 'string' ? { text: value, references: [] } : value
    const priorRevision = state.draftRev
    setPlain(draft.text)
    if (priorRevision === state.draftRev) state.draftRev += 1
    if (draft.references.length !== 0 || state.occurrences.length !== 0) {
      state.occurrences = draft.references.map((reference, i) => ({ ...reference, occurrenceId: i + 1 }))
    }
    quotes = draft.quotes ?? []
  }
  Object.defineProperty(sessionInput, 'draftSnapshot', { get: () => ({
    text: state.draft, references: state.occurrences.map(({ occurrenceId: _, ...reference }) => reference),
    ...(quotes.length === 0 ? {} : { quotes }),
  }) })
  return { ...c, setQuoteDraft: sessionInput.setDraft }
}

async function boot(c, storage, multiDraftsEnabled = true, createNodeMock = () => null) {
  const module = await loadClient(storage)
  const registered = []
  const effectCleanups = new Map()
  const scope = {}
  let configValue = { multiDraftsEnabled }
  const configListeners = new Set()
  const configForm = {
    getSnapshot: () => ({ status: 'ready', value: configValue, writable: true }),
    subscribe(listener) { configListeners.add(listener); return () => configListeners.delete(listener) },
    async set(field, value) {
      configValue = { ...configValue, [field]: value }
      for (const listener of configListeners) listener()
      return true
    },
  }
  const configForms = { get: () => configForm }
  const conversation = { input: { for: () => c.sessionInput }, releaseDraftAttachment: c.releaseDraftAttachment }
  const inputTriggers = { sessionOf: () => ({ resolveClaim: (token, signal) => c.resolveClaim(token, signal) }) }
  const sessions = { scope: () => scope }
  const ctx = {
    slots: {
      inject(_seat, fn) { const it = fn(); if (it !== undefined && typeof it.next === 'function') it.next(); return () => {} },
      register(options, component) { registered.push({ options, component }); return () => {} },
    },
    locale: { register() { return () => {} }, bind() { return (key) => key } },
    effect(fn, label) {
      const result = fn()
      if (typeof result === 'function') effectCleanups.set(label, result)
      return result
    },
      get(name) {
        if (name === 'sessions') return sessions
        if (name === 'conversation') return conversation
        if (name === 'inputTriggers') return inputTriggers
        if (name === 'configForms') return configForms
        return undefined
      },
      inject(services, apply) { return services.includes('configForms') ? apply(ctx) : () => {} },
  }
  await act(async () => { module.apply(ctx) })
  const entry = registered.find((item) => item.options.id === 'dsh-easy-prompt-drafts')
  assert.ok(entry, 'draft list dock entry is registered')
  const injected = entry.options.inject('draft-session')
  let renderer
  const render = async () => act(async () => {
    if (renderer === undefined) renderer = TestRenderer.create(React.createElement(entry.component, { ...injected, ...c.props() }), { createNodeMock })
    else renderer.update(React.createElement(entry.component, { ...injected, ...c.props() }))
  })
  const rows = () => renderer.root.findAll((node) => node.type === 'li' && node.props.className === 'dsep-draft-row')
  const buttons = (row) => row.findAll((node) => node.type === 'button')
  const rowText = (i) => rows()[i].findByProps({ className: 'dsep-draft-text' }).children[0]
  const preview = (i) => buttons(rows()[i]).find((button) => button.props.className === 'dsep-draft-preview')
  const previewForText = (value) => preview(rows().findIndex((_, i) => rowText(i) === value))
  const click = (button) => act(async () => { if (!button.props.disabled) button.props.onClick() })
  await render()
  const unmountNow = () => {
    renderer.unmount()
    renderer = undefined
  }
  const unmount = () => act(async () => { unmountNow() })
  return {
    renderer, render, rows, buttons, rowText, preview, previewForText, click, unmount, unmountNow,
    disposeParkedAttachments: () => effectCleanups.get('dsh-easy-prompt: parked attachment cleanup')?.(),
    setMultiDraftsEnabled: (enabled) => configForm.set('multiDraftsEnabled', enabled),
  }
}

test('Ctrl+[ cycles drafts from the composer and list, wraps, and ignores unrelated or consumed keys', async () => {
  const c = composer()
  const listFocus = { insideDraftList: true, closest: () => null }
  const seat = {}
  const root = {
    isConnected: true,
    contains: (target) => target?.insideDraftList === true,
    closest: (selector) => selector === '[data-composer-seat]' ? seat : null,
  }
  const editor = { closest: (selector) => {
    if (['[data-composer-input][contenteditable="true"]', '[data-composer-input="true"]', '[contenteditable="true"]'].includes(selector)) return editor
    if (selector === '[data-composer-seat]') return seat
    return null
  } }
  const ui = await boot(c, undefined, true, (element) => element.props.className === 'dsep-drafts' ? root : null)
  const press = async (target, extra = {}) => {
    let preventedByShortcut = false
    const event = {
      type: 'keydown', target, code: 'BracketLeft', key: '[', ctrlKey: true, defaultPrevented: false,
      preventDefault() { preventedByShortcut = true; this.defaultPrevented = true }, repeat: false, ...extra,
    }
    await act(async () => { globalThis.window.dispatchEvent(event); await Promise.resolve() })
    return preventedByShortcut
  }
  try {
    c.setText('First draft')
    await ui.render()
    await ui.click(ui.previewForText('draftEmpty'))
    c.setText('Second draft')
    await ui.render()
    assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['First draft', 'draftEmpty'])

    assert.equal(await press(editor), true)
    assert.equal(c.state.draft, '', 'the next item is the single blank draft')
    assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['First draft', 'Second draft'], 'the active blank is hidden')
    assert.equal(c.focusCalls.length, 2, 'the shortcut reuses the existing composer focus behavior')
    c.setText('Third draft')
    await ui.render()
    assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['First draft', 'Second draft', 'draftEmpty'])

    assert.equal(await press(listFocus), true)
    assert.equal(c.state.draft, '', 'the shortcut advances to the hidden blank workbench item')
    assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['First draft', 'Second draft', 'Third draft'])
    assert.equal(await press(listFocus), true)
    assert.equal(c.state.draft, 'First draft', 'the shortcut wraps from the blank workbench item to the first draft')
    assert.equal(ui.rows().some((_, i) => ui.rowText(i) === 'First draft'), false, 'the current row is hidden')
    assert.equal(await press(editor), true)
    assert.equal(c.state.draft, 'Second draft')

    assert.equal(await press({ closest: () => null }), false, 'other UI does not trigger draft switching')
    const foreignSeat = {}
    const foreignEditor = { closest: (selector) => ['[data-composer-input][contenteditable="true"]', '[data-composer-input="true"]', '[contenteditable="true"]'].includes(selector)
      ? foreignEditor : selector === '[data-composer-seat]' ? foreignSeat : null }
    assert.equal(await press(foreignEditor), false, 'a different conversation composer is ignored')
    assert.equal(await press(editor, { defaultPrevented: true }), false, 'an earlier DSH handler keeps the key')
    assert.equal(await press(editor, { isComposing: true }), false, 'IME composition keeps the key')
    assert.equal(c.state.draft, 'Second draft')
  } finally { await ui.unmount() }
})

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })

test('multi-draft list is hidden when disabled and can be toggled without losing saved drafts', async () => {
  const c = composer()
  const ui = await boot(c, undefined, false)
  assert.equal(ui.rows().length, 0)
  await act(async () => { await ui.setMultiDraftsEnabled(true) })
  assert.equal(ui.rows().length, 0, 'the current blank item is hidden instead of duplicated in the list')
  c.setText('Keep this draft')
  await ui.render()
  assert.equal(ui.rowText(0), 'draftEmpty', 'a blank list item appears once the current item is nonempty')
  await act(async () => { await ui.setMultiDraftsEnabled(false) })
  assert.equal(ui.rows().length, 0)
  await act(async () => { await ui.setMultiDraftsEnabled(true) })
  assert.equal(ui.rowText(0), 'draftEmpty')
  await ui.unmount()
})

test('draft list keeps its accessible name without a visible heading row', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('A parked draft')
  await ui.render()
  const root = ui.renderer.root
  assert.equal(root.findByProps({ className: 'dsep-drafts' }).props['aria-label'], 'draftListTitle')
  assert.equal(root.findAllByProps({ className: 'dsep-drafts-head' }).length, 0)
  assert.equal(root.findAllByProps({ className: 'dsep-drafts-title' }).length, 0)
  await ui.unmount()
})

test('drafts start with one blank and keep exactly one blank while switching and clearing', async () => {
  const c = composer()
  const ui = await boot(c)
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), [], 'the only blank is the input box, so the list is hidden')

  c.setText('First task')
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['draftEmpty'], 'typing in the current blank reveals one blank list item')
  for (const row of ui.rows()) {
    assert.deepEqual(ui.buttons(row).map((button) => button.props.className), ['dsep-draft-preview'], 'each row exposes only the draft switch')
  }

  await ui.click(ui.previewForText('draftEmpty'))
  await ui.render()
  assert.equal(c.state.draft, '')
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['First task'], 'the prior current item is now parked and the selected blank is hidden')
  assert.equal(ui.preview(0).props['aria-current'], undefined, 'parked items are not shown as selected')
  assert.equal(c.focusCalls.length, 1, 'switching puts the focus back in the composer')
  assert.deepEqual(c.submissions, [], 'selecting a row never submits it')

  c.setText('Second task')
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['First task', 'draftEmpty'])

  c.setText('')
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['First task'], 'when the input is blank it is the only blank item')
  await ui.click(ui.previewForText('First task'))
  c.setText('')
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), [], 'a blank active draft is hidden and no spare blank remains')
})

test('Enter selects a draft only when released and never submits it', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('Keep editing this')
  await ui.render()
  let prevented = 0
  const enter = { key: 'Enter', nativeEvent: {}, preventDefault: () => { prevented++ } }
  await act(async () => { ui.previewForText('draftEmpty').props.onKeyUp(enter) })
  assert.equal(c.focusCalls.length, 0, 'a release that started elsewhere must not load a draft')
  await act(async () => {
    ui.previewForText('draftEmpty').props.onKeyDown(enter)
    ui.previewForText('draftEmpty').props.onKeyDown({ ...enter, repeat: true })
  })
  assert.equal(c.state.draft, 'Keep editing this', 'the down event and its repeats must not move focus')
  assert.equal(c.focusCalls.length, 0)
  await act(async () => { ui.previewForText('draftEmpty').props.onKeyUp(enter) })
  assert.equal(c.state.draft, '')
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['Keep editing this'])
  assert.equal(c.focusCalls.length, 1)
  assert.equal(prevented, 3)
  assert.deepEqual(c.submissions, [])
})

test('switching saves the latest native draft even if its preview has not rendered yet', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('Visible draft')
  await ui.render()
  c.setText('Latest native edit')
  await ui.click(ui.previewForText('draftEmpty'))
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['Latest native edit'])
  assert.equal(c.state.draft, '')
})

test('draft selection is disabled when the host exposes no draft writer', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('First saved prompt')
  await ui.render()
  await ui.click(ui.previewForText('draftEmpty'))
  await ui.render()
  c.setText('Current prompt')
  await ui.render()

  const originalProps = c.props
  c.props = () => ({ ...originalProps(), inputActions: {}, sessionInput: undefined, inputTriggers: undefined })
  await ui.render()

  assert.equal(ui.previewForText('First saved prompt').props.disabled, true)
  assert.equal(c.state.draft, 'Current prompt')
})

test('native send keeps failed drafts and folds a committed draft into one blank without loading another', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('Keep this prompt')
  await ui.render()
  await ui.click(ui.previewForText('draftEmpty'))
  c.setText('Send this prompt')
  await ui.render()

  c.sessionInput.submit('queue', 'enter')
  await ui.render()
  assert.equal(ui.previewForText('draftEmpty').props.disabled, true, 'switching is disabled while DSH submits')
  c.settleFailure()
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['Keep this prompt', 'draftEmpty'])
  assert.equal(c.state.draft, 'Send this prompt')

  c.sessionInput.submit('queue', 'click')
  c.settleSuccess()
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['Keep this prompt'], 'the committed active item is cleared, leaving only parked drafts')
  assert.equal(c.state.draft, '', 'settlement must not load another prompt into the editor')
  assert.deepEqual(c.submissions, [{ mode: 'queue', source: 'enter' }, { mode: 'queue', source: 'click' }])
})

test('a native send accepted while the panel is unmounted leaves the other drafts intact', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('Keep for after send')
  await ui.render()
  await ui.click(ui.previewForText('draftEmpty'))
  c.setText('Sent while the panel is away')
  await ui.render()
  c.sessionInput.submit('queue', 'enter')
  await ui.unmount()
  c.settleSuccess()
  await ui.render()

  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['Keep for after send'], 'the accepted active item is cleared while other drafts remain')
  assert.equal(c.state.draft, '')
})

test('a transient empty composer during native sending does not prune the saved active draft', async () => {
  const c = composer()
  const ui = await boot(c)
  c.state.draft = '/goal keep this command'
  c.state.phase = 'claimed'
  c.state.claim = { token: '/goal ' }
  c.state.draftRev += 1
  await ui.render()

  c.sessionInput.submit('queue', 'enter')
  c.state.draft = ''
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['draftEmpty'], 'the saved active command remains hidden while the host clears the editor transiently')

  c.state.draft = '/goal keep this command'
  c.settleFailure()
  await ui.render()
  assert.equal(c.state.phase, 'claimed')
  await ui.click(ui.previewForText('draftEmpty'))
  await ui.click(ui.previewForText('/goal keep this command'))
  await flush()
  assert.equal(c.state.claim?.token, '/goal ', 'switching back still restores the native claim')
})

test('a non-active slash draft restores the native command claim without submitting', async () => {
  const c = composer()
  const ui = await boot(c)
  c.state.draft = '/goal continue this task'
  c.state.phase = 'claimed'
  c.state.claim = { token: '/goal ' }
  c.state.draftRev += 1
  await ui.render()
  await ui.click(ui.previewForText('draftEmpty'))
  await ui.click(ui.previewForText('/goal continue this task'))
  await flush()

  assert.deepEqual(c.beganCommands, [{ token: '/goal ', name: 'goal' }])
  assert.deepEqual(c.submissions, [], 'submission is a separate action owned by DSH')
  c.sessionInput.submit('queue', 'enter')
  assert.deepEqual(c.submittedClaims, [{ token: '/goal ', name: 'goal' }])
})

test('replacing a native command chip with the same literal text does not restore the chip on draft switch', async () => {
  const c = composer()
  const ui = await boot(c)
  const text = '/goal keep this task'
  try {
    c.setText(text)
    c.state.phase = 'claimed'
    c.state.claim = { token: '/goal ' }
    await ui.render()
    // A native edit leaves the visible text unchanged, but removes its command node.
    c.state.phase = 'plain'
    c.state.claim = undefined
    c.state.draftRev += 1
    await ui.render()

    await ui.click(ui.previewForText('draftEmpty'))
    await ui.click(ui.previewForText(text))
    await flush()
    assert.equal(c.state.draft, text)
    assert.equal(c.state.phase, 'plain')
    assert.deepEqual(c.beganCommands, [])
    assert.deepEqual(c.submissions, [])
  } finally { await ui.unmount() }
})

test('an unresolved slash draft is retained without sending and survives another switch', async () => {
  const c = composer()
  c.resolveClaim = async () => undefined
  const ui = await boot(c)
  c.state.draft = '/missing retain this task'
  c.state.phase = 'claimed'
  c.state.claim = { token: '/missing ' }
  c.state.draftRev += 1
  await ui.render()
  await ui.click(ui.previewForText('draftEmpty'))
  await ui.click(ui.previewForText('/missing retain this task'))
  await flush()

  assert.deepEqual(c.submissions, [])
  assert.equal(c.state.draft, '/missing retain this task')
  assert.equal(ui.rowText(0), 'draftEmpty', 'the active unresolved draft is hidden in the composer')
  assert.deepEqual(c.notices, [{ level: 'error', text: 'draftRestoreFailed' }])

  c.resolveClaim = async (token) => ({ token: token + ' ', name: token.slice(1) })
  await ui.click(ui.previewForText('draftEmpty'))
  await ui.click(ui.previewForText('/missing retain this task'))
  await flush()
  assert.deepEqual(c.beganCommands, [{ token: '/missing ', name: 'missing' }])
  assert.deepEqual(c.submissions, [])
})

test('editing and returning to identical text invalidates a pending command-chip restore', async () => {
  const c = composer()
  const pending = Promise.withResolvers()
  c.resolveClaim = () => pending.promise
  const ui = await boot(c)
  const text = '/goal keep this task'
  try {
    c.setText(text)
    c.state.phase = 'claimed'
    c.state.claim = { token: '/goal ' }
    await ui.render()
    await ui.click(ui.previewForText('draftEmpty'))
    await ui.click(ui.previewForText(text))
    assert.equal(c.state.phase, 'plain', 'the saved command has been loaded but not yet claimed')

    c.setText(text + ' changed')
    c.setText(text)
    await ui.render()
    await ui.click(ui.previewForText('draftEmpty'))
    await ui.click(ui.previewForText(text))
    pending.resolve({ token: '/goal ', name: 'goal' })
    await flush()

    assert.equal(c.state.draft, text)
    assert.equal(c.state.phase, 'plain')
    assert.deepEqual(c.beganCommands, [])
    assert.deepEqual(c.submissions, [])
  } finally { await ui.unmount() }
})

test('a pending command restore cannot mark a different draft with the same text as a command', async () => {
  const c = composer()
  const pending = Promise.withResolvers()
  c.resolveClaim = () => pending.promise
  const text = '/goal keep this task'
  const storage = new Map([[storedDraftsKey, JSON.stringify({ activeId: 'blank', items: [
    { id: 'blank', snapshot: { text: '', references: [] } },
    { id: 'command', snapshot: { text, references: [], command: { token: '/goal ' } } },
    { id: 'literal', snapshot: { text, references: [] } },
  ] })]])
  const ui = await boot(c, storage)
  try {
    await ui.click(ui.preview(0))
    const revision = c.state.draftRev
    await ui.click(ui.previewForText(text))
    assert.equal(c.state.draftRev, revision, 'loading identical plain text need not change the editor revision')
    pending.resolve({ token: '/goal ', name: 'goal' })
    await flush()

    const saved = JSON.parse(storage.get(storedDraftsKey))
    assert.equal(saved.activeId, 'literal')
    assert.equal(saved.items.find((item) => item.id === 'literal').snapshot.command, undefined)
    assert.deepEqual(saved.items.find((item) => item.id === 'command').snapshot.command, { token: '/goal ' })
    assert.deepEqual(c.beganCommands, [])
  } finally { await ui.unmount() }
})

test('loading restores native command claims and references without changing punctuation', async () => {
  const c = composer()
  const ui = await boot(c)
  const ref = { source: 'file', ref: '/tmp/item', offset: 10, length: 5, label: 'item', clipboardText: '@item' }
  c.state.draft = '/goal use @item,next'
  c.state.draftRev += 1
  c.state.claim = { token: '/goal ' }
  c.state.phase = 'claimed'
  c.state.occurrences = [{ ...ref, occurrenceId: 1 }]
  await ui.render()
  assert.equal(ui.rows().length, 1, 'the active prompt stays in the composer and a single blank spare is listed')

  await ui.click(ui.previewForText('draftEmpty'))
  await ui.render()
  await ui.click(ui.previewForText('/goal use @item,next'))
  await ui.render()
  await flush()
  assert.equal(c.state.draft, '/goal use @item,next', 'temporary separator handling preserves punctuation exactly')
  assert.equal(c.state.occurrences.length, 1, 'the @ reference returns as a semantic chip')
  assert.equal(c.state.claim?.token, '/goal ', 'the slash command returns as a native command claim')
  assert.deepEqual(c.notices, [])
})

test('unmount aborts a pending slash-claim restore before it mutates the native input', async () => {
  const c = composer()
  let resolveClaim
  c.resolveClaim = () => new Promise((resolve) => { resolveClaim = resolve })
  const ui = await boot(c)
  c.state.draft = '/goal keep this command'
  c.state.phase = 'claimed'
  c.state.claim = { token: '/goal ' }
  c.state.draftRev += 1
  await ui.render()

  await ui.click(ui.previewForText('draftEmpty'))
  await ui.render()
  await ui.click(ui.previewForText('/goal keep this command'))
  await ui.render()
  assert.equal(typeof resolveClaim, 'function', 'loading a command starts asynchronous claim resolution')

  await ui.unmount()
  resolveClaim({ token: '/goal ', name: 'goal' })
  await flush()

  assert.deepEqual(c.beganCommands, [], 'an unmounted panel does not restore the late command claim')
  assert.deepEqual(c.notices, [], 'an unmounted panel does not publish a late error')
})

test('switching drafts cancels a pending command claim without touching the new draft', async () => {
  const c = composer()
  let pending
  c.resolveClaim = (_token, signal) => new Promise((resolve) => { pending = { signal, resolve } })
  const ui = await boot(c)
  c.state.draft = '/goal keep this command'
  c.state.phase = 'claimed'
  c.state.claim = { token: '/goal ' }
  c.state.draftRev += 1
  await ui.render()
  await ui.click(ui.previewForText('draftEmpty'))
  c.setText('Unrelated draft')
  await ui.render()

  await ui.click(ui.previewForText('/goal keep this command'))
  assert.equal(pending.signal.aborted, false)
  await ui.click(ui.previewForText('Unrelated draft'))
  assert.equal(pending.signal.aborted, true)
  pending.resolve({ token: '/goal ', name: 'goal' })
  await flush()

  assert.equal(c.state.draft, 'Unrelated draft')
  assert.equal(ui.rows().some((_, i) => ui.rowText(i) === 'Unrelated draft'), false, 'the selected draft is represented by the composer')
  assert.deepEqual(c.beganCommands, [])
  assert.deepEqual(c.notices, [])
})

test('multiple references survive loading when punctuation needs temporary spacing', async () => {
  const c = composer()
  const ui = await boot(c)
  const references = [
    { source: 'file', ref: '/tmp/one', offset: 7, length: 4, label: 'one', clipboardText: '@one' },
    { source: 'file', ref: '/tmp/two', offset: 12, length: 4, label: 'two', clipboardText: '@two' },
  ]
  c.state.draft = 'source @one,@two,end'
  c.state.draftRev += 1
  c.state.occurrences = references.map((reference, index) => ({ ...reference, occurrenceId: index + 1 }))
  await ui.render()

  await ui.click(ui.previewForText('draftEmpty'))
  await ui.render()
  await ui.click(ui.previewForText('source @one,@two,end'))
  await ui.render()
  await flush()

  assert.equal(c.state.draft, 'source @one,@two,end', 'loading keeps punctuation adjacent to both chips')
  assert.deepEqual(c.state.occurrences.map((reference) => reference.offset), [7, 12])
  assert.deepEqual(c.notices, [])
})

const quoteText = 'notes\n> first line\n> second line\nsee @item'
const nativeQuote = {
  offset: 6, length: '> first line\n> second line'.length, text: 'first line\nsecond line',
  summary: { label: 'Reference', title: 'A transcript excerpt', detail: 'Turn 4', body: 'Selected text' },
}
const nativeReference = {
  source: 'file', ref: '/tmp/item', offset: quoteText.indexOf('@item'), length: 5, label: 'item', clipboardText: '@item',
}
const quoteDraft = { text: quoteText, references: [nativeReference], quotes: [nativeQuote] }
const storedDraftsKey = 'dsh-easy-prompt.drafts.v1:draft-session'

test('native transcript quotes and @ references survive draft switching and a new client load', async () => {
  const storage = new Map()
  const c = quoteComposer()
  const ui = await boot(c, storage)
  c.setQuoteDraft(quoteDraft)
  await ui.render()
  await ui.click(ui.previewForText('draftEmpty'))
  await ui.render()
  await ui.click(ui.previewForText(quoteText))
  assert.deepEqual(c.sessionInput.draftSnapshot, quoteDraft, 'switching uses the native semantic quote and chip data')
  await ui.render()
  await ui.click(ui.previewForText('draftEmpty'))
  await ui.unmount()

  const fresh = quoteComposer()
  const restored = await boot(fresh, storage)
  await restored.click(restored.previewForText(quoteText))
  assert.deepEqual(fresh.sessionInput.draftSnapshot, quoteDraft, 'browser storage retains quote offsets, text and summary')
  assert.deepEqual(fresh.notices, [])
  await restored.unmount()
})

test('changing only the native quote summary updates the saved snapshot', async () => {
  const storage = new Map()
  const c = quoteComposer()
  const ui = await boot(c, storage)
  c.setQuoteDraft({ ...quoteDraft, references: [] })
  await ui.render()
  const occurrences = c.state.occurrences
  const updated = { ...nativeQuote, summary: { ...nativeQuote.summary, title: 'Updated title' } }
  c.setQuoteDraft({ text: quoteText, references: [], quotes: [updated] })
  assert.equal(c.state.occurrences, occurrences, 'the text and reference projections stay unchanged')
  await ui.render()
  const saved = JSON.parse(storage.get(storedDraftsKey))
  assert.deepEqual(saved.items.find((item) => item.id === saved.activeId).snapshot.quotes, [updated])
  await ui.unmount()
})

test('an explicit empty native reference list does not bring back a chip replaced by identical text', async () => {
  const storage = new Map()
  const c = quoteComposer()
  c.setQuoteDraft(quoteDraft)
  const ui = await boot(c, storage)
  try {
    c.setQuoteDraft({ ...quoteDraft, references: [] })
    await ui.render()
    const saved = JSON.parse(storage.get(storedDraftsKey))
    assert.deepEqual(saved.items.find((item) => item.id === saved.activeId).snapshot.references, [])

    await ui.click(ui.previewForText('draftEmpty'))
    await ui.click(ui.previewForText(quoteText))
    assert.deepEqual(c.sessionInput.draftSnapshot, { ...quoteDraft, references: [] })
  } finally { await ui.unmount() }
})

test('an older slot that publishes no reference list preserves stored metadata for the same text', async () => {
  const storage = new Map([[storedDraftsKey, JSON.stringify({ activeId: 'active', items: [
    { id: 'active', snapshot: { text: quoteText, references: [nativeReference] } },
  ] })]])
  const c = composer()
  c.setText(quoteText)
  delete c.state.occurrences
  const ui = await boot(c, storage)
  try {
    const saved = JSON.parse(storage.get(storedDraftsKey))
    assert.deepEqual(saved.items.find((item) => item.id === saved.activeId).snapshot.references, [nativeReference])
  } finally { await ui.unmount() }
})

test('an older editor loads a stored native quote as text without erasing its saved metadata', async () => {
  const storage = new Map([[storedDraftsKey, JSON.stringify({ activeId: 'blank', items: [
    { id: 'blank', snapshot: { text: '', references: [] } }, { id: 'kept', snapshot: quoteDraft },
  ] })]])
  const c = composer()
  Object.defineProperty(c.sessionInput, 'draftSnapshot', { get: () => ({ text: c.state.draft, references: c.state.occurrences }) })
  const ui = await boot(c, storage)
  await ui.click(ui.previewForText(quoteText))
  await ui.render()
  assert.equal(c.state.draft, quoteText)
  assert.deepEqual(c.notices, [{ level: 'error', text: 'draftRestoreFailed' }])
  assert.deepEqual(JSON.parse(storage.get(storedDraftsKey)).items.find((item) => item.id === 'kept').snapshot.quotes, [nativeQuote])
  await ui.unmount()
})

for (const dropped of ['quotes', 'references']) test(`a partial native restore cannot activate a draft missing its ${dropped}`, async () => {
  const storage = new Map([[storedDraftsKey, JSON.stringify({ activeId: 'blank', items: [
    { id: 'blank', snapshot: { text: '', references: [] } }, { id: 'kept', snapshot: quoteDraft },
  ] })]])
  const c = quoteComposer()
  const ui = await boot(c, storage)
  c.setText('Active editor text')
  await ui.render()
  const write = c.sessionInput.setDraft
  c.sessionInput.setDraft = (value) => { write(typeof value === 'string' ? value : { ...value, [dropped]: [] }) }
  try {
    await ui.click(ui.previewForText(quoteText))
    await ui.render()
    assert.equal(c.state.draft, 'Active editor text')
    assert.ok(ui.previewForText(quoteText), 'the target remains parked after being refused')
    const saved = JSON.parse(storage.get(storedDraftsKey))
    assert.deepEqual(saved.items.find((item) => item.id === 'kept').snapshot, quoteDraft)
    c.sessionInput.setDraft = write
    await ui.click(ui.previewForText(quoteText))
    assert.deepEqual(c.sessionInput.draftSnapshot, quoteDraft)
  } finally { await ui.unmount() }
})

test('a rejected reference restoration keeps both the active draft and saved reference snapshot', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('Keep active draft')
  await ui.render()
  await ui.click(ui.previewForText('draftEmpty'))
  await ui.render()

  const reference = { source: 'file', ref: '/tmp/item', offset: 8, length: 5, label: 'item', clipboardText: '@item' }
  c.state.draft = 'Restore @item,'
  c.state.draftRev += 1
  c.state.occurrences = [{ ...reference, occurrenceId: 1 }]
  await ui.render()
  await ui.click(ui.previewForText('Keep active draft'))
  await ui.render()
  assert.equal(ui.rowText(0), 'Restore @item,', 'the reference draft is parked while the original is active')

  const insertReference = c.sessionInput.insertReference
  c.sessionInput.insertReference = () => false
  await ui.click(ui.previewForText('Restore @item,'))
  await ui.render()
  await flush()

  assert.equal(ui.rowText(0), 'Restore @item,', 'failed restoration leaves the target draft parked')
  assert.equal(c.state.draft, 'Keep active draft', 'failed restoration rolls the native composer back')

  c.sessionInput.insertReference = insertReference
  await ui.click(ui.previewForText('Restore @item,'))
  await ui.render()
  await flush()
  assert.equal(c.state.draft, 'Restore @item,')
  assert.deepEqual(c.state.occurrences.map((item) => item.offset), [8], 'the original semantic reference remains available')
})

test('a saved list with several old blank slots keeps only its active blank and nonempty drafts', async () => {
  const storage = new Map([['dsh-easy-prompt.drafts.v1:draft-session', JSON.stringify({
    items: [
      { id: 'blank-a', snapshot: { text: '', references: [] } },
      { id: 'kept', snapshot: { text: 'Keep stored content', references: [] } },
      { id: 'blank-active', snapshot: { text: '', references: [] } },
      { id: 'blank-b', snapshot: { text: '', references: [] } },
    ],
    activeId: 'blank-active',
  })]])
  const c = composer()
  const ui = await boot(c, storage)
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['Keep stored content'], 'the active blank is hidden and old blank slots are normalized away')
  await ui.click(ui.preview(0))
  assert.equal(c.state.draft, 'Keep stored content')
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['draftEmpty'], 'the parked blank is now listed while the selected nonempty draft is in the composer')
})

test('native sends keep any text the host retains after committing the sent part', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('Content to send')
  await ui.render()
  c.sessionInput.submit('queue', 'enter')
  await ui.render()
  c.settleSuccess()
  c.setText('New suffix typed during send')
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['draftEmpty'], 'the text retained by DSH is active and hidden; only the spare blank is listed')
})

test('each draft keeps its own current-page attachments through click, shortcut, and send', async () => {
  const c = composer()
  const storage = new Map()
  const listFocus = { insideDraftList: true, closest: () => null }
  const root = { isConnected: true, contains: (target) => target?.insideDraftList === true }
  const ui = await boot(c, storage, true, (element) => element.props.className === 'dsep-drafts' ? root : null)
  c.sessionInput.addAttachments(['image-a', 'file-a'])
  c.setText('Draft A')
  await ui.render()

  const pressNext = async () => act(async () => {
    let prevented = false
    const event = {
      type: 'keydown', target: listFocus, code: 'BracketLeft', key: '[', ctrlKey: true,
      defaultPrevented: false, repeat: false, preventDefault() { prevented = true; this.defaultPrevented = true },
    }
    globalThis.window.dispatchEvent(event)
    assert.equal(prevented, true, 'the draft-cycle shortcut is active with an attached draft')
  })

  assert.equal(ui.rowText(0), 'draftEmpty', 'the active attachment-only draft is hidden in the composer')
  assert.equal(ui.rows()[0].props['data-attachment-count'], '0')
  await pressNext()
  await ui.render()
  assert.equal(c.state.draft, '', 'cycling loads the blank draft text')
  assert.deepEqual(c.state.attachmentIds, [], 'the parked attachments leave DSH input state')
  assert.equal(ui.rowText(0), 'Draft A')
  assert.equal(ui.rows()[0].props['data-attachment-count'], '2', 'the parked draft still shows its attachment count')

  c.sessionInput.addAttachments(['file-b'])
  c.setText('Draft B')
  await ui.render()
  await ui.click(ui.previewForText('draftEmpty'))
  await ui.render()
  assert.deepEqual(c.state.attachmentIds, [], 'switching away parks the second draft attachment too')
  c.sessionInput.addAttachments(['file-c'])
  c.setText('Draft C')
  await ui.render()
  await ui.click(ui.previewForText('Draft A'))
  await ui.render()
  assert.equal(c.state.draft, 'Draft A')
  assert.deepEqual(c.state.attachmentIds, ['image-a', 'file-a'], 'only draft A attachments are restored')

  c.sessionInput.submit('queue', 'click')
  assert.deepEqual(c.submittedAttachments.at(-1), ['image-a', 'file-a'], 'send captures only the active draft attachments')
  c.settleSuccess()
  await ui.render()
  await ui.click(ui.previewForText('Draft B'))
  await ui.render()
  assert.equal(c.state.draft, 'Draft B')
  assert.deepEqual(c.state.attachmentIds, ['file-b'], 'another draft keeps its own attachment after the send')

  assert.ok([...storage.values()].every((record) => !/image-a|file-a|file-b|file-c|attachmentIds/u.test(record)),
    'persistent draft records never contain runtime attachment handles')
  await ui.unmount()
  ui.disposeParkedAttachments()
  assert.deepEqual(c.releasedAttachments, ['file-c'],
    'plugin teardown releases parked handles but leaves the active composer attachments to DSH')
})

test('reloaded draft data discards stored attachment handles and leaves native attachments untouched', async () => {
  const storage = new Map([['dsh-easy-prompt.drafts.v1:draft-session', JSON.stringify({
    items: [
      { id: 'attached', snapshot: { text: 'Saved with file', references: [] }, attachmentIds: ['stale-file-id'] },
      { id: 'blank', snapshot: { text: '', references: [] }, attachmentIds: [] },
    ],
    activeId: 'attached',
  })]])
  const c = composer()
  c.setText('Saved with file')
  const ui = await boot(c, storage)
  assert.equal(ui.rowText(0), 'draftEmpty', 'the restored active draft is hidden in the composer')
  assert.equal(ui.rows()[0].props['data-attachment-count'], '0', 'serialized IDs are ignored during restore')
  assert.deepEqual(c.state.attachmentIds, [], 'DSH runtime attachments are not recreated from storage')
  c.setText('Saved with file again')
  await ui.render()
  assert.ok([...storage.values()].every((record) => !record.includes('stale-file-id')),
    'the next persisted draft snapshot drops stale runtime handles')
})

test('without native attachment moves, plain drafts still switch but attached drafts cannot be parked', async () => {
  const c = composer()
  const listFocus = { insideDraftList: true, closest: () => null }
  const root = { isConnected: true, contains: (target) => target?.insideDraftList === true }
  c.sessionInput.addAttachments = undefined
  const ui = await boot(c, new Map(), true, (element) => element.props.className === 'dsep-drafts' ? root : null)
  c.setText('Plain draft')
  await ui.render()
  assert.equal(ui.previewForText('draftEmpty').props.disabled, false)
  await ui.click(ui.previewForText('draftEmpty'))
  assert.equal(c.state.draft, '', 'plain switching needs neither attachment action')
  c.state.attachmentIds = ['native-file']
  await ui.render()
  assert.equal(ui.previewForText('Plain draft').props.disabled, true)
  const event = {
    type: 'keydown', target: listFocus, code: 'BracketLeft', key: '[', ctrlKey: true,
    defaultPrevented: false, repeat: false, preventDefault() { this.defaultPrevented = true },
  }
  await act(async () => { globalThis.window.dispatchEvent(event) })
  assert.equal(event.defaultPrevented, false, 'a disabled switch does not consume the shortcut')
  assert.equal(c.state.draft, '')
  assert.deepEqual(c.state.attachmentIds, ['native-file'])
  await ui.unmount()
})

test('a partially rejected attachment switch restores the original draft and attachment set', async () => {
  const c = composer()
  const ui = await boot(c, new Map())
  c.sessionInput.addAttachments(['file-a', 'file-a2'])
  c.setText('Draft A')
  await ui.render()
  await ui.click(ui.previewForText('draftEmpty'))
  await ui.render()
  c.sessionInput.addAttachments(['file-b'])
  c.setText('Draft B')
  await ui.render()

  const addAttachments = c.sessionInput.addAttachments.bind(c.sessionInput)
  let rejectTargetOnce = true
  c.sessionInput.addAttachments = (ids) => {
    if (rejectTargetOnce && ids.includes('file-a')) {
      rejectTargetOnce = false
      addAttachments(ids.slice(0, 1))
      return false
    }
    return addAttachments(ids)
  }
  await ui.click(ui.previewForText('Draft A'))
  await ui.render()

  assert.equal(c.state.draft, 'Draft B', 'the previously active draft text is restored')
  assert.deepEqual(c.state.attachmentIds, ['file-b'], 'the target attachment is removed and current attachment restored')
  assert.equal(ui.rowText(0), 'Draft A', 'failed switching leaves the target parked')
  assert.equal(c.notices.at(-1)?.level, 'error', 'the failed switch is reported to the native input')
})

test('an attachment-only active draft occupies the content slot until its attachment is removed', async () => {
  const c = composer()
  const ui = await boot(c, new Map())
  c.sessionInput.addAttachments(['upload-image-1'])
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['draftEmpty'], 'the active attachment-only item is hidden')
  assert.equal(ui.rows()[0].props['data-empty'], 'true')
  assert.equal(ui.previewForText('draftEmpty').props.disabled, false, 'a different blank draft can be selected')
  await ui.click(ui.previewForText('draftEmpty'))
  await ui.render()
  assert.deepEqual(c.state.attachmentIds, [], 'the attachment-only draft is parked on its own row')
  assert.equal(ui.rows()[0].props['data-attachment-count'], '1')
  await ui.click(ui.previewForText('draftWithAttachments'))
  assert.deepEqual(c.state.attachmentIds, ['upload-image-1'])

  c.sessionInput.removeAttachment('upload-image-1')
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), [], 'the now-blank active draft is the sole blank item')
})

test('draft previews persist across client reloads alongside the native active draft', async () => {
  const storage = new Map()
  const first = composer()
  const ui1 = await boot(first, storage)
  first.setText('Remember this draft')
  await ui1.render()
  await ui1.unmount()
  assert.ok(storage.size > 0, 'draft state was written to local storage')

  const reloaded = composer()
  reloaded.setText('Remember this draft')
  const ui2 = await boot(reloaded, storage)
  assert.deepEqual(ui2.rows().map((_, i) => ui2.rowText(i)), ['draftEmpty'], 'reload hides the active draft and lists only its blank spare')
})

test('draft persistence is isolated by session id', async () => {
  const storage = new Map()
  const firstSession = composer('session-a')
  const firstUi = await boot(firstSession, storage)
  firstSession.setText('Private to session A')
  await firstUi.render()
  await firstUi.unmount()

  const secondSession = composer('session-b')
  const secondUi = await boot(secondSession, storage)
  assert.equal(secondUi.rows().length, 0, 'session B does not read session A drafts and hides its own blank composer item')
  secondSession.setText('Private to session B')
  await secondUi.render()
  await secondUi.unmount()

  const reloadedFirst = composer('session-a')
  reloadedFirst.setText('Private to session A')
  const reloadedFirstUi = await boot(reloadedFirst, storage)
  assert.deepEqual(reloadedFirstUi.rows().map((_, i) => reloadedFirstUi.rowText(i)), ['draftEmpty'],
    'session A keeps its own active draft in the composer and lists its blank spare after session B is used')
})
