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
  globalThis.window = {
    __ModuleLoader__: { load: (module) => { captured = module } },
    localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => { storage.set(key, value) } },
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
    captureInsertion: () => {
      const caret = textOffsetToDetect(state.draft.length)
      return { start: caret, end: caret, draftRev: state.draftRev }
    },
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
    focus() {},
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
  return { state, submissions, notices, beganCommands, submittedClaims, actions, sessionInput, props, resolveClaim, setText, settleFailure, settleSuccess }
}

async function boot(c, storage, multiDraftsEnabled = true) {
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
    if (renderer === undefined) renderer = TestRenderer.create(React.createElement(entry.component, { ...injected, ...c.props() }))
    else renderer.update(React.createElement(entry.component, { ...injected, ...c.props() }))
  })
  const rows = () => renderer.root.findAll((node) => node.type === 'li' && node.props.className === 'dsep-draft-row')
  const buttons = (row) => row.findAll((node) => node.type === 'button')
  const click = (button) => act(async () => { button.props.onClick() })
  await render()
  const unmountNow = () => {
    renderer.unmount()
    renderer = undefined
  }
  const unmount = () => act(async () => { unmountNow() })
  return { renderer, render, rows, buttons, click, unmount, unmountNow, setMultiDraftsEnabled: (enabled) => configForm.set('multiDraftsEnabled', enabled) }
}

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })

test('multi-draft list is hidden when disabled and can be toggled without losing saved drafts', async () => {
  const c = composer()
  const ui = await boot(c, undefined, false)
  assert.equal(ui.rows().length, 0)
  await act(async () => { await ui.setMultiDraftsEnabled(true) })
  assert.equal(ui.rows().length, 2)
  c.setText('Keep this draft')
  await ui.render()
  assert.equal(ui.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], 'Keep this draft')
  await act(async () => { await ui.setMultiDraftsEnabled(false) })
  assert.equal(ui.rows().length, 0)
  await act(async () => { await ui.setMultiDraftsEnabled(true) })
  assert.equal(ui.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], 'Keep this draft')
  await ui.unmount()
})

test('draft list keeps two slots, autosaves, loads, inserts without switching, and deletes', async () => {
  const c = composer()
  const ui = await boot(c)
  assert.equal(ui.rows().length, 2, 'at least two draft slots are shown')
  assert.equal(ui.buttons(ui.rows()[0])[0].props.disabled, true, 'the active draft is already loaded')

  await act(async () => { c.setText('First task') })
  await ui.render()
  assert.equal(ui.rows().length, 2, 'the pre-existing second blank remains available')
  assert.equal(ui.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], 'First task')

  await ui.click(ui.buttons(ui.rows()[1])[0])
  await ui.render()
  assert.equal(c.state.draft, '', 'loading the blank saves the first draft and clears the native editor')
  assert.equal(ui.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], 'First task')

  await act(async () => { c.setText('Second task') })
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[0])[1])
  await ui.render()
  assert.equal(c.state.draft, 'Second taskFirst task', 'Insert writes at the native caret')
  assert.equal(ui.rows()[1].props['data-active'], 'true', 'Insert does not change the active draft')

  await ui.click(ui.buttons(ui.rows()[0])[3])
  await ui.render()
  assert.equal(ui.rows().length, 2, 'deleting a non-active draft preserves the two-slot minimum')
  assert.equal(c.state.draft, 'Second taskFirst task', 'deleting another row leaves the current composer untouched')
})

test('a send that the native input refuses immediately does not delete or strand the draft', async () => {
  const c = composer()
  c.sessionInput.submit = () => { c.submissions.push({ mode: 'queue', source: 'click' }) }
  const ui = await boot(c)
  c.setText('Keep when submit is refused')
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[0])[2])
  await ui.render()
  assert.equal(ui.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], 'Keep when submit is refused')
  assert.equal(ui.buttons(ui.rows()[0])[2].props.disabled, false, 'the draft remains available for retry')
  assert.equal(c.state.draft, 'Keep when submit is refused')
})

