import test from 'node:test'
import assert from 'node:assert/strict'
import { NATIVE_QUESTION_ID_PREFIX } from '../lib/api-routes.js'
import { resolveConfig } from '../lib/config.js'
import { improveDraft } from '../lib/orchestrate.js'
import { mountRoute, post, stubLlm } from './support/rounds-harness.mjs'

const SID = 'session-draft'
const TEXT = 'Clarify the release plan.'
const REWRITE = 'Write a release plan with the confirmed scope.'
const NAME = 'ask_user_question'
const OWNER = { principal: { kind: 'owner' }, interactions: 'answer' }
const q = (question, options) => ({ question, ...(options === undefined ? {} : { options }) })
const call = (id, ...questions) => ({ id, name: NAME, args: { questions } })
const step = (...tools) => ({ tools })
const modelQuestion = q('Which audience should this release cover?', ['Internal', 'Public'])
const selected = (label) => async ({ questions }) => ({ answers: [{ id: questions[0].id, selected: [label] }] })
const answerAll = async ({ questions }) => ({ answers: questions.map(({ id }) => ({ id, selected: [], custom: 'Confirmed by the user' })) })
const codedError = (code) => Object.assign(new Error(code), { code })

function host(script, { answer, raw = {}, live = true } = {}) {
  const agent = {}
  const cards = []
  const sessionIds = []
  const services = {
    agents: { get(id) { sessionIds.push(id); return live && id === SID ? agent : undefined } },
    ...(answer !== undefined ? { userQuestions: { async ask(input) { cards.push(input); return answer(input) } } } : {}),
  }
  const { route, llm } = mountRoute({ raw: { sessionLookupRounds: 0, ...raw }, script, services })
  const improve = (body = {}, options = {}) => post(route, 'improve', { text: TEXT, sessionId: SID, nativeQuestions: true, ...body }, { peer: OWNER, ...options })
  return { improve, llm, agent, cards, sessionIds }
}

const results = (request) => request.messages.filter((message) => message.role === 'tool')
const result = (request, id) => JSON.parse(results(request).find((message) => message.toolCallId === id).content[0].text)
const tools = (request) => (request.tools ?? []).map(({ name }) => name)

for (const sendAfterRefine of [false, true]) {
  test(`native card resumes the same model refinement (${sendAfterRefine ? 'plane' : 'star'})`, async () => {
    const { improve, llm, agent, cards, sessionIds } = host([step(call('first', modelQuestion)), REWRITE], { answer: selected('Public') })
    const { status, json } = await improve({ sendAfterRefine })
    assert.equal(status, 200)
    assert.equal(json.ok, true)
    assert.equal(json.text, REWRITE)
    assert.equal(json.ask, undefined)
    assert.deepEqual(json.meta.questions, { asked: 1, answered: 1 })
    assert.equal(json.meta.nativeQuestionShown, true)
    assert.deepEqual(sessionIds, [SID])
    assert.equal(cards.length, 1)
    assert.equal(cards[0].agent, agent)
    assert.ok(cards[0].signal instanceof AbortSignal)
    assert.equal(cards[0].wait, undefined, 'no host tool continuation or turn')
    const item = cards[0].questions[0]
    assert.ok(item.id.startsWith(NATIVE_QUESTION_ID_PREFIX))
    assert.equal(item.question, modelQuestion.question)
    assert.deepEqual(item.options, [{ label: 'Internal' }, { label: 'Public' }])
    if (sendAfterRefine) assert.match(item.detail, /sent to this conversation/)
    else assert.equal(item.detail, undefined)
    assert.deepEqual(tools(llm.calls[0]), [NAME])
    assert.match(llm.calls[0].system, /up to 5 more questions/)
    assert.doesNotMatch(llm.calls[0].system, /missing_info|completion_request/)
    assert.deepEqual(llm.calls[1].messages[0], llm.calls[0].messages[0])
    assert.ok(llm.calls[1].messages.some((m) => m.role === 'assistant' && m.content.some((part) => part.id === 'first')))
    assert.deepEqual(result(llm.calls[1], 'first'), {
      status: 'answered', answers: [{ id: item.id.slice(NATIVE_QUESTION_ID_PREFIX.length), question: modelQuestion.question, selected: ['Public'] }], remainingQuestions: 4,
    })
  })
}

