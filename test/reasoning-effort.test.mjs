import test from 'node:test'
import assert from 'node:assert/strict'
import { Config, readLiveSettings } from '../lib/config.js'
import { apply } from '../lib/index.js'
import { post, stubLlm } from './support/rounds-harness.mjs'

const DRAFT = 'Clarify the instructions for the login page.'
const REWRITE = 'Clarify the instructions shown on the login page.'
const PAYLOAD = { text: DRAFT, sessionId: 's1', mode: 'standard' }
const OWNER = { principal: { kind: 'owner' }, interactions: 'answer' }

function mount({ models, pending, lastUsed, raw = {}, script = [REWRITE], unprepared = false, answer }) {
  const agent = { provider: 'p', model: 'default-model' }
  const llm = stubLlm(script)
  const requests = []
  const rawStream = llm.stream.bind(llm)
  const inspect = (provider, model) => {
    assert.equal(provider, 'p')
    assert.ok(Object.hasOwn(models, model), 'unexpected model: ' + model)
    return models[model]
  }
  if (unprepared) {
    llm.resolveModelInfo = async (provider, model) => inspect(provider, model)
  } else {
    llm.prepareCall = async ({ provider, model, ...controls }, signal, configure) => {
      assert.equal(signal.aborted, false)
      assert.equal(Object.hasOwn(controls, 'reasoningEffort'), false, 'the host starts with an unspecified effort')
      const info = inspect(provider, model)
      const selected = configure(controls, info)
      requests.push(selected.reasoningEffort)
      const effective = selected.reasoningEffort ?? info.reasoning?.defaultEffort
      if (effective !== undefined) assert.ok(info.reasoning?.efforts.some(({ id }) => id === effective), 'effort must be supported')
      const config = { provider, model, ...selected, ...(effective !== undefined ? { reasoningEffort: effective } : {}) }
      let used = false
      return { config, stream: (options) => {
        assert.equal(used, false, 'prepared handles are one-shot')
        used = true
        assert.equal(options.reasoningEffort, config.reasoningEffort)
        assert.equal(options.maxTokens, config.maxTokens)
        assert.equal(options.temperature, config.temperature)
        return rawStream(options)
      } }
    }
    llm.stream = () => assert.fail('the prepared adapter must dispatch the enhancement')
  }
  const session = { deriveMessages: () => [] }
  const services = {
    llm,
    ...(answer === undefined ? {} : { agents: { get: () => agent }, userQuestions: { ask: answer } }),
    agentDefaultModel: { currentSelection: () => agent },
    sessions: { get: (id) => id === PAYLOAD.sessionId ? session : undefined },
    sessionProjections: { stateOf: (target, key) => {
      assert.equal(target, session)
      assert.equal(key, 'modelSelection')
      return { pending, lastUsed }
    } },
  }
  let route
  apply({ get: (name) => services[name], on() {}, effect(fn) { return fn() }, webServer: { register(value) { route = value } } }, raw)
  return { requests, calls: llm.calls, improve: (body = PAYLOAD) => post(route, 'improve', body, { peer: OWNER }) }
}

const modelInfo = (ids, defaultEffort) => ({ reasoning: { efforts: ids.map((id) => ({ id })), defaultEffort } })
const selection = (model, reasoningEffort) => ({ provider: 'p', model, reasoningEffort })