test('load and send are disabled when the host exposes no draft writer', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('First saved prompt')
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[1])[0])
  await ui.render()
  c.setText('Current prompt')
  await ui.render()

  const originalProps = c.props
  c.props = () => ({ ...originalProps(), inputActions: {}, sessionInput: undefined, inputTriggers: undefined })
  await ui.render()

  assert.equal(ui.buttons(ui.rows()[0])[0].props.disabled, true, 'load cannot pretend to replace the native draft')
  assert.equal(ui.buttons(ui.rows()[0])[2].props.disabled, true, 'send cannot submit a draft it cannot install first')
  assert.equal(ui.buttons(ui.rows()[1])[3].props.disabled, true, 'delete cannot remove the active draft without a replacement writer')
})

test('Insert restores semantic references and leaves the active composer draft selected', async () => {
  const c = composer()
  const ui = await boot(c)
  const ref = { source: 'file', ref: '/tmp/item', offset: 7, length: 5, label: 'item', clipboardText: '@item' }
  c.state.draft = 'source @item,next'
  c.state.draftRev += 1
  c.state.occurrences = [{ ...ref, occurrenceId: 1 }]
  await ui.render()

  await ui.click(ui.buttons(ui.rows()[1])[0])
  await ui.render()
  c.setText('Keep ')
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[0])[1])
  await ui.render()

  assert.equal(c.state.draft, 'Keep source @item,next', 'protective native spacing is removed after the reference chip is inserted')
  assert.equal(c.state.occurrences.length, 1)
  assert.equal(c.state.occurrences[0].offset, 12)
  assert.equal(ui.rows()[1].props['data-active'], 'true', 'Insert does not switch the active draft')
})

test('send removes only an accepted draft and retains a failed draft', async () => {
  const c = composer()
  const ui = await boot(c)
  await act(async () => { c.setText('Send this prompt') })
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[1])[0])
  await ui.render()
  await act(async () => { c.setText('Keep this prompt') })
  await ui.render()
  assert.equal(ui.rows().length, 3, 'filling the last blank appends a new one')

  await ui.click(ui.buttons(ui.rows()[0])[2])
  assert.deepEqual(c.submissions[0], { mode: 'queue', source: 'click' })
  await ui.render()
  assert.equal(ui.rows()[0].props['data-active'], 'true')
  c.settleFailure()
  await ui.render()
  assert.equal(ui.rows().length, 3, 'failed send remains in the list')
  assert.equal(ui.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], 'Send this prompt')
  assert.equal(ui.buttons(ui.rows()[0])[2].props.disabled, false, 'retry becomes available after failure')

  await ui.click(ui.buttons(ui.rows()[0])[2])
  await ui.render()
  c.settleSuccess()
  await ui.render()
  await flush()
  assert.equal(ui.rows().length, 2, 'accepted send removes only the sent draft')
  assert.equal(ui.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], 'Keep this prompt')
  assert.equal(c.state.draft, 'Keep this prompt', 'the remaining draft is restored into the native composer')
})

test('an accepted send settles after the draft panel remounts', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('Sent while the panel is away')
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[1])[0])
  await ui.render()
  c.setText('Keep for after send')
  await ui.render()

  const sendButton = ui.buttons(ui.rows()[0])[2]
  await act(async () => {
    sendButton.props.onClick()
    ui.unmountNow()
  })
  assert.equal(c.state.phase, 'sending', 'the native composer owns the in-flight send')
  c.settleSuccess()
  await ui.render()

  assert.equal(ui.rows().length, 2, 'the accepted draft is removed when the panel resumes observing')
  assert.equal(ui.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], 'Keep for after send')
  assert.equal(c.state.draft, 'Keep for after send', 'the next draft is restored after remount')
})

test('claimed commands remain intact during a failed native send', async () => {
  const c = composer()
  const ui = await boot(c)
  c.state.draft = '/goal keep this command'
  c.state.phase = 'claimed'
  c.state.claim = { token: '/goal ' }
  c.state.draftRev += 1
  await ui.render()
  assert.equal(ui.buttons(ui.rows()[0])[2].props.disabled, false, 'a claimed native command can be sent from its draft row')

  await ui.click(ui.buttons(ui.rows()[0])[2])
  await flush()
  assert.equal(c.state.phase, 'sending')
  assert.equal(c.state.claim, undefined, 'the host clears its transient claim while sending')
  await ui.render()
  assert.equal(ui.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], '/goal keep this command',
    'the frozen preview does not overwrite its command snapshot while the host hides the claim')
  c.settleFailure()
  await ui.render()
  assert.equal(c.state.phase, 'claimed')
  assert.equal(c.state.claim?.token, '/goal ')
  assert.equal(ui.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], '/goal keep this command')
  assert.equal(ui.buttons(ui.rows()[0])[2].props.disabled, false, 'claimed draft can be retried after failure')
})

