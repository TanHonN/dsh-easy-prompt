// The refinement's model-call outcomes and use of recent conversation turns.
import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveConfig } from '../lib/config.js'
import { improveDraft } from '../lib/orchestrate.js'

const CFG = resolveConfig({})
const DRAFT = '把 src/a.ts 的 maxRatioFor 改成 2.5'
const REWRITE = '请把 src/a.ts 中的 maxRatioFor 改为 2.5。'

/** Scripted model: a step is { text?, usage? }; messages are snapshotted at call time. */
function stubLlm(script) {
  const calls = []
  return {
    calls,
    stream(options) {
      calls.push({ messages: JSON.parse(JSON.stringify(options.messages)) })
      const step = script.length > 0 ? script.shift() : { text: '' }
      return (async function* () {
        if (step.text !== undefined && step.text !== '') {
          yield { type: 'text-delta', index: 0, text: step.text }
          yield { type: 'block-end', index: 0, block: { type: 'text', text: step.text } }
        }
        if (step.usage !== undefined) yield { type: 'usage', usage: step.usage }
        yield { type: 'finish', reason: { kind: 'stop' } }
      })()
    },
  }
}

const user = (text) => ({ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] })
const model = (...content) => ({ role: 'assistant', source: { kind: 'model' }, content: content.map((c) => (typeof c === 'string' ? { type: 'text', text: c } : c)) })
const sessionsOf = (messages) => ({ get: () => ({ deriveMessages: () => messages }) })

async function refine({ script = [{ text: REWRITE }], cfg = CFG, sessions, draft = DRAFT, sessionId = 's1' } = {}) {
  const llm = stubLlm(script)
  const deps = { llm, selection: { provider: 'p', model: 'm' }, lastRoute: null }
  if (sessions !== undefined) deps.sessions = sessions
  const out = await improveDraft(deps, cfg, { draft, sessionId, mode: 'standard', signal: new AbortController().signal })
  return { out, llm }
}

const textOf = (m) => (m?.content ?? []).map((p) => (typeof p.text === 'string' ? p.text : '')).join('')
const firstUser = (call) => textOf(call.messages.find((m) => m.role === 'user'))
const between = (text, tag) => {
  const a = text.indexOf('<' + tag + '>')
  const b = text.indexOf('</' + tag + '>')
  return a < 0 || b < 0 ? null : text.slice(a + tag.length + 2, b)
}

test('a successful fidelity repair makes only the two refinement calls', async () => {
  const { out, llm } = await refine({ script: [{ text: '请修改那个比例参数。' }, { text: REWRITE }] })
  assert.equal(out.ok, true)
  assert.equal(out.text, REWRITE)
  assert.equal(llm.calls.length, 2)
})

test('[EP failed refinement] empty model output still returns a failure', async () => {
  const { out, llm } = await refine({ script: [{ text: '' }] })
  assert.equal(out.ok, false)
  assert.equal(llm.calls.length, 1)
})

test('[EP usage] refinement still reports model usage', async () => {
  const { out, llm } = await refine({
    script: [{ text: REWRITE, usage: { inputTokens: 10, outputTokens: 5 } }],
  })
  assert.equal(out.ok, true)
  assert.deepEqual(out.meta.usage, { input: 10, cached: 0, output: 5 })
  assert.equal(llm.calls.length, 1)
})

// ================================================================ last-turn context

const TWO_TURNS = [user('用 FastAPI 写登录'), model('OLD_REPLY 好的'), user('LAST_Q 加上日志'), model('LAST_A 已加日志')]

test('[EP concrete draft] the last turn is always included; contextUsed "last-turn"', async () => {
  const { out, llm } = await refine({ sessions: sessionsOf(TWO_TURNS), script: [{ text: REWRITE }] })
  assert.equal(out.ok, true, JSON.stringify(out))
  assert.equal(out.meta.contextUsed, 'last-turn')
  const block = between(firstUser(llm.calls[0]), 'conversation_context')
  assert.ok(block !== null, 'a <conversation_context> block')
  assert.ok(block.includes('LAST_Q') && block.includes('LAST_A'))
  assert.ok(!block.includes('FastAPI') && !block.includes('OLD_REPLY'), 'only the last turn')
})

