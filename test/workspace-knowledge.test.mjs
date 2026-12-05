// Workspace knowledge (SMARTER-PROMPT.md) and last-turn context: improveDraft (lib/orchestrate.js)
// with a stub model, both stub and real knowledge stores, and stub sessions.
//
// Covers optional read-only context: disabled, unavailable, empty and truncated notes;
// absent and existing files stay unchanged and there is no model call after a successful
// rewrite. Also covers when conversation history is included and how the two sources combine.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveConfig } from '../lib/config.js'
import { improveDraft } from '../lib/orchestrate.js'
import { fileKnowledgeStore } from '../lib/workspace-knowledge.js'

const CFG = resolveConfig({})
const DRAFT = '把 src/a.ts 的 maxRatioFor 改成 2.5'
const REWRITE = '请把 src/a.ts 中的 maxRatioFor 改为 2.5。'
const KNOW = '- 包管理器：pnpm\n- 测试：node --test'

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

/** Stub knowledge store; `content` may be an Error (read rejects). */
function stubStore(content = '') {
  const log = { reads: 0, sessions: [] }
  const store = {
    async read() { log.reads += 1; if (content instanceof Error) throw content; return content },
  }
  const knowledge = (sessionId) => { log.sessions.push(sessionId); return store }
  return { log, knowledge }
}

const user = (text) => ({ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] })
const model = (...content) => ({ role: 'assistant', source: { kind: 'model' }, content: content.map((c) => (typeof c === 'string' ? { type: 'text', text: c } : c)) })
const sessionsOf = (messages) => ({ get: () => ({ deriveMessages: () => messages }) })

async function refine({ script = [{ text: REWRITE }], cfg = CFG, store, sessions, draft = DRAFT, sessionId = 's1', depsOver = {} } = {}) {
  const llm = stubLlm(script)
  const deps = { llm, selection: { provider: 'p', model: 'm' }, lastRoute: null, ...depsOver }
  if (store !== undefined) deps.knowledge = store.knowledge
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

// ================================================================ config

test('WK-01 [BVA/EP knowledgeChars] default 4000; 0 kept; negative and non-number fall back to 4000', () => {
  assert.equal(CFG.knowledgeChars, 4000)
  assert.equal(resolveConfig({ knowledgeChars: 0 }).knowledgeChars, 0)
  assert.equal(resolveConfig({ knowledgeChars: 1 }).knowledgeChars, 1)
  assert.equal(resolveConfig({ knowledgeChars: 250 }).knowledgeChars, 250)
  for (const bad of [-1, -4000, 'abc', null, {}, NaN]) assert.equal(resolveConfig({ knowledgeChars: bad }).knowledgeChars, 4000, String(bad))
})

// ================================================================ injection at the start of a refinement

test('WK-02 [EP non-empty] the first user message starts with <workspace_knowledge> holding the file text; <raw_prompt> follows', async () => {
  const store = stubStore(KNOW)
  const { out, llm } = await refine({ store })
  assert.equal(out.ok, true, JSON.stringify(out))
  const body = firstUser(llm.calls[0])
  assert.ok(body.trimStart().startsWith('<workspace_knowledge>'), body.slice(0, 80))
  assert.ok(between(body, 'workspace_knowledge').includes(KNOW))
  assert.ok(body.indexOf('</workspace_knowledge>') < body.indexOf('<raw_prompt>'))
  assert.deepEqual(store.log.sessions, ['s1'])
})

test('WK-03 [EP empty file] an empty file adds no <workspace_knowledge> block', async () => {
  const { out, llm } = await refine({ store: stubStore('') })
  assert.equal(out.ok, true)
  assert.ok(!firstUser(llm.calls[0]).includes('<workspace_knowledge>'))
})

test('WK-04 [EP read rejects] a failing read still refines, without the block', async () => {
  const { out, llm } = await refine({ store: stubStore(new Error('disk gone')) })
  assert.equal(out.ok, true, JSON.stringify(out))
  assert.ok(!firstUser(llm.calls[0]).includes('<workspace_knowledge>'))
})

test('WK-05 [BVA truncation] the injected text is cut at exactly knowledgeChars codepoints', async () => {
  const cfg = resolveConfig({ knowledgeChars: 5 })
  const { llm } = await refine({ cfg, store: stubStore('😀'.repeat(7)) })
  const block = between(firstUser(llm.calls[0]), 'workspace_knowledge')
  assert.ok(block.includes('😀'.repeat(5)), block)
  assert.ok(!block.includes('😀'.repeat(6)), block)
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(block), 'no split surrogate pair')
})

