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
      submittedClaims.push(state.claim)
      state.claim = undefined
      state.phase = 'sending'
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
    state.phase = 'plain'
    state.draftRev += 1
    state.occurrences = []
    state.claim = undefined
  }
  return { state, submissions, notices, beganCommands, submittedClaims, focusCalls, actions, sessionInput, props, resolveClaim, setText, settleFailure, settleSuccess }
}

async function boot(c, storage, multiDraftsEnabled = true, createNodeMock = () => null) {
  const module = await loadClient(storage)
  const registered = []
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
  const conversation = { input: { for: () => c.sessionInput } }
  const inputTriggers = { sessionOf: () => ({ resolveClaim: (token, signal) => c.resolveClaim(token, signal) }) }
  const sessions = { scope: () => scope }
  const ctx = {
    slots: {
      inject(_seat, fn) { const it = fn(); if (it !== undefined && typeof it.next === 'function') it.next(); return () => {} },
      register(options, component) { registered.push({ options, component }); return () => {} },
    },
    locale: { register() { return () => {} }, bind() { return (key) => key } },
    effect(fn) { return fn() },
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
  const click = (button) => act(async () => { if (!button.props.disabled) button.props.onClick() })
  await render()
  const unmountNow = () => {
    renderer.unmount()
    renderer = undefined
  }
  const unmount = () => act(async () => { unmountNow() })
  return { renderer, render, rows, buttons, rowText, preview, click, unmount, unmountNow, setMultiDraftsEnabled: (enabled) => configForm.set('multiDraftsEnabled', enabled) }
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
    await ui.click(ui.preview(1))
    c.setText('Second draft')
    await ui.render()
    assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['First draft', 'Second draft', 'draftEmpty'])

    assert.equal(await press(editor), true)
    assert.equal(c.state.draft, '', 'the next item is the single blank draft')
    assert.equal(ui.preview(2).props['aria-current'], true)
    assert.equal(c.focusCalls.length, 2, 'the shortcut reuses the existing composer focus behavior')
    c.setText('Third draft')
    await ui.render()
    assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['First draft', 'Second draft', 'Third draft', 'draftEmpty'])

    assert.equal(await press(listFocus), true)
    assert.equal(c.state.draft, '', 'the first shortcut advances from the last content draft to the blank slot')
    assert.equal(ui.preview(3).props['aria-current'], true)
    assert.equal(await press(listFocus), true)
    assert.equal(c.state.draft, 'First draft', 'the shortcut wraps from the last item to the first')
    assert.equal(ui.preview(0).props['aria-current'], true)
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
  assert.equal(ui.rows().length, 1)
  c.setText('Keep this draft')
  await ui.render()
  assert.equal(ui.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], 'Keep this draft')
  await act(async () => { await ui.setMultiDraftsEnabled(false) })
  assert.equal(ui.rows().length, 0)
  await act(async () => { await ui.setMultiDraftsEnabled(true) })
  assert.equal(ui.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], 'Keep this draft')
  await ui.unmount()
})

test('drafts start with one blank and keep exactly one blank while switching and clearing', async () => {
  const c = composer()
  const ui = await boot(c)
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['draftEmpty'])
  assert.equal(ui.preview(0).props['aria-current'], true)
  assert.equal(ui.rows()[0].props['data-active'], 'true', 'the current row carries its selected state')

  c.setText('First task')
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['First task', 'draftEmpty'])
  for (const row of ui.rows()) {
    assert.deepEqual(ui.buttons(row).map((button) => button.props.className), ['dsep-draft-preview'], 'each row exposes only the draft switch')
  }

  await ui.click(ui.preview(1))
  await ui.render()
  assert.equal(c.state.draft, '')
  assert.equal(ui.rowText(0), 'First task', 'switching autosaves the first draft')
  assert.deepEqual(ui.rows().map((row) => row.props['data-active']), ['false', 'true'], 'the current-row highlight follows the switch')
  assert.equal(ui.preview(0).props['aria-current'], undefined)
  assert.equal(ui.preview(1).props['aria-current'], true)
  assert.equal(c.focusCalls.length, 1, 'switching puts the focus back in the composer')
  assert.deepEqual(c.submissions, [], 'selecting a row never submits it')

  c.setText('Second task')
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['First task', 'Second task', 'draftEmpty'])

  c.setText('')
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['First task', 'draftEmpty'])
  assert.equal(ui.preview(1).props['aria-current'], true, 'the cleared active slot replaces the spare')
  await ui.click(ui.preview(0))
  c.setText('')
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['draftEmpty'])
  assert.equal(ui.preview(0).props['aria-current'], true)
})