test('[EP final reply] the assistant side is the LAST text reply; tool calls, tool results and reasoning are left out', async () => {
  const messages = [
    user('LAST_Q 修复登录'),
    model({ type: 'reasoning', text: 'SECRET_THOUGHT' }, 'INTERIM_TEXT 我先看看', { type: 'tool-call', id: 'c1', name: 'read_file', arguments: '{"path":"TOOL_ARG"}' }),
    { role: 'tool', source: { kind: 'tool' }, toolCallId: 'c1', content: [{ type: 'text', text: 'TOOL_OUTPUT' }] },
    model({ type: 'thinking', text: 'SECRET_THINKING' }, 'FINAL_REPLY 已修复'),
  ]
  const { out, llm } = await refine({ sessions: sessionsOf(messages), script: [{ text: REWRITE }] })
  assert.equal(out.meta.contextUsed, 'last-turn')
  const block = between(firstUser(llm.calls[0]), 'conversation_context')
  assert.ok(block.includes('LAST_Q') && block.includes('FINAL_REPLY'), block)
  for (const gone of ['INTERIM_TEXT', 'SECRET_THOUGHT', 'SECRET_THINKING', 'TOOL_ARG', 'TOOL_OUTPUT', 'read_file']) assert.ok(!block.includes(gone), gone)
})

test('[EP anaphora, BVA contextTurns 3] an anaphoric draft gets up to 3 turns; contextUsed "anaphora"', async () => {
  const messages = [user('T1_Q'), model('T1_A'), user('T2_Q'), model('T2_A'), user('T3_Q'), model('T3_A'), user('T4_Q'), model('T4_A')]
  const { out, llm } = await refine({ cfg: resolveConfig({ standardMaxRatio: 10 }), sessions: sessionsOf(messages), draft: '按刚才说的做', script: [{ text: '按上一轮商定的方案执行。' }] })
  assert.equal(out.meta.contextUsed, 'anaphora')
  const block = between(firstUser(llm.calls[0]), 'conversation_context')
  for (const kept of ['T2_Q', 'T3_A', 'T4_Q', 'T4_A']) assert.ok(block.includes(kept), kept)
  assert.ok(!block.includes('T1_Q'), 'the fourth-last turn is left out')
})

test('[EP short vague] "修一下" gets smart context; contextUsed "short-vague"', async () => {
  const { out, llm } = await refine({ cfg: resolveConfig({ standardMaxRatio: 10 }), sessions: sessionsOf(TWO_TURNS), draft: '修一下', script: [{ text: '修复日志问题。' }] })
  assert.equal(out.meta.contextUsed, 'short-vague')
  const block = between(firstUser(llm.calls[0]), 'conversation_context')
  assert.ok(block.includes('LAST_A') && block.includes('OLD_REPLY'))
})

test('[BVA contextTurns 1] an anaphoric draft with contextTurns 1 gets only the last turn', async () => {
  const { out, llm } = await refine({ cfg: resolveConfig({ contextTurns: 1, standardMaxRatio: 10 }), sessions: sessionsOf(TWO_TURNS), draft: '按刚才说的做', script: [{ text: '按上一轮商定的方案执行。' }] })
  assert.equal(out.meta.contextUsed, 'anaphora')
  const block = between(firstUser(llm.calls[0]), 'conversation_context')
  assert.ok(block.includes('LAST_A') && !block.includes('OLD_REPLY'))
})

test('[BVA contextTurns 0] no context block for any draft; contextUsed "none"', async () => {
  const cfg = resolveConfig({ contextTurns: 0, standardMaxRatio: 10 })
  for (const draft of [DRAFT, '按刚才说的做']) {
    const { out, llm } = await refine({ cfg, sessions: sessionsOf(TWO_TURNS), draft, script: [{ text: draft === DRAFT ? REWRITE : '按方案执行。' }] })
    assert.equal(out.meta.contextUsed, 'none', draft)
    assert.ok(!firstUser(llm.calls[0]).includes('<conversation_context>'), draft)
  }
})

test('[EP no complete turn] a session with only an unanswered user message: no block, "none"', async () => {
  for (const messages of [[], [user('还没回复')]]) {
    const { out, llm } = await refine({ sessions: sessionsOf(messages), script: [{ text: REWRITE }] })
    assert.equal(out.meta.contextUsed, 'none')
    assert.ok(!firstUser(llm.calls[0]).includes('<conversation_context>'))
  }
})

test('[EP no session] sessionId "" never carries a context block', async () => {
  const { out, llm } = await refine({ sessions: sessionsOf(TWO_TURNS), sessionId: '', script: [{ text: REWRITE }] })
  assert.equal(out.meta.contextUsed, 'none')
  assert.ok(!firstUser(llm.calls[0]).includes('<conversation_context>'))
})