for (const [name, info, preferred, sessionEffort, sent, report] of [
  ['Follow uses an explicit session effort even if its ID is adapter-specific', modelInfo(['xhigh', 'custom']), undefined, 'custom', 'custom', { requested: 'follow', effective: 'custom' }],
  ['a supported fixed effort overrides the session', modelInfo(['xhigh', 'max']), 'max', 'xhigh', 'max', { requested: 'max', effective: 'max' }],
  ['an unsupported fixed effort falls back to the session', modelInfo(['xhigh']), 'max', 'xhigh', 'xhigh', { requested: 'max', effective: 'xhigh', fallback: 'unsupported-override' }],
  ['an unsupported override and session effort defer to the host default', modelInfo(['xhigh'], 'xhigh'), 'max', 'high', undefined, { requested: 'max', effective: 'xhigh', fallback: 'unsupported-override' }],
  ['Follow leaves an implicit session effort to the host default', modelInfo(['xhigh'], 'xhigh'), undefined, undefined, undefined, { requested: 'follow', effective: 'xhigh' }],
  ['Follow discards an unsupported old session effort on a non-reasoning model', {}, undefined, 'xhigh', undefined, { requested: 'follow', fallback: 'unsupported-session' }],
  ['a non-reasoning model gets no explicit override', {}, 'low', undefined, undefined, { requested: 'low', fallback: 'unsupported-override' }],
]) {
  test(name, async () => {
    const config = Config({ conversationReasoningEffort: preferred })
    const env = mount({ models: { 'chat-model': info }, pending: selection('chat-model', sessionEffort), lastUsed: selection('old-model', 'low'), raw: config })
    const { status, json } = await env.improve()
    assert.equal(status, 200)
    assert.equal(json.text, REWRITE)
    assert.deepEqual(json.meta.reasoning, report)
    assert.deepEqual(env.requests, [sent])
    assert.deepEqual(env.calls.map(({ model, reasoningEffort }) => [model, reasoningEffort]), [['chat-model', report.effective]])
    assert.equal(readLiveSettings(config).conversationReasoningEffort, preferred ?? 'follow')
  })
}

test('last-used selection supplies the effort when there is no pending selection', async () => {
  const env = mount({ models: { 'last-model': modelInfo(['xhigh']) }, lastUsed: selection('last-model', 'xhigh'), unprepared: true })
  const { json } = await env.improve()
  assert.deepEqual(json.meta.reasoning, { requested: 'follow', effective: 'xhigh' })
  assert.deepEqual(env.calls.map(({ model, reasoningEffort }) => [model, reasoningEffort]), [['last-model', 'xhigh']])
})

test('the host default route does not borrow an effort from an incomplete session route', async () => {
  const env = mount({ models: { 'default-model': modelInfo(['xhigh'], 'xhigh') }, pending: selection('', 'xhigh') })
  const { json } = await env.improve()
  assert.deepEqual(json.meta.reasoning, { requested: 'follow', effective: 'xhigh' })
  assert.deepEqual(env.requests, [undefined])
  assert.equal(env.calls[0].model, 'default-model')
})

test('new saves take effect on the next refinement and keep the open native card on its original choice', { timeout: 2000 }, async () => {
  let effort = 'max'
  const opened = Promise.withResolvers()
  const answered = Promise.withResolvers()
  const first = { tools: [{ id: 'reader', name: 'ask_user_question', args: { questions: [{ question: 'Who is the intended reader?' }] } }] }
  const env = mount({
    models: { 'chat-model': modelInfo(['max', 'xhigh']) },
    pending: selection('chat-model', 'xhigh'),
    raw: { conversationReasoningEffort: { get: () => effort } },
    script: [first, REWRITE, REWRITE],
    answer: ({ questions }) => { opened.resolve(questions[0].id); return answered.promise },
  })
  const pending = env.improve({ ...PAYLOAD, nativeQuestions: true })
  const id = await opened.promise
  effort = 'xhigh'
  answered.resolve({ answers: [{ id, selected: [], custom: 'New users' }] })
  const { json: final } = await pending
  assert.deepEqual(final.meta.questions, { asked: 1, answered: 1 })
  assert.deepEqual(final.meta.reasoning, { requested: 'max', effective: 'max' })
  const { json: next } = await env.improve()
  assert.deepEqual(next.meta.reasoning, { requested: 'xhigh', effective: 'xhigh' })
  assert.deepEqual(env.requests, ['max', 'max', 'xhigh'])
})