test('native questions are not offered to read-only, unopted, or unavailable callers', async () => {
  for (const [label, fixture, body, options] of [
    ['missing peer', {}, {}, { peer: undefined }],
    ['viewer', {}, {}, { peer: { principal: { kind: 'share' }, interactions: 'answer' } }],
    ['non-answering owner', {}, {}, { peer: { ...OWNER, interactions: 'observe' } }],
    ['no opt-in', {}, { nativeQuestions: false }, {}],
    ['no live agent', { live: false }, {}, {}],
  ]) {
    const { improve, llm, cards } = host([REWRITE], { answer: answerAll, ...fixture })
    const { json } = await improve(body, options)
    assert.equal(json.text, REWRITE, label)
    assert.equal(json.meta.nativeQuestionShown, undefined, label)
    assert.equal(cards.length, 0, label)
    assert.deepEqual(tools(llm.calls[0]), [], label)
  }
  const noService = host([REWRITE])
  assert.equal((await noService.improve()).json.text, REWRITE)
  assert.match(noService.llm.calls[0].system, /Follow-up questions are unavailable/)
})

test('a direct rewrite with no clarification does not display a card in any mode', async () => {
  for (const mode of ['standard', 'plan', 'argument']) {
    const { improve, llm, cards } = host([REWRITE], { answer: answerAll })
    const { json } = await improve({ mode })
    assert.equal(json.text, REWRITE)
    assert.equal(json.meta.mode, mode)
    assert.deepEqual(tools(llm.calls[0]), [NAME])
    assert.equal(llm.calls.length, 1)
    assert.equal(cards.length, 0)
  }
})

test('retired settings cannot disable native questions or override the saved mode', async () => {
  const { improve, cards } = host([step(call('first', modelQuestion)), REWRITE], {
    answer: answerAll,
    raw: { legacyPromptCompatibility: true, defaultMode: 'light', newMode: 'argument' },
  })
  const { json } = await improve({ mode: 'detailed' })
  assert.equal(json.text, REWRITE)
  assert.equal(json.meta.mode, 'argument')
  assert.equal(cards.length, 1)
})

test('default total cap is five; each reply can display at most one batch of two', async () => {
  const questions = Array.from({ length: 6 }, (_, i) => q(`Scope choice ${i + 1}?`))
  const { improve, llm, cards } = host([
    step(call('oversized', ...questions.slice(0, 3))),
    step(call('first', ...questions.slice(0, 2)), call('parallel', questions[2])),
    step(call('second', ...questions.slice(2, 4))),
    step(call('third', questions[4])),
    step(call('over-cap', questions[5])), REWRITE,
  ], { answer: answerAll })
  const { json } = await improve()
  assert.equal(json.text, REWRITE)
  assert.deepEqual(cards.map((card) => card.questions.length), [2, 2, 1])
  assert.deepEqual(json.meta.questions, { asked: 5, answered: 5 })
  assert.equal(result(llm.calls[1], 'oversized').status, 'invalid_question_batch')
  assert.equal(result(llm.calls[2], 'parallel').status, 'one_question_batch_per_reply')
  assert.equal(result(llm.calls[4], 'third').remainingQuestions, 0)
  assert.equal(result(llm.calls[5], 'over-cap').status, 'finish_without_asking')
})

test('a partial skip keeps only submitted answers, does not reopen the card, and finishes', async () => {
  const { improve, llm, cards } = host([
    step(call('first', modelQuestion, q('Who should approve the rollout?'))),
    step(call('second', q('What should be done next?'))), REWRITE,
  ], { answer: async ({ questions }) => ({ answers: [{ id: questions[0].id, selected: ['Public', 'Not offered'], custom: 'after review' }] }) })
  const { json } = await improve()
  assert.equal(json.text, REWRITE)
  assert.equal(cards.length, 1)
  assert.deepEqual(json.meta.questions, { asked: 2, answered: 1 })
  const first = result(llm.calls[1], 'first')
  assert.equal(first.status, 'skipped_finish_without_asking')
  assert.equal(first.remainingQuestions, 0)
  assert.deepEqual(first.answers.map(({ selected, custom }) => [selected, custom]), [[['Public'], 'after review'], [[], undefined]])
  assert.equal(result(llm.calls[2], 'second').status, 'finish_without_asking')
})