test('WK-06 [BVA truncation] text of exactly knowledgeChars codepoints is injected whole', async () => {
  const cfg = resolveConfig({ knowledgeChars: 5 })
  const { llm } = await refine({ cfg, store: stubStore('abcde') })
  assert.ok(between(firstUser(llm.calls[0]), 'workspace_knowledge').includes('abcde'))
})

// ================================================================ when knowledge is read

test('WK-07 [Decision knowledgeChars 0] no knowledge lookup or read', async () => {
  const store = stubStore(KNOW)
  const r = await refine({ cfg: resolveConfig({ knowledgeChars: 0 }), store })
  assert.equal(r.out.ok, true)
  assert.deepEqual(store.log.sessions, [])
  assert.equal(store.log.reads, 0)
  assert.equal(r.llm.calls.length, 1)
  assert.ok(!firstUser(r.llm.calls[0]).includes('<workspace_knowledge>'))
})

test('WK-08 [Decision sessionId ""] the workspace is not looked up', async () => {
  const store = stubStore(KNOW)
  const r = await refine({ store, sessionId: '' })
  assert.equal(r.out.ok, true)
  assert.deepEqual(store.log.sessions, [])
  assert.equal(store.log.reads, 0)
  assert.equal(r.llm.calls.length, 1)
})

test('WK-09 [Decision no store] knowledge(sessionId) returning undefined: plain refinement', async () => {
  const r = await refine({ depsOver: { knowledge: () => undefined } })
  assert.equal(r.out.ok, true)
  assert.equal(r.llm.calls.length, 1)
  assert.ok(!firstUser(r.llm.calls[0]).includes('<workspace_knowledge>'))
})

test('WK-10 [Decision no knowledge dep] without deps.knowledge a plain refinement succeeds', async () => {
  const r = await refine()
  assert.equal(r.out.ok, true)
  assert.equal(r.llm.calls.length, 1)
})

// ================================================================ model calls with knowledge present

test('WK-13 a successful fidelity repair makes only the two refinement calls', async () => {
  const { out, llm } = await refine({ store: stubStore(KNOW), script: [{ text: '请修改那个比例参数。' }, { text: REWRITE }] })
  assert.equal(out.ok, true)
  assert.equal(out.text, REWRITE)
  assert.equal(llm.calls.length, 2)
})

test('WK-22 [EP failed refinement] empty model output still returns a failure', async () => {
  const { out, llm } = await refine({ store: stubStore(KNOW), script: [{ text: '' }] })
  assert.equal(out.ok, false)
  assert.equal(llm.calls.length, 1)
})

test('WK-24 [EP usage] refinement still reports model usage with knowledge present', async () => {
  const { out, llm } = await refine({
    store: stubStore(KNOW),
    script: [{ text: REWRITE, usage: { inputTokens: 10, outputTokens: 5 } }],
  })
  assert.equal(out.ok, true)
  assert.deepEqual(out.meta.usage, { input: 10, cached: 0, output: 5 })
  assert.equal(llm.calls.length, 1)
})

// ================================================================ last-turn context

const TWO_TURNS = [user('用 FastAPI 写登录'), model('OLD_REPLY 好的'), user('LAST_Q 加上日志'), model('LAST_A 已加日志')]

test('WK-25 [EP concrete draft] the last turn is always included; contextUsed "last-turn"', async () => {
  const { out, llm } = await refine({ sessions: sessionsOf(TWO_TURNS), script: [{ text: REWRITE }] })
  assert.equal(out.ok, true, JSON.stringify(out))
  assert.equal(out.meta.contextUsed, 'last-turn')
  const block = between(firstUser(llm.calls[0]), 'conversation_context')
  assert.ok(block !== null, 'a <conversation_context> block')
  assert.ok(block.includes('LAST_Q') && block.includes('LAST_A'))
  assert.ok(!block.includes('FastAPI') && !block.includes('OLD_REPLY'), 'only the last turn')
})

