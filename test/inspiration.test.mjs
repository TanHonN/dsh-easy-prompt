// Inspiration prompts (host half): parsing, the per-session book, the /inspiration route, and the
// auto-inspiration run after a completed agent turn.
//
// Requirements under test (user decisions):
//  - 2 prompts per request (user decision, one row of cards), each one short sentence.
//  - A request for the same conversation point returns the ones already made without a model call;
//    `more` asks for 2 new ones that avoid every earlier one.
//  - A new agent reply is a new point: the old prompts are dropped.
//  - No prompts before the first finished exchange.
//  - Auto-inspiration (settings page, off by default) generates after every completed agent turn.

import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs, { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveConfig } from '../lib/config.js'
import { apply } from '../lib/index.js'
import { InspirationBook, INSPIRATION_PROMPT_COUNT, conversationKey, parseInspiration } from '../lib/inspiration.js'
import { stubLlm } from './support/rounds-harness.mjs'

const CFG = resolveConfig({})
const user = (text) => ({ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] })
const agent = (text) => ({ role: 'assistant', source: { kind: 'model' }, content: [{ type: 'text', text }] })
const tool = (text) => ({ role: 'tool', source: { kind: 'tool' }, content: [{ type: 'text', text }] })
const reply = (...items) => '<inspiration>\n' + items.map((s) => '<prompt>' + s + '</prompt>').join('\n') + '\n</inspiration>'
const CONVO = [user('Add rate limiting to the login API'), agent('Done: 60 requests a minute per IP, in middleware/rate.ts.')]
const ROUTE = { provider: 'p', model: 'm' }
const live = () => new AbortController().signal

function context(llm, messages = CONVO) {
  return { llm, route: ROUTE, config: CFG, messages }
}

test('NS-1 parseInspiration keeps at most the cap, drops blanks, repeats and earlier ones, and flattens whitespace', () => {
  const raw = reply('Add tests for the limiter', '  add TESTS for the limiter ', '', 'Log blocked\n requests', 'Document the limit', 'A fifth')
  assert.deepEqual(parseInspiration(raw, [], 3), ['Add tests for the limiter', 'Log blocked requests', 'Document the limit'])
  assert.deepEqual(parseInspiration(raw, ['log blocked requests'], 3), ['Add tests for the limiter', 'Document the limit', 'A fifth'])
  assert.deepEqual(parseInspiration(raw, [], 2), ['Add tests for the limiter', 'Log blocked requests'], 'the cap holds')
  assert.deepEqual(parseInspiration('no block here', [], 3), [])
  assert.equal(INSPIRATION_PROMPT_COUNT, 2, 'two prompts per request (user decision)')
})

test('NS-2 conversationKey ignores tool traffic, changes on a new reply, and is empty before any exchange', () => {
  assert.equal(conversationKey([]), '')
  assert.equal(conversationKey('nope'), '')
  const base = conversationKey(CONVO)
  assert.notEqual(base, '')
  assert.equal(conversationKey([...CONVO, tool('file contents')]), base, 'tool output is not a new point')
  assert.notEqual(conversationKey([...CONVO, user('Now add tests'), agent('Added 4 tests.')]), base)
})

test('NS-3 the first request makes 2; asking again for the same point costs no model call', async () => {
  const llm = stubLlm([reply('Add tests for the limiter', 'Log blocked requests', 'Document the limit')])
  const book = new InspirationBook()
  const first = await book.request('s1', context(llm), false, live())
  assert.equal(first.ok, true)
  assert.deepEqual(first.prompts, ['Add tests for the limiter', 'Log blocked requests'], 'an over-long reply is capped at 2')
  const again = await book.request('s1', context(llm), false, live())
  assert.deepEqual(again.prompts, first.prompts)
  assert.equal(llm.calls.length, 1, 'reopening shows the made prompts, no second call')
  // The model sees the conversation and no tools.
  const sent = JSON.stringify(llm.calls[0].messages)
  assert.ok(sent.includes('rate limiting') && sent.includes('middleware/rate.ts'))
  assert.equal(llm.calls[0].tools, undefined)
})

test('inspiration keeps a screenshot reply separate from the previous text turn', async () => {
  const screenshot = { role: 'user', source: { kind: 'user' }, content: [
    { type: 'image', attachment: { attachmentId: 'sha256:screenshot', mediaType: 'image/png' } },
  ] }
  const llm = stubLlm([reply('Check the screenshot', 'Write a regression test')])
  const result = await new InspirationBook().request('s1', context(llm, [...CONVO, screenshot, agent('The screenshot shows a separate login error.')]), false, live())
  assert.equal(result.ok, true)
  const blocks = llm.calls[0].messages[0].content
  assert.match(blocks[0].text, /USER: Add rate limiting to the login API\nAGENT: Done: 60 requests a minute per IP, in middleware\/rate\.ts\.\n\nUSER: \nAGENT: The screenshot shows a separate login error\./u)
  assert.ok(blocks.every((block) => block.type === 'text'), 'inspiration continues to use text context only')
})