test('card cancellation aborts without producing a replacement draft', async () => {
  const { improve, llm, cards } = host([step(call('first', modelQuestion))], { answer: async () => { throw codedError('ASK_CANCELLED') } })
  const { json } = await improve()
  assert.equal(json.code, 'ABORTED')
  assert.equal(json.text, undefined)
  assert.equal(llm.calls.length, 1)
  assert.equal(cards.length, 1)
})

test('disconnect aborts the live card and does not publish a response', async () => {
  const opened = Promise.withResolvers()
  const controller = new AbortController()
  const { improve, llm } = host([step(call('first', modelQuestion))], { answer: ({ signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(codedError('ASK_ABORTED')), { once: true })
    opened.resolve(signal)
  }) })
  const pending = improve({}, { signal: controller.signal })
  const signal = await opened.promise
  controller.abort()
  assert.equal(signal.aborted, true)
  assert.deepEqual(await pending, { status: 0, json: null })
  assert.equal(llm.calls.length, 1)
})

test('starting a replacement rewrite cancels the previous native card in that session', async () => {
  const opened = Promise.withResolvers()
  const { improve } = host([step(call('first', modelQuestion)), REWRITE], { answer: ({ signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(codedError('ASK_ABORTED')), { once: true })
    opened.resolve(signal)
  }) })
  const pending = improve()
  const signal = await opened.promise
  const replacement = await improve()
  assert.equal(replacement.json.text, REWRITE)
  assert.equal((await pending).json.code, 'ABORTED')
  assert.equal(signal.aborted, true)
})

test('a cancelled rewrite settles before an unresponsive card and ignores its late answer', { timeout: 2000 }, async () => {
  const opened = Promise.withResolvers()
  const release = Promise.withResolvers()
  const { improve, llm } = host([step(call('first', modelQuestion)), REWRITE, REWRITE], {
    answer: (card) => { opened.resolve(card); return release.promise },
  })
  const clientId = 'a'.repeat(32)
  const pending = improve({ clientId })
  const card = await opened.promise
  try {
    const replacement = await improve({ clientId, text: 'Draft the release announcement.' })
    assert.equal(replacement.json.text, REWRITE)
    assert.equal(card.signal.aborted, true)
    const cancelled = await Promise.race([pending, new Promise((resolve) => setImmediate(resolve, null))])
    assert.equal(cancelled?.json.code, 'ABORTED')
    assert.equal(cancelled.json.text, undefined)
  } finally {
    release.resolve(await selected('Public')(card))
    await pending
  }
  assert.equal((await improve({ clientId })).json.text, REWRITE)
  assert.equal(llm.calls.length, 3, 'no follow-up model call for the cancelled rewrite')
  assert.doesNotMatch(llm.calls[2].messages[0].content[0].text, /<user_answers>/)
})

test('same-client replacement aborts even before the model requests a card', { timeout: 2000 }, async () => {
  const started = Promise.withResolvers()
  const scripted = stubLlm([REWRITE])
  const llm = { stream(options) {
    if (options.messages[0].content[0].text.includes(TEXT)) return (async function* () {
      started.resolve(options.signal)
      await new Promise((resolve) => {
        if (options.signal.aborted) resolve()
        else options.signal.addEventListener('abort', resolve, { once: true })
      })
    })()
    return scripted.stream(options)
  } }
  const { route } = mountRoute({ services: { llm } })
  const request = (text) => post(route, 'improve', { text, sessionId: SID, clientId: 'a'.repeat(32) }, { peer: OWNER })
  const first = request(TEXT)
  const signal = await started.promise
  assert.equal((await request('Draft the release announcement.')).json.text, REWRITE)
  assert.equal(signal.aborted, true)
  assert.equal((await first).json.code, 'ABORTED')
})

