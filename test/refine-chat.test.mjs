import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveConfig } from '../lib/config.js'
import { Lookups, RoundBudget, verifiedLookupOutput } from '../lib/lookups.js'
import { RefineChat } from '../lib/refine-chat.js'

const CFG = resolveConfig({})
const TOOL = { name: 'failing_lookup', description: 'Test lookup', parameters: { type: 'object' } }

function scriptedLlm(script) {
  const calls = []
  return {
    calls,
    stream(options) {
      calls.push(options)
      const next = script.shift()
      assert.ok(next, 'the test must script each model call')
      return (async function* () {
        if (next.toolCall !== undefined) {
          yield { type: 'tool-call-delta', index: 1, id: 'lookup-1', name: TOOL.name, argumentsDelta: '{}' }
          yield { type: 'block-end', index: 1, block: { type: 'tool-call', id: 'lookup-1', name: TOOL.name, arguments: '{}' } }
        } else {
          yield { type: 'text-delta', index: 0, text: next.text }
        }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    },
  }
}

test('a thrown lookup rejects its step without leaking that unfinished turn into the next one', async () => {
  const failure = new Error('lookup adapter rejected')
  const llm = scriptedLlm([{ toolCall: true }, { text: 'Second step completed.' }])
  const chat = new RefineChat({
    llm,
    route: { provider: 'test', model: 'test-model' },
    config: CFG,
    system: (withTools) => withTools ? 'tools enabled' : 'tools disabled',
    lookups: new Lookups([{ tools: [TOOL], run: async () => { throw failure } }]),
  })

  await assert.rejects(
    chat.step({ text: 'First step must be discarded.' }, new RoundBudget(1), new Set([TOOL.name]), new AbortController().signal),
    (error) => error === failure,
  )

  const second = await chat.step(
    { text: 'Second step is independent.' }, new RoundBudget(0), new Set(), new AbortController().signal,
  )
  assert.equal(second.ok, true)
  assert.equal(second.text, 'Second step completed.')
  assert.equal(llm.calls.length, 2)
  assert.equal(llm.calls[1].messages.length, 1, 'the request has no user or tool-call message from the rejected step')
  assert.equal(llm.calls[1].messages[0].content[0].text, 'Second step is independent.')
})

test('replayed lookup text counts toward the output cap and verification replays only the visible part', async () => {
  const transcript = '0123456789 hidden tail'
  const lookups = new Lookups([{ tools: [TOOL], run: async () => transcript }], ['x'.repeat(29_990)])
  const call = { id: 'lookup-1', name: TOOL.name, arguments: '{}' }
  const [result] = await lookups.runRound([call], new Set([TOOL.name]), new AbortController().signal)
  assert.equal(result.output, '0123456789\n… (lookup results truncated)')
  assert.equal(verifiedLookupOutput(result.evidence, '0123456789 different tail'), result.output)
  assert.equal(verifiedLookupOutput(result.evidence, 'abcdefghij hidden tail'), undefined)
})