test('inspiration uses the model default when the legacy effort is unsupported', async () => {
  for (const [info, expected] of [[{}, undefined], [{ reasoning: { efforts: [{ id: 'low' }] } }, 'low']]) {
    const llm = stubLlm([reply('A1', 'A2')])
    llm.resolveModelInfo = async (provider, model, signal) => {
      assert.deepEqual({ provider, model }, ROUTE)
      assert.equal(signal.aborted, false)
      return info
    }
    const result = await new InspirationBook().request('s1', context(llm), false, live())
    assert.deepEqual(result.prompts, ['A1', 'A2'])
    assert.equal(llm.calls.length, 1, 'no failed generation or retry is needed')
    assert.equal(llm.calls[0].reasoningEffort, expected)
  }
})

test('NS-4 `more` appends 2 new ones and tells the model every earlier one to avoid', async () => {
  const llm = stubLlm([reply('A1', 'A2'), reply('A2', 'B1', 'B2')])
  const book = new InspirationBook()
  await book.request('s1', context(llm), false, live())
  const more = await book.request('s1', context(llm), true, live())
  assert.deepEqual(more.prompts, ['A1', 'A2', 'B1', 'B2'], 'a repeat from the model is dropped')
  const second = JSON.stringify(llm.calls[1].messages)
  for (const earlier of ['A1', 'A2']) assert.ok(second.includes('- ' + earlier), earlier + ' listed to avoid')
})

test('NS-5 a new agent reply drops the old prompts; a session with no exchange is refused without a call', async () => {
  const llm = stubLlm([reply('Old 1', 'Old 2'), reply('New 1', 'New 2')])
  const book = new InspirationBook()
  await book.request('s1', context(llm), false, live())
  const moved = [...CONVO, user('Now add tests'), agent('Added 4 tests.')]
  const next = await book.request('s1', context(llm, moved), false, live())
  assert.deepEqual(next.prompts, ['New 1', 'New 2'])
  const empty = await book.request('s2', context(llm, []), false, live())
  assert.deepEqual([empty.ok, empty.code], [false, 'NO_CONTEXT'])
  assert.equal(llm.calls.length, 2)
})

for (const [scenario, messages] of [
  ['an unanswered user message', [user('Still waiting for a reply')]],
  ['an assistant message without a user turn', [agent('Welcome')]],
]) {
  test(`inspiration refuses ${scenario} without calling the model`, async () => {
    const llm = stubLlm([reply('An ungrounded suggestion')])
    const book = new InspirationBook()
    for (const more of [false, true]) {
      const result = await book.request('s1', context(llm, messages), more, live())
      assert.deepEqual([result.ok, result.code], [false, 'NO_CONTEXT'])
    }
    assert.equal(llm.calls.length, 0)
    const completed = await book.request('s1', context(llm, CONVO), false, live())
    assert.equal(completed.ok, true, 'a later complete turn can generate inspiration')
    assert.equal(llm.calls.length, 1)
  })
}

test('NS-6 concurrent requests share one generation; a failure keeps earlier prompts', async () => {
  const llm = stubLlm([reply('A1', 'A2'), { throw: 'boom' }])
  const book = new InspirationBook()
  const [a, b] = await Promise.all([book.request('s1', context(llm), false, live()), book.request('s1', context(llm), false, live())])
  assert.deepEqual(a.prompts, b.prompts)
  assert.equal(llm.calls.length, 1, 'the auto run and a click do not pay twice')
  const failed = await book.request('s1', context(llm), true, live())
  assert.equal(failed.ok, false)
  const kept = await book.request('s1', context(llm), false, live())
  assert.deepEqual(kept.prompts, ['A1', 'A2'])
})

// ================================================================ the route and auto-inspiration