test('disconnect finishes while draft attachment admission is blocked and never starts a late file read', { timeout: 2000 }, async () => {
  const entered = Promise.withResolvers()
  const release = Promise.withResolvers()
  const controller = new AbortController()
  const file = { type: 'file', attachment: { name: 'release.txt', bytes: 1 } }
  let fileReads = 0
  const { route, llm } = mountRoute({ services: {
    agents: { get: () => ({}) },
    fileUploads: { resolve: () => file },
    attachments: {
      admitPromptContent() { entered.resolve(); return release.promise },
      async *readFileStream() { fileReads++; yield new Uint8Array([65]) },
    },
  } })
  const pending = post(route, 'improve', { text: TEXT, sessionId: SID, attachments: [{ type: 'file', receiptId: 'receipt' }] }, { signal: controller.signal })
  await entered.promise
  try {
    controller.abort()
    const settled = await Promise.race([pending, new Promise((resolve) => setImmediate(resolve, 'still waiting'))])
    assert.deepEqual(settled, { status: 0, json: null })
  } finally {
    release.resolve([file])
    await pending
  }
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(fileReads, 0)
  assert.equal(llm.calls.length, 0)
})

test('a same-client replacement finishes the previous request while its session log read is blocked', { timeout: 2000 }, async () => {
  const entered = Promise.withResolvers()
  const release = Promise.withResolvers()
  let liveReads = 0
  const { route, llm } = mountRoute({ raw: { contextTurns: 0 },
    script: [step({ id: 'lookup', name: 'search_session', args: { query: 'release' } }), REWRITE],
    services: {
      sessionQuery: { readSession() { entered.resolve(); return release.promise } },
      sessions: { get: () => ({ deriveMessages() { liveReads++; return [] } }) },
    },
  })
  const request = (text) => post(route, 'improve', { text, sessionId: SID, clientId: 'a'.repeat(32) }, { peer: OWNER })
  const first = request(TEXT)
  await entered.promise
  try {
    assert.equal((await request('Write a release announcement.')).json.text, REWRITE)
    const settled = await Promise.race([first, new Promise((resolve) => setImmediate(resolve, null))])
    assert.equal(settled?.json.code, 'ABORTED')
    assert.equal(settled.json.text, undefined)
  } finally {
    release.reject(new Error('log read failed after cancellation'))
    await first
  }
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(liveReads, 0, 'a canceled log read must not start a late live fallback')
  assert.equal(llm.calls.length, 2, 'only the initial lookup request and its replacement reach the model')
})

test('a different client can finish while a native card is open, without replacing or cancelling it', { timeout: 2000 }, async () => {
  const opened = Promise.withResolvers()
  const release = Promise.withResolvers()
  const otherRewrite = 'Prepare a separate release note for discussion.'
  const { improve, llm, cards } = host([
    step(call('first', modelQuestion)), otherRewrite,
    step(call('other', q('Who should approve the note?'))), otherRewrite, REWRITE,
  ], { answer: async (card) => { opened.resolve(card); return release.promise } })
  const pending = improve({ clientId: 'a'.repeat(32) })
  const card = await opened.promise
  try {
    const observer = await improve({ clientId: 'a'.repeat(32), text: 'Draft the release note.' }, {
      peer: { principal: { kind: 'share' }, interactions: 'observe' },
    })
    assert.equal(observer.json.text, otherRewrite)
    assert.deepEqual(tools(llm.calls[1]), [])
    assert.equal(card.signal.aborted, false, 'an observer with the same client ID cannot replace the owning run')
    const { json } = await improve({ clientId: 'b'.repeat(32), text: 'Draft the release note.' })
    assert.equal(json.text, otherRewrite)
    assert.equal(json.meta.nativeQuestionShown, undefined)
    assert.deepEqual(cards, [card])
    assert.equal(card.signal.aborted, false)
    assert.equal(result(llm.calls[3], 'other').status, 'unavailable_finish_without_asking')
    assert.equal(result(llm.calls[3], 'other').answers.length, 0)
  } finally {
    release.resolve(await selected('Public')(card))
    const { json } = await pending
    assert.equal(json.text, REWRITE)
    assert.equal(json.meta.nativeQuestionShown, true)
    assert.deepEqual(result(llm.calls[4], 'first').answers[0].selected, ['Public'])
  }
})