test('Enter selects a draft only when released and never submits it', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('Keep editing this')
  await ui.render()
  let prevented = 0
  const enter = { key: 'Enter', nativeEvent: {}, preventDefault: () => { prevented++ } }
  await act(async () => { ui.preview(1).props.onKeyUp(enter) })
  assert.equal(c.focusCalls.length, 0, 'a release that started elsewhere must not load a draft')
  await act(async () => {
    ui.preview(1).props.onKeyDown(enter)
    ui.preview(1).props.onKeyDown({ ...enter, repeat: true })
  })
  assert.equal(c.state.draft, 'Keep editing this', 'the down event and its repeats must not move focus')
  assert.equal(c.focusCalls.length, 0)
  await act(async () => { ui.preview(1).props.onKeyUp(enter) })
  assert.equal(c.state.draft, '')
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
  await ui.click(ui.preview(1))
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['Latest native edit', 'draftEmpty'])
  assert.equal(c.state.draft, '')
})

test('draft selection is disabled when the host exposes no draft writer', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('First saved prompt')
  await ui.render()
  await ui.click(ui.preview(1))
  await ui.render()
  c.setText('Current prompt')
  await ui.render()

  const originalProps = c.props
  c.props = () => ({ ...originalProps(), inputActions: {}, sessionInput: undefined, inputTriggers: undefined })
  await ui.render()

  assert.equal(ui.preview(0).props.disabled, true)
  assert.equal(c.state.draft, 'Current prompt')
})

test('native send keeps failed drafts and folds a committed draft into one blank without loading another', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('Keep this prompt')
  await ui.render()
  await ui.click(ui.preview(1))
  c.setText('Send this prompt')
  await ui.render()

  c.sessionInput.submit('queue', 'enter')
  await ui.render()
  assert.equal(ui.preview(0).props.disabled, true, 'switching is disabled while DSH submits')
  c.settleFailure()
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['Keep this prompt', 'Send this prompt', 'draftEmpty'])
  assert.equal(c.state.draft, 'Send this prompt')

  c.sessionInput.submit('queue', 'click')
  c.settleSuccess()
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['Keep this prompt', 'draftEmpty'])
  assert.equal(c.state.draft, '', 'settlement must not load another prompt into the editor')
  assert.equal(ui.preview(1).props['aria-current'], true)
  assert.deepEqual(c.submissions, [{ mode: 'queue', source: 'enter' }, { mode: 'queue', source: 'click' }])
})

test('a native send accepted while the panel is unmounted leaves the other drafts intact', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('Keep for after send')
  await ui.render()
  await ui.click(ui.preview(1))
  c.setText('Sent while the panel is away')
  await ui.render()
  c.sessionInput.submit('queue', 'enter')
  await ui.unmount()
  c.settleSuccess()
  await ui.render()

  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['Keep for after send', 'draftEmpty'])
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
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['/goal keep this command', 'draftEmpty'])

  c.state.draft = '/goal keep this command'
  c.settleFailure()
  await ui.render()
  assert.equal(c.state.phase, 'claimed')
  assert.equal(ui.rowText(0), '/goal keep this command')
  await ui.click(ui.preview(1))
  await ui.click(ui.preview(0))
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
  await ui.click(ui.preview(1))
  await ui.click(ui.preview(0))
  await flush()

  assert.deepEqual(c.beganCommands, [{ token: '/goal ', name: 'goal' }])
  assert.deepEqual(c.submissions, [], 'submission is a separate action owned by DSH')
  c.sessionInput.submit('queue', 'enter')
  assert.deepEqual(c.submittedClaims, [{ token: '/goal ', name: 'goal' }])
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
  await ui.click(ui.preview(1))
  await ui.click(ui.preview(0))
  await flush()

  assert.deepEqual(c.submissions, [])
  assert.equal(c.state.draft, '/missing retain this task')
  assert.equal(ui.rowText(0), '/missing retain this task')
  assert.deepEqual(c.notices, [{ level: 'error', text: 'draftRestoreFailed' }])

  c.resolveClaim = async (token) => ({ token: token + ' ', name: token.slice(1) })
  await ui.click(ui.preview(1))
  await ui.click(ui.preview(0))
  await flush()
  assert.deepEqual(c.beganCommands, [{ token: '/missing ', name: 'missing' }])
  assert.deepEqual(c.submissions, [])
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
  assert.equal(ui.rows().length, 2, 'populating the initial slot opens one blank slot')

  await ui.click(ui.preview(1))
  await ui.render()
  await ui.click(ui.preview(0))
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

  await ui.click(ui.preview(1))
  await ui.render()
  await ui.click(ui.preview(0))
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
  await ui.click(ui.preview(1))
  c.setText('Unrelated draft')
  await ui.render()

  await ui.click(ui.preview(0))
  assert.equal(pending.signal.aborted, false)
  await ui.click(ui.preview(1))
  assert.equal(pending.signal.aborted, true)
  pending.resolve({ token: '/goal ', name: 'goal' })
  await flush()

  assert.equal(c.state.draft, 'Unrelated draft')
  assert.equal(ui.preview(1).props['aria-current'], true)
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

  await ui.click(ui.preview(1))
  await ui.render()
  await ui.click(ui.preview(0))
  await ui.render()
  await flush()

  assert.equal(c.state.draft, 'source @one,@two,end', 'loading keeps punctuation adjacent to both chips')
  assert.deepEqual(c.state.occurrences.map((reference) => reference.offset), [7, 12])
  assert.deepEqual(c.notices, [])
})