function mountPlugin(raw = {}, script = [], workspaceRoot) {
  const llm = stubLlm(script)
  const routes = []
  const listeners = {}
  const sessions = { get: (id) => (id === 's1' ? { header: { cwd: workspaceRoot }, deriveMessages: () => CONVO } : id === 'blank' ? { header: {}, deriveMessages: () => [] } : undefined) }
  const services = { llm, sessions, agentDefaultModel: { currentSelection: () => ROUTE } }
  const ctx = {
    ...services,
    logger: { warn() {} },
    on(name, fn) { listeners[name] = fn },
    effect(fn) { return fn() },
    get: (name) => services[name],
    webServer: { register(route) { routes.push(route); return () => {} } },
  }
  apply(ctx, raw ?? {})
  return { route: routes[0], llm, listeners }
}

function post(route, endpoint, payload) {
  const req = new EventEmitter()
  req.method = 'POST'
  req.url = '/dsh-easy-prompt/api/' + endpoint
  const res = new EventEmitter()
  const out = { json: null }
  res.writableEnded = false
  res.writeHead = () => res
  res.end = (text) => { res.writableEnded = true; out.json = JSON.parse(text) }
  const done = Promise.resolve(route.handler(req, res)).then(() => out.json)
  req.emit('data', Buffer.from(JSON.stringify(payload), 'utf8'))
  req.emit('end')
  return done
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

test('NS-7 POST /inspiration: get, then get again (no call), then more; bad bodies are refused', async () => {
  const { route, llm } = mountPlugin({ reasoningEffort: 'medium', conversationReasoningEffort: 'max' }, [reply('A1', 'A2'), reply('B1', 'B2')])
  const first = await post(route, 'inspiration', { sessionId: 's1', request: 'get' })
  assert.deepEqual([first.ok, first.prompts], [true, ['A1', 'A2']])
  assert.equal(typeof first.key, 'string')
  assert.equal(llm.calls[0].reasoningEffort, 'medium', 'prompts retain the legacy effort')
  const again = await post(route, 'inspiration', { sessionId: 's1', request: 'get' })
  assert.deepEqual(again.prompts, ['A1', 'A2'])
  assert.equal(llm.calls.length, 1)
  const more = await post(route, 'inspiration', { sessionId: 's1', request: 'more' })
  assert.deepEqual(more.prompts, ['A1', 'A2', 'B1', 'B2'])
  for (const bad of [{ request: 'get' }, { sessionId: 's1' }, { sessionId: 's1', request: 'all' }]) {
    assert.equal((await post(route, 'inspiration', bad)).code, 'BAD_BODY', JSON.stringify(bad))
  }
  assert.equal((await post(route, 'inspiration', { sessionId: 'blank', request: 'get' })).code, 'NO_CONTEXT')
})

test('workspace notes are never read by either model entry point', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'smarter-prompt-notes-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const file = join(root, 'SMARTER-PROMPT.md')
  const marker = 'smarter-prompt-retired-notes-fixture-b7e21c'
  const notes = '\n- ' + marker + '\n'
  await writeFile(file, notes)

  const originalRead = fs.readFile
  const cases = [
    {
      endpoint: 'improve',
      payload: { sessionId: 's1', text: 'Add tests for the rate limiter.' },
      modelReply: 'Add tests for the login rate limiter.',
      verify: (result) => assert.deepEqual([result.ok, result.text], [true, 'Add tests for the login rate limiter.']),
    },
    {
      endpoint: 'inspiration',
      payload: { sessionId: 's1', request: 'get' },
      modelReply: reply('A1', 'A2'),
      verify: (result) => assert.deepEqual([result.ok, result.prompts], [true, ['A1', 'A2']]),
    },
  ]
  for (const { endpoint, payload, modelReply, verify } of cases) {
    await t.test('POST /' + endpoint, async (t) => {
      let reads = 0
      const readSpy = t.mock.method(fs, 'readFile', (path, ...args) => {
        if (path === file) reads += 1
        return originalRead(path, ...args)
      })
      try {
        syncBuiltinESMExports()
        const { route, llm } = mountPlugin({ knowledgeChars: 4000 }, [modelReply], root)
        verify(await post(route, endpoint, payload))
        assert.equal(reads, 0, 'the workspace notes file was opened')
        assert.equal(llm.calls.length, 1)
        const messages = JSON.stringify(llm.calls[0].messages)
        assert.match(messages, /middleware\/rate\.ts/, 'the recent conversation still reaches the model')
        assert.ok(!messages.includes(marker))
        assert.ok(!messages.includes('<workspace_knowledge>'))
      } finally {
        readSpy.mock.restore()
        syncBuiltinESMExports()
      }
      assert.equal(await readFile(file, 'utf8'), notes)
    })
  }
})