test('two clients retrying the same draft never share or clear one another’s native answers', async () => {
  const { improve, llm, cards } = host([
    step(call('first', modelQuestion)), '',
    step(call('second', modelQuestion)), REWRITE,
    step(call('repeat', modelQuestion)), REWRITE,
  ], { answer: (card) => selected(llm.calls.length === 1 ? 'Public' : 'Internal')(card) })
  const first = 'a'.repeat(32)
  const second = 'b'.repeat(32)
  assert.equal((await improve({ clientId: first })).json.code, 'EMPTY_OUTPUT')
  assert.equal((await improve({ clientId: second })).json.text, REWRITE)
  assert.equal(cards.length, 2, 'the other client has to answer for itself')
  assert.doesNotMatch(llm.calls[2].messages[0].content[0].text, /<user_answers>/)
  assert.equal((await improve({ clientId: first })).json.text, REWRITE)
  assert.match(llm.calls[4].messages[0].content[0].text, /<user_answers>[\s\S]*A: Public/)
  assert.equal(cards.length, 2, 'the original client can still retry with its own answer')
})

test('missing native answerer degrades to a rewrite without opening more cards', async () => {
  const { improve, llm, cards } = host([
    step(call('first', modelQuestion)), step(call('second', modelQuestion)), REWRITE,
  ], { answer: async () => { throw codedError('NO_PROVIDER') } })
  const { json } = await improve()
  assert.equal(json.text, REWRITE)
  assert.equal(cards.length, 1)
  assert.equal(result(llm.calls[1], 'first').status, 'unavailable_finish_without_asking')
  assert.deepEqual(tools(llm.calls[2]), [])
  assert.match(llm.calls[2].system, /Follow-up questions are unavailable/)
})

test('a provider refusing tools initially retries without the native card', async () => {
  const { improve, llm, cards } = host([{ throw: 'Unsupported tools' }, REWRITE], { answer: answerAll })
  assert.equal((await improve()).json.text, REWRITE)
  assert.deepEqual(llm.calls.map(tools), [[NAME], []])
  assert.equal(cards.length, 0)
  assert.match(llm.calls[1].system, /Follow-up questions are unavailable/)
})

test('fallback after a card preserves answers but does not send tool messages to a tool-free route', async () => {
  const { improve, llm, cards } = host([
    step(call('first', modelQuestion)), step(call('repeat', modelQuestion)), step(call('repeat-again', modelQuestion)), REWRITE,
  ], { answer: selected('Public') })
  assert.equal((await improve()).json.text, REWRITE)
  assert.equal(cards.length, 1)
  assert.equal(result(llm.calls[2], 'repeat').status, 'invalid_or_repeated_question')
  const plain = llm.calls[3]
  assert.deepEqual(tools(plain), [])
  assert.deepEqual(plain.messages.map(({ role }) => role), ['user'])
  assert.match(plain.messages[0].content[0].text, /<user_answers>[\s\S]*A: Public[\s\S]*<\/user_answers>/)
})

test('retry recalls confirmed answers and does not re-ask the same question', async () => {
  const { improve, llm, cards } = host([
    step(call('first', modelQuestion)), '',
    step(call('repeat', modelQuestion)), REWRITE,
  ], { answer: selected('Public') })
  assert.equal((await improve()).json.code, 'EMPTY_OUTPUT')
  const { json } = await improve()
  assert.equal(json.text, REWRITE)
  assert.equal(cards.length, 1)
  assert.match(llm.calls[2].messages[0].content[0].text, /<user_answers>[\s\S]*A: Public/)
  assert.match(llm.calls[2].system, /up to 4 more questions/)
  assert.equal(result(llm.calls[3], 'repeat').status, 'invalid_or_repeated_question')
  assert.deepEqual(json.meta.questions, { asked: 1, answered: 1 })
  assert.equal(json.meta.nativeQuestionShown, undefined, 'the replacement run never displayed a card')
})