test('a rejected reference restoration keeps both the active draft and saved reference snapshot', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('Keep active draft')
  await ui.render()
  await ui.click(ui.preview(1))
  await ui.render()

  const reference = { source: 'file', ref: '/tmp/item', offset: 8, length: 5, label: 'item', clipboardText: '@item' }
  c.state.draft = 'Restore @item,'
  c.state.draftRev += 1
  c.state.occurrences = [{ ...reference, occurrenceId: 1 }]
  await ui.render()
  await ui.click(ui.preview(0))
  await ui.render()
  assert.equal(ui.rows()[0].props['data-active'], 'true', 'the original draft is active before attempting restoration')

  const insertReference = c.sessionInput.insertReference
  c.sessionInput.insertReference = () => false
  await ui.click(ui.preview(1))
  await ui.render()
  await flush()

  assert.equal(ui.rows()[0].props['data-active'], 'true', 'failed restoration does not change the selected draft')
  assert.equal(c.state.draft, 'Keep active draft', 'failed restoration rolls the native composer back')

  c.sessionInput.insertReference = insertReference
  await ui.click(ui.preview(1))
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
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['Keep stored content', 'draftEmpty'])
  assert.equal(ui.preview(1).props['aria-current'], true)
  await ui.click(ui.preview(0))
  assert.equal(c.state.draft, 'Keep stored content')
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
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['New suffix typed during send', 'draftEmpty'])
  assert.equal(ui.preview(0).props['aria-current'], true)
})

test('an attachment-only composer is not blank and current uploads block switching', async () => {
  const c = composer()
  const storage = new Map()
  const ui = await boot(c, storage)
  c.state.attachmentIds = ['upload-image-1']
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['draftWithAttachments', 'draftEmpty'])
  assert.equal(ui.rows()[0].props['data-empty'], 'false')
  assert.equal(ui.preview(1).props.disabled, true, 'cannot load another draft across current uploads')
  assert.deepEqual(c.state.attachmentIds, ['upload-image-1'])
  assert.ok([...storage.values()].every((record) => !/upload-image-1|activeHasAttachments/u.test(record)))
  assert.deepEqual(c.submissions, [])

  c.state.attachmentIds = []
  await ui.render()
  assert.deepEqual(ui.rows().map((_, i) => ui.rowText(i)), ['draftEmpty'])
  assert.equal(ui.preview(0).props['aria-current'], true)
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
  assert.equal(ui2.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], 'Remember this draft')
  assert.equal(ui2.rows().length, 2)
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
  assert.equal(secondUi.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], 'draftEmpty',
    'session B does not read session A drafts')
  secondSession.setText('Private to session B')
  await secondUi.render()
  await secondUi.unmount()

  const reloadedFirst = composer('session-a')
  reloadedFirst.setText('Private to session A')
  const reloadedFirstUi = await boot(reloadedFirst, storage)
  assert.equal(reloadedFirstUi.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], 'Private to session A',
    'session A keeps its own saved draft after session B is used')
})