test('NS-8 auto-inspiration off (default): a completed turn makes no call', async () => {
  const { listeners, llm } = mountPlugin({}, [reply('A1', 'A2')])
  listeners['session/event']({ id: 's1', header: {} }, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
  await flush()
  assert.equal(llm.calls.length, 0)
})

test('NS-9 auto-inspiration on: a completed turn generates once; the next click finds them without a call', async () => {
  const { listeners, llm, route } = mountPlugin({ autoInspiration: { get: () => true } }, [reply('A1', 'A2')])
  const turnEnd = (kind, session = { id: 's1', header: {} }) => listeners['session/event'](session, { type: 'turn/end', data: { turn: 1, reason: { kind } } })
  turnEnd('aborted')
  turnEnd('completed', { id: 's1', header: { origin: 'subagent' } })
  listeners['session/event']({ id: 's1', header: {} }, { type: 'user/message', data: {} })
  await flush()
  assert.equal(llm.calls.length, 0, 'only a completed turn of a top-level session counts')
  turnEnd('completed')
  await flush()
  assert.equal(llm.calls.length, 1)
  const shown = await post(route, 'inspiration', { sessionId: 's1', request: 'get' })
  assert.deepEqual(shown.prompts, ['A1', 'A2'])
  assert.equal(llm.calls.length, 1)
})

test('NS-10 the request carries no Chinese framing and asks for the language of the latest user message', async () => {
  // Regression: the conversation used the refinement's Chinese speaker labels ('用户: ', '助手结论: '),
  // and prompts came back in Chinese for an English conversation.
  const llm = stubLlm([reply('A1', 'A2')])
  await new InspirationBook().request('s1', context(llm), false, live())
  const turn = JSON.stringify(llm.calls[0].messages)
  assert.ok(!turn.includes('用户') && !turn.includes('助手'), 'no Chinese speaker labels')
  assert.ok(turn.includes('USER: Add rate limiting') && turn.includes('AGENT: Done'), 'neutral role labels')
  assert.ok(turn.includes("language of the USER's latest message"), 'the turn names the language to use')
  assert.ok(/language of the user's most recent message/.test(llm.calls[0].system), 'and so does the system prompt')
})

test('NS-11 the model is asked to predict the user\'s own next message, not to recommend next tasks', async () => {
  // User decision: prompts predict what the user is likely to type next, in their voice.
  const llm = stubLlm([reply('A1', 'A2')])
  await new InspirationBook().request('s1', context(llm), false, live())
  const turn = JSON.stringify(llm.calls[0].messages)
  assert.match(turn, /Predict the 2 messages the USER is most likely to type next, most likely first/)
  assert.match(turn, /in their own voice/)
  assert.match(llm.calls[0].system, /predict the message the user is most likely to type next/i)
  assert.match(llm.calls[0].system, /not recommending what they ought to do/)
})

/** Model whose calls the test releases one by one. */
function heldLlm() {
  const calls = []
  return {
    calls,
    stream(options) {
      let release
      const ready = new Promise((resolve) => { release = resolve })
      calls.push({ release, messages: JSON.parse(JSON.stringify(options.messages)) })
      return (async function* () {
        const text = await ready
        yield { type: 'text-delta', index: 0, text }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    },
  }
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

test('NS-12 [bug] "more" asked while another request for the same reply runs still makes new ones, after it', async () => {
  // Before: the "more" joined the running request (e.g. the automatic one) and came back with its
  // prompts, so the click showed the automatic ones instead of new ones.
  const llm = heldLlm()
  const book = new InspirationBook()
  const first = book.request('s1', context(llm), false, live())
  await tick()
  const more = book.request('s1', context(llm), true, live())
  await tick()
  assert.equal(llm.calls.length, 1, 'one model call at a time per conversation')
  llm.calls[0].release(reply('A1', 'A2'))
  assert.deepEqual((await first).prompts, ['A1', 'A2'])
  await tick()
  assert.equal(llm.calls.length, 2, 'the "more" makes its own call once the first is done')
  assert.ok(JSON.stringify(llm.calls[1].messages).includes('- A1'), 'and avoids what the first one made')
  llm.calls[1].release(reply('B1', 'B2'))
  assert.deepEqual((await more).prompts, ['A1', 'A2', 'B1', 'B2'], 'the click gets new prompts added')
})

test('NS-13 auto-inspiration off in every stored form: a completed turn makes no model call', async () => {
  for (const raw of [{}, { autoInspiration: false }, { autoInspiration: { get: () => false } }]) {
    const { listeners, llm } = mountPlugin(raw, [reply('A1', 'A2')])
    listeners['session/event']({ id: 's1', header: {} }, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
    await flush()
    assert.equal(llm.calls.length, 0, JSON.stringify(raw))
  }
})