test('WK-26 [EP final reply] the assistant side is the LAST text reply; tool calls, tool results and reasoning are left out', async () => {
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

test('WK-27 [EP anaphora, BVA contextTurns 3] an anaphoric draft gets up to 3 turns; contextUsed "anaphora"', async () => {
  const messages = [user('T1_Q'), model('T1_A'), user('T2_Q'), model('T2_A'), user('T3_Q'), model('T3_A'), user('T4_Q'), model('T4_A')]
  const { out, llm } = await refine({ cfg: resolveConfig({ standardMaxRatio: 10 }), sessions: sessionsOf(messages), draft: '按刚才说的做', script: [{ text: '按上一轮商定的方案执行。' }] })
  assert.equal(out.meta.contextUsed, 'anaphora')
  const block = between(firstUser(llm.calls[0]), 'conversation_context')
  for (const kept of ['T2_Q', 'T3_A', 'T4_Q', 'T4_A']) assert.ok(block.includes(kept), kept)
  assert.ok(!block.includes('T1_Q'), 'the fourth-last turn is left out')
})

test('WK-28 [EP short vague] "修一下" gets smart context; contextUsed "short-vague"', async () => {
  const { out, llm } = await refine({ cfg: resolveConfig({ standardMaxRatio: 10 }), sessions: sessionsOf(TWO_TURNS), draft: '修一下', script: [{ text: '修复日志问题。' }] })
  assert.equal(out.meta.contextUsed, 'short-vague')
  const block = between(firstUser(llm.calls[0]), 'conversation_context')
  assert.ok(block.includes('LAST_A') && block.includes('OLD_REPLY'))
})

test('WK-29 [BVA contextTurns 1] an anaphoric draft with contextTurns 1 gets only the last turn', async () => {
  const { out, llm } = await refine({ cfg: resolveConfig({ contextTurns: 1, standardMaxRatio: 10 }), sessions: sessionsOf(TWO_TURNS), draft: '按刚才说的做', script: [{ text: '按上一轮商定的方案执行。' }] })
  assert.equal(out.meta.contextUsed, 'anaphora')
  const block = between(firstUser(llm.calls[0]), 'conversation_context')
  assert.ok(block.includes('LAST_A') && !block.includes('OLD_REPLY'))
})

test('WK-30 [BVA contextTurns 0] no context block for any draft; contextUsed "none"', async () => {
  const cfg = resolveConfig({ contextTurns: 0, standardMaxRatio: 10 })
  for (const draft of [DRAFT, '按刚才说的做']) {
    const { out, llm } = await refine({ cfg, sessions: sessionsOf(TWO_TURNS), draft, script: [{ text: draft === DRAFT ? REWRITE : '按方案执行。' }] })
    assert.equal(out.meta.contextUsed, 'none', draft)
    assert.ok(!firstUser(llm.calls[0]).includes('<conversation_context>'), draft)
  }
})

test('WK-31 [EP no complete turn] a session with only an unanswered user message: no block, "none"', async () => {
  for (const messages of [[], [user('还没回复')]]) {
    const { out, llm } = await refine({ sessions: sessionsOf(messages), script: [{ text: REWRITE }] })
    assert.equal(out.meta.contextUsed, 'none')
    assert.ok(!firstUser(llm.calls[0]).includes('<conversation_context>'))
  }
})

test('WK-32 [EP no session] sessionId "" never carries a context block', async () => {
  const { out, llm } = await refine({ sessions: sessionsOf(TWO_TURNS), sessionId: '', script: [{ text: REWRITE }] })
  assert.equal(out.meta.contextUsed, 'none')
  assert.ok(!firstUser(llm.calls[0]).includes('<conversation_context>'))
})

test('WK-33 [EP combined] knowledge and last-turn context together: knowledge first, then the draft frame', async () => {
  const { llm } = await refine({ store: stubStore(KNOW), sessions: sessionsOf(TWO_TURNS) })
  const body = firstUser(llm.calls[0])
  assert.ok(body.trimStart().startsWith('<workspace_knowledge>'))
  assert.ok(body.includes('<conversation_context>'))
  assert.ok(body.indexOf('<workspace_knowledge>') < body.indexOf('<raw_prompt>'))
})

// ================================================================ integration: real file, read only

test('successful refinement in an empty workspace neither creates a file nor starts an update call', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'wk-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const knowledge = () => fileKnowledgeStore(dir)

  const { out, llm } = await refine({ depsOver: { knowledge } })
  assert.equal(out.ok, true)
  assert.equal(out.text, REWRITE)
  assert.ok(!firstUser(llm.calls[0]).includes('<workspace_knowledge>'))
  assert.deepEqual(await readdir(dir), [])
  assert.equal(llm.calls.length, 1)
})

test('successful refinement reads an existing knowledge file without changing it or starting an update call', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'wk-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'SMARTER-PROMPT.md')
  const original = Buffer.from('\n' + KNOW + '\n\n', 'utf8')
  await writeFile(file, original)
  const knowledge = () => fileKnowledgeStore(dir)

  const { out, llm } = await refine({ depsOver: { knowledge } })
  assert.equal(out.ok, true)
  assert.ok(between(firstUser(llm.calls[0]), 'workspace_knowledge').includes(KNOW))
  assert.deepEqual(await readFile(file), original)
  assert.equal(llm.calls.length, 1)
})