test('question batches and lookups in the same refinement spend separate budgets', async () => {
  const cards = []
  const llm = stubLlm([
    step(
      call('first', modelQuestion),
      { id: 'lookup', name: 'search_session', args: { query: 'scope' } },
      call('second', q('Who is the release owner?')),
    ),
    step(call('next', q('Who is the release owner?')),
      { id: 'lookup-after-budget', name: 'search_session', args: { query: 'scope' } }),
    REWRITE,
  ])
  const out = await improveDraft({
    llm, selection: { provider: 'p', model: 'm' },
    sessionMessages: async () => [{ role: 'user', content: [{ type: 'text', text: 'Clarify scope' }] }],
    askNative: (questions) => { cards.push(questions); return answerAll({ questions }) },
  }, resolveConfig({}), { draft: TEXT, sessionId: SID, mode: 'plan', signal: new AbortController().signal, maxQuestions: 2, lookupRounds: 1 })
  assert.equal(out.text, REWRITE)
  assert.deepEqual(out.meta.questions, { asked: 2, answered: 2 })
  assert.equal(out.meta.lookups, 1)
  assert.equal(cards.length, 2, 'one batch per reply, independently of lookup budget')
  const replies = results(llm.calls[1])
  assert.deepEqual(replies.map((message) => message.toolCallId), ['first', 'lookup', 'second'])
  assert.deepEqual(JSON.parse(replies[2].content[0].text), {
    status: 'one_question_batch_per_reply', answers: [], remainingQuestions: 1,
  })
  assert.equal(result(llm.calls[2], 'next').remainingQuestions, 0)
  const refusedLookup = results(llm.calls[2]).find((message) => message.toolCallId === 'lookup-after-budget')
  assert.match(refusedLookup.content[0].text, /no lookup rounds are left/u)
})

test('usage distinguishes cached input and sums native questions, lookup, rewrite, and fidelity repair', async () => {
  const draft = 'Clarify the release plan for src/release.ts.'
  const final = 'Clarify the scope of the release plan for src/release.ts.'
  const run = async (script) => {
    const llm = stubLlm(script)
    const out = await improveDraft({
      llm, selection: { provider: 'p', model: 'm' },
      sessionMessages: async () => [{ role: 'user', content: [{ type: 'text', text: 'Clarify scope' }] }],
      askNative: (questions) => answerAll({ questions }),
    }, resolveConfig({}), { draft, sessionId: SID, mode: 'plan', signal: new AbortController().signal, maxQuestions: 2, lookupRounds: 1 })
    assert.equal(out.ok, true, JSON.stringify(out))
    assert.equal(out.text, final)
    return { out, llm }
  }
  for (const [usage, expected] of [
    [undefined, undefined],
    [{ inputTokens: 0, outputTokens: 0 }, { input: 0, cached: 0, output: 0 }],
    [{ inputTokens: 5, outputTokens: 2, cacheReadTokens: 9, cacheWriteTokens: 4 }, { input: 9, cached: 9, output: 2 }],
  ]) assert.deepEqual((await run([{ text: final, usage }])).out.meta.usage, expected)

  const { out, llm } = await run([
    { ...step(call('first', modelQuestion)), usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 3 } },
    { ...step({ id: 'lookup', name: 'search_session', args: { query: 'scope' } }), usage: { inputTokens: 7, outputTokens: 1, cacheWriteTokens: 2 } },
    'Clarify the scope of the release plan.',
    { text: final, usage: { inputTokens: 3, outputTokens: 4, cacheReadTokens: 2, cacheWriteTokens: 1 } },
  ])
  assert.equal(llm.calls.length, 4)
  assert.deepEqual(out.meta.questions, { asked: 1, answered: 1 })
  assert.equal(out.meta.lookups, 1)
  assert.deepEqual(out.meta.usage, { input: 23, cached: 5, output: 10 })
})
