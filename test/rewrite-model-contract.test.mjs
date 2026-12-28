import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveConfig } from '../lib/config.js'
import { callModel, userMessage } from '../lib/llm-call.js'
import { improveDraft } from '../lib/orchestrate.js'
import { mountRoute, post } from './support/rounds-harness.mjs'

const route = { provider: 'p', model: 'm' }
const config = resolveConfig({})

// The full assistant turn becomes the prefix of later calls. The visible text and lookup
// arguments also need to agree with the adapter's final blocks.
test('model call preserves finished block order and the replay envelope', async () => {
  const reasoning = { type: 'reasoning', text: 'completed reasoning' }
  const write = { type: 'text', text: 'final text' }
  const lookup = { type: 'tool-call', id: 'tool-1', name: 'lookup', arguments: '{"query":"final"}' }
  const replayState = { blocks: ['reasoning', 'text', 'tool-call'] }
  const usage = { inputTokens: 10, outputTokens: 5, cacheReadTokens: 4 }
  let released = false
  const llm = {
    async *stream() {
      try {
        yield { type: 'reasoning-delta', index: 8, text: 'reasoning draft' }
        yield { type: 'text-delta', index: 2, text: 'text draft' }
        yield { type: 'tool-call-delta', index: 5, id: 'temporary', name: 'lookup', argumentsDelta: '{' }
        yield { type: 'block-end', index: 5, block: lookup }
        yield { type: 'block-end', index: 2, block: write }
        yield { type: 'block-end', index: 8, block: reasoning }
        yield { type: 'usage', usage }
        yield { type: 'finish', reason: { kind: 'tool-calls' }, replayState }
        assert.fail('the finish chunk terminates consumption')
      } finally {
        released = true
      }
    },
  }
  const result = await callModel(llm, {
    route, config, system: 'Rewrite', messages: [userMessage('Draft')],
    tools: [{ name: 'lookup', description: 'Find context', parameters: { type: 'object' } }],
    signal: new AbortController().signal,
  })
  assert.equal(result.ok, true)
  assert.deepEqual(result.reply.content, [reasoning, write, lookup])
  assert.deepEqual(result.reply.source, { kind: 'model', ...route, replayState })
  assert.equal(result.text, write.text)
  assert.deepEqual(result.toolCalls, [{ id: lookup.id, name: lookup.name, arguments: lookup.arguments }])
  assert.deepEqual(result.usage, usage)
  assert.ok(released)
  assert.ok(Object.isFrozen(result.reply.content))
  assert.ok(result.reply.content.every(Object.isFrozen))
})

for (const accepted of [true, false]) {
  test(`rewrite reasoning reflects the ${accepted ? 'accepted repair' : 'retained first draft after an unusable repair'}`, async () => {
    const draft = 'Explain src/api.ts clearly.'
    const first = 'Start with the behavior of the endpoint.'
    const repair = 'Explain the behavior of the endpoint in src/api.ts.'
    const requests = []
    const replies = [first, accepted ? repair : '---']
    let attempts = 0
    const llm = {
      resolveModelInfo: async () => ({ reasoning: { efforts: [], defaultEffort: attempts === 0 ? 'high' : 'max' } }),
      async *stream(request) {
        requests.push(request)
        yield { type: 'text-delta', text: replies[attempts++] }
        yield { type: 'usage', usage: { inputTokens: 5, outputTokens: 3 } }
        yield { type: 'finish', reason: { kind: 'stop' } }
      },
    }
    const result = await improveDraft({ llm, selection: route }, config, {
      draft, mode: 'standard', sessionId: '', signal: new AbortController().signal,
    })
    assert.equal(result.ok, true)
    assert.equal(result.text, accepted ? repair : first + '\n\n保留原始细节 / Preserved original details:\n- src/api.ts')
    assert.deepEqual(result.meta.reasoning, { requested: 'follow', effective: accepted ? 'max' : 'high' })
    assert.deepEqual(result.meta.anchors, { total: 1, kept: accepted ? 1 : 0, reinjected: accepted ? 0 : 1 })
    assert.deepEqual(result.meta.usage, { input: 10, cached: 0, output: 6 })
    assert.equal(requests.length, 2)
    assert.equal(requests[1].messages[0], requests[0].messages[0])
  })
}

test('a stream that fails after starting a tool call neither runs it nor retries without tools', async () => {
  let requests = 0
  let cards = 0
  const result = await improveDraft({
    llm: { async *stream(options) {
      requests += 1
      if (requests === 1) assert.ok(options.tools.some(({ name }) => name === 'ask_user_question'))
      yield { type: 'tool-call-delta', id: 'question', name: 'ask_user_question', argumentsDelta: '{"questions":[{"question":"Which team?"}]}' }
      yield { type: 'finish', reason: { kind: 'error', failure: { message: 'offline finish failure' } } }
    } },
    selection: route,
    askNative: async () => { cards += 1; return { answers: [] } },
  }, config, { draft: 'Clarify the release plan.', mode: 'standard', sessionId: 's', maxQuestions: 2, signal: new AbortController().signal })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'UPSTREAM')
  assert.equal(cards, 0)
  assert.equal(requests, 1)
})

test('an incomplete repair does not replace the earlier complete refinement', async () => {
  const draft = 'Explain src/api.ts clearly.'
  const first = 'Start with the behavior of the endpoint.'
  let requests = 0
  const result = await improveDraft({
    llm: { async *stream() {
      requests += 1
      if (requests === 1) {
        yield { type: 'text-delta', text: first }
        yield { type: 'finish', reason: { kind: 'stop' } }
      } else {
        yield { type: 'text-delta', text: 'Explain src/api.ts and then' }
        yield { type: 'finish', reason: { kind: 'max-tokens' } }
      }
    } },
    selection: route,
  }, config, { draft, mode: 'standard', sessionId: '', signal: new AbortController().signal })
  assert.equal(requests, 2, 'a repair is attempted when the first result omits the file')
  assert.equal(result.ok, true)
  assert.equal(result.text, first + '\n\n保留原始细节 / Preserved original details:\n- src/api.ts')
})

for (const reason of [undefined, { kind: 'unknown' }, { kind: 'tool-calls' }]) {
  test(`a finish with ${reason?.kind ?? 'no reason'} cannot deliver unconfirmed model text`, async () => {
    const { route } = mountRoute({ raw: { sessionLookupRounds: 0 }, services: { llm: { async *stream() {
      yield { type: 'text-delta', text: 'Write the release notes and then' }
      yield { type: 'finish', reason }
    } } } })
    const { json } = await post(route, 'improve', { sessionId: 's', text: 'Write the release notes.' })
    assert.equal(json.ok, false)
    assert.equal(json.code, 'INCOMPLETE_OUTPUT')
    assert.equal(json.text, undefined)
  })
}