test('sending a non-active slash draft restores its native command claim before submit', async () => {
  const c = composer()
  const ui = await boot(c)
  c.state.draft = '/goal continue this task'
  c.state.phase = 'claimed'
  c.state.claim = { token: '/goal ' }
  c.state.draftRev += 1
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[1])[0])
  await ui.render()

  await ui.click(ui.buttons(ui.rows()[0])[2])
  await flush()

  assert.deepEqual(c.beganCommands, [{ token: '/goal ', name: 'goal' }])
  assert.deepEqual(c.submissions, [{ mode: 'queue', source: 'click' }])
  assert.deepEqual(c.submittedClaims, [{ token: '/goal ', name: 'goal' }], 'native submit sees the restored command claim')
  assert.equal(c.state.phase, 'sending')
})

test('an unresolved slash draft is retained and not submitted', async () => {
  const c = composer()
  c.resolveClaim = async () => undefined
  const ui = await boot(c)
  c.state.draft = '/missing retain this task'
  c.state.phase = 'claimed'
  c.state.claim = { token: '/missing ' }
  c.state.draftRev += 1
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[1])[0])
  await ui.render()

  await ui.click(ui.buttons(ui.rows()[0])[2])
  await flush()

  assert.deepEqual(c.submissions, [])
  assert.equal(c.state.draft, '/missing retain this task')
  assert.equal(ui.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], '/missing retain this task')
  assert.deepEqual(c.notices, [{ level: 'error', text: 'draftRestoreFailed' }])

  c.resolveClaim = async (token) => ({ token: token + ' ', name: token.slice(1) })
  await ui.click(ui.buttons(ui.rows()[0])[2])
  await flush()
  assert.deepEqual(c.beganCommands, [{ token: '/missing ', name: 'missing' }],
    'the stored command snapshot survives the failed attempt and is used by retry')
  assert.deepEqual(c.submissions, [{ mode: 'queue', source: 'click' }])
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
  assert.equal(ui.rows().length, 2, 'the populated initial slot autosaves while the second blank remains')

  await ui.click(ui.buttons(ui.rows()[1])[0])
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[0])[0])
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

  await ui.click(ui.buttons(ui.rows()[1])[0])
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[0])[0])
  await ui.render()
  assert.equal(typeof resolveClaim, 'function', 'loading a command starts asynchronous claim resolution')

  await ui.unmount()
  resolveClaim({ token: '/goal ', name: 'goal' })
  await flush()

  assert.deepEqual(c.beganCommands, [], 'an unmounted panel does not restore the late command claim')
  assert.deepEqual(c.notices, [], 'an unmounted panel does not publish a late error')
})

test('multiple references survive loading and insertion when punctuation needs temporary spacing', async () => {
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

  await ui.click(ui.buttons(ui.rows()[1])[0])
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[0])[0])
  await ui.render()
  await flush()

  assert.equal(c.state.draft, 'source @one,@two,end', 'loading keeps punctuation adjacent to both chips')
  assert.deepEqual(c.state.occurrences.map((reference) => reference.offset), [7, 12])
  assert.deepEqual(c.notices, [])

  await ui.click(ui.buttons(ui.rows()[1])[0])
  await ui.render()
  c.setText('Keep ')
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[0])[1])
  await ui.render()

  assert.equal(c.state.draft, 'Keep source @one,@two,end', 'insertion uses the same punctuation-preserving mapping')
  assert.deepEqual(c.state.occurrences.map((reference) => reference.offset), [12, 17])
  assert.equal(ui.rows()[1].props['data-active'], 'true', 'inserting does not switch the selected draft')
  assert.deepEqual(c.notices, [])
})

test('a rejected reference restoration keeps both the active draft and saved reference snapshot', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('Keep active draft')
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[1])[0])
  await ui.render()

  const reference = { source: 'file', ref: '/tmp/item', offset: 8, length: 5, label: 'item', clipboardText: '@item' }
  c.state.draft = 'Restore @item,'
  c.state.draftRev += 1
  c.state.occurrences = [{ ...reference, occurrenceId: 1 }]
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[0])[0])
  await ui.render()
  assert.equal(ui.rows()[0].props['data-active'], 'true', 'the original draft is active before attempting restoration')

  const insertReference = c.sessionInput.insertReference
  c.sessionInput.insertReference = () => false
  await ui.click(ui.buttons(ui.rows()[1])[0])
  await ui.render()
  await flush()

  assert.equal(ui.rows()[0].props['data-active'], 'true', 'failed restoration does not change the selected draft')
  assert.equal(c.state.draft, 'Keep active draft', 'failed restoration rolls the native composer back')

  c.sessionInput.insertReference = insertReference
  await ui.click(ui.buttons(ui.rows()[1])[0])
  await ui.render()
  await flush()
  assert.equal(c.state.draft, 'Restore @item,')
  assert.deepEqual(c.state.occurrences.map((item) => item.offset), [8], 'the original semantic reference remains available')
})

test('a failed active-draft removal leaves the draft list unchanged', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('Active plain draft')
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[1])[0])
  await ui.render()

  const reference = { source: 'file', ref: '/tmp/item', offset: 5, length: 5, label: 'item', clipboardText: '@item' }
  c.state.draft = 'Next @item,'
  c.state.draftRev += 1
  c.state.occurrences = [{ ...reference, occurrenceId: 1 }]
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[0])[0])
  await ui.render()

  const insertReference = c.sessionInput.insertReference
  c.sessionInput.insertReference = () => false
  await ui.click(ui.buttons(ui.rows()[0])[3])
  await ui.render()

  assert.equal(ui.rows()[0].props['data-active'], 'true', 'the plain draft stays selected when the replacement cannot be restored')
  assert.equal(ui.rows()[0].findByProps({ className: 'dsep-draft-text' }).children[0], 'Active plain draft')
  assert.equal(ui.rows()[1].findByProps({ className: 'dsep-draft-text' }).children[0], 'Next @item,',
    'the removed row and its structured snapshot remain available')
  assert.equal(c.state.draft, 'Active plain draft')

  c.sessionInput.insertReference = insertReference
})

test('a failed structured-draft restoration does not start a send', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('Keep as the active draft')
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[1])[0])
  await ui.render()

  const reference = { source: 'file', ref: '/tmp/item', offset: 5, length: 5, label: 'item', clipboardText: '@item' }
  c.state.draft = 'Next @item,'
  c.state.draftRev += 1
  c.state.occurrences = [{ ...reference, occurrenceId: 1 }]
  await ui.render()
  await ui.click(ui.buttons(ui.rows()[0])[0])
  await ui.render()

  c.sessionInput.insertReference = () => false
  await ui.click(ui.buttons(ui.rows()[1])[2])
  await ui.render()

  assert.deepEqual(c.submissions, [], 'native submit is not called for a partially restored draft')
  assert.equal(ui.rows()[0].props['data-active'], 'true')
  assert.equal(c.state.draft, 'Keep as the active draft')
  assert.equal(ui.rows()[1].findByProps({ className: 'dsep-draft-text' }).children[0], 'Next @item,')
})

test('uploaded attachments block draft switching and list sends', async () => {
  const c = composer()
  const ui = await boot(c)
  c.setText('Draft with current uploads')
  await ui.render()
  c.state.attachmentIds = ['upload-image-1']
  await ui.render()
  assert.equal(ui.buttons(ui.rows()[1])[0].props.disabled, true, 'cannot load another draft across current uploads')
  assert.equal(ui.buttons(ui.rows()[0])[2].props.disabled, true, 'cannot send list drafts with current uploads')
  assert.equal(ui.buttons(ui.rows()[0])[3].props.disabled, true, 'cannot delete the active draft holding uploads')
  assert.deepEqual(c.submissions, [])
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
